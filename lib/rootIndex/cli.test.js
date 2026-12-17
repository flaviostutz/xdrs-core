'use strict';

const fs = require('fs');

const { parseIndexArgs, runIndexCli } = require('./cli');
const {
  createWorkspace, linkedScopes, readIndex, templateContent, writeIndex, writeScope,
} = require('./testHelpers');

const created = [];
function workspace() {
  const dir = createWorkspace('xdrs-cli');
  created.push(dir);
  writeIndex(dir, templateContent());
  writeScope(dir, '_core', { type: 'core' });
  return dir;
}

function run(args) {
  const out = [];
  const err = [];
  const code = runIndexCli(args, { log: (text) => out.push(text), error: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

describe('parseIndexArgs', () => {
  it('reads flags, booleans and the target (happy flow)', () => {
    expect(parseIndexArgs(['--regenerate', '--cleanup-orphans=false', '-v', 'some/dir'])).toEqual({
      cleanupOrphans: false, regenerate: true, readOnlyPatterns: [], ignoreFiledist: false, verbose: true, help: false, target: 'some/dir',
    });
  });

  it('reads repeated --read-only globs and --ignore-filedist (happy flow) [022.14]', () => {
    const options = parseIndexArgs(['--read-only=acme-*,shared', '--read-only={a,b}', '--ignore-filedist']);

    expect(options.readOnlyPatterns).toEqual(['acme-*,shared', '{a,b}']);
    expect(options.ignoreFiledist).toBe(true);
    expect(parseIndexArgs(['--ignore-filedist=false']).ignoreFiledist).toBe(false);
  });

  it('rejects --read-only without an inline value and invalid --ignore-filedist values (error handling) [022.14]', () => {
    expect(() => parseIndexArgs(['--read-only', 'x'])).toThrow('--read-only requires a value');
    expect(() => parseIndexArgs(['--ignore-filedist=maybe'])).toThrow('Invalid value for --ignore-filedist');
  });

  it('accepts --output in both forms and prefers the positional path (edge case)', () => {
    expect(parseIndexArgs(['--output', 'a']).target).toBe('a');
    expect(parseIndexArgs(['-o', 'b']).target).toBe('b');
    expect(parseIndexArgs(['--output=c']).target).toBe('c');
    expect(parseIndexArgs(['--output', 'a', 'pos']).target).toBe('pos');
  });

  it('ignores filedist flags appended by postExtractCmd, including their values (edge case)', () => {
    expect(parseIndexArgs(['--files', '**/*.md', '--verbose', '--config=x', '--presets', 'p', '--dry-run']).target).toBe('.');
  });

  it('rejects invalid boolean values (error handling)', () => {
    expect(() => parseIndexArgs(['--regenerate=maybe'])).toThrow('Invalid value for --regenerate');
  });
});

describe('runIndexCli', () => {
  it('prints help without touching anything (happy flow)', () => {
    const result = run(['--help']);

    expect(result.code).toBe(0);
    expect(result.out).toContain('Usage: xdrs-core index');
  });

  it('reports added scopes and warnings, exiting 0 (happy flow)', () => {
    const dir = workspace();
    writeScope(dir, 'mydevkit');
    writeScope(dir, 'broken', { description: null });

    const result = run([dir]);

    expect(result.code).toBe(0);
    expect(result.out).toContain('Root index updated');
    expect(result.out).toContain('+ mydevkit');
    expect(result.err).toContain('Warning: Scope "broken"');
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'broken', 'mydevkit']);
  });

  it('reports the scopes tagged read-only and tags them from --read-only globs (acceptance) [022.14]', () => {
    const dir = workspace();
    writeScope(dir, 'acme-core');
    writeScope(dir, 'mine');

    const result = run([dir, '--read-only=acme-*']);

    expect(result.code).toBe(0);
    expect(result.out).toContain('# tagged read-only: acme-core');
    expect(readIndex(dir)).toContain('[View scope acme-core](acme-core/index.md) `read-only`');
    expect(readIndex(dir)).toContain('[View scope mine](mine/index.md)\n');
  });

  it('reports removed scopes (happy flow)', () => {
    const dir = workspace();
    writeScope(dir, 'a');
    run([dir]);
    fs.rmSync(`${dir}/.xdrs/a`, { recursive: true });

    const result = run([dir]);

    expect(result.out).toContain('- a');
  });

  it('is quiet when nothing changes unless verbose (edge case)', () => {
    const dir = workspace();

    expect(run([dir]).out).toBe('');
    expect(run([dir, '--verbose']).out).toContain('up to date');
  });

  it('supports --regenerate and --cleanup-orphans flags (edge case)', () => {
    const dir = workspace();
    writeScope(dir, 'a');

    expect(run([dir, '--regenerate', '--cleanup-orphans=false']).code).toBe(0);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'a']);
  });

  it('fails with exit 1 on a missing root or an invalid flag value (error handling)', () => {
    const missing = run(['/nonexistent/path']);
    const invalid = run(['--regenerate=x']);

    expect(missing.code).toBe(1);
    expect(missing.err).toContain('XDRS root not found');
    expect(invalid.code).toBe(1);
  });

  it('prints to the console by default (edge case)', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    expect(runIndexCli(['--help'])).toBe(0);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
