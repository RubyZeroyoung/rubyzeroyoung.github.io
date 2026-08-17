'use strict';

// hexo-generator-index already gives `sticky` posts priority on the home page.
// Keep `weight` as the public front-matter field and map it to that capability
// while each post is persisted. Other lists retain their chronological order.
hexo.extend.filter.register('after_post_render', (data) => {
  if (data.layout !== 'post') return data;

  const parsedWeight = Number(data.weight);
  data.sticky = Number.isFinite(parsedWeight) ? Math.trunc(parsedWeight) : 0;
  return data;
});
