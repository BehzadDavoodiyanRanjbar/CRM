// Used by start.bat / start.sh: installs packages and rebuilds the app only when something changed
// (so replacing the program files with a newer version "just works").
//   node scripts/prepare.mjs deps    -> npm install if package-lock.json changed
//   node scripts/prepare.mjs build   -> npm run build if the source changed
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const tryRun = (args) => spawnSync('npm', args, { stdio: 'inherit', shell: true }).status === 0;
const run = (args) => { if (!tryRun(args)) process.exit(1); };
const walk = (p, acc) => { if (!existsSync(p)) return; const st = statSync(p); if (st.isFile()) acc.push(p); else for (const n of readdirSync(p).sort()) walk(join(p, n), acc); };
const hashFiles = (paths) => { const files = []; paths.forEach((p) => walk(p, files)); const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim() : '');

const mode = process.argv[2];
const major = Number(process.versions.node.split('.')[0]);
if (mode === 'deps' && (major < 20 || major > 22)) {
  console.error(`\nThis program is tested with Node.js 22 LTS, but this computer has Node.js ${process.versions.node}.`);
  console.error('Newer Node versions have no ready-made database driver and the install fails (it asks for Python / Visual Studio).');
  console.error('Fix: uninstall Node.js, install "22 LTS" from https://nodejs.org/en/download (or https://nodejs.org/dist/latest-v22.x/), reopen start.bat.');
  process.exit(1);
}
if (mode === 'deps') {
  const stamp = 'node_modules/.lock-hash'; const now = hashFiles(['package.json', 'package-lock.json']);
  if (!existsSync('node_modules') || read(stamp) !== now) {
    console.log('Installing packages (needs internet)...');
    // if the configured mirror misses a package, retry once against the official registry
    // --ignore-scripts: the database driver ships ready-made Windows/Linux/Mac binaries; without this flag npm may try to compile it (needs Python + Visual Studio)
    if (!tryRun(['install', '--ignore-scripts']) && !tryRun(['install', '--ignore-scripts', '--registry=https://registry.npmjs.org/'])) process.exit(1);
    const probe = spawnSync(process.execPath, ['-e', "new (require('better-sqlite3'))(':memory:').close()"], { stdio: 'inherit' });
    if (probe.status !== 0) { console.error('\nThe database driver (better-sqlite3) did not load on this computer. Send this message to the developer, with the output of: node -v'); process.exit(1); }
    mkdirSync('node_modules', { recursive: true }); writeFileSync(stamp, now);
  }
} else if (mode === 'build') {
  const stamp = '.next/.src-hash';
  const now = hashFiles(['src', 'public', 'drizzle', 'package.json', 'next.config.mjs', 'postcss.config.mjs', 'tsconfig.json']);
  if (!existsSync('.next/BUILD_ID') || read(stamp) !== now) {
    console.log('Building the app (a few minutes)...');
    rmSync('.next/cache', { recursive: true, force: true }); // a stale build cache can drop new styles
    run(['run', 'build']);
    writeFileSync(stamp, now);
  }
} else { console.error('usage: node scripts/prepare.mjs deps|build'); process.exit(1); }
