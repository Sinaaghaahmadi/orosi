// Read the release from a Git object, even if another checkout is active.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
function git(...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}
const revision = git('rev-parse', '--verify', '--end-of-options', (process.argv[2] || 'HEAD') + '^{commit}');
const version = dir => JSON.parse(git('show', revision + ':' + dir + 'package.json')).version;
console.log(JSON.stringify({
  revision, release: version(''), api: version('apps/api/'),
  panel: version('apps/panel/'), landing: version('apps/landing/'),
  lockfileBlob: git('rev-parse', revision + ':pnpm-lock.yaml'),
}, null, 2));
