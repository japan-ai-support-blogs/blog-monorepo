'use strict';

const fs = require('fs');
const path = require('path');
const { metadata } = require('../tools/gen-security-feed');
const rules = require('../themes/material-flow/security/rules');
const { indexUrls, labels, language } = require('../tools/security-i18n');

if (hexo.config.security_banner === true || hexo.config.site_key === 'jpaiblog') {
  const now = Date.now();
  const isSecurity = post => post.series === 'ai-security';
  const isExpired = post => isSecurity(post) && rules.expired(metadata(post), now);
  let allPosts;

  hexo.extend.filter.register('before_generate', () => {
    if (allPosts) return;
    allPosts = hexo.locals.getters.posts;
    hexo.locals.set('posts', () => allPosts().filter(post => !isExpired(post)));
    for (const name of ['tags', 'categories']) {
      const original = hexo.locals.getters[name];
      hexo.locals.set(name, () => {
        const collection = original();
        return new collection.constructor(collection.map(term => {
          const posts = term.posts.filter(post => !isExpired(post));
          const filtered = Object.create(term);
          Object.defineProperties(filtered, {
            posts: { value: posts },
            length: { value: posts.length }
          });
          return filtered;
        }).filter(term => term.length));
      });
    }

    // Keep individual URLs while every discovery generator sees only active posts.
    const postGenerator = hexo.extend.generator.get('post');
    hexo.extend.generator.register('post', function(locals) {
      return postGenerator.call(this, { ...locals, posts: allPosts() });
    });

    const indexGenerator = hexo.extend.generator.get('index');
    hexo.extend.generator.register('index', function(locals) {
      return indexGenerator.call(this, {
        ...locals,
        posts: locals.posts.filter(post => !isSecurity(post))
      });
    });
  }, 20);

  hexo.extend.helper.register('security_expired', isExpired);
  hexo.extend.helper.register('security_index_url', post => indexUrls[language(post)]);
  hexo.extend.helper.register('security_language', language);
  hexo.extend.helper.register('security_labels', post => labels[language(post)]);
  hexo.extend.helper.register('security_languages', post => {
    if (post.layout === 'security') {
      return Object.entries(indexUrls).map(([lang, url]) => ({ lang, url }));
    }
    if (!isSecurity(post) || !post.translation_key) return [];
    return allPosts().toArray()
      .filter(item => item.translation_key === post.translation_key)
      .map(item => ({ lang: language(item), url: item.permalink }))
      .sort((a, b) => (a.lang === 'ja' ? 0 : 1) - (b.lang === 'ja' ? 0 : 1));
  });
  hexo.extend.helper.register('security_navigation', post => {
    const posts = hexo.locals.get('posts').sort('-date').toArray();
    const candidates = isSecurity(post)
      ? posts.filter(item => isSecurity(item) && language(item) === language(post) &&
        item.kind !== 'guide' && rules.published(metadata(item), now))
      : posts;
    const index = candidates.findIndex(item => item._id === post._id);
    return index < 0 || (isSecurity(post) && post.kind === 'guide')
      ? {} : { prev: candidates[index - 1], next: candidates[index + 1] };
  });
  hexo.extend.helper.register('security_catalog', page => {
    const posts = hexo.locals.get('posts').sort('-date').toArray()
      .filter(post => isSecurity(post) && language(post) === language(page));
    // Scheduled posts follow Hexo's future setting for the local layout preview.
    const visible = posts.filter(post => hexo.config.future || rules.published(metadata(post), now));
    const issues = visible.filter(post => post.kind !== 'guide');
    return {
      emergency: issues.filter(post => post.kind === 'emergency' && rules.within(metadata(post), 14, now)),
      latest: issues.find(post => post.kind === 'weekly'),
      guides: visible.filter(post => post.kind === 'guide'),
      issues
    };
  });
  hexo.extend.helper.register('security_feed_json', () => {
    const filename = path.join(hexo.base_dir, '.build', 'security-feed.json');
    if (!fs.existsSync(filename)) {
      throw new Error('Missing security feed. Run npm run build or npm run serve.');
    }
    return fs.readFileSync(filename, 'utf8').replace(/</g, '\\u003c');
  });

  hexo.extend.generator.register('security-assets', () => {
    if (hexo.config.security_banner !== true) return [];
    return ['rules.js', 'banner.js', 'security.css'].map(name => ({
      path: `security-assets/${name}`,
      data: fs.readFileSync(path.join(hexo.theme_dir, 'security', name))
    }));
  });

  hexo.extend.generator.register('security-sitemap', locals => {
    if (hexo.config.site_key !== 'jpaiblog') return [];
    const urls = [...Object.values(indexUrls),
      ...locals.posts.toArray().filter(isSecurity).map(post => post.permalink)];
    return {
      path: 'security-sitemap.xml',
      data: '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        [...new Set(urls)].sort().map(url =>
          `  <url><loc>${url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</loc></url>`
        ).join('\n') +
        '\n</urlset>\n'
    };
  });
}
