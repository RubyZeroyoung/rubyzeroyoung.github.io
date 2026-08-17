const { stripHTML } = require("hexo-util");

hexo.extend.generator.register("json_feed", function (locals) {
  const config = this.config;
  const limit = 20;
  const posts = locals.posts
    .sort("-date")
    .filter((post) => post.published !== false)
    .limit(limit)
    .toArray();

  const feed = {
    version: "https://jsonfeed.org/version/1",
    title: config.title,
    description: config.description,
    home_page_url: config.url,
    feed_url: `${config.url}/feed.json`,
    author: {
      name: config.author,
    },
    items: posts.map((post) => ({
      id: post.permalink,
      url: post.permalink,
      title: post.title,
      content_html: post.content,
      summary: stripHTML(post.excerpt || post.content).trim(),
      date_published: post.date.toISOString(),
      tags: [
        ...post.categories.map((category) => category.name),
        ...post.tags.map((tag) => tag.name),
      ],
    })),
  };

  return {
    path: "feed.json",
    data: JSON.stringify(feed, null, 2),
  };
});
