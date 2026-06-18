const fs = require("fs");
const path = require("path");
const TurndownService = require("turndown");

const root = process.cwd();
const sourceDir = path.join(root, "source");
const postsDir = path.join(sourceDir, "_posts");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "public", "source"].includes(entry.name)) continue;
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

function parseLinks(html, prefix) {
  const values = [];
  const re = new RegExp(`<a\\b[^>]*href=["']/${prefix}/([^"']+)/?["'][^>]*>([\\s\\S]*?)<\\/a>`, "g");
  for (const match of html.matchAll(re)) {
    const text = stripTags(match[2]) || decodeURIComponent(match[1]);
    if (text && !values.includes(text)) values.push(text);
  }
  return values;
}

function copyDirContents(from, to, exclude = new Set(["index.html"])) {
  ensureDir(to);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (exclude.has(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDirContents(src, dst);
    else {
      if (fs.existsSync(dst) && fs.statSync(src).size === fs.statSync(dst).size) continue;
      fs.copyFileSync(src, dst);
    }
  }
}

function normalizeImages(html, slug = "") {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const rawSrc = attr(tag, "data-original") || attr(tag, "src");
    let src = rawSrc.startsWith("/") ? rawSrc.slice(1) : rawSrc;
    if (!/^(https?:)?\/\//.test(src) && !src.startsWith("data:")) {
      try {
        src = decodeURIComponent(src);
      } catch {
        // Keep the original path if it is not valid percent-encoded text.
      }
    }
    if (slug && src && !/^(https?:)?\/\//.test(src) && !src.startsWith("data:") && !src.startsWith("/") && !src.startsWith("../") && !src.startsWith(`${slug}/`)) {
      src = `${slug}/${src}`;
    }
    const alt = attr(tag, "alt");
    const title = attr(tag, "title");
    return `<img src="${src}" alt="${alt}"${title ? ` title="${title}"` : ""}>`;
  });
}

function cleanHtml(html, slug = "") {
  return normalizeImages(html, slug)
    .replace(/<!-- toc -->[\s\S]*?<!-- tocstop -->/gi, "")
    .replace(/<span id="more"><\/span>/gi, "\n<!-- more -->\n")
    .replace(/\s+class="hljs[^"]*"/g, "")
    .replace(/\s+data-original="[^"]*"/g, "")
    .replace(/<dic\b/gi, "<span")
    .replace(/<\/dic>/gi, "</span>")
    .trim();
}

function markdownService() {
  const service = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    fence: "```",
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
  });

  service.keep(["iframe", "video"]);
  service.addRule("spanUnwrap", {
    filter: "span",
    replacement(content) {
      return content;
    },
  });
  service.addRule("imageWithTitle", {
    filter: "img",
    replacement(_content, node) {
      let src = node.getAttribute("src") || "";
      const alt = node.getAttribute("alt") || "";
      const title = node.getAttribute("title");
      const titlePart = title ? ` "${title.replace(/"/g, '\\"')}"` : "";
      return src ? `![${alt}](${src}${titlePart})` : "";
    },
  });
  service.addRule("fencedCodeBlock", {
    filter(node) {
      return node.nodeName === "PRE" && node.firstChild && node.firstChild.nodeName === "CODE";
    },
    replacement(_content, node) {
      const code = node.firstChild;
      const className = code.getAttribute("class") || "";
      const language = (className.match(/language-([^\s]+)/)?.[1] || "").replace("c#", "csharp");
      const text = code.textContent.replace(/\n$/, "");
      return `\n\n\`\`\`${language}\n${text}\n\`\`\`\n\n`;
    },
  });
  return service;
}

function findPostFiles() {
  return walk(root).filter((file) => {
    const rel = path.relative(root, file);
    return file.endsWith(`${path.sep}index.html`) && /^[0-9]{4}\\[0-9]{2}\\[0-9]{2}\\/.test(rel);
  });
}

function convertPost(file, service) {
  const rel = path.relative(root, file);
  const [year, month, day, slug] = rel.split(path.sep);
  const html = fs.readFileSync(file, "utf8");
  const info = html.match(/<div class="info">([\s\S]*?)<\/div>/)?.[1] ?? "";
  const title = stripTags(html.match(/<div class="article">[\s\S]*?<h1>([\s\S]*?)<\/h1>/)?.[1] ?? slug);
  const date = html.match(/<span class="date">[\s\S]*?([0-9]{4})\/([0-9]{2})\/([0-9]{2})[\s\S]*?<\/span>/)?.slice(1, 4).join("-")
    ?? `${year}-${month}-${day}`;
  const categories = parseLinks(info, "categories");
  const tags = parseLinks(info, "tags");
  const htmlContent = cleanHtml(extractArticleContent(html), slug);
  const markdown = service.turndown(htmlContent).replace(/\n{3,}/g, "\n\n").trim();
  const frontMatter = [
    "---",
    `title: ${yamlString(title)}`,
    `date: ${date} 00:00:00`,
    `categories: ${yamlList(categories)}`,
    `tags: ${yamlList(tags)}`,
    "---",
    "",
  ].join("\n");

  copyDirContents(path.dirname(file), path.join(postsDir, slug));
  fs.writeFileSync(path.join(postsDir, `${slug}.md`), `${frontMatter}${markdown}\n`, "utf8");
  return { title, date, categories, tags, slug };
}

function convertAbout(service) {
  const file = path.join(root, "about", "index.html");
  if (!fs.existsSync(file)) return false;
  const html = fs.readFileSync(file, "utf8");
  const markdown = service.turndown(cleanHtml(extractArticleContent(html))).replace(/\n{3,}/g, "\n\n").trim();
  const aboutDir = path.join(sourceDir, "about");
  ensureDir(aboutDir);
  fs.writeFileSync(path.join(aboutDir, "index.md"), [
    "---",
    'title: "about"',
    "date: 2023-10-15 00:00:00",
    "---",
    "",
    markdown,
    "",
  ].join("\n"), "utf8");
  return true;
}

ensureDir(postsDir);
const service = markdownService();
const posts = findPostFiles().map((file) => convertPost(file, service));
convertAbout(service);

fs.writeFileSync(path.join(root, "MD_CONVERSION.md"), [
  "# Markdown Conversion Report",
  "",
  `Converted at: ${new Date().toISOString()}`,
  `Converted posts: ${posts.length}`,
  "",
  ...posts.map((post) => `- ${post.date} ${post.title} -> source/_posts/${post.slug}.md`),
  "",
  "Notes:",
  "- Converted from generated article HTML with Turndown.",
  "- Article image and GIF assets were copied into Hexo post asset folders.",
  "- Old URL slugs were preserved as Markdown file names.",
].join("\n") + "\n", "utf8");

console.log(JSON.stringify({ convertedPosts: posts.length, posts }, null, 2));
