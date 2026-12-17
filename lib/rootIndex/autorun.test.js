'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const { filedistCommand, registerIndexSync } = require('./autorun');
const {
  createWorkspace, linkedScopes, readIndex, templateContent, writeIndex, writeScope,
} = require('./testHelpers');

const AUTORUN_PATH = path.join(__dirname, 'autorun.js');
const created = [];

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

// Runs a tiny bin that behaves like a filedist shim: registers the sync, then exits with `exitCode`.
function runShim(dir, args, exitCode = 0) {
  const script = `
    const { registerIndexSync } = require(${JSON.stringify(AUTORUN_PATH)});
    registerIndexSync(process.argv.slice(1));
    process.exit(${exitCode});
  `;
  return spawnSync(process.execPath, ['-e', script, '--', ...args], { cwd: dir, encoding: 'utf8' });
}

function workspace(index = templateContent()) {
  const dir = createWorkspace('xdrs-autorun');
  created.push(dir);
  writeIndex(dir, index);
  writeScope(dir, '_core', { type: 'core' });
  writeScope(dir, 'mydevkit');
  return dir;
}

describe('filedistCommand', () => {
  it('defaults to install and skips a leading --config pair (happy flow)', () => {
    expect(filedistCommand([])).toBe('install');
    expect(filedistCommand(['--output', 'x'])).toBe('install');
    expect(filedistCommand(['--config', 'c.yml', 'remove'])).toBe('remove');
    expect(filedistCommand(['check'])).toBe('check');
  });
});

describe('registerIndexSync', () => {
  it('strips --index flags from the arguments given to filedist (happy flow)', () => {
    const on = jest.spyOn(process, 'on').mockImplementation(() => process);

    expect(registerIndexSync(['install', '--index=false', '--output', 'o'])).toEqual(['install', '--output', 'o']);
    expect(registerIndexSync(['install', '--index=true'])).toEqual(['install']);
    expect(on).toHaveBeenCalledTimes(1);
    on.mockRestore();
  });

  it('strips --read-only and --ignore-filedist before filedist sees them (happy flow) [022.14]', () => {
    const on = jest.spyOn(process, 'on').mockImplementation(() => process);

    expect(registerIndexSync(['install', '--read-only=acme-*', '--ignore-filedist=true', '--output', 'o'])).toEqual(['install', '--output', 'o']);
    expect(registerIndexSync(['install', '--ignore-filedist'])).toEqual(['install']);
    on.mockRestore();
  });

  it.each([
    [['check']],
    [['list']],
    [['install', '--dry-run']],
    [['install', '--help']],
    [['install', '--index=false']],
  ])('does not register the sync for %j (edge case)', (args) => {
    const on = jest.spyOn(process, 'on').mockImplementation(() => process);

    registerIndexSync(args);

    expect(on).not.toHaveBeenCalled();
    on.mockRestore();
  });

  it('adds the new scope when the process exits successfully after install (acceptance)', () => {
    const dir = workspace();

    const result = runShim(dir, ['install']);

    expect(result.status).toBe(0);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'mydevkit']);
  });

  it('forwards --read-only and --ignore-filedist to the sync (acceptance) [022.14]', () => {
    const dir = workspace();
    writeScope(dir, 'acme-core');
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/mydevkit/index.md|some-package|1.0.0\n');

    const result = runShim(dir, ['install', '--read-only=acme-*', '--ignore-filedist=true']);

    expect(result.status).toBe(0);
    expect(readIndex(dir)).toContain('[View scope acme-core](acme-core/index.md) `read-only`');
    expect(readIndex(dir)).not.toContain('[View scope mydevkit](mydevkit/index.md) `read-only`');
  });

  it('tags lock-tracked scopes after install by default (acceptance) [022.14]', () => {
    const dir = workspace();
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/mydevkit/index.md|some-package|1.0.0\n');

    runShim(dir, ['install']);

    expect(readIndex(dir)).toContain('[View scope mydevkit](mydevkit/index.md) `read-only`');
  });

  it('uses the --output folder (acceptance)', () => {
    const dir = workspace();
    const nested = path.join(dir, 'nested');
    fs.mkdirSync(nested);
    fs.renameSync(path.join(dir, '.xdrs'), path.join(nested, '.xdrs'));

    runShim(dir, ['--output', 'nested']);

    expect(linkedScopes(readIndex(nested))).toEqual(['_core', 'mydevkit']);
  });

  it('drops the block of a removed scope after remove (acceptance)', () => {
    const dir = workspace();
    runShim(dir, ['install']);
    fs.rmSync(path.join(dir, '.xdrs', 'mydevkit'), { recursive: true });

    runShim(dir, ['remove']);

    expect(linkedScopes(readIndex(dir))).toEqual(['_core']);
  });

  it('skips the sync with --index=false (acceptance)', () => {
    const dir = workspace();

    const result = runShim(dir, ['install', '--index=false']);

    expect(result.status).toBe(0);
    expect(readIndex(dir)).toBe(templateContent());
  });

  it('does not sync when filedist failed (error handling)', () => {
    const dir = workspace();

    const result = runShim(dir, ['install'], 3);

    expect(result.status).toBe(3);
    expect(readIndex(dir)).toBe(templateContent());
  });

  it('exits non-zero when the sync fails after a good install (error handling)', () => {
    const dir = workspace(`${templateContent()}\n${Array.from({ length: 2700 }, () => 'filler').join(' ')}\n`);

    const result = runShim(dir, ['install']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cannot fit');
  });
});
