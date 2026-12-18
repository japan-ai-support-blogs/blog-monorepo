'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const vm = require('vm');
const Hexo = require('hexo');
const yaml = require('js-yaml');
const { root } = require('./sites');
const { prepareSite, getPostSources } = require('./prepare-site');
const { metadata, generateSecurityFeed } = require('./gen-security-feed');
const rules = require('../themes/material-flow/security/rules');

const DAY = 86400000;
const date = '2026-12-16T00:00:00.000Z';
const start = Date.parse(date);
const item = (id, kind, extra = {}) => ({ id, kind, date, ...extra });

test('banner respects publication time, priority and exact day boundaries', () => {
  const weekly = item('weekly-1', 'weekly');
  const emergency = item('emergency-1', 'emergency');
  const guide = item('guide-1', 'guide');
  assert.equal(rules.select([weekly, emergency, guide], start - 1).main, undefined);
  assert.equal(rules.select([weekly, emergency, guide], start).main, emergency);
  assert.equal(rules.select([weekly, emergency, guide], start + 14 * DAY).main, emergency);
  assert.equal(rules.select([weekly, emergency, guide], start + 14 * DAY + 1).main, weekly);
  assert.equal(rules.select([weekly, guide], start + 14 * DAY).guide, guide);
  assert.equal(rules.select([weekly, guide], start + 14 * DAY + 1).guide, undefined);
  assert.equal(rules.select([weekly], start + 30 * DAY).main, weekly);
  assert.equal(rules.select([weekly], start + 30 * DAY + 1).main, undefined);
  assert.equal(rules.select([guide], start).main, undefined);
  assert.equal(rules.select([weekly, item('weekly-2', 'weekly', { date: '2026-12-17T00:00:00Z' })], start).main, weekly);
});

test('expiry is strict, configurable and never applies to guides', () => {
  assert.equal(rules.expired(item('w', 'weekly'), start + 90 * DAY), false);
  assert.equal(rules.expired(item('w', 'weekly'), start + 90 * DAY + 1), true);
  assert.equal(rules.expired(item('e', 'emergency', { expires: 2 }), start + 3 * DAY), true);
  assert.equal(rules.expired(item('g', 'guide', { expires: 1 }), start + 999 * DAY), false);
  assert.equal(rules.select([item('e', 'emergency', { expires: 1 })], start + 2 * DAY).main, undefined);
  assert.throws(() => metadata({ title: 'Invalid', kind: 'weekly', date, issue: 1, expires: 0 }), /expires/);
});

test('feed retains JST publication times and absolute hub URLs', () => {
  const feed = generateSecurityFeed();
  const weekly = feed.items.find(post => post.id === 'ai-security-weekly-001');
  assert.equal(weekly.date, date);
  assert.equal(weekly.expires, 90);
  assert.equal(weekly.url, 'https://jpaiblog.github.io/blog/2026/12/16/ai-security-weekly-001/');
  const guide = feed.items.find(post => post.id === 'azure-ai-keyless-auth-guide');
  assert.equal(guide.reviewed, '2026-12-13');
  assert.equal(guide.expires, null);
  const english = feed.items.find(post => post.id === 'azure-ai-keyless-auth-guide-en');
  assert.equal(english.translationKey, guide.translationKey);
  assert.equal(english.lang, 'en');
  assert.equal(english.url, 'https://jpaiblog.github.io/blog/en/2026/12/16/azure-ai-keyless-auth-guide/');
  assert.equal(english.date, guide.date);
  assert.equal(english.expires, guide.expires);
  const utcFeed = JSON.parse(execFileSync(process.execPath, ['-e',
    "console.log(JSON.stringify(require('./tools/gen-security-feed').generateSecurityFeed()))"
  ], { cwd: root, env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8' }));
  assert.equal(utcFeed.items.find(post => post.id === weekly.id).date, weekly.date);
});

test('bilingual banner honors explicit page language, stored preference, schedule and shared dismissal', () => {
  const feed = generateSecurityFeed();
  function render(pageLanguage, preference, now = start, dismissed = false) {
    const nodes = {};
    const storage = new Map(preference ? [['ai-security-language', preference]] : []);
    if (dismissed) storage.set('ai-security-dismissed:ai-security-weekly-001', '1');
    function element() {
      return {
        hidden: true, textContent: '', attributes: {}, listeners: {}, children: [],
        setAttribute(name, value) { this.attributes[name] = value; },
        getAttribute(name) { return this.attributes[name]; },
        addEventListener(name, callback) { this.listeners[name] = callback; },
        appendChild(node) { this.children.push(node); }
      };
    }
    const banner = element();
    var bannerBottom = 240;
    banner.getBoundingClientRect = () => ({ bottom: bannerBottom });
    const toc = element();
    toc.style = { setProperty: (name, value) => { toc.attributes[name] = value; } };
    const windowListeners = {};
    let resized;
    banner.classList = { toggle() {} };
    banner.querySelector = selector => nodes[selector] || (nodes[selector] = element());
    const languageLink = element();
    languageLink.setAttribute('data-security-language', 'en');
    const toggle = banner.querySelector('[data-security-toggle]');
    const document = {
      documentElement: { lang: pageLanguage },
      querySelector: () => toc,
      getElementById: id => id === 'security-banner' ? banner : { textContent: JSON.stringify(feed) },
      querySelectorAll: () => [languageLink, toggle],
      createElement: element
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'themes', 'material-flow', 'security', 'banner.js'), 'utf8'), {
      document, SecurityRules: rules, Date: { now: () => now },
      localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
      console,
      window: { addEventListener: (name, callback) => { windowListeners[name] = callback; } },
      requestAnimationFrame: callback => callback(),
      ResizeObserver: function(callback) { resized = callback; this.observe = () => {}; }
    });
    return { banner, nodes, storage, languageLink, toc, windowListeners,
      setBannerBottom: value => { bannerBottom = value; }, resized };
  }
  const english = render('en', 'ja');
  assert.equal(english.banner.hidden, false);
  assert.equal(english.banner.lang, 'en');
  assert.equal(english.toc.attributes['--security-toc-top'], '260px');
  english.setBannerBottom(140);
  english.windowListeners.scroll();
  assert.equal(english.toc.attributes['--security-toc-top'], '160px');
  english.setBannerBottom(-100);
  english.windowListeners.scroll();
  assert.equal(english.toc.attributes['--security-toc-top'], '0px');
  english.setBannerBottom(400);
  english.windowListeners.resize();
  assert.equal(english.toc.attributes['--security-toc-top'], '420px');
  english.setBannerBottom(450);
  english.resized();
  assert.equal(english.toc.attributes['--security-toc-top'], '470px');
  assert.equal(english.nodes['[data-security-index]'].href, feed.indexUrls.en);
  assert.match(english.nodes['[data-security-read]'].href, /\/en\/2026\/12\/16\//);
  assert.equal(english.nodes['[data-security-read]'].textContent, 'Read latest issue →');
  assert.match(english.nodes['[data-security-guide]'].children[0].href, /\/en\//);
  assert.equal(render('', 'en').banner.lang, 'en');
  assert.equal(render('ja', 'en').banner.lang, 'ja');
  const scheduled = render('en', null, start - 1);
  assert.equal(scheduled.banner.hidden, true);
  scheduled.languageLink.listeners.click();
  assert.equal(scheduled.storage.get('ai-security-language'), 'en');
  english.nodes['[data-security-close]'].listeners.click();
  assert.equal(english.banner.hidden, true);
  assert.equal(english.toc.attributes['--security-toc-top'], '0px');
  assert.equal(english.storage.get('ai-security-dismissed:ai-security-weekly-001'), '1');
  assert.equal(render('ja', null, start, true).banner.hidden, true);
  assert.equal(render('en', null, start + 31 * DAY).banner.hidden, true);
});

test('shared security manuscripts are staged only into the hub with unchanged filenames', () => {
  const shared = getPostSources('jpaiblog')
    .filter(post => path.dirname(post.source) === path.join(root, 'content', 'security'));
  assert.ok(shared.length > 0);
  for (const site of ['jpaiblog', 'jpiotblog', 'jpmlblog', 'jpwdkblog']) {
    prepareSite(site);
    for (const post of shared) {
      const staged = path.join(root, '.build', site, 'source', '_posts', post.name);
      assert.equal(fs.existsSync(staged), site === 'jpaiblog');
      if (site === 'jpaiblog') {
        assert.equal(fs.readFileSync(staged, 'utf8'), fs.readFileSync(post.source, 'utf8'));
        assert.equal(fs.existsSync(path.join(root, 'content', 'jpaiblog.github.io', post.name)), false);
      }
    }
  }
});

test('mirror validation and copying use the same merged shared manuscripts', () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'security-mirror-test-'));
  try {
    const source = path.join(temporary, 'content', 'hub');
    const shared = path.join(temporary, 'content', 'security');
    const target = path.join(temporary, 'mirrors', 'hub');
    for (const directory of [source, shared, path.join(target, '.git')]) {
      fs.mkdirSync(directory, { recursive: true });
    }
    fs.writeFileSync(path.join(source, 'regular.md'), 'Regular article');
    fs.writeFileSync(path.join(shared, 'security.md'), 'Shared security article');
    fs.cpSync(source, target, { recursive: true });
    fs.copyFileSync(path.join(shared, 'security.md'), path.join(target, 'security.md'));
    const errors = [];
    let savedHash;
    const commandProcess = {
      argv: [process.execPath, 'sync-mirrors.js', '--target-root', path.dirname(target), 'jpaiblog']
    };
    const modules = {
      fs, path, crypto: require('crypto'),
      './sites': {
        root: temporary,
        sites: { jpaiblog: { content: 'content/hub', sourceRepository: 'hub' } },
        selectSites: () => ['jpaiblog']
      },
      './prepare-site': {
        getPostSources: () => [{ name: 'security.md', source: path.join(shared, 'security.md') }]
      },
      child_process: {
        spawnSync: (command, args) => {
          assert.equal(command, 'git');
          if (args[2] === 'rev-parse') {
            return { status: 0, stdout: args.includes('--abbrev-ref') ? 'origin/main' : 'same-commit' };
          }
          if (args[2] === 'config' && args[3] === '--get') return { status: 1, stdout: '' };
          if (args[2] === 'config') savedHash = args[4];
          return { status: 0, stdout: '' };
        }
      }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'sync-mirrors.js'), 'utf8'), {
      require: name => {
        assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`);
        return modules[name];
      },
      process: commandProcess,
      console: { log() {}, error: message => errors.push(message) }
    });
    assert.deepEqual(errors, []);
    assert.equal(commandProcess.exitCode, undefined);
    assert.match(savedHash, /^[a-f0-9]{64}$/);
    assert.equal(fs.readFileSync(path.join(target, 'security.md'), 'utf8'), 'Shared security article');
    assert.equal(fs.readFileSync(path.join(target, 'regular.md'), 'utf8'), 'Regular article');
    assert.equal(fs.existsSync(path.join(target, '.git')), true);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

function runCommand(filename, { feedError = false, verificationStatus = 0 } = {}) {
  const events = [];
  const errors = [];
  const commandProcess = {
    argv: [process.execPath, filename, 'jpaiblog'],
    execPath: process.execPath
  };
  const modules = {
    path,
    child_process: {
      spawnSync: (executable, args) => {
        assert.equal(path.basename(args[0]), 'verify-urls.js');
        assert.equal(args[1], 'jpaiblog');
        events.push('verify');
        return { status: verificationStatus };
      }
    },
    './sites': { root, selectSites: args => args },
    './prepare-site': { prepareSite: site => events.push(`${site}:stage`) },
    './hexo': { runHexo: (site, command) => events.push(`${site}:${command}`) },
    './publish-site': { publishSite: site => events.push(`${site}:publish`) },
    './gen-security-feed': {
      generateSecurityFeed: () => {
        events.push('feed');
        if (feedError) throw new Error('Invalid security metadata');
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), {
    require: name => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`);
      return modules[name];
    },
    process: commandProcess,
    console: { log() {}, error: message => errors.push(message) }
  });
  return { events, errors, exitCode: commandProcess.exitCode };
}

test('deploy refreshes feed without a prior build and blocks publishing on validation errors', () => {
  const success = runCommand('deploy.js');
  assert.deepEqual(success.events, ['feed', 'jpaiblog:stage', 'jpaiblog:clean',
    'jpaiblog:generate', 'verify', 'jpaiblog:publish']);
  assert.deepEqual(success.errors, []);
  const invalidFeed = runCommand('deploy.js', { feedError: true });
  assert.deepEqual(invalidFeed.events, ['feed']);
  assert.equal(invalidFeed.exitCode, 1);
  assert.match(invalidFeed.errors[0], /Invalid security metadata/);
  const invalidUrls = runCommand('deploy.js', { verificationStatus: 1 });
  assert.equal(invalidUrls.events.includes('jpaiblog:publish'), false);
  assert.equal(invalidUrls.exitCode, 1);
});

test('preview refreshes feed and clears the previous site database before serving', () => {
  const preview = runCommand('serve.js');
  assert.deepEqual(preview.events, ['feed', 'jpaiblog:stage', 'jpaiblog:clean', 'jpaiblog:server']);
  assert.deepEqual(preview.errors, []);
});

test('security skips only homepage pagination while expiry still removes all discovery', async () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-security-test-'));
  const posts = path.join(temporary, 'source', '_posts');
  fs.mkdirSync(posts, { recursive: true });
  const fixtures = {
    'expired-fixture': 'series: ai-security\ntranslation_key: expired-fixture\nkind: weekly\nissue: 99\nexpires: 1\ntags: [ExpiredOnly, Security]\ncategories: [ExpiredCategory, Common]',
    'active-fixture': 'series: ai-security\ntranslation_key: active-fixture\nkind: weekly\nissue: 100\nexpires: 99999\nsummary: "Security & <updates>"\ntags: [Security]\ncategories: [Common]',
    'active-fixture-en': 'series: ai-security\nlang: en\ntranslation_key: active-fixture\npermalink: en/2020/01/01/active-fixture/\nkind: weekly\nissue: 100\nexpires: 99999',
    'expired-fixture-en': 'series: ai-security\nlang: en\ntranslation_key: expired-fixture\npermalink: en/2020/01/01/expired-fixture/\nkind: weekly\nissue: 99\nexpires: 1',
    'guide-fixture': 'series: ai-security\nkind: guide\nreviewed: 2020-01-01\ntags: [Security]',
    'regular-one': 'tags: [Regular]',
    'regular-two': 'tags: [Regular]\ntoc: false'
  };
  for (const [name, fields] of Object.entries(fixtures)) {
    const day = name === 'regular-one' ? '03' : name === 'regular-two' ? '02' : '01';
    const headings = ['regular-one', 'regular-two', 'guide-fixture'].includes(name)
      ? '\n\n## 1. Numbered heading\n\n### Child heading\n\n### 1.2 Existing child\n\n## Unnumbered heading\n\n### 401 Unauthorized\n\n### A **formatted** heading\n\nDetails.' : '';
    fs.writeFileSync(path.join(posts, `${name}.md`),
      `---\ntitle: ${name}\ndate: 2020-01-${day} 09:00:00\n${fields}\n---\nFixture content.${headings}`);
  }
  const catalog = path.join(temporary, 'source', 'security');
  fs.mkdirSync(catalog);
  fs.copyFileSync(path.join(root, 'content', 'jpaiblog.github.io', '_pages', 'security', 'index.md'),
    path.join(catalog, 'index.md'));
  const englishCatalog = path.join(temporary, 'source', 'en', 'security');
  fs.mkdirSync(englishCatalog, { recursive: true });
  fs.copyFileSync(path.join(root, 'content', 'jpaiblog.github.io', '_pages', 'en', 'security', 'index.md'),
    path.join(englishCatalog, 'index.md'));
  const config = yaml.load(fs.readFileSync(path.join(root, 'sites', 'jpaiblog', '_config.yml'), 'utf8'));
  config.index_generator.per_page = 1;
  config.security_banner = false;
  Object.assign(config, {
    source_dir: path.join(temporary, 'source'),
    public_dir: path.join(temporary, 'public')
  });
  const configPath = path.join(temporary, 'config.yml');
  fs.writeFileSync(configPath, yaml.dump(config));
  const hexo = new Hexo(root, { config: configPath, output: temporary, silent: true });
  try {
    await hexo.init();
    await hexo.call('generate');
    const read = route => fs.readFileSync(path.join(temporary, 'public', route), 'utf8');
    const home = read('index.html');
    assert.doesNotMatch(home, /id="security-banner"/);
    assert.match(home, /href="\/blog\/atom\.xml" class="social rss"/);
    assert.match(home, /href="https:\/\/github\.com\/damochiz" class="social github"/);
    for (const navigation of [
      home.match(/<header\b[\s\S]*?<\/header>/)[0],
      home.match(/<aside class="menu-phone">[\s\S]*?<\/aside>/)[0]
    ]) {
      assert.match(navigation,
        /<a[^>]*href=['"]https:\/\/jpaiblog\.github\.io\/blog\/security\/['"][^>]*>\s*Security Updates\s*<\/a>/);
      assert.match(navigation,
        /<a[^>]*href=['"]\/blog\/atom\.xml['"][^>]*>\s*RSS\s*<\/a>/);
    }
    const expired = read('2020/01/01/expired-fixture/index.html');
    assert.match(expired, /name="robots" content="noindex"/);
    assert.match(expired, /この号は掲載期間を過ぎています/);
    assert.match(expired, /Fixture content/);
    const noToc = read('2020/01/02/regular-two/index.html');
    assert.doesNotMatch(noToc, /class="toc-wrapper"/);
    assert.match(noToc, /<span class="heading-number">1\.1<\/span> Child heading<\/h3>/);
    for (const route of ['2020/01/03/regular-one/index.html', '2020/01/01/guide-fixture/index.html']) {
      const article = read(route);
      const toc = article.match(/<section class="toc-wrapper">([\s\S]*?)<\/section>/)[1];
      assert.match(toc, /class="toc-number">1\.<\/span> <span class="toc-text">Numbered heading<\/span>/);
      assert.match(toc, /class="toc-number">1\.1<\/span> <span class="toc-text">Child heading<\/span>/);
      assert.match(toc, /class="toc-number">1\.2<\/span> <span class="toc-text">Existing child<\/span>/);
      assert.match(toc, /class="toc-number">2\.<\/span> <span class="toc-text">Unnumbered heading<\/span>/);
      assert.match(toc, /class="toc-number">2\.1<\/span> <span class="toc-text">401 Unauthorized<\/span>/);
      assert.match(toc, /class="toc-child"/);
      assert.match(article, /data-numbered-heading>[\s\S]*?<span class="heading-number">1\.<\/span> Numbered heading<\/h2>/);
      assert.match(article, /<span class="heading-number">1\.1<\/span> Child heading<\/h3>/);
      assert.match(article, /<span class="heading-number">1\.2<\/span> Existing child<\/h3>/);
      assert.match(article, /<span class="heading-number">2\.1<\/span> 401 Unauthorized<\/h3>/);
      assert.match(article, /<span class="heading-number">2\.2<\/span> A <strong>formatted<\/strong> heading<\/h3>/);
      const heading = article.match(/<h2 id="([^"]+)"[^>]*>[\s\S]*?<span class="heading-number">1\.<\/span> Numbered heading<\/h2>/);
      assert.ok(heading, 'The numbered body heading must be retained');
      assert.ok(toc.includes(`href="#${heading[1]}"`), 'The TOC must still link to the body heading');
    }
    for (const [route, regular] of [['index.html', 'regular-one'], ['page/2/index.html', 'regular-two']]) {
      assert.match(read(route), new RegExp(regular), route);
      assert.doesNotMatch(read(route), /(?:active|guide|expired)-fixture/, route);
    }
    assert.equal(fs.existsSync(path.join(temporary, 'public', 'page', '3', 'index.html')), false);
    for (const route of ['archives/index.html', 'tags/Security/index.html',
      'categories/Common/index.html', 'atom.xml', 'post-sitemap.xml', 'search.xml', 'content.json']) {
      assert.doesNotMatch(read(route), /expired-fixture/, route);
      assert.match(read(route), /active-fixture/, route);
    }
    assert.match(read('security/index.html'), /active-fixture/);
    assert.match(read('security/index.html'), /guide-fixture/);
    assert.doesNotMatch(read('security/index.html'), /expired-fixture/);
    assert.doesNotMatch(read('security/index.html').match(/<article[\s\S]*?<\/article>/)[0], /active-fixture-en/);
    const englishIndex = read('en/security/index.html');
    assert.match(englishIndex, /<html lang="en">/);
    assert.match(englishIndex, /Latest issue/);
    assert.match(englishIndex, /active-fixture-en/);
    for (const [route, lang, expected] of [
      ['security/atom.xml', 'ja', ['active-fixture', 'guide-fixture']],
      ['en/security/atom.xml', 'en', ['active-fixture-en']]
    ]) {
      const atom = read(route);
      assert.match(atom, new RegExp(`xml:lang="${lang}"`));
      assert.ok(atom.includes(`<id>https://jpaiblog.github.io/blog/${route}</id>`));
      const ids = [...atom.matchAll(/<entry>[\s\S]*?<id>([^<]+)<\/id>/g)].map(match => match[1]);
      assert.deepEqual(ids.sort(), expected.map(name => name.endsWith('-en')
        ? 'https://jpaiblog.github.io/blog/en/2020/01/01/active-fixture/'
        : `https://jpaiblog.github.io/blog/2020/01/01/${name}/`).sort());
      assert.doesNotMatch(atom, /expired-fixture|regular-one|regular-two/);
      const index = read(route.replace('atom.xml', 'index.html'));
      assert.ok(index.includes(`href="https://jpaiblog.github.io/blog/${route}"`));
      assert.match(index, /rel="alternate"[^>]*type="application\/atom\+xml"/);
      assert.match(index, /(?:セキュリティ情報を RSS で購読|Subscribe to security updates via RSS)/);
    }
    assert.match(read('security/atom.xml'), /Security &amp; &lt;updates&gt;/);
    const emptyFeeds = await hexo.extend.generator.get('security-atom').call(hexo, {
      posts: hexo.locals.get('posts').filter(() => false)
    });
    assert.equal(emptyFeeds.length, 2);
    for (const atom of emptyFeeds) {
      assert.match(atom.data, /<updated>\d{4}-\d{2}-\d{2}T[^<]+<\/updated>/);
      assert.doesNotMatch(atom.data, /<entry>/);
    }
    const active = hexo.locals.get('posts').toArray().find(post => post.title === 'active-fixture');
    const feedPosts = Array.from({ length: 21 }, (_, index) => ({
      series: active.series, kind: active.kind, issue: active.issue, expires: active.expires,
      date: active.date, updated: active.updated, title: `Issue ${index}`,
      permalink: `https://jpaiblog.github.io/blog/issue-${index}/`
    }));
    feedPosts.push({ ...feedPosts[0], draft: true }, {
      ...feedPosts[0], date: new Date('2999-01-01T00:00:00Z'),
      permalink: 'https://jpaiblog.github.io/blog/scheduled/'
    });
    const generate = () => hexo.extend.generator.get('security-atom').call(hexo, {
      posts: { sort: () => ({ toArray: () => feedPosts }) }
    });
    hexo.config.future = false;
    const publishedFeeds = await generate();
    assert.equal([...publishedFeeds[0].data.matchAll(/<entry>/g)].length, 21);
    assert.doesNotMatch(publishedFeeds[0].data, /\/scheduled\//);
    hexo.config.future = true;
    const scheduledFeeds = await generate();
    assert.equal([...scheduledFeeds[0].data.matchAll(/<entry>/g)].length, 22);
    assert.match(scheduledFeeds[0].data, /\/scheduled\//);
    assert.doesNotMatch(englishIndex.match(/<article[\s\S]*?<\/article>/)[0], /href="\/blog\/2020\/01\/01\/active-fixture\//);
    const englishArticle = read('en/2020/01/01/active-fixture/index.html');
    assert.match(englishArticle, /Published: /);
    assert.match(englishArticle, /hreflang="ja" href="https:\/\/jpaiblog.github.io\/blog\/2020\/01\/01\/active-fixture\/"/);
    assert.match(englishArticle, /hreflang="en" href="https:\/\/jpaiblog.github.io\/blog\/en\/2020\/01\/01\/active-fixture\/"/);
    assert.match(englishArticle, /data-security-language="en" aria-current="page"/);
    const expiredEnglish = read('en/2020/01/01/expired-fixture/index.html');
    assert.match(expiredEnglish, /name="robots" content="noindex"/);
    assert.match(expiredEnglish, /This issue is no longer current/);
    assert.match(expiredEnglish, /href="https:\/\/jpaiblog.github.io\/blog\/en\/security\/"/);
    assert.match(expiredEnglish, /data-security-language="ja"/);
    const securitySitemap = read('security-sitemap.xml');
    assert.ok(securitySitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.match(securitySitemap, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
    assert.doesNotMatch(securitySitemap, /xml-stylesheet|lastmod|changefreq|priority|expired-fixture|regular-one|regular-two/);
    assert.deepEqual([...securitySitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]).sort(), [
      'https://jpaiblog.github.io/blog/security/',
      'https://jpaiblog.github.io/blog/en/security/',
      'https://jpaiblog.github.io/blog/2020/01/01/active-fixture/',
      'https://jpaiblog.github.io/blog/en/2020/01/01/active-fixture/',
      'https://jpaiblog.github.io/blog/2020/01/01/guide-fixture/'
    ].sort());
    assert.doesNotMatch(read('2020/01/01/active-fixture/index.html'), /rel="(?:prev|next)"[^>]*title="expired-fixture"/);
    assert.doesNotMatch(read('2020/01/01/guide-fixture/index.html'), /name="robots" content="noindex"/);
    assert.equal(fs.existsSync(path.join(temporary, 'public', 'tags', 'ExpiredOnly')), false);
    assert.equal(fs.existsSync(path.join(temporary, 'public', 'categories', 'ExpiredCategory')), false);
  } finally {
    await hexo.exit();
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
