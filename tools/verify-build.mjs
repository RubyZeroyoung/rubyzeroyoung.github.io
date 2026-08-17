import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';

const hexoBin = join(process.cwd(), 'node_modules', 'hexo', 'bin', 'hexo');
const errorPattern = /(?:^|\r?\n)ERROR(?:\s|$)/;

function runHexo(command) {
  const result = spawnSync(process.execPath, [hexoBin, command], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: process.env,
  });

  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  process.stdout.write(output);

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Hexo ${command} exited with code ${result.status}.`);
  }

  if (errorPattern.test(output)) {
    throw new Error(`Hexo ${command} logged an ERROR even though it exited successfully.`);
  }
}

runHexo('clean');
runHexo('generate');

if (!existsSync(join(process.cwd(), 'public', 'index.html'))) {
  throw new Error('Build verification failed: public/index.html is missing.');
}

const publicDir = join(process.cwd(), 'public');

function walkFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const filePath = join(directory, name);
    return statSync(filePath).isDirectory() ? walkFiles(filePath) : [filePath];
  });
}

const assetPattern = /(?:src|href)=["']([^"']+\.(?:avif|css|gif|ico|jpe?g|js|png|webp)(?:[?#][^"']*)?)["']/gi;
const checkedAssets = new Set();
const missingAssets = [];

for (const htmlPath of walkFiles(publicDir).filter((filePath) => filePath.endsWith('.html'))) {
  const html = readFileSync(htmlPath, 'utf8');

  for (const match of html.matchAll(assetPattern)) {
    const reference = match[1];
    if (/^(?:[a-z]+:)?\/\//i.test(reference) || reference.startsWith('data:')) continue;

    const cleanReference = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
    const target = cleanReference.startsWith('/')
      ? join(publicDir, cleanReference.slice(1))
      : join(dirname(htmlPath), cleanReference);
    const key = relative(publicDir, target);

    if (checkedAssets.has(key)) continue;
    checkedAssets.add(key);
    if (!existsSync(target)) missingAssets.push(key);
  }
}

if (missingAssets.length > 0) {
  throw new Error(`Build verification failed. Missing local assets:\n${missingAssets.join('\n')}`);
}

console.log(`Build verification passed: no ERROR was logged and ${checkedAssets.size} local asset references resolve.`);
