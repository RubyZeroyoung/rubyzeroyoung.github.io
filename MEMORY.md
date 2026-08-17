# 项目记忆

## 项目概况

- 项目名：Blog
- 工作区：`G:\Blog`
- 创建日期：2026-08-17
- 当前状态：Hexo 站点与本地图形化管理台已完成并通过构建、接口和桌面浏览器验证；远程历史已无强推合并，GitHub Actions 自定义构建与部署成功。

## 已确认目标

- 使用 Hexo 搭建个人主页。
- 源码托管在 GitHub。
- 构建过程由 GitHub 托管和自动执行。
- 站点通过 GitHub Pages 对外发布。

## 架构决策

- 已确认使用单一 GitHub 用户主页仓库 `<username>.github.io`；`main` 保存 Hexo 源码，GitHub Actions 使用 Node.js 24 LTS 执行 `npm ci` 与 Hexo 构建，再通过 GitHub Pages 官方 artifact 流程发布 `public/`。
- 不提交 `public/`、不维护 `gh-pages` 构建分支，也不使用 `hexo-deployer-git`；构建产物由 GitHub Actions/Pages 托管。
- 使用 `package-lock.json` 固定依赖，确保本地与云端构建可复现。
- 使用 Hexo 8.1.2；Node 主版本同时由 `.nvmrc`、`package.json` engines 和 Actions 约束为 24。
- 初始主题使用 npm 管理的官方 Landscape，先保证发布链路稳定，后续再选择正式视觉主题。
- GitHub Actions 在 Pull Request 和 `main` 推送时构建，仅在推送到 `main` 时发布；构建后额外检查 `public/index.html`，防止空产物假通过。
- GitHub 仓库 **Settings → Pages → Build and deployment → Source** 已切换为 **GitHub Actions**；线上只发布工作流生成的 `public/` artifact，禁止恢复为从 `main` 根目录直接发布，否则会绕过 Hexo 构建并展示错误内容。
- Dependabot 每周分组检查 npm 与 GitHub Actions 依赖更新。
- GitHub 用户名为 `RubyZeroyoung`，用户主页仓库为 `rubyzeroyoung.github.io`，规范站点地址为 `https://rubyzeroyoung.github.io`。
- 正式视觉主题改为 Vivia；固定上游提交 `330da6f5ce586963659e1b9b3e3531e54f4a7d7a` 并将源码内置于 `themes/vivia/`。上游 Hexo 版已停止活跃维护，本站采用固定版本与本地审计修订，不自动追踪主分支。
- Vivia 的站点级图片统一由管理台配置并保存在 `source/images/`：首页横幅、头像、favicon 与新文章封面均可图形化选择，文章正文图片仍随文章资源目录管理；主题色相也由管理台配置。
- Vivia 原有 `hexo-symbols-count-time` 依赖树包含中危漏洞，本站改用无外部依赖的本地字数统计，并新增适配当前内容结构的统计页。
- Windows 管理台的正式入口为根目录 `打开管理台.bat`；它调用 `tools/start-admin.ps1` 检查环境、按 `.nvmrc` 自动准备项目内便携 Node.js、基于 lockfile 缓存依赖状态、选择端口、后台启动并打开浏览器。
- 构建检查由 `tools/verify-build.mjs` 统一执行：拒绝 Hexo 日志中的假成功 `ERROR`、检查入口页，并验证生成 HTML 中的本地图片/CSS/JS 引用。
- 远程仓库中恢复出的 4 篇历史文章及 63 个资源文件必须保留；文章使用 post asset folder，依赖 `scripts/markdown-image-paths.js` 转换编辑器友好的图片路径。
- RSS、Atom 与 JSON Feed 均继续生成。
- 文章 Front Matter 使用可选整数 `weight` 控制主页顺序：权重从高到低，同权重按日期从新到旧，缺省视为 `0`；分类、归档、侧栏最新文章和订阅源继续按时间排序。管理台新建文章必须同步写入该字段。

## 待确认项

- 是否购买和绑定真正的自定义域名；`robby.github.io` 属于 GitHub 用户命名空间，不能作为当前账户的自定义域名使用。
- 正式个人头像或 Logo；当前关于页使用“红”字占位。

## 外部资源位置

- 站点仓库：https://github.com/RubyZeroyoung/rubyzeroyoung.github.io
- Vivia 上游：https://github.com/saicaca/hexo-theme-vivia

## 踩坑与用户纠正

- 当前 Windows PowerShell 执行策略会阻止 `npm.ps1`，本项目操作应使用 `npm.cmd`，无需修改系统执行策略。
- Hexo 8 项目的 `package.json` 必须包含 `hexo.version` 元数据；缺失时 `hexo generate` 可能只显示帮助却返回成功，因此 CI 还必须验证 `public/index.html` 存在。
- 本机未安装 GitHub CLI，也未配置 Git 提交者身份；GitHub 远程创建与首次提交需要用户提供账号和提交邮箱，或先完成相应登录配置。
- 项目级 Git 身份已配置为用户提供的姓名与邮箱；不要改写全局 Git 身份。
- YoruKumo 上游遗漏了 `image-size` 依赖声明，而该包当前所有版本均有未修复高危拒绝服务公告；本站移除了本地图片尺寸自动探测，保留显式尺寸功能，避免引入该依赖。
- YoruKumo 首页摘要原本会显示 HTML 标签；本站在 `index.ejs` 与 `posts.ejs` 中使用 `strip_html` 修复。
- YoruKumo 首页原本把装饰语作为浏览器标题；本站改为使用 `_config.yml` 的站点标题“红玉”，避免书签和搜索结果丢失站点身份。
- 目标 GitHub 仓库不是空仓库，已有 48 次提交和旧站构建产物；禁止强制推送，必须保留历史并迁移恢复出的文章源码。
- 旧站根目录中的 HTML、CSS、JS 和文章资源副本属于可再生成产物，合并时已从最新树移除；原始版本仍可从 Git 历史恢复，百度验证文件已迁入 `source/` 以继续发布。
- 本地管理台位于 `admin/`，通过 `npm run admin` 启动并只监听 `127.0.0.1:4173`；支持白名单配置编辑、Markdown 与素材上传、构建检查、Git 变更勾选及推送，不部署到公开站点。
- 管理台发布必须先通过 `npm run check` 并生成 15 分钟有效的变更预览；Git 状态采用 NUL 分隔与非转义中文路径，只提交本次勾选文件，避免夹带既有暂存内容。
- 用户要求管理台以内容可读性为先；界面采用固定导航、分区页面、真实图片预览和清晰操作层级，站点图片修改必须能在“外观与图片”中完成并立即预览。
- 管理台启动必须适合换机后直接使用：自动下载只写入被 Git 忽略的 `.tools/`，校验 Node.js 官方 SHA-256，不修改系统 PATH 或执行策略；Git 缺失时允许编辑但明确提示无法发布。
- 主题更换不能只修改 Hexo 的主题名；必须同步迁移管理台字段、站点级图片入口、特殊页面与依赖安全策略，避免出现能构建但无法继续管理的半迁移状态。
