# 上游来源

- 上游仓库：https://github.com/AsukaCC/YoruKumo
- 固定提交：`c9099014e2b2c4bb8f9aaddf06ca8d942e214c5c`
- 引入日期：2026-08-17
- 许可证：上游 `package.json` 声明为 MIT。

本目录采用源码内置方式管理，目的是让主题和站点源码一起被 GitHub 备份并可复现构建。更新主题时必须先在独立分支合并上游变更，再执行 `npm run check`。

本站调整：

- 横幅组件改为读取 `swiper.image` 配置。
- 没有个人头像时显示“红”字占位，避免使用上游作者的头像素材。
- 增加“项目”菜单的多语言文字。
- 使用原创的 `source/images/hero-game-design.png` 替代上游角色横幅。
- 移除未声明且存在已知高危漏洞的 `image-size` 自动探测依赖；文章图片仍支持显式尺寸与 URL 尺寸参数。
- 修复首页和文章列表把摘要 HTML 标签显示为正文的问题。
