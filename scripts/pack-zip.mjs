#!/usr/bin/env node
/**
 * Packages dist/ into q-brief-v<version>.zip using the version from public/manifest.json.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');

const manifest = JSON.parse(readFileSync(resolve(rootDir, 'public', 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'));

if (manifest.version !== pkg.version) {
  console.warn(
    `[pack-zip] Warning: manifest.json (${manifest.version}) differs from package.json (${pkg.version}). Using manifest version.`,
  );
}

const outName = `q-brief-v${manifest.version}.zip`;
const outPath = resolve(rootDir, outName);

rmSync(outPath, { force: true });
execFileSync('zip', ['-r', outPath, '.', '-x', '*.DS_Store', '*.map'], {
  cwd: distDir,
  stdio: 'inherit',
});
console.log(`Created ${outName}`);
