'use strict';

function withoutChapterPrefix(text, label) {
  const prefix = label.replace(/\./g, '\\.');
  // Remove only a matching chapter prefix, never meaningful numbers in a heading.
  return text.replace(new RegExp(`^${prefix}(?:[.．、]\\s+|\\s+)`), '');
}

hexo.extend.helper.register('numbered_toc', function(content) {
  return this.toc(content, { list_number: true }).replace(
    /(<span class="toc-number">)([\d.]+)(<\/span> <span class="toc-text">)([\s\S]*?)(<\/span>)/g,
    (match, opening, number, middle, text, closing) => {
      const label = number.replace(/\.$/, '');
      const title = withoutChapterPrefix(text, label);
      const display = label.includes('.') ? label : `${label}.`;
      return `${opening}${display}${middle}${title}${closing}`;
    }
  );
});

hexo.extend.helper.register('numbered_headings', function(content) {
  const numbers = new Map();
  for (const match of this.numbered_toc(content).matchAll(
    /<a class="toc-link" href="#([^"]+)"><span class="toc-number">([\d.]+)<\/span>/g
  )) {
    numbers.set(decodeURIComponent(match[1]), match[2]);
  }
  return content.replace(
    /<h([1-6])\b([^>]*\bid="([^"]+)"[^>]*)>([\s\S]*?)<\/h\1>/g,
    (match, level, attributes, id, inner) => {
      const number = numbers.get(id);
      if (!number) return match;
      let anchor = '';
      const title = inner.replace(/<a\b[^>]*class="[^"]*\bheaderlink\b[^"]*"[^>]*>[\s\S]*?<\/a>/,
        link => {
          anchor = link;
          return '';
        });
      return `<h${level}${attributes} data-numbered-heading>${anchor}<span class="heading-number">${number}</span> ${withoutChapterPrefix(title, number.replace(/\.$/, ''))}</h${level}>`;
    }
  );
});
