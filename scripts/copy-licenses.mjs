#!/usr/bin/env node
/**
 * Copies THIRD_PARTY_LICENSES.md (if present) and extracts license & NOTICE texts
 * from bundled packages (@atlaskit/tokens Apache-2.0)
 * into dist/THIRD_PARTY_LICENSES.txt for distribution compliance.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
mkdirSync(distDir, { recursive: true });

function readPackageVersion(pkgDir) {
  const pkgJsonPath = resolve(pkgDir, 'package.json');
  if (!existsSync(pkgJsonPath)) {
    return 'unknown';
  }
  try {
    const parsed = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    return parsed.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function findFiles(pkgDir, pattern) {
  if (!existsSync(pkgDir)) {
    return [];
  }
  return readdirSync(pkgDir)
    .filter((f) => pattern.test(f))
    .sort();
}

function buildAtlaskitTokensSection() {
  const pkgName = '@atlaskit/tokens';
  const pkgDir = resolve(rootDir, 'node_modules', pkgName);
  if (!existsSync(pkgDir)) {
    return null;
  }

  const version = readPackageVersion(pkgDir);
  const licenseFiles = findFiles(pkgDir, /^licen[cs]e(\.(txt|md))?$/i);
  const noticeFiles = findFiles(pkgDir, /^notice(\.(txt|md))?$/i);

  const parts = [
    '================================================================================',
    `Package: ${pkgName}@${version} (Apache-2.0 + Atlassian Design System License)`,
    '================================================================================',
  ];

  for (const noticeFile of noticeFiles) {
    const noticeText = readFileSync(resolve(pkgDir, noticeFile), 'utf8').trim();
    if (noticeText) {
      parts.push('', `--- ${pkgName}/${noticeFile} ---`, '', noticeText);
    }
  }

  for (const licenseFile of licenseFiles) {
    const licenseText = readFileSync(resolve(pkgDir, licenseFile), 'utf8').trim();
    if (licenseText) {
      parts.push('', `--- ${pkgName}/${licenseFile} ---`, '', licenseText);
    }
  }

  return parts.join('\n');
}

const sections = [];

const rootThirdParty = resolve(rootDir, 'THIRD_PARTY_LICENSES.md');
if (existsSync(rootThirdParty)) {
  sections.push(readFileSync(rootThirdParty, 'utf8').trim());
} else {
  sections.push(
    'Q Brief Third-Party Licenses\n============================\n\nThis extension bundles third-party open-source packages whose license notices are reproduced below.',
  );
}

const atlaskitSection = buildAtlaskitTokensSection();
if (atlaskitSection) {
  sections.push(atlaskitSection);
}

const outputPath = resolve(distDir, 'THIRD_PARTY_LICENSES.txt');
writeFileSync(outputPath, `${sections.join('\n\n')}\n`, 'utf8');
console.log(`Wrote ${outputPath}`);
