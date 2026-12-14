'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { publishDirectory } = require('./publish-site');

const trailer = 'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>';

function fixture(t) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-publish-test-'));
  const keys = {
    GIT_AUTHOR_NAME: 'Deployment test',
    GIT_AUTHOR_EMAIL: 'deploy-test@example.invalid',
    GIT_COMMITTER_NAME: 'Deployment test',
    GIT_COMMITTER_EMAIL: 'deploy-test@example.invalid'
  };
  const previous = Object.fromEntries(Object.keys(keys).map(key => [key, process.env[key]]));
  Object.assign(process.env, keys);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(temporary, { recursive: true, force: true });
  });
  const git = (directory, args) => execFileSync('git', args,
    { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const repository = path.join(temporary, 'remote.git');
  const seed = path.join(temporary, 'seed');
  const source = path.join(temporary, 'public');
  const directory = path.join(temporary, 'checkout');
  git(temporary, ['init', '--bare', '--initial-branch=master', repository]);
  git(temporary, ['clone', repository, seed]);
  fs.writeFileSync(path.join(seed, 'index.html'), 'Old output');
  fs.writeFileSync(path.join(seed, 'obsolete.txt'), 'Old asset');
  git(seed, ['add', '--all']);
  git(seed, ['commit', '-m', 'Site updated: fixture', '-m', trailer]);
  git(seed, ['push', 'origin', 'master']);
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'index.html'), 'New output');
  fs.mkdirSync(path.join(source, 'security'));
  fs.writeFileSync(path.join(source, 'security', 'index.html'), 'Security catalog');
  return { git, repository, seed, source, directory, branch: 'master' };
}

test('normal deployment preserves remote history, removes obsolete files and remains idempotent', t => {
  const state = fixture(t);
  const original = state.git(state.seed, ['rev-parse', 'HEAD']);
  const first = publishDirectory(state);
  state.git(state.seed, ['fetch', 'origin']);
  state.git(state.seed, ['merge-base', '--is-ancestor', original, 'origin/master']);
  assert.equal(state.git(state.seed, ['show', 'origin/master:index.html']), 'New output');
  assert.equal(state.git(state.seed, ['show', 'origin/master:security/index.html']), 'Security catalog');
  assert.doesNotMatch(state.git(state.seed, ['ls-tree', '-r', '--name-only', 'origin/master']), /obsolete\.txt/);
  assert.match(state.git(state.seed, ['log', '-1', '--format=%B', 'origin/master']), /Co-authored-by: Copilot/);
  assert.equal(publishDirectory(state), first);

  state.git(state.seed, ['merge', '--ff-only', 'origin/master']);
  fs.writeFileSync(path.join(state.seed, 'index.html'), 'Concurrent remote update');
  state.git(state.seed, ['add', '--all']);
  state.git(state.seed, ['commit', '-m', 'Site updated: remote change', '-m', trailer]);
  state.git(state.seed, ['push', 'origin', 'master']);
  const advanced = state.git(state.seed, ['rev-parse', 'HEAD']);
  publishDirectory(state);
  state.git(state.seed, ['fetch', 'origin']);
  state.git(state.seed, ['merge-base', '--is-ancestor', advanced, 'origin/master']);
});

test('dirty or unpublished deployment work is preserved and blocks publishing', t => {
  const state = fixture(t);
  const published = publishDirectory(state);
  fs.writeFileSync(path.join(state.directory, 'index.html'), 'Do not overwrite');
  assert.throws(() => publishDirectory(state), /uncommitted changes/);
  assert.equal(fs.readFileSync(path.join(state.directory, 'index.html'), 'utf8'), 'Do not overwrite');
  fs.writeFileSync(path.join(state.directory, 'index.html'), 'New output');
  fs.writeFileSync(path.join(state.directory, 'local.txt'), 'Unpublished work');
  state.git(state.directory, ['add', '--all']);
  state.git(state.directory, ['commit', '-m', 'Site updated: local work', '-m', trailer]);
  const local = state.git(state.directory, ['rev-parse', 'HEAD']);
  assert.throws(() => publishDirectory(state), /unpublished local commits/);
  assert.equal(state.git(state.directory, ['rev-parse', 'HEAD']), local);
  state.git(state.seed, ['fetch', 'origin']);
  assert.equal(state.git(state.seed, ['rev-parse', 'origin/master']), published);
});

test('ignored local files cannot be overwritten or accidentally included in deployment', t => {
  const state = fixture(t);
  const published = publishDirectory(state);
  fs.appendFileSync(path.join(state.directory, '.git', 'info', 'exclude'), '\nprivate.txt\n');
  fs.writeFileSync(path.join(state.directory, 'private.txt'), 'Local-only data');
  assert.throws(() => publishDirectory(state), /uncommitted changes/);
  assert.equal(fs.readFileSync(path.join(state.directory, 'private.txt'), 'utf8'), 'Local-only data');
  state.git(state.seed, ['fetch', 'origin']);
  assert.equal(state.git(state.seed, ['rev-parse', 'origin/master']), published);
});
