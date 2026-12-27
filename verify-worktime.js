const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function run(args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

const html = fs.readFileSync('index.html', 'utf8');
for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
  const src = match[1];
  if (/^(?:https?:)?\/\//i.test(src)) continue;
  const file = src.split(/[?#]/)[0].replace(/^\//, '');
  if (!fs.existsSync(file)) throw new Error(`Missing script: ${file}`);
}
const files = fs.readdirSync('.');
run(['build-worktime-repair.js', '--check']);
for (const file of files.filter(name => name.endsWith('.js') && !name.endsWith('.test.js'))) {
  run(['--check', file]);
}
for (const file of files.filter(name => name.endsWith('.test.js')).sort()) {
  console.log(`Running ${file}`);
  run([path.resolve(file)]);
}
