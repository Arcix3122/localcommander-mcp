import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this script with npm run verify:pack.');
const [pack] = JSON.parse(execFileSync(process.execPath, [npm, 'pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
const allowed = new Set([
  'LICENSE', 'README.md', 'README.pl.md', 'package.json',
  'bin/localcommander.js', 'lib/constants.js', 'lib/config.js',
  'lib/doctor.js', 'lib/native-setup.js', 'lib/process.js', 'lib/proxy.js'
]);
const actual = new Set(pack.files.map(file => file.path));
assert.deepEqual(actual, allowed, 'The package contents must match the explicit public-client allowlist.');
assert.equal(pack.name, 'localcommander');
console.log(`Package verified: ${pack.filename}; ${pack.files.length} approved files; ${pack.unpackedSize} bytes unpacked.`);
