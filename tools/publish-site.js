'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const yaml = require('js-yaml');
const { root, sites } = require('./sites');

function git(directory, args, allowedStatuses = [0]) {
  const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (!allowedStatuses.includes(result.status)) {
    throw new Error(`git ${args[0]} failed in ${directory}: ${result.stderr || result.stdout}`);
  }
  return result;
}

function publishDirectory({ source, directory, repository, branch }) {
  if (!repository || !branch) throw new Error('Deployment requires a repository and branch.');
  const entries = fs.readdirSync(source);
  if (entries.includes('.git')) throw new Error(`Refusing to publish Git metadata from ${source}`);

  if (!fs.existsSync(path.join(directory, '.git'))) {
    if (fs.existsSync(directory)) throw new Error(`Deployment directory is not a Git clone: ${directory}`);
    fs.mkdirSync(path.dirname(directory), { recursive: true });
    git(path.dirname(directory), ['clone', '--single-branch', '--branch', branch, '--',
      repository, path.basename(directory)]);
  }
  if (git(directory, ['remote', 'get-url', 'origin']).stdout.trim() !== repository) {
    throw new Error(`Deployment origin does not match the configured repository: ${directory}`);
  }
  if (git(directory, ['symbolic-ref', '--short', 'HEAD']).stdout.trim() !== branch) {
    throw new Error(`Deployment branch does not match ${branch}: ${directory}`);
  }
  if (git(directory, ['status', '--porcelain', '--untracked-files=all', '--ignored']).stdout.trim()) {
    throw new Error(`Deployment clone has uncommitted changes; refusing to overwrite: ${directory}`);
  }

  git(directory, ['fetch', 'origin']);
  const ahead = Number(git(directory,
    ['rev-list', '--left-right', '--count', `HEAD...origin/${branch}`]).stdout.trim().split(/\s+/)[0]);
  if (ahead > 0) {
    throw new Error(`Deployment clone has unpublished local commits; reconcile before retrying: ${directory}`);
  }
  git(directory, ['merge', '--ff-only', `origin/${branch}`]);

  // Remove only tracked output files; preserve Git metadata and untracked/ignored files.
  const tracked = git(directory, ['ls-files', '-z']).stdout.split('\0').filter(Boolean);
  for (const filename of tracked) fs.rmSync(path.join(directory, filename), { force: true });
  for (const entry of entries) {
    fs.cpSync(path.join(source, entry), path.join(directory, entry), { recursive: true, force: true });
  }
  git(directory, ['add', '--all']);
  const diff = git(directory, ['diff', '--cached', '--quiet'], [0, 1]);
  if (diff.status === 1) {
    git(directory, ['commit', '-m', `Site updated: ${new Date().toISOString()}`, '-m',
      'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>']);
  }
  if (git(directory, ['status', '--porcelain', '--untracked-files=all', '--ignored']).stdout.trim()) {
    throw new Error(`Deployment clone changed during commit; review before publishing: ${directory}`);
  }
  git(directory, ['push', 'origin', `HEAD:refs/heads/${branch}`]);
  return git(directory, ['rev-parse', 'HEAD']).stdout.trim();
}

function publishSite(siteName) {
  const site = sites[siteName];
  const config = yaml.load(fs.readFileSync(path.join(root, site.config), 'utf8'));
  if (!config.deploy || config.deploy.type !== 'git') {
    throw new Error(`${siteName}: expected a single Git deployment configuration`);
  }
  const commit = publishDirectory({
    source: path.join(root, site.output),
    directory: path.join(root, '.build', 'deploy', siteName),
    repository: config.deploy.repo,
    branch: config.deploy.branch
  });
  console.log(`${siteName}: published ${commit} with a normal push`);
}

module.exports = { publishSite, publishDirectory };
