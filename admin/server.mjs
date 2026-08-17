import http from 'node:http';
import { readFile, writeFile, mkdir, stat, readdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const adminDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(adminDir, '..');
const host = '127.0.0.1';
const port = Number(process.env.BLOG_ADMIN_PORT || 4173);
const csrfToken = randomBytes(32).toString('hex');
const jobs = new Map();
const previews = new Map();
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]
]);

const siteFields = ['title', 'subtitle', 'description', 'author', 'email', 'url'];
const themeConfigPath = path.join(rootDir, '_config.vivia.yml');
const themeFields = ['author', 'subtitle', 'hue'];
const imageFields = ['favicon', 'banner.url', 'avatar'];
const imageRoot = path.join(rootDir, 'source', 'images');
const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico']);
const imageMimeTypes = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'], ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'], ['.ico', 'image/x-icon']
]);

function json(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }));
}

function verifyRequest(req, res) {
  const allowedHost = `${host}:${port}`;
  const origin = req.headers.origin;
  if (req.headers.host !== allowedHost || (origin && origin !== `http://${allowedHost}`)) {
    json(res, 403, { error: '请求来源不是本机管理页面。' });
    return false;
  }
  if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
    const cookie = parseCookies(req).blog_admin_csrf;
    if (cookie !== csrfToken || req.headers['x-csrf-token'] !== csrfToken) {
      json(res, 403, { error: '安全令牌无效，请刷新管理页面。' });
      return false;
    }
  }
  return true;
}

async function readJson(req, limit = 230 * 1024 * 1024) {
  const declaredSize = Number(req.headers['content-length'] || 0);
  if (declaredSize > limit) throw new Error('请求内容超过 230 MB 上限。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('请求内容过大。');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new Error('请求格式不是有效 JSON。');
  }
}

function yamlValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return JSON.stringify(String(value ?? ''));
}

function findScalar(text, dottedPath) {
  const parts = dottedPath.split('.');
  let section = '';
  for (const line of text.split(/\r?\n/)) {
    const match = /^(\s*)([\w-]+):(?:\s*(.*))?$/.exec(line);
    if (!match || /^\s*#/.test(line)) continue;
    const indent = match[1].length;
    const key = match[2];
    const raw = (match[3] || '').trim();
    if (indent === 0) section = raw ? '' : key;
    const candidate = indent === 0 ? key : `${section}.${key}`;
    if (candidate === dottedPath) {
      if (!raw) return '';
      try { return JSON.parse(raw); } catch { return raw.replace(/^['"]|['"]$/g, ''); }
    }
  }
  return '';
}

function patchScalar(text, dottedPath, value) {
  const parts = dottedPath.split('.');
  const targetSection = parts.length === 2 ? parts[0] : '';
  const targetKey = parts.at(-1);
  const lines = text.split(/\r?\n/);
  let section = '';
  let found = false;
  const output = lines.map(line => {
    const match = /^(\s*)([\w-]+):(?:\s*(.*))?$/.exec(line);
    if (!match || /^\s*#/.test(line)) return line;
    const indent = match[1].length;
    const key = match[2];
    const raw = (match[3] || '').trim();
    if (indent === 0) section = raw ? '' : key;
    const matches = parts.length === 1 ? indent === 0 && key === targetKey : indent > 0 && section === targetSection && key === targetKey;
    if (!matches) return line;
    found = true;
    return `${match[1]}${key}: ${yamlValue(value)}`;
  });
  if (!found && parts.length === 1) {
    output.push(`${targetKey}: ${yamlValue(value)}`);
    found = true;
  }
  if (!found) throw new Error(`配置中找不到字段 ${dottedPath}`);
  return output.join('\n');
}

function readMenu(text) {
  const lines = text.split(/\r?\n/);
  const menu = [];
  let active = false;
  for (const line of lines) {
    if (/^menu:\s*$/.test(line)) { active = true; continue; }
    if (active && /^\S/.test(line)) break;
    const match = active && /^\s{2}([^:#]+):\s*(.+?)\s*$/.exec(line);
    if (match) menu.push({ label: match[1].trim(), url: match[2].trim().replace(/^['"]|['"]$/g, '') });
  }
  return menu;
}

function patchMenu(text, menu) {
  if (!Array.isArray(menu) || menu.length < 1 || menu.length > 12) throw new Error('菜单数量须为 1–12 项。');
  const normalized = menu.map(item => {
    const label = String(item.label || '').trim();
    const url = String(item.url || '').trim();
    if (!/^[\p{L}\p{N} _-]{1,30}$/u.test(label)) throw new Error(`菜单名称无效：${label}`);
    if (!/^(\/[^\s]*|https:\/\/[^\s]+)$/.test(url)) throw new Error(`菜单地址无效：${url}`);
    return `  ${label}: ${yamlValue(url)}`;
  });
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => /^menu:\s*$/.test(line));
  if (start < 0) throw new Error('主题配置中找不到 menu。');
  let end = start + 1;
  while (end < lines.length && (/^\s/.test(lines[end]) || lines[end].trim() === '')) end += 1;
  lines.splice(start, end - start, 'menu:', ...normalized, '');
  return lines.join('\n');
}

function resolveImageUrl(imageUrl) {
  const value = String(imageUrl || '').trim();
  if (!value.startsWith('/images/') || value.includes('..') || value.includes('\\')) {
    throw new Error(`图片必须来自站点图片库：${value}`);
  }
  const relative = decodeURIComponent(value.slice('/images/'.length));
  const resolved = path.resolve(imageRoot, ...relative.split('/'));
  if (resolved !== imageRoot && !resolved.startsWith(`${imageRoot}${path.sep}`)) throw new Error('图片路径越界。');
  if (!imageExtensions.has(path.extname(resolved).toLowerCase())) throw new Error('不支持的站点图片类型。');
  return resolved;
}

async function listImages() {
  const images = [];
  async function visit(directory, prefix = '') {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute, relative);
      if (entry.isFile() && imageExtensions.has(path.extname(entry.name).toLowerCase())) {
        const details = await stat(absolute);
        images.push({ name: entry.name, url: `/images/${relative.replaceAll('\\', '/')}`, size: details.size });
      }
    }
  }
  await visit(imageRoot);
  return images.sort((a, b) => a.url.localeCompare(b.url, 'zh-CN'));
}

function safeSiteImageName(value) {
  const name = String(value || '').trim();
  if (path.basename(name) !== name || name.includes('..') || !/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,119}$/u.test(name)) {
    throw new Error('图片文件名只能包含文字、数字、点、下划线和短横线。');
  }
  if (!imageExtensions.has(path.extname(name).toLowerCase())) throw new Error('只支持 PNG、JPG、GIF、WebP、SVG 和 ICO。');
  return name;
}

async function uploadSiteImage(payload) {
  const name = safeSiteImageName(payload.name);
  const match = /^data:image\/[A-Za-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(payload.data || ''));
  if (!match) throw new Error('图片数据无效。');
  const data = Buffer.from(match[1], 'base64');
  if (data.length > 20 * 1024 * 1024) throw new Error('站点图片不能超过 20 MB。');
  const directory = path.join(imageRoot, 'site');
  await mkdir(directory, { recursive: true });
  const destination = path.join(directory, name);
  await writeFile(destination, data, { flag: 'wx' });
  return { name, url: `/images/site/${name}`, size: data.length };
}

async function sendManagedImage(res, imageUrl) {
  const absolute = resolveImageUrl(imageUrl);
  await stat(absolute);
  const contentType = imageMimeTypes.get(path.extname(absolute).toLowerCase()) || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  createReadStream(absolute).pipe(res);
}

async function getConfig() {
  const [siteText, themeText] = await Promise.all([
    readFile(path.join(rootDir, '_config.yml'), 'utf8'),
    readFile(themeConfigPath, 'utf8')
  ]);
  return {
    site: Object.fromEntries(siteFields.map(key => [key, findScalar(siteText, key)])),
    theme: Object.fromEntries(themeFields.map(key => [key, findScalar(themeText, key)])),
    images: Object.fromEntries(imageFields.map(key => [key, findScalar(themeText, key)])),
    menu: readMenu(themeText)
  };
}

async function saveConfig(payload) {
  let siteText = await readFile(path.join(rootDir, '_config.yml'), 'utf8');
  let themeText = await readFile(themeConfigPath, 'utf8');
  for (const key of siteFields) {
    if (Object.hasOwn(payload.site || {}, key) && String(findScalar(siteText, key)) !== String(payload.site[key] ?? '')) {
      siteText = patchScalar(siteText, key, payload.site[key]);
    }
  }
  for (const key of themeFields) {
    if (!Object.hasOwn(payload.theme || {}, key)) continue;
    let requestedValue = payload.theme[key];
    if (key === 'hue') {
      requestedValue = Number(requestedValue);
      if (!Number.isFinite(requestedValue) || requestedValue < 0 || requestedValue > 360) throw new Error('主题色相必须在 0–360 之间。');
    }
    if (String(findScalar(themeText, key)) !== String(requestedValue ?? '')) themeText = patchScalar(themeText, key, requestedValue);
  }
  for (const key of imageFields) {
    if (!Object.hasOwn(payload.images || {}, key)) continue;
    const imageUrl = String(payload.images[key] || '').trim();
    if (!imageUrl && key !== 'avatar') throw new Error(`${key} 必须选择图片。`);
    if (imageUrl) {
      const absolute = resolveImageUrl(imageUrl);
      await stat(absolute);
    }
    if (String(findScalar(themeText, key)) !== imageUrl) themeText = patchScalar(themeText, key, imageUrl);
  }
  if (payload.menu) {
    const currentMenu = readMenu(themeText).map(item => ({ label: item.label, url: item.url }));
    const requestedMenu = payload.menu.map(item => ({ label: String(item.label || '').trim(), url: String(item.url || '').trim() }));
    if (JSON.stringify(currentMenu) !== JSON.stringify(requestedMenu)) themeText = patchMenu(themeText, requestedMenu);
  }
  await Promise.all([
    writeFile(path.join(rootDir, '_config.yml'), siteText, 'utf8'),
    writeFile(themeConfigPath, themeText, 'utf8')
  ]);
}

function safeSlug(value) {
  const slug = String(value || '').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u.test(slug) || slug.includes('..')) throw new Error('文件名只能包含文字、数字、点、下划线和短横线，且不能包含路径。');
  return slug;
}

function safeAssetName(value) {
  const name = String(value || '').trim();
  if (path.basename(name) !== name || !/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,119}$/u.test(name) || name.includes('..')) throw new Error(`素材文件名无效：${name}`);
  if (!/\.(png|jpe?g|gif|webp|svg|mp4|webm|pdf|zip)$/i.test(name)) throw new Error(`不支持的素材类型：${name}`);
  return name;
}

async function createPost(payload) {
  const title = String(payload.title || '').trim();
  if (!title || title.length > 120) throw new Error('文章标题长度须为 1–120 个字符。');
  const slug = safeSlug(payload.slug || title.replace(/\s+/g, '-'));
  const content = String(payload.content || '');
  if (Buffer.byteLength(content) > 2 * 1024 * 1024) throw new Error('Markdown 不能超过 2 MB。');
  const postFile = path.join(rootDir, 'source', '_posts', `${slug}.md`);
  try { await stat(postFile); throw new Error('同名文章已存在。'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const tags = Array.isArray(payload.tags) ? payload.tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 12) : [];
  const categories = Array.isArray(payload.categories) ? payload.categories.map(tag => String(tag).trim()).filter(Boolean).slice(0, 6) : [];
  const weight = Number(payload.weight ?? 0);
  if (!Number.isSafeInteger(weight) || weight < -9999 || weight > 9999) throw new Error('文章权重须为 -9999–9999 之间的整数。');
  const cover = String(payload.cover || '').trim();
  if (cover) {
    const coverPath = resolveImageUrl(cover);
    await stat(coverPath);
  }
  const frontMatter = ['---', `title: ${yamlValue(title)}`, `date: ${yamlValue(new Date().toISOString())}`, `weight: ${weight}`];
  if (tags.length) frontMatter.push('tags:', ...tags.map(tag => `  - ${yamlValue(tag)}`));
  if (categories.length) frontMatter.push('categories:', ...categories.map(tag => `  - ${yamlValue(tag)}`));
  if (cover) frontMatter.push('photos:', `  - ${yamlValue(cover)}`);
  frontMatter.push('---', '', content.replace(/^---\s*[\s\S]*?---\s*/u, ''), '');
  const assets = Array.isArray(payload.assets) ? payload.assets : [];
  if (assets.length > 30) throw new Error('一次最多上传 30 个素材。');
  const decodedAssets = [];
  let totalAssetSize = 0;
  for (const asset of assets) {
    const name = safeAssetName(asset.name);
    const match = /^data:[^;,]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(asset.data || ''));
    if (!match) throw new Error(`素材数据无效：${name}`);
    const data = Buffer.from(match[1], 'base64');
    if (data.length > 100 * 1024 * 1024) throw new Error(`素材超过 100 MB：${name}`);
    totalAssetSize += data.length;
    if (totalAssetSize > 160 * 1024 * 1024) throw new Error('本次素材总量超过 160 MB。');
    decodedAssets.push({ name, data });
  }
  await writeFile(postFile, frontMatter.join('\n'), { encoding: 'utf8', flag: 'wx' });
  if (assets.length) {
    const assetDir = path.join(rootDir, 'source', '_posts', slug);
    await mkdir(assetDir, { recursive: true });
    for (const asset of decodedAssets) {
      await writeFile(path.join(assetDir, asset.name), asset.data, { flag: 'wx' });
    }
  }
  return { file: path.relative(rootDir, postFile).replaceAll('\\', '/') };
}

function run(command, args, job, options = {}) {
  return new Promise((resolve, reject) => {
    job.logs.push(`$ ${command} ${args.join(' ')}`);
    const child = spawn(command, args, { cwd: rootDir, shell: false, windowsHide: true, ...options });
    child.stdout.on('data', chunk => job.logs.push(chunk.toString()));
    child.stderr.on('data', chunk => job.logs.push(chunk.toString()));
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`${command} 退出码 ${code}`)));
  });
}

async function gitLines(args, job) {
  const chunks = [];
  await new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd: rootDir, shell: false, windowsHide: true });
    child.stdout.on('data', chunk => { chunks.push(chunk); });
    child.stderr.on('data', chunk => job?.logs.push(chunk.toString()));
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`git 退出码 ${code}`)));
  });
  return Buffer.concat(chunks).toString('utf8');
}

function isSensitive(file) {
  const normalized = file.replaceAll('\\', '/').toLowerCase();
  return normalized === 'public' || normalized.startsWith('public/') || normalized === 'node_modules' || normalized.startsWith('node_modules/') || normalized === 'db.json' || /(^|\/)(\.env($|\.)|.*credentials.*|.*secret.*|.*\.pem$|.*\.key$)/.test(normalized);
}

async function statusFiles(job) {
  const output = await gitLines(['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '-z', '--untracked-files=all'], job);
  const entries = output.split('\0');
  const files = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry) continue;
    const status = entry.slice(0, 2);
    const file = entry.slice(3);
    const renamed = status.includes('R') || status.includes('C');
    const original = renamed ? entries[++index] : null;
    files.push({ status, file, original, allowed: !isSensitive(file) && (!original || !isSensitive(original)) });
  }
  return files;
}

function startJob(type, work) {
  const id = randomBytes(10).toString('hex');
  const job = { id, type, state: 'running', logs: [], result: null, error: null, createdAt: Date.now() };
  jobs.set(id, job);
  work(job).then(result => { job.result = result; job.state = 'done'; }).catch(error => {
    job.logs.push(`\n错误：${error.message}\n`);
    job.error = error.message;
    job.state = 'error';
  });
  return job;
}

async function preparePublish(job) {
  if (process.platform === 'win32') {
    await run(process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe', ['/d', '/s', '/c', 'npm.cmd', 'run', 'check'], job);
  } else {
    await run('npm', ['run', 'check'], job);
  }
  const files = await statusFiles(job);
  const token = randomBytes(24).toString('hex');
  previews.set(token, { files, expiresAt: Date.now() + 15 * 60 * 1000 });
  return { files, previewToken: token };
}

async function publish(payload, job) {
  const preview = previews.get(String(payload.previewToken || ''));
  if (!preview || preview.expiresAt < Date.now()) throw new Error('发布预览已失效，请重新构建。');
  const selected = Array.isArray(payload.paths) ? [...new Set(payload.paths.map(String))] : [];
  if (!selected.length) throw new Error('至少选择一个要发布的文件。');
  const allowed = new Set(preview.files.filter(file => file.allowed).map(file => file.file));
  for (const file of selected) if (!allowed.has(file) || isSensitive(file)) throw new Error(`文件不在已确认清单中：${file}`);
  const current = await statusFiles(job);
  const currentSet = new Set(current.map(file => `${file.status}\0${file.file}\0${file.original || ''}`));
  for (const file of preview.files.filter(item => selected.includes(item.file))) {
    if (!currentSet.has(`${file.status}\0${file.file}\0${file.original || ''}`)) throw new Error(`文件状态已变化，请重新预览：${file.file}`);
  }
  const message = String(payload.message || '').trim();
  if (message.length < 3 || message.length > 100) throw new Error('提交说明长度须为 3–100 个字符。');
  const pathArgs = preview.files.filter(item => selected.includes(item.file)).flatMap(item => item.original ? [item.file, item.original] : [item.file]);
  await run('git', ['add', '--', ...pathArgs], job);
  await run('git', ['commit', '--only', '-m', message, '--', ...pathArgs], job);
  await run('git', ['push', 'origin', 'main'], job);
  previews.delete(String(payload.previewToken));
  return { published: true };
}

async function handleApi(req, res, url) {
  if (url.pathname === '/api/session' && req.method === 'GET') {
    return json(res, 200, { csrfToken, workspace: rootDir }, { 'Set-Cookie': `blog_admin_csrf=${csrfToken}; Path=/; SameSite=Strict` });
  }
  if (url.pathname === '/api/images' && req.method === 'GET') return json(res, 200, { images: await listImages() });
  if (url.pathname === '/api/images' && req.method === 'POST') return json(res, 201, await uploadSiteImage(await readJson(req, 28 * 1024 * 1024)));
  if (url.pathname === '/api/image' && req.method === 'GET') return await sendManagedImage(res, url.searchParams.get('url'));
  if (url.pathname === '/api/config' && req.method === 'GET') return json(res, 200, await getConfig());
  if (url.pathname === '/api/config' && req.method === 'PUT') {
    await saveConfig(await readJson(req));
    return json(res, 200, { saved: true });
  }
  if (url.pathname === '/api/posts' && req.method === 'POST') return json(res, 201, await createPost(await readJson(req)));
  if (url.pathname === '/api/publish/prepare' && req.method === 'POST') {
    const job = startJob('prepare', preparePublish);
    return json(res, 202, { jobId: job.id });
  }
  if (url.pathname === '/api/publish' && req.method === 'POST') {
    const payload = await readJson(req);
    const job = startJob('publish', job => publish(payload, job));
    return json(res, 202, { jobId: job.id });
  }
  const jobMatch = /^\/api\/jobs\/([a-f0-9]+)$/.exec(url.pathname);
  if (jobMatch && req.method === 'GET') {
    const job = jobs.get(jobMatch[1]);
    return job ? json(res, 200, job) : json(res, 404, { error: '任务不存在。' });
  }
  return json(res, 404, { error: '接口不存在。' });
}

const server = http.createServer(async (req, res) => {
  try {
    if (!verifyRequest(req, res)) return;
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    const asset = staticFiles.get(url.pathname);
    if (!asset || req.method !== 'GET') return json(res, 404, { error: '页面不存在。' });
    const [file, contentType] = asset;
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
    createReadStream(path.join(adminDir, file)).pipe(res);
  } catch (error) {
    json(res, 400, { error: error.message || '请求失败。' });
  }
});

server.listen(port, host, () => {
  console.log(`红玉博客管理台：http://${host}:${port}`);
  console.log('仅本机可访问；关闭此窗口即可停止服务。');
});
