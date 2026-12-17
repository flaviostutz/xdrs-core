'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { findFiledistLock, loadFiledistPaths, lockTrackedScopes } = require('./lock');

const created = [];
function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xdrs-lock-'));
  created.push(dir);
  fs.mkdirSync(path.join(dir, '.xdrs'), { recursive: true });
  return dir;
}

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

const yamlLock = (outputDir, entries) => [
  'version: 1',
  'packages:',
  '  some-package: 1.0.0',
  'files:',
  `  ${outputDir}:`,
  ...entries.map((entry) => `    - ${entry}|some-package|1.0.0|file|abc123|0`),
  'checksum: abc',
  '',
].join('\n');

describe('lockTrackedScopes', () => {
  it('detects scopes from the YAML lock written by filedist (happy flow)', () => {
    const dir = workspace();
    fs.writeFileSync(path.join(dir, '.filedist.lock'), yamlLock('.', ['.xdrs/myteam/index.md', '.xdrs/myteam/adrs/index.md', '.xdrs/other/index.md']));

    expect([...lockTrackedScopes(path.join(dir, '.xdrs'))].sort()).toEqual(['myteam', 'other']);
  });

  it('honours a custom output dir and quoted entries (edge case)', () => {
    const dir = workspace();
    fs.mkdirSync(path.join(dir, 'output', '.xdrs'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.filedist.lock'), yamlLock('output', ['.xdrs/myteam/index.md']).replace(/ {4}- (.*)\n/, "    - '$1'\n"));

    expect([...lockTrackedScopes(path.join(dir, 'output', '.xdrs'))]).toEqual(['myteam']);
    expect([...lockTrackedScopes(path.join(dir, '.xdrs'))]).toEqual([]);
  });

  it('reads the legacy one-entry-per-line format (edge case)', () => {
    const dir = workspace();
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/vendor/index.md|some-package|1.0.0\n');

    expect([...lockTrackedScopes(path.join(dir, '.xdrs'))]).toEqual(['vendor']);
  });

  it('finds the nearest lock in a parent folder (edge case)', () => {
    const dir = workspace();
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/vendor/index.md|some-package|1.0.0\n');
    const nested = path.join(dir, 'a', 'b');
    fs.mkdirSync(path.join(nested, '.xdrs'), { recursive: true });

    expect(findFiledistLock(nested)).toBe(path.join(dir, '.filedist.lock'));
  });

  it('returns nothing without a lock and ignores entries outside the XDRS root (edge case)', () => {
    const dir = workspace();

    expect(findFiledistLock(dir) === null || path.dirname(findFiledistLock(dir)) !== dir).toBe(true);
    fs.writeFileSync(path.join(dir, '.filedist.lock'), 'docs/readme.md|some-package|1.0.0\n../x/.xdrs/a/index.md|p|1\n');
    expect(loadFiledistPaths(dir).size).toBe(2);
    expect([...lockTrackedScopes(path.join(dir, '.xdrs'))]).toEqual([]);
  });

  it('warns and returns no scopes when the lock cannot be read (adversarial/invalid)', () => {
    const dir = workspace();
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/vendor/index.md|some-package|1.0.0\n');
    const spy = jest.spyOn(fs, 'readFileSync').mockImplementation(() => { throw new Error('EACCES'); });
    const warnings = [];

    const scopes = lockTrackedScopes(path.join(dir, '.xdrs'), warnings);

    spy.mockRestore();
    expect(scopes.size).toBe(0);
    expect(warnings[0]).toContain('Cannot read .filedist.lock');
  });
});
