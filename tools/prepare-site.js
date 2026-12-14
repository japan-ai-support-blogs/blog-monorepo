const fs = require('fs');
const path = require('path');
const { root, sites, selectSites, securityContent } = require('./sites');

function copyDirectory(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  fs.cpSync(source, destination, { recursive: true, force: true });
}

function getPostSources(siteName) {
  const directories = [path.join(root, sites[siteName].content)];
  if (siteName === 'jpaiblog') directories.push(path.join(root, securityContent));
  const names = new Set();
  return directories.flatMap(directory => fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map(entry => {
      const key = entry.name.toLowerCase();
      if (names.has(key)) throw new Error(`${siteName}: duplicate article filename: ${entry.name}`);
      names.add(key);
      return { name: entry.name, source: path.join(directory, entry.name) };
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'en'));
}

function prepareSite(siteName) {
  const site = sites[siteName];
  const contentRoot = path.join(root, site.content);
  const workRoot = path.join(root, '.build', siteName);
  const postsRoot = path.join(workRoot, 'source', '_posts');
  const faviconRoot = path.join(root, 'sites', siteName, 'favicon');
  const posts = getPostSources(siteName);

  fs.rmSync(workRoot, { recursive: true, force: true });
  fs.mkdirSync(postsRoot, { recursive: true });

  for (const post of posts) {
    fs.copyFileSync(post.source, path.join(postsRoot, post.name));
  }

  const pagesRoot = path.join(contentRoot, '_pages');
  if (fs.existsSync(pagesRoot)) copyDirectory(pagesRoot, path.join(workRoot, 'source'));

  copyDirectory(faviconRoot, path.join(workRoot, 'source', 'favicon'));
  console.log(`${siteName}: staged ${posts.length} Markdown files`);
}

if (require.main === module) {
  try {
    for (const siteName of selectSites(process.argv.slice(2))) prepareSite(siteName);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { prepareSite, getPostSources };
