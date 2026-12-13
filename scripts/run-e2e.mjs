import { spawnSync } from 'node:child_process';

const rawArgs = process.argv.slice(2);
const skipBuild = rawArgs.includes('--no-build');
const playwrightArgs = rawArgs.filter((arg) => arg !== '--no-build');

function runCommand(command, args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`[run-e2e] Failed to run "${command}":`, result.error);
    return 1;
  }
  return result.status ?? 1;
}

if (!skipBuild) {
  const buildCode = runCommand('npm', ['run', 'build']);
  if (buildCode !== 0) {
    process.exit(buildCode);
  }
}

const testCode = runCommand('npx', ['playwright', 'test', ...playwrightArgs]);
process.exit(testCode);
