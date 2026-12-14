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
  const utcFeed = JSON.parse(execFileSync(process.execPath, ['-e',
    "console.log(JSON.stringify(require('./tools/gen-security-feed').generateSecurityFeed()))"
  ], { cwd: root, env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8' }));
  assert.equal(utcFeed.items.find(post => post.id === weekly.id).date, weekly.date);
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
    'expired-fixture': 'series: ai-security\nkind: weekly\nissue: 99\nexpires: 1\ntags: [ExpiredOnly, Security]\ncategories: [ExpiredCategory, Common]',
    'active-fixture': 'series: ai-security\nkind: weekly\nissue: 100\nexpires: 99999\ntags: [Security]\ncategories: [Common]',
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
    for (const navigation of [
      home.match(/<header\b[\s\S]*?<\/header>/)[0],
      home.match(/<aside class="menu-phone">[\s\S]*?<\/aside>/)[0]
    ]) {
      assert.match(navigation,
        /<a[^>]*href=['"]https:\/\/jpaiblog\.github\.io\/blog\/security\/['"][^>]*>\s*セキュリティ情報\s*<\/a>/);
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
    assert.doesNotMatch(read('2020/01/01/active-fixture/index.html'), /rel="(?:prev|next)"[^>]*title="expired-fixture"/);
    assert.doesNotMatch(read('2020/01/01/guide-fixture/index.html'), /name="robots" content="noindex"/);
    assert.equal(fs.existsSync(path.join(temporary, 'public', 'tags', 'ExpiredOnly')), false);
    assert.equal(fs.existsSync(path.join(temporary, 'public', 'categories', 'ExpiredCategory')), false);
  } finally {
    await hexo.exit();
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});
