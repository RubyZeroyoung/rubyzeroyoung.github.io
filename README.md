# 红玉的个人主页

这是一个由 Hexo 生成、GitHub Actions 构建并通过 GitHub Pages 发布的个人主页。

## 本地运行

需要 Node.js 24。

```powershell
npm ci
npm run server
```

默认预览地址为 `http://localhost:4000`。

## 创建内容

```powershell
npx hexo new post "文章标题"
npx hexo new page "页面名称"
```

文章与页面源码位于 `source/`，必须提交到 GitHub。`public/` 和 `node_modules/` 可以重新生成，不应提交。

文章可在 Front Matter 中设置 `weight`。主页按权重从高到低排列，同权重按发布日期从新到旧排列；未设置时等同于 `0`。分类、归档和订阅源仍保持时间排序。

```yaml
---
title: 示例文章
date: 2026-08-17 12:00:00
weight: 10
---
```

## 图形化管理

Windows 下直接双击项目根目录的 `打开管理台.bat`。启动器会检查 Node.js、npm、Git、依赖与端口；缺少 Node.js 24 时会从官网下载安装经过 SHA-256 校验的便携版到项目内部，然后启动服务并打开浏览器。首次运行需要联网，之后可直接复用。

也可以通过命令行启动：

```powershell
npm run admin
```

浏览器打开 `http://127.0.0.1:4173`，可以配置 Vivia 的首页横幅、头像、站点图标与主题色，编辑常用站点文字，创建或上传带首页权重的 Markdown 文章与素材，并在完整构建通过后勾选变更、一键提交和推送。管理台只监听本机地址，不会随公开站点部署；详细安全边界见 `admin/README.md`。

## 构建

```powershell
npm run check
```

构建结果位于 `public/`。

## 发布

1. 将本地 `main` 分支推送到 `RubyZeroyoung/rubyzeroyoung.github.io`。
2. 在仓库的 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**。
3. 在 Actions 页面确认 `Build and deploy Pages` 成功完成。

## 视觉主题

当前使用 Vivia，主题源码固定在 `themes/vivia/`，个性化配置位于 `_config.vivia.yml`。主题源码与文章一起进入 GitHub，换机器后不会丢失。

站点级图片统一保存在 `source/images/` 并由管理台配置；文章配图仍随各自文章资源目录管理。主题目录里的图片只作为上游源码和默认素材保留。

上游来源、固定提交和本地安全修订记录在 `themes/vivia/UPSTREAM.md`。更新主题必须在独立分支进行，并通过 `npm run check` 后再合并。Vivia 上游已停止活跃维护，因此本站不自动追踪上游主分支。
