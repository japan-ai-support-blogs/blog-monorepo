'use strict';

const fs = require('fs');
const path = require('path');
const frontMatter = require('hexo-front-matter');
const yaml = require('js-yaml');
const moment = require('moment-timezone');
const { Permalink } = require('hexo-util');
const { root, sites, securityContent } = require('./sites');

const indexUrl = 'https://jpaiblog.github.io/blog/security/';

function metadata(post) {
  if (!['weekly', 'emergency', 'guide'].includes(post.kind)) {
    throw new Error(`${post.title}: kind must be weekly, emergency or guide`);
  }
  const date = new Date(post.date);
  if (!Number.isFinite(date.getTime())) throw new Error(`${post.title}: invalid publication date`);
  const expires = post.kind === 'guide' ? null : (post.expires == null ? 90 : post.expires);
  if (expires !== null && (!Number.isFinite(expires) || expires <= 0)) {
    throw new Error(`${post.title}: expires must be a positive number`);
  }
  if (post.kind === 'weekly' && (!Number.isInteger(post.issue) || post.issue < 1)) {
    throw new Error(`${post.title}: weekly issue must be a positive integer`);
  }
  return {
    kind: post.kind,
    title: post.title,
    summary: post.summary || '',
    date: date.toISOString(),
    expires,
    reviewed: post.reviewed ? moment(post.reviewed).tz('Asia/Tokyo').format('YYYY-MM-DD') : null
  };
}

function generateSecurityFeed() {
  const config = yaml.load(fs.readFileSync(path.join(root, sites.jpaiblog.config), 'utf8'));
  const directory = path.join(root, securityContent);
  const items = fs.readdirSync(directory).filter(name => !name.startsWith('_') && name.endsWith('.md'))
    .map(name => ({ name, post: frontMatter.parse(fs.readFileSync(path.join(directory, name), 'utf8')) }))
    .filter(({ post }) => post.series === 'ai-security' && post.published !== false)
    .map(({ name, post }) => {
      // Match Hexo's interpretation of front matter as the site's local wall time.
      const dateInSiteZone = moment(post.date).tz(config.timezone, true).toDate();
      const item = metadata({ ...post, date: dateInSiteZone });
      const date = moment(item.date).tz('Asia/Tokyo');
      const slug = post.slug || path.basename(name, '.md');
      const permalink = post.permalink || new Permalink(config.permalink).stringify({
        ...config.permalink_defaults,
        year: date.format('YYYY'), month: date.format('MM'), day: date.format('DD'),
        title: slug, name: slug
      });
      const url = new URL(permalink.replace(/^\/+/, ''), `${config.url}/`).href;
      if (!url.startsWith('https://jpaiblog.github.io/blog/')) {
        throw new Error(`${name}: security article URL must belong to the hub`);
      }
      return { id: slug, ...item, url };
    }).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (new Set(items.map(item => item.id)).size !== items.length) {
    throw new Error('Duplicate security feed IDs');
  }
  fs.mkdirSync(path.join(root, '.build'), { recursive: true });
  const feed = { generated: new Date().toISOString(), indexUrl, items };
  fs.writeFileSync(path.join(root, '.build', 'security-feed.json'), JSON.stringify(feed, null, 2));
  return feed;
}

if (require.main === module) {
  try {
    generateSecurityFeed();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { generateSecurityFeed, metadata, indexUrl };
