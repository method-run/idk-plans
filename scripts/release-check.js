// CI's release check: a pull request that changes the version in package.json is a release, so
// the new version must be above every version on npm. Other pull requests pass at once.
// Usage: node scripts/release-check.js <base commit>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [base] = process.argv.slice(2);
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const before = JSON.parse(execFileSync('git', ['show', `${base}:package.json`], { encoding: 'utf8' })).version;
if (version === before) {
  console.log(`The version is still ${version}: not a release.`);
  process.exit(0);
}

// Compare versions such as 1.2.3 and 1.2.3-alpha.1. A pre-release is below its release.
const parse = (v) => {
  const [core, pre] = v.split('-');
  return { nums: core.split('.').map(Number), pre: pre ?? null };
};
const compare = (a, b) => {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre.localeCompare(y.pre, 'en', { numeric: true });
};

let published = [];
try {
  published = JSON.parse(execFileSync('npm', ['view', name, 'versions', '--json'], { encoding: 'utf8' }));
} catch { /* not on npm yet */ }
const newest = [].concat(published).sort(compare).at(-1);
if (newest && compare(version, newest) <= 0) {
  console.error(`The version ${version} must be above ${newest}, the newest version of ${name} on npm.`);
  process.exit(1);
}
console.log(`A release: ${before} → ${version}${newest ? `, above ${newest} on npm` : ''}.`);
