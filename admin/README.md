# 红玉博客管理台

这是一个仅在本机运行的 Hexo 图形化管理工具，不是公开网站的一部分，也不会随 Hexo 构建发布。

## 启动

在博客根目录执行：

```powershell
node admin/server.mjs
```

然后浏览器打开 <http://127.0.0.1:4173>。关闭运行窗口即可停止服务。

如果 4173 端口被占用，可临时指定其他端口：

```powershell
$env:BLOG_ADMIN_PORT=4180
node admin/server.mjs
```

## 能做什么

- 在“外观与图片”中统一选择或上传 YoruKumo 的首页头图、头像和站点图标；图片集中保存在 `source/images/`。
- 编辑 `_config.yml` 与 `_config.YoruKumo.yml` 中的常用白名单字段和导航菜单。
- 新建或载入 Markdown 文章，并把图片、视频、PDF、ZIP 等素材写入文章资源目录。
- 执行 `npm.cmd run check` 完整构建检查。
- 查看 Git 变更清单，逐项勾选后提交并推送到 `origin/main`。
- 轮询显示构建、提交和推送日志。

## 安全边界

- 服务只绑定 `127.0.0.1`，并校验 Host、Origin、SameSite Cookie 与 CSRF 请求头。
- 配置接口只能修改界面列出的字段，不接受任意文件路径。
- 文章和素材文件名有严格校验；单篇 Markdown 上限 2 MB，单个素材上限 100 MB，一次最多 30 个素材且素材总量不超过 160 MB。浏览器会先检查大小并顺序读取素材，完整请求仍有 230 MB 上限。
- 发布前必须先构建和预览，预览 15 分钟后失效；文件状态变化后必须重新预览。
- `public/`、`node_modules/`、`db.json`、`.env`、私钥及疑似凭据文件不会出现在可提交项中。
- 所有外部命令都通过程序和参数数组调用，不拼接用户输入到命令行。
- 站点图片上传上限为 20 MB，仅接受 PNG、JPG、GIF、WebP、SVG 与 ICO；配置值只能指向 `source/images/` 中实际存在的文件。

管理台并不替代 GitHub 的账号验证。如果本机尚未登录 GitHub，推送阶段会失败并在日志中显示原因；完成 Git 凭据登录后重新发布即可。
