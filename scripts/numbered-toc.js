'use strict';

hexo.extend.helper.register('numbered_toc', function(content) {
  return this.toc(content, { list_number: true }).replace(
    /(<span class="toc-number">)([\d.]+)(<\/span> <span class="toc-text">)([\s\S]*?)(<\/span>)/g,
    (match, opening, number, middle, text, closing) => {
      const label = number.replace(/\.$/, '');
      const prefix = label.replace(/\./g, '\\.');
      // Remove only a matching chapter prefix, never meaningful numbers in a heading.
      const title = text.replace(new RegExp(`^${prefix}(?:[.．、]\\s+|\\s+)`), '');
      const display = label.includes('.') ? label : `${label}.`;
      return `${opening}${display}${middle}${title}${closing}`;
    }
  );
});
