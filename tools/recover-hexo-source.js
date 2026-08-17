const fs = require("fs");
const path = require("path");

const root = process.cwd();
const sourceDir = path.join(root, "source");
const postsDir = path.join(sourceDir, "_posts");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "public" || entry.name === "source") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function decodeHtml(value = "") {
  const named = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ensp: " ",
    emsp: " ",
    commat: "@",
  };
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#([0-9]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => named[n] ?? m);
}

function stripTags(value = "") {
  return decodeHtml(value.replace(/<[^>]+>/g, "")).trim();
}

function attr(tag, name) {
  const re = new RegExp(`${name}=["']([^"']*)["']`, "i");
  return decodeHtml(tag.match(re)?.[1] ?? "");
}

function yamlString(value) {
  return JSON.stringify(value ?? "");
}

function yamlList(values) {
  if (!values.length) return "[]";
  return `\n${values.map((value) => `  - ${yamlString(value)}`).join("\n")}`;
}

function extractArticleContent(html) {
  return html.match(/<div class="content" v-pre>\s*([\s\S]*?)\s*<\/div>\s*(?:\s*<div id="post-comment"|[\s\S]*?<script async src=)/)?.[1]
    ?? html.match(/<div class="content" v-pre>\s*([\s\S]*?)\s*<\/div>/)?.[1]
    ?? "";
}

function recoverImages(html, articleDir) {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let src = attr(tag, "data-original") || attr(tag, "src");
    let alt = attr(tag, "alt");
    let title = attr(tag, "title");
    if (src.startsWith("/")) {
      const candidate = path.join(articleDir, decodeURIComponent(src.slice(1)));
      if (fs.existsSync(candidate)) src = src.slice(1);
    }
    if (src === "/images/Loading1.gif") src = attr(tag, "src");
    const titlePart = title ? ` title=${yamlString(title)}` : "";
    return `<img src="${src}" alt="${alt}"${titlePart}>`;
  });
}

function cleanGeneratedHtml(html, articleDir) {
  let out = html;
  out = out.replace(/<!-- toc -->[\s\S]*?<!-- tocstop -->/gi, "");
  out = out.replace(/<span id="more"><\/span>/gi, "\n<!-- more -->\n");
  out = recoverImages(out, articleDir);
  out = out.replace(/\s+class="hljs[^"]*"/g, "");
  out = out.replace(/\s+data-original="[^"]*"/g, "");
  out = out.replace(/<hr>\s*<hr>/g, "<hr>");
  out = out.replace(/\n{3,}/g, "\n\n");
  return out.trim() + "\n";
}

function parseLinks(sectionHtml, className) {
  const values = [];
  const sectionRe = new RegExp(`<span class="${className}">([\\s\\S]*?)<\\/span>`, "g");
  for (const section of sectionHtml.matchAll(sectionRe)) {
    for (const link of section[1].matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
      const text = stripTags(link[1]);
      if (text && !values.includes(text)) values.push(text);
    }
  }
  return values;
}

function parsePathLinks(html, prefix) {
  const values = [];
  const re = new RegExp(`<a\\b[^>]*href=["']/${prefix}/([^"']+)/?["'][^>]*>([\\s\\S]*?)<\\/a>`, "g");
  for (const match of html.matchAll(re)) {
    const text = stripTags(match[2]) || decodeURIComponent(match[1]);
    if (text && !values.includes(text)) values.push(text);
  }
  return values;
}

function findPostFiles() {
  return walk(root).filter((file) => {
    const rel = path.relative(root, file);
    return file.endsWith(`${path.sep}index.html`) && /^[0-9]{4}\\[0-9]{2}\\[0-9]{2}\\/.test(rel);
  });
}

function copyDirContents(from, to, exclude = new Set(["index.html"])) {
  ensureDir(to);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (exclude.has(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDirContents(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

function recoverPost(file) {
  const rel = path.relative(root, file);
  const parts = rel.split(path.sep);
  const [year, month, day, slug] = parts;
  const articleDir = path.dirname(file);
  const html = fs.readFileSync(file, "utf8");
  const title = stripTags(html.match(/<div class="article">[\s\S]*?<h1>([\s\S]*?)<\/h1>/)?.[1] ?? slug);
  const info = html.match(/<div class="info">([\s\S]*?)<\/div>/)?.[1] ?? "";
  const date = html.match(/<span class="date">[\s\S]*?([0-9]{4})\/([0-9]{2})\/([0-9]{2})[\s\S]*?<\/span>/)?.slice(1, 4).join("-")
    ?? `${year}-${month}-${day}`;
  const categories = parseLinks(info, "category").concat(parsePathLinks(info, "categories")).filter((value, index, list) => list.indexOf(value) === index);
  const tags = parseLinks(info, "tag").concat(parsePathLinks(info, "tags")).filter((value, index, list) => list.indexOf(value) === index);
  const content = cleanGeneratedHtml(extractArticleContent(html), articleDir);
  const targetAssetDir = path.join(postsDir, slug);
  copyDirContents(articleDir, targetAssetDir);
  const frontMatter = [
    "---",
    `title: ${yamlString(title)}`,
    `date: ${date} 00:00:00`,
    `categories: ${yamlList(categories)}`,
    `tags: ${yamlList(tags)}`,
    "---",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(postsDir, `${slug}.md`), frontMatter + content, "utf8");
  return { title, date, categories, tags, rel };
}

function recoverAbout() {
  const aboutHtml = path.join(root, "about", "index.html");
  if (!fs.existsSync(aboutHtml)) return null;
  const html = fs.readFileSync(aboutHtml, "utf8");
  const content = cleanGeneratedHtml(extractArticleContent(html), path.dirname(aboutHtml));
  const aboutDir = path.join(sourceDir, "about");
  ensureDir(aboutDir);
  fs.writeFileSync(path.join(aboutDir, "index.md"), [
    "---",
    'title: "about"',
    "date: 2023-10-15 00:00:00",
    "---",
    "",
    content,
  ].join("\n"), "utf8");
  return true;
}

function copyGlobalAssets() {
  const images = path.join(root, "images");
  if (fs.existsSync(images)) copyDirContents(images, path.join(sourceDir, "images"));
}

ensureDir(postsDir);
copyGlobalAssets();
const posts = findPostFiles().map(recoverPost);
recoverAbout();

const report = [
  "# Hexo Source Recovery Report",
  "",
  `Recovered at: ${new Date().toISOString()}`,
  `Recovered posts: ${posts.length}`,
  "",
  ...posts.map((post) => `- ${post.date} ${post.title} (${post.rel})`),
  "",
  "Notes:",
  "- Original Hexo source was unavailable, so article bodies were recovered from generated HTML.",
  "- Complex formatting is intentionally preserved as HTML inside Markdown to avoid losing content.",
  "- Article asset folders were copied from the generated post directories.",
];
fs.writeFileSync(path.join(root, "RECOVERY.md"), report.join("\n") + "\n", "utf8");
console.log(JSON.stringify({ recoveredPosts: posts.length, posts }, null, 2));
