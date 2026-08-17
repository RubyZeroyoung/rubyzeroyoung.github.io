function plainText(value) {
  return String(value || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:[a-z]+|#\d+|#x[\da-f]+);/gi, ' ');
}

function countWords(value) {
  const text = plainText(value);
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g) || [];
  const otherWords = text
    .replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, ' ')
    .match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
  return cjk.length + otherWords.length;
}

hexo.extend.helper.register('content_word_count', function contentWordCount(post) {
  return countWords(post && (post.content || post.raw || post.description));
});

hexo.extend.helper.register('collection_word_count', function collectionWordCount(posts) {
  const items = posts && typeof posts.toArray === 'function' ? posts.toArray() : Array.from(posts || []);
  return items.reduce((total, post) => total + countWords(post.content || post.raw || post.description), 0);
});
