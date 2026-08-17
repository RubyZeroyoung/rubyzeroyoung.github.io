const path = require("path").posix;

hexo.extend.filter.register("before_post_render", function (data) {
  const source = (data.source || "").replace(/\\/g, "/");
  const basename = path.basename(source, path.extname(source));
  if (!basename || !data.content) return data;

  const escaped = basename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefixPattern = new RegExp(`(\\]\\()${escaped}/([^\\)]+\\))`, "g");
  data.content = data.content.replace(prefixPattern, "$1$2");
  return data;
});
