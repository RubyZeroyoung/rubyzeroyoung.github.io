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

## 构建

```powershell
npm run check
```

构建结果位于 `public/`。

## 首次发布

1. 创建名为 `rubyzeroyoung.github.io` 的 GitHub 仓库。
2. 确认 `_config.yml` 中的 `url` 为 `https://rubyzeroyoung.github.io`。
3. 将本地 `main` 分支推送到该仓库。
4. 在仓库的 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**。
5. 在 Actions 页面确认 `Build and deploy Pages` 成功完成。

## 视觉主题

当前使用 YoruKumo，主题源码固定在 `themes/YoruKumo/`，个性化配置位于 `_config.YoruKumo.yml`。主题源码与文章一起进入 GitHub，换机器后不会丢失。

上游来源和固定提交记录在 `themes/YoruKumo/UPSTREAM.md`。更新主题必须在独立分支进行，并通过 `npm run check` 后再合并。
