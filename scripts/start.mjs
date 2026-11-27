// npm start: runs the production server on PORT from .env (default 3003), reachable from other computers.
import { existsSync, readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';

const env = {};
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*"?([^"#]*)"?\s*$/.exec(l); if (m) env[m[1]] = m[2].trim(); }
const port = String(process.env.PORT ?? env.PORT ?? '3003');
if (!/^\d{2,5}$/.test(port)) { console.error('PORT in .env must be a number, e.g. PORT="3400"'); process.exit(1); }
console.log(`Starting on http://localhost:${port}  (from other computers: http://<server-ip>:${port})`);
if (process.env.OPEN_BROWSER === '1' && process.platform === 'win32') spawnSync('cmd', ['/c', 'start', '', `http://localhost:${port}`], { stdio: 'ignore' });
const child = spawn('npx', ['next', 'start', '-p', port, '-H', '0.0.0.0'], { stdio: 'inherit', shell: true });
child.on('exit', (c) => process.exit(c ?? 0));
