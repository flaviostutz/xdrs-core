'use strict';

const fs = require('fs');
const path = require('path');

const { readScopes, splitGlobList } = require('./scopes');
const { createWorkspace, writeScope } = require('./testHelpers');

const created = [];
function workspace(names) {
  const dir = createWorkspace('xdrs-scopes');
  created.push(dir);
  for (const name of names) writeScope(dir, name);
  return dir;
}

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

describe('splitGlobList', () => {
  it('splits on commas outside braces and trims (happy flow)', () => {
    expect(splitGlobList('acme-*, shared')).toEqual(['acme-*', 'shared']);
    expect(splitGlobList('{a,b}-core,other')).toEqual(['{a,b}-core', 'other']);
  });

  it('drops empty elements (edge case)', () => {
    expect(splitGlobList('')).toEqual([]);
    expect(splitGlobList(',a,,')).toEqual(['a']);
  });
});

describe('readScopes read-only detection', () => {
  const root = (dir) => path.join(dir, '.xdrs');

  it('marks scopes matching a glob and leaves the others (happy flow)', () => {
    const dir = workspace(['acme-core', 'acme-ref', 'mine']);

    const scopes = readScopes(root(dir), { readOnlyPatterns: ['acme-*'] });

    expect(scopes.map((scope) => [scope.name, scope.readOnly])).toEqual([['acme-core', true], ['acme-ref', true], ['mine', false]]);
  });

  it('marks lock-tracked scopes unless ignoreFiledist is set (acceptance)', () => {
    const dir = workspace(['vendor', 'mine']);
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/vendor/index.md|some-package|1.0.0\n');

    expect(readScopes(root(dir)).find((scope) => scope.name === 'vendor').readOnly).toBe(true);
    expect(readScopes(root(dir), { ignoreFiledist: true }).find((scope) => scope.name === 'vendor').readOnly).toBe(false);
  });

  it('combines patterns and the lock as a union (acceptance)', () => {
    const dir = workspace(['vendor', 'shared', 'mine']);
    fs.writeFileSync(path.join(dir, '.filedist.lock'), '.xdrs/vendor/index.md|some-package|1.0.0\n');

    const scopes = readScopes(root(dir), { readOnlyPatterns: ['shared'] });

    expect(scopes.filter((scope) => scope.readOnly).map((scope) => scope.name)).toEqual(['shared', 'vendor']);
  });

  it('never marks _local, even for a catch-all glob (adversarial/invalid)', () => {
    const dir = workspace(['_local', 'a']);

    const scopes = readScopes(root(dir), { readOnlyPatterns: ['*'] });

    expect(scopes.map((scope) => scope.name)).toEqual(['a']);
    expect(scopes[0].readOnly).toBe(true);
  });

  it('treats brace globs as one pattern (edge case)', () => {
    const dir = workspace(['a-core', 'b-core', 'c-core']);

    const scopes = readScopes(root(dir), { readOnlyPatterns: ['{a,b}-core'] });

    expect(scopes.filter((scope) => scope.readOnly).map((scope) => scope.name)).toEqual(['a-core', 'b-core']);
  });
});
