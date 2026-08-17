let csrfToken = '';
let previewToken = '';
let lastLogLength = 0;
let configState = { site: {}, theme: {}, images: {}, menu: [] };
let imageLibrary = [];

const fieldDefinitions = {
  site: {
    title: ['站点标题', '浏览器标签和站点主名称'],
    subtitle: ['站点副标题', '概括主页的内容方向'],
    description: ['站点描述', '用于搜索摘要与站点介绍'],
    author: ['作者名称', '文章和页脚中的署名'],
    email: ['联系邮箱', '用于站点元信息，不会写入凭据'],
    url: ['线上地址', 'GitHub Pages 的正式访问地址']
  },
  theme: {
    author: ['侧栏名称', '显示在 Vivia 个人信息卡中'],
    subtitle: ['侧栏简介', '用一句话概括你的创作方向']
  }
};

const imageRoles = {
  'banner.url': { title: '首页横幅', help: 'Vivia 首页最主要的视觉画面，建议使用横向图片，比例约 5:2。', fit: 'cover' },
  avatar: { title: '个人头像', help: '显示在左侧个人信息卡中，建议使用正方形图片。', fit: 'cover', optional: true },
  favicon: { title: '网站图标', help: '浏览器标签和收藏夹中的小图标，推荐 ICO 或正方形 PNG。', fit: 'contain' }
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function toast(message, error = false) {
  const box = $('#toast');
  box.textContent = message;
  box.className = `toast show${error ? ' error' : ''}`;
  setTimeout(() => box.classList.remove('show'), 3200);
}

function go(view) {
  $$('.view').forEach(item => item.classList.toggle('active', item.id === view));
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$$('[data-view]').forEach(button => button.addEventListener('click', () => go(button.dataset.view)));
$$('[data-go]').forEach(button => button.addEventListener('click', () => go(button.dataset.go)));

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data;
}

function imageProxy(url) {
  return url ? `/api/image?url=${encodeURIComponent(url)}` : '';
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function renderFields(group, values) {
  const container = $(`#${group}Fields`);
  container.innerHTML = '';
  for (const [key, [label, help]] of Object.entries(fieldDefinitions[group])) {
    const field = document.createElement('label');
    field.className = 'field';
    const heading = document.createElement('span');
    heading.textContent = label;
    const hint = document.createElement('small');
    hint.textContent = help;
    const input = document.createElement('input');
    input.name = `${group}.${key}`;
    input.value = values[key] || '';
    if (key.includes('email')) input.type = 'email';
    if (key === 'url' || key.endsWith('github')) input.type = 'url';
    field.append(heading, hint, input);
    container.append(field);
  }
}

function addMenuRow(item = { label: '', url: '/' }) {
  const row = document.createElement('div');
  row.className = 'menu-row';
  const order = document.createElement('span');
  order.className = 'menu-order';
  order.textContent = String($('#menuList').children.length + 1).padStart(2, '0');
  const name = document.createElement('input');
  name.placeholder = '菜单名称';
  name.value = item.label;
  name.setAttribute('aria-label', '菜单名称');
  const url = document.createElement('input');
  url.placeholder = '/path/ 或 https://…';
  url.value = item.url;
  url.setAttribute('aria-label', '菜单地址');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-button';
  remove.textContent = '删除';
  remove.addEventListener('click', () => { row.remove(); refreshMenuNumbers(); });
  row.append(order, name, url, remove);
  $('#menuList').append(row);
}

function refreshMenuNumbers() {
  $$('#menuList .menu-order').forEach((item, index) => { item.textContent = String(index + 1).padStart(2, '0'); });
}

function updateImagePreview(card, url) {
  const image = card.querySelector('img');
  const empty = card.querySelector('.image-empty');
  if (url) {
    image.src = imageProxy(url);
    image.hidden = false;
    empty.hidden = true;
  } else {
    image.removeAttribute('src');
    image.hidden = true;
    empty.hidden = false;
  }
}

function renderImageRoles() {
  const container = $('#imageRoles');
  container.innerHTML = '';
  for (const [key, definition] of Object.entries(imageRoles)) {
    const card = document.createElement('article');
    card.className = 'image-role-card';
    card.dataset.key = key;

    const preview = document.createElement('div');
    preview.className = 'image-role-preview';
    const image = document.createElement('img');
    image.alt = `${definition.title}预览`;
    image.style.objectFit = definition.fit;
    const empty = document.createElement('span');
    empty.className = 'image-empty';
    empty.textContent = '未选择图片';
    preview.append(image, empty);

    const body = document.createElement('div');
    body.className = 'image-role-body';
    const title = document.createElement('h2');
    title.textContent = definition.title;
    const help = document.createElement('p');
    help.textContent = definition.help;
    const select = document.createElement('select');
    select.setAttribute('aria-label', `选择${definition.title}`);
    if (definition.optional) select.append(new Option('不使用图片，显示文字占位', ''));
    for (const item of imageLibrary) select.append(new Option(`${item.name} · ${formatSize(item.size)}`, item.url));
    select.value = configState.images[key] || '';
    select.addEventListener('change', () => {
      configState.images[key] = select.value;
      updateImagePreview(card, select.value);
      updateOverview();
    });
    const upload = document.createElement('label');
    upload.className = 'inline-upload';
    upload.textContent = '上传并选用';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/x-icon,.ico';
    input.addEventListener('change', async () => {
      if (!input.files[0]) return;
      try {
        const uploaded = await uploadSiteImage(input.files[0]);
        configState.images[key] = uploaded.url;
        await refreshImages();
        toast(`${definition.title}已加入图片库，请保存外观`);
      } catch (error) { toast(error.message, true); }
      input.value = '';
    });
    upload.append(input);
    body.append(title, help, select, upload);
    card.append(preview, body);
    container.append(card);
    updateImagePreview(card, configState.images[key]);
  }
}

function renderMediaLibrary() {
  const container = $('#mediaLibrary');
  container.innerHTML = '';
  if (!imageLibrary.length) {
    container.innerHTML = '<div class="empty">图片库为空，请先上传图片。</div>';
    return;
  }
  for (const item of imageLibrary) {
    const card = document.createElement('article');
    card.className = 'media-item';
    const image = document.createElement('img');
    image.src = imageProxy(item.url);
    image.alt = item.name;
    const details = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = item.name;
    const meta = document.createElement('span');
    meta.textContent = `${formatSize(item.size)} · ${item.url}`;
    details.append(name, meta);
    card.append(image, details);
    container.append(card);
  }
}

function renderPostCoverOptions() {
  const select = $('#postCover');
  if (!select) return;
  const current = select.value;
  select.innerHTML = '';
  select.append(new Option('不设置封面', ''));
  for (const item of imageLibrary) select.append(new Option(item.name, item.url));
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

async function readDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: reader.result });
    reader.onerror = () => reject(new Error(`无法读取 ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function uploadSiteImage(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('站点图片不能超过 20 MB。');
  const payload = await readDataUrl(file);
  return await api('/api/images', { method: 'POST', body: JSON.stringify(payload) });
}

async function refreshImages() {
  const result = await api('/api/images');
  imageLibrary = result.images;
  renderImageRoles();
  renderMediaLibrary();
  renderPostCoverOptions();
  updateOverview();
}

function updateOverview() {
  $('#imageCount').textContent = String(imageLibrary.length);
  $('#overviewSiteTitle').textContent = configState.site.title || '红玉';
  const hero = configState.images['banner.url'];
  if (hero) $('#overviewHeroImage').src = imageProxy(hero);
  $('#themeHue').value = String(configState.theme.hue ?? 350);
  $('#themeHueValue').textContent = `${configState.theme.hue ?? 350}°`;
}

async function loadWorkspace() {
  const [config, images] = await Promise.all([api('/api/config'), api('/api/images')]);
  configState = config;
  imageLibrary = images.images;
  renderFields('site', config.site);
  renderFields('theme', config.theme);
  $('#menuList').innerHTML = '';
  config.menu.forEach(addMenuRow);
  renderImageRoles();
  renderMediaLibrary();
  renderPostCoverOptions();
  updateOverview();
}

$('#addMenu').addEventListener('click', () => addMenuRow());

$('#saveConfig').addEventListener('click', async () => {
  try {
    const data = { site: {}, theme: {}, menu: [] };
    $$('#siteFields input').forEach(input => { data.site[input.name.slice(5)] = input.value.trim(); });
    $$('#themeFields input').forEach(input => { data.theme[input.name.slice(6)] = input.value.trim(); });
    $$('#menuList .menu-row').forEach(row => {
      const fields = row.querySelectorAll('input');
      data.menu.push({ label: fields[0].value.trim(), url: fields[1].value.trim() });
    });
    await api('/api/config', { method: 'PUT', body: JSON.stringify(data) });
    configState.site = data.site;
    configState.theme = { ...configState.theme, ...data.theme };
    configState.menu = data.menu;
    updateOverview();
    toast('文字与导航已保存');
  } catch (error) { toast(error.message, true); }
});

$('#saveAppearance').addEventListener('click', async () => {
  try {
    const hue = Number($('#themeHue').value);
    await api('/api/config', { method: 'PUT', body: JSON.stringify({ images: configState.images, theme: { hue } }) });
    configState.theme.hue = hue;
    toast('Vivia 外观设置已保存');
  } catch (error) { toast(error.message, true); }
});

$('#themeHue').addEventListener('input', event => {
  $('#themeHueValue').textContent = `${event.target.value}°`;
});

$('#siteImageUpload').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    await uploadSiteImage(file);
    await refreshImages();
    toast('图片已加入站点图片库');
  } catch (error) { toast(error.message, true); }
  event.target.value = '';
});

$('#markdownFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  $('[name=content]').value = await file.text();
  if (!$('[name=title]').value) $('[name=title]').value = file.name.replace(/\.(md|markdown)$/i, '');
  if (!$('[name=slug]').value) $('[name=slug]').value = file.name.replace(/\.(md|markdown)$/i, '');
});

$('#assetFiles').addEventListener('change', event => {
  const files = [...event.target.files];
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const oversized = files.find(file => file.size > 100 * 1024 * 1024);
  if (oversized || total > 160 * 1024 * 1024) {
    event.target.value = '';
    toast(oversized ? `${oversized.name} 超过 100 MB` : '素材总量超过 160 MB', true);
    $('#assetSummary').textContent = '未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB';
    return;
  }
  $('#assetSummary').textContent = files.length ? `已选择 ${files.length} 个素材 · ${formatSize(total)}` : '未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB';
});

$('#postForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const files = [...$('#assetFiles').files];
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (files.some(file => file.size > 100 * 1024 * 1024)) throw new Error('存在超过 100 MB 的素材。');
    if (total > 160 * 1024 * 1024) throw new Error('素材总量超过 160 MB。');
    const assets = [];
    for (const file of files) assets.push(await readDataUrl(file));
    const payload = {
      title: form.get('title'), slug: form.get('slug'), content: form.get('content'),
      cover: form.get('cover'),
      weight: Number(form.get('weight') || 0),
      tags: form.get('tags').split(',').map(value => value.trim()).filter(Boolean),
      categories: form.get('categories').split(',').map(value => value.trim()).filter(Boolean), assets
    };
    const result = await api('/api/posts', { method: 'POST', body: JSON.stringify(payload) });
    toast(`已创建 ${result.file}`);
    event.target.reset();
    $('#assetSummary').textContent = '未选择素材 · 单个 ≤ 100 MB，总计 ≤ 160 MB';
  } catch (error) { toast(error.message, true); }
});

function renderChanges(result) {
  previewToken = result.previewToken;
  const list = $('#changes');
  list.innerHTML = '';
  result.files.forEach(file => {
    const row = document.createElement('label');
    row.className = `change-row${file.allowed ? '' : ' blocked'}`;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.checked = file.allowed; checkbox.disabled = !file.allowed; checkbox.value = file.file;
    const status = document.createElement('code'); status.textContent = file.status;
    const name = document.createElement('span');
    name.textContent = (file.original ? `${file.original} → ${file.file}` : file.file) + (file.allowed ? '' : '（安全规则已排除）');
    row.append(checkbox, status, name); list.append(row);
  });
  if (!result.files.length) list.innerHTML = '<div class="empty">工作区没有变更。</div>';
  $('#changeCount').textContent = `${result.files.length} 项变更`;
  $('#confirmPublish').disabled = !result.files.some(file => file.allowed);
}

async function watchJob(jobId) {
  lastLogLength = 0;
  $('#logs').textContent = '';
  while (true) {
    const job = await api(`/api/jobs/${jobId}`);
    const all = job.logs.join('');
    if (all.length !== lastLogLength) {
      $('#logs').textContent = all;
      $('#logs').scrollTop = $('#logs').scrollHeight;
      lastLogLength = all.length;
    }
    if (job.state === 'done') return job.result;
    if (job.state === 'error') throw new Error(job.error);
    await new Promise(resolve => setTimeout(resolve, 700));
  }
}

$('#preparePublish').addEventListener('click', async () => {
  const button = $('#preparePublish');
  button.disabled = true; button.textContent = '正在构建…'; go('publish');
  try {
    const { jobId } = await api('/api/publish/prepare', { method: 'POST', body: '{}' });
    renderChanges(await watchJob(jobId));
    toast('构建通过，请核对本次变更');
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; button.textContent = '构建并预览变更'; }
});

$('#confirmPublish').addEventListener('click', async () => {
  const paths = $$('#changes input:checked').map(input => input.value);
  const message = $('#commitMessage').value.trim();
  if (!message) { toast('请填写提交说明', true); return; }
  const button = $('#confirmPublish');
  button.disabled = true; button.textContent = '正在发布…';
  try {
    const { jobId } = await api('/api/publish', { method: 'POST', body: JSON.stringify({ previewToken, paths, message }) });
    await watchJob(jobId);
    toast('已推送到 GitHub，Pages 将自动更新');
    previewToken = '';
    $('#changes').innerHTML = '<div class="empty">发布完成。</div>';
  } catch (error) { toast(error.message, true); button.disabled = false; }
  finally { button.textContent = '确认并发布'; }
});

$('#clearLogs').addEventListener('click', () => { $('#logs').textContent = ''; });

(async () => {
  try {
    const session = await api('/api/session');
    csrfToken = session.csrfToken;
    $('.status').classList.add('online');
    $('#statusText').textContent = '本地服务已连接';
    await loadWorkspace();
  } catch (error) {
    $('#statusText').textContent = '连接失败';
    toast(error.message, true);
  }
})();
