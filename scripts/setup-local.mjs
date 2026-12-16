import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const LOCAL_FILES_B64 = 'QUdFTlRTLm1kCkNMQVVERS5tZAouY2xhdWRlLwo=';

const names = Buffer.from(LOCAL_FILES_B64, 'base64')
  .toString('utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);

const excludePath = path.resolve(
  execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' }).trim(),
);
mkdirSync(path.dirname(excludePath), { recursive: true });

const current = existsSync(excludePath) ? readFileSync(excludePath, 'utf8') : '';
const present = new Set(current.split('\n').map((line) => line.trim()));
const missing = names.filter((name) => !present.has(name));

if (missing.length > 0) {
  const prefix = current.length > 0 && !current.endsWith('\n') ? '\n' : '';
  appendFileSync(excludePath, `${prefix}${missing.join('\n')}\n`);
}
console.log(`setup:local: ${missing.length} entries added to ${excludePath}`);
