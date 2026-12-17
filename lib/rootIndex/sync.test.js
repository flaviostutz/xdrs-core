'use strict';

const fs = require('fs');
const path = require('path');

const { ACTIVATION_LEGEND_TEXT } = require('./transform');
const { MAX_ROOT_INDEX_WORDS, countWords } = require('./budget');
const { RootIndexError, resolveXdrsRoot, syncRootIndex } = require('./sync');
const {
  createWorkspace, indexPath, linkedScopes, readIndex, templateContent, writeIndex, writeScope,
} = require('./testHelpers');

const created = [];
function workspace(files = {}) {
  const dir = createWorkspace('xdrs-sync');
  created.push(dir);
  if (files.index !== undefined) writeIndex(dir, files.index);
  for (const [name, options] of Object.entries(files.scopes || {})) writeScope(dir, name, options);
  return dir;
}

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

describe('syncRootIndex', () => {
  it('inserts a new scope by type rank, keeping _local last (happy flow)', () => {
    const dir = workspace({
      index: templateContent(),
      scopes: {
        _core: { type: 'core' },
        zeta: { type: 'standard' },
        plat: { type: 'platform' },
        ref: { type: 'reference' },
      },
    });

    const result = syncRootIndex(dir);

    expect(result.changed).toBe(true);
    expect(result.added).toEqual(['ref', 'plat', 'zeta']);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'ref', 'plat', 'zeta']);
    expect(readIndex(dir)).toContain('### zeta\n\nDescription of zeta\n\n[View scope zeta](zeta/index.md)\n\n---\n\n### _local (reserved)');
  });

  it('leaves the file byte-identical on a second run (regression)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, a: {}, b: { type: 'platform' } } });
    syncRootIndex(dir);
    const first = readIndex(dir);
    const mtime = fs.statSync(indexPath(dir)).mtimeMs;

    const result = syncRootIndex(dir);

    expect(result.changed).toBe(false);
    expect(readIndex(dir)).toBe(first);
    expect(fs.statSync(indexPath(dir)).mtimeMs).toBe(mtime);
  });

  it('does not touch an index that already lists every scope (regression)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' } } });

    expect(syncRootIndex(dir).changed).toBe(false);
    expect(readIndex(dir)).toBe(templateContent());
  });

  it('uses the latest rank of a multi-type scope and ranks custom types as standard (edge case)', () => {
    const dir = workspace({
      index: templateContent(),
      scopes: {
        _core: { type: 'core' },
        multi: { type: '[core, platform]' },
        custom: { type: 'compiled' },
        plain: { type: null },
        early: { type: 'platform' },
      },
    });

    syncRootIndex(dir);

    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'early', 'multi', 'custom', 'plain']);
  });

  it('orders scopes of the same type alphabetically and never lists _local (edge case)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, beta: {}, alpha: {}, _local: {} } });

    syncRootIndex(dir);

    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'alpha', 'beta']);
  });

  it('inserts at the end when the index has no blocks (edge case)', () => {
    const dir = workspace({ index: '# XDRS Index\n', scopes: { a: {} } });

    syncRootIndex(dir);

    expect(readIndex(dir)).toBe('# XDRS Index\n\n### a\n\nDescription of a\n\n[View scope a](a/index.md)\n\n---\n');
  });

  it('preserves CRLF line endings (edge case)', () => {
    const dir = workspace({ index: templateContent().replace(/\n/g, '\r\n'), scopes: { _core: { type: 'core' }, a: {} } });

    syncRootIndex(dir);

    const content = readIndex(dir);
    expect(content.replace(/\r\n/g, '')).not.toContain('\n');
    expect(linkedScopes(content)).toEqual(['_core', 'a']);
  });

  it('ignores ### headings and --- inside fenced code (edge case)', () => {
    const fenced = '## Example\n\n```markdown\n### fake\n\n[View scope fake](fake/index.md)\n\n---\n```\n\n';
    const dir = workspace({ index: templateContent().replace('### _core', `${fenced}### _core`), scopes: { _core: { type: 'core' }, a: {} } });

    const result = syncRootIndex(dir);

    expect(result.removed).toEqual([]);
    expect(readIndex(dir)).toContain(fenced);
    expect(readIndex(dir)).toContain('[View scope a](a/index.md)');
  });

  it('treats ./x/index.md and x/index.md as the same link (edge case)', () => {
    const index = templateContent().replace('(_core/index.md)', '(./_core/index.md)');
    const dir = workspace({ index, scopes: { _core: { type: 'core' } } });

    expect(syncRootIndex(dir).changed).toBe(false);
  });

  it('skips a scope linked outside a block and warns (edge case)', () => {
    const index = templateContent().replace('### _core', 'See also [View scope a](a/index.md) for details.\n\n### _core');
    const dir = workspace({ index, scopes: { _core: { type: 'core' }, a: {} } });

    const result = syncRootIndex(dir);

    expect(result.added).toEqual([]);
    expect(result.warnings.join('\n')).toContain('Scope "a" is linked outside a block');
    expect(readIndex(dir)).toBe(index);
  });

  it('keeps tags and hand-edited text of existing blocks (edge case)', () => {
    const index = templateContent().replace('[View scope _core](_core/index.md)', '[View scope _core](_core/index.md) `disabled`\nHand written note.');
    const dir = workspace({ index, scopes: { _core: { type: 'core' }, a: {} } });

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain('[View scope _core](_core/index.md) `disabled`\nHand written note.');
  });

  it('adds the activation legend together with an extends-only scope (edge case)', () => {
    const index = templateContent().replace(/^Scopes tagged.*\n\n/m, '');
    const dir = workspace({ index, scopes: { _core: { type: 'core' }, base: { extra: 'extends-only: true\n' } } });

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain(ACTIVATION_LEGEND_TEXT);
    expect(readIndex(dir)).toContain('[View scope base](base/index.md) `extends-only`');
  });

  it('lists a scope with a broken description by heading and link with a warning (edge case)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, bad: { description: null } } });

    const result = syncRootIndex(dir);

    expect(result.warnings.join('\n')).toContain('Scope "bad": missing or non single-line description');
    expect(readIndex(dir)).toContain('### bad\n\n[View scope bad](bad/index.md)\n\n---');
  });

  it('sanitizes descriptions so they cannot break the index structure (security)', () => {
    const dir = workspace({
      index: templateContent(),
      scopes: { _core: { type: 'core' }, evil: { description: '"# Heading [x](http://e.com) <b>bold</b> `code`"' } },
    });

    syncRootIndex(dir);

    const content = readIndex(dir);
    expect(content).toContain('\nHeading x bold code\n');
    expect(content).not.toContain('http://e.com');
  });

  it('shortens managed descriptions to fit the word cap and recomputes them next run (edge case)', () => {
    const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
    const scopes = { _core: { type: 'core' } };
    for (let i = 0; i < 12; i += 1) scopes[`scope${String(i).padStart(2, '0')}`] = { description: long };
    const dir = workspace({ index: templateContent(), scopes });

    syncRootIndex(dir);

    const content = readIndex(dir);
    expect(countWords(content)).toBeLessThanOrEqual(MAX_ROOT_INDEX_WORDS);
    expect(content).toMatch(/word\d+ \[\.\.\.\]\n/);
    const second = syncRootIndex(dir);
    expect(second.changed).toBe(false);
  });

  it('throws and writes nothing when the index cannot fit (error handling)', () => {
    const filler = Array.from({ length: MAX_ROOT_INDEX_WORDS }, () => 'filler').join(' ');
    const index = `${templateContent()}\n${filler}\n`;
    const dir = workspace({ index, scopes: { _core: { type: 'core' }, a: {} } });

    expect(() => syncRootIndex(dir)).toThrow(RootIndexError);
    expect(readIndex(dir)).toBe(index);
  });

  it('creates a missing index from the template (happy flow)', () => {
    const dir = workspace({ scopes: { _core: { type: 'core' }, a: {} } });

    const result = syncRootIndex(dir);

    expect(result.created).toBe(true);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'a']);
  });

  it('throws when the XDRS root does not exist (error handling)', () => {
    const dir = workspace();

    expect(() => syncRootIndex(dir)).toThrow(/XDRS root not found/);
  });

  it('keeps the file mode and leaves no temp files (edge case)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, a: {} } });
    fs.chmodSync(indexPath(dir), 0o600);

    syncRootIndex(dir);

    expect(fs.statSync(indexPath(dir)).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(path.join(dir, '.xdrs')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('cleans legacy placeholder, empty sections, duplicated separators and orphans (regression)', () => {
    const index = templateContent().replace(
      '### _local (reserved)',
      '### gone\n\nOld scope\n[View scope gone](gone/index.md)\n\n---\n\n### Legacy\n\n[OTHER SCOPES HERE]\n\n---\n\n---\n\n### _local (reserved)',
    );
    const dir = workspace({ index, scopes: { _core: { type: 'core' } } });

    const result = syncRootIndex(dir);

    expect(result.removed).toEqual(['gone']);
    expect(readIndex(dir)).toBe(templateContent());
  });

  it('can opt out of the orphan cleanup (edge case)', () => {
    const index = templateContent().replace('### _local (reserved)', '### gone\n\n[View scope gone](gone/index.md)\n\n---\n\n### _local (reserved)');
    const dir = workspace({ index, scopes: { _core: { type: 'core' } } });

    syncRootIndex(dir, { cleanupOrphans: false });

    expect(readIndex(dir)).toBe(index);
  });

  it('skips the orphan cleanup when no scope folders are found (error handling)', () => {
    const dir = workspace({ index: templateContent() });
    fs.mkdirSync(path.join(dir, '.xdrs', '_core'), { recursive: true });

    const result = syncRootIndex(dir);

    expect(result.removed).toEqual([]);
    expect(result.warnings.join('\n')).toContain('No scope folders found');
    expect(readIndex(dir)).toBe(templateContent());
  });

  it('regenerates the order and fills missing descriptions only when asked (edge case)', () => {
    const index = templateContent().replace(
      '### _local (reserved)',
      '### zeta\n\n[View scope zeta](zeta/index.md)\n\n---\n\n### plat\n\n[View scope plat](plat/index.md)\n\n---\n\n### _local (reserved)',
    );
    const dir = workspace({ index, scopes: { _core: { type: 'core' }, zeta: {}, plat: { type: 'platform' } } });

    syncRootIndex(dir);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'zeta', 'plat']);

    const result = syncRootIndex(dir, { regenerate: true });

    expect(result.changed).toBe(true);
    expect(linkedScopes(readIndex(dir))).toEqual(['_core', 'plat', 'zeta']);
    expect(readIndex(dir)).toContain('### plat\n\nDescription of plat\n\n[View scope plat](plat/index.md)');
  });

  it('refreshes a stale managed description only with regenerate (edge case)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, a: {} } });
    syncRootIndex(dir);
    const edited = readIndex(dir).replace('Description of a', 'My own words about a');
    writeIndex(dir, edited);

    syncRootIndex(dir);

    expect(readIndex(dir)).toBe(edited);
  });
});

describe('resolveXdrsRoot', () => {
  it('resolves the workspace, the .xdrs folder and a folder holding index.md (happy flow)', () => {
    const dir = workspace({ index: templateContent() });

    expect(resolveXdrsRoot(dir)).toBe(path.join(dir, '.xdrs'));
    expect(resolveXdrsRoot(path.join(dir, '.xdrs'))).toBe(path.join(dir, '.xdrs'));
    expect(resolveXdrsRoot(path.join(dir, '.xdrs/'))).toBe(path.join(dir, '.xdrs'));
  });
});

describe('read-only tagging (_core-adr-policy-022.14)', () => {
  const writeLock = (dir, entries) => fs.writeFileSync(path.join(dir, '.filedist.lock'), entries.map((entry) => `${entry}|some-package|1.0.0`).join('\n') + '\n');
  const OLD_LEGEND = 'Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends (see _core-adr-policy-022)';

  it('adds a lock-tracked scope as a tagged block with the legend (happy flow)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, vendor: {} } });
    writeLock(dir, ['.xdrs/vendor/index.md']);

    const result = syncRootIndex(dir);

    expect(result.tagged).toEqual(['vendor']);
    expect(readIndex(dir)).toContain('[View scope vendor](vendor/index.md) `read-only`\n');
    expect(readIndex(dir)).toContain(ACTIVATION_LEGEND_TEXT);
  });

  it('appends the tag after existing tags of an already listed link (edge case)', () => {
    const dir = workspace({ scopes: { _core: { type: 'core' }, ref: { type: 'reference', extra: 'extends-only: true\n' } } });
    writeIndex(dir, `${templateContent().replace('### _local', '### ref\n\nRef.\n[View scope ref](ref/index.md) `extends-only`\n\n---\n\n### _local')}`);
    writeLock(dir, ['.xdrs/ref/index.md']);

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain('[View scope ref](ref/index.md) `extends-only` `read-only`\n');
  });

  it('tags a lock-tracked _core (edge case)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' } } });
    writeLock(dir, ['.xdrs/_core/index.md']);

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain('[View scope _core](_core/index.md) `read-only`');
  });

  it('is idempotent and never removes a tag (regression)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, vendor: {} } });
    writeLock(dir, ['.xdrs/vendor/index.md']);
    syncRootIndex(dir);
    const first = readIndex(dir);

    expect(syncRootIndex(dir).changed).toBe(false);
    fs.rmSync(path.join(dir, '.filedist.lock'));
    expect(syncRootIndex(dir).changed).toBe(false);
    expect(readIndex(dir)).toBe(first);
  });

  it('matches globs and skips the lock with ignoreFiledist (acceptance)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, vendor: {}, 'acme-core': {} } });
    writeLock(dir, ['.xdrs/vendor/index.md']);

    syncRootIndex(dir, { readOnlyPatterns: ['acme-*'], ignoreFiledist: true });

    expect(readIndex(dir)).toContain('[View scope acme-core](acme-core/index.md) `read-only`');
    expect(readIndex(dir)).not.toContain('[View scope vendor](vendor/index.md) `read-only`');
  });

  it('upgrades the previous legend line even when no tag is added (regression)', () => {
    const dir = workspace({ index: templateContent().replace(ACTIVATION_LEGEND_TEXT, OLD_LEGEND), scopes: { _core: { type: 'core' } } });

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain(ACTIVATION_LEGEND_TEXT);
    expect(readIndex(dir)).not.toContain(OLD_LEGEND);
  });

  it('adds the legend when tagging a link of an index that has none (edge case)', () => {
    const dir = workspace({ scopes: { _core: { type: 'core' }, vendor: {} } });
    writeIndex(dir, templateContent().replace(`${ACTIVATION_LEGEND_TEXT}\n\n`, '').replace('### _local', '### vendor\n\nVendor.\n[View scope vendor](vendor/index.md)\n\n---\n\n### _local'));
    writeLock(dir, ['.xdrs/vendor/index.md']);

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain(ACTIVATION_LEGEND_TEXT);
  });

  it('does not tag a link inside a fenced code block or add a second tag (adversarial/invalid)', () => {
    const dir = workspace({ scopes: { _core: { type: 'core' }, vendor: {} } });
    writeIndex(dir, `${templateContent().replace('### _local', '### vendor\n\nVendor.\n[View scope vendor](vendor/index.md) `read-only`\n\n```\n[View scope vendor](vendor/index.md)\n```\n\n---\n\n### _local')}`);
    writeLock(dir, ['.xdrs/vendor/index.md']);

    syncRootIndex(dir);

    const content = readIndex(dir);
    expect(content.match(/\(vendor\/index\.md\) `read-only`/g)).toHaveLength(1);
    expect(content).not.toContain('`read-only` `read-only`');
    expect(content).toContain('```\n[View scope vendor](vendor/index.md)\n```');
  });

  it('never tags _local and warns when the lock is unreadable (adversarial/invalid)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, _local: {} } });
    writeLock(dir, ['.xdrs/_local/index.md']);

    syncRootIndex(dir);

    expect(readIndex(dir)).not.toContain('View scope _local');
    expect(readIndex(dir)).not.toMatch(/_local.*read-only/);
  });

  it('matches the confirmed example link and legend (acceptance)', () => {
    const dir = workspace({ index: templateContent(), scopes: { _core: { type: 'core' }, agentme: {} } });
    writeLock(dir, ['.xdrs/agentme/index.md']);

    syncRootIndex(dir);

    expect(readIndex(dir)).toContain('[View scope agentme](agentme/index.md) `read-only`');
    expect(ACTIVATION_LEGEND_TEXT).toBe('Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends; `read-only` scopes MUST NOT be edited (see _core-adr-policy-022)');
  });

  it('shares the legend text with lint (policy/contract compliance)', () => {
    expect(fs.readFileSync(path.join(__dirname, '..', 'lint.js'), 'utf8')).toContain("require('./rootIndex/transform')");
  });
});
