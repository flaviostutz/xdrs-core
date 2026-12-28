'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { lintWorkspace } = require('./lint');
const { syncRootIndex } = require('./rootIndex');

const ACTIVATION_LEGEND = 'Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends; `read-only` scopes MUST NOT be edited (see _core-adr-policy-022)';

let tmpRoot;

beforeAll(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'xdrs-core-lint-'));
});

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('reports broken local document links in XDRS element files', () => {
  const workspaceRoot = createWorkspace('broken-xdrs-element-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument(`See [Missing](002-missing.md).`),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Broken local link in');
  expect(result.errors.join('\n')).toContain('002-missing.md');
});

test('ignores local links inside fenced code blocks', () => {
  const workspaceRoot = createWorkspace('ignore-code-fence', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '```markdown',
      '[Missing](002-missing.md)',
      '```'
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Broken local link in');
});

test('reports broken local document links in skill files', () => {
  const workspaceRoot = createWorkspace('broken-skill-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check local links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('See [Missing](missing.md).'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Broken local link in');
  expect(result.errors.join('\n')).toContain('missing.md');
});

test('skips scopes tagged read-only by default and checks them when ignoreExternal is false [022.14]', () => {
  const workspaceRoot = createWorkspace('external-default-skip', {
    '.xdrs/index.md': rootIndex(['[extscope](extscope/index.md) `read-only`', ACTIVATION_LEGEND]),
    '.xdrs/extscope/index.md': '# extscope Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/extscope/adrs/index.md': [
      '# extscope ADR Index',
      '',
      'Test.',
      '',
      '## principles',
      '',
      '- [001-ext](principles/001-ext.md) - Ext decision',
      ''
    ].join('\n'),
    '.xdrs/extscope/adrs/principles/001-ext.md': [
      '---',
      'name: extscope-adr-policy-001-ext',
      'description: External test XDRS element',
      '---',
      '',
      '# extscope-adr-policy-001: Ext decision',
      '',
      '## Context and Problem Statement',
      '',
      'See [Missing](002-missing.md).',
      ''
    ].join('\n'),
  });

  const defaultResult = lintWorkspace(workspaceRoot);
  const allResult = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(defaultResult.errors.join('\n')).not.toContain('Broken local link in');
  expect(allResult.errors.join('\n')).toContain('Broken local link in');
});

test('skips broken links to missing scope directories when ignoring external scopes', () => {
  // Simulates a source workspace where _core scope hasn't been extracted yet
  const workspaceRoot = createWorkspace('missing-scope-dir-skip', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument(
      'See [core doc](../../../_core/adrs/principles/001-xdrs-standards.md).'
    ),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Broken local link in');
  expect(result.errors.join('\n')).not.toContain('_core/adrs');
});

test('skips every file of a scope tagged read-only [022.14]', () => {
  const workspaceRoot = createWorkspace('external-scope-partial-filedist', {
    '.xdrs/index.md': rootIndex(['[extscope](extscope/index.md) `read-only`', ACTIVATION_LEGEND]),
    '.xdrs/extscope/index.md': '# extscope Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/extscope/adrs/index.md': [
      '# extscope ADR Index',
      '',
      'Test.',
      '',
      '## principles',
      '',
      '- [001-ext](principles/001-ext.md) - Ext decision',
      '- [002-local](principles/002-local.md) - Local decision',
      ''
    ].join('\n'),
    '.xdrs/extscope/adrs/principles/001-ext.md': [
      '---',
      'name: extscope-adr-policy-001-ext',
      'description: External test XDRS element',
      '---',
      '',
      '# extscope-adr-policy-001: Ext decision',
      '',
      '## Context and Problem Statement',
      '',
      'External body.',
      ''
    ].join('\n'),
    '.xdrs/extscope/adrs/principles/002-local.md': [
      '---',
      'name: extscope-adr-policy-002-local',
      'description: Second XDRS element in external scope',
      '---',
      '',
      '# extscope-adr-policy-002: Local decision',
      '',
      '## Context and Problem Statement',
      '',
      'See [Missing](003-missing.md).',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Broken local link in');
});

test('ignores .filedist.lock: an untagged scope with files in the lock is linted (regression) [022.14]', () => {
  const workspaceRoot = createWorkspace('lock-is-ignored', {
    '.xdrs/index.md': rootIndex(['[extscope](extscope/index.md)']),
    '.xdrs/extscope/index.md': '# extscope Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/extscope/adrs/index.md': '# extscope ADR Index\n\nTest.\n\n## principles\n\n- [001-ext](principles/001-ext.md) - Ext decision\n',
    '.xdrs/extscope/adrs/principles/001-ext.md': '---\nname: extscope-adr-policy-001-ext\ndescription: External test XDRS element\n---\n\n# extscope-adr-policy-001: Ext decision\n\n## Context and Problem Statement\n\nSee [Missing](002-missing.md).\n',
    '.filedist.lock': '.xdrs/extscope/adrs/principles/001-ext.md|some-package|1.0.0\n',
  });

  expect(lintWorkspace(workspaceRoot).errors.join('\n')).toContain('Broken local link in');
});

test('reports unknown frontmatter fields in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('xdrs-element-unknown-frontmatter', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      'description: Test XDRS element',
      'unknown-field: some value',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter has unknown field "unknown-field"');
});

test('accepts all known frontmatter fields in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('xdrs-element-known-frontmatter', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      'description: Test XDRS element',
      'apply-to: All projects',
      'valid-from: 2026-01-01',
      'license: MIT',
      'metadata:',
      '  author: test',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('unknown field');
});

test('reports missing apply-to field in Policy frontmatter', () => {
  const workspaceRoot = createWorkspace('xdrs-element-missing-apply-to', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      'description: Test XDRS element',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter must include an apply-to field');
});

test('reports missing valid-from field in Policy frontmatter', () => {
  const workspaceRoot = createWorkspace('xdrs-element-missing-valid-from', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      'description: Test XDRS element',
      'apply-to: All scopes',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter must include a valid-from field');
});

test('reports unknown frontmatter fields in SKILL.md files', () => {
  const workspaceRoot = createWorkspace('skill-unknown-frontmatter', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      'unknown-field: some value',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('SKILL.md frontmatter has unknown field "unknown-field"');
});

test('accepts all known frontmatter fields in SKILL.md files', () => {
  const workspaceRoot = createWorkspace('skill-known-frontmatter', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      'license: MIT',
      'metadata:',
      '  version: "1.0"',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('unknown field');
});

function lintSkillWithFrontmatterLines(name, extraLines) {
  const workspaceRoot = createWorkspace(name, {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      ...extraLines,
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      ''
    ].join('\n'),
  });
  return lintWorkspace(workspaceRoot).errors.join('\n');
}

test('accepts a block-style permissions list in SKILL.md frontmatter', () => {
  const errors = lintSkillWithFrontmatterLines('skill-permissions-block', [
    'permissions:',
    '  - shell',
    '  - file_read',
    'metadata:',
    '  version: "1.0"',
  ]);

  expect(errors).not.toContain('frontmatter permissions');
  expect(errors).not.toContain('unknown field');
});

test('accepts an inline permissions list in SKILL.md frontmatter', () => {
  const errors = lintSkillWithFrontmatterLines('skill-permissions-inline', [
    'permissions: [shell, network]',
  ]);

  expect(errors).not.toContain('frontmatter permissions');
  expect(errors).not.toContain('unknown field');
});

test('reports unknown permissions value in SKILL.md frontmatter', () => {
  const errors = lintSkillWithFrontmatterLines('skill-permissions-unknown', [
    'permissions: [shell, root]',
  ]);

  expect(errors).toContain('SKILL.md frontmatter permissions has unknown value "root" (allowed: shell, network, file_read, file_write, env, mcp)');
  expect(errors).toContain('[_core-adr-policy-003]');
});

test('reports empty permissions list in SKILL.md frontmatter', () => {
  const inline = lintSkillWithFrontmatterLines('skill-permissions-empty-inline', ['permissions: []']);
  const block = lintSkillWithFrontmatterLines('skill-permissions-empty-block', ['permissions:']);

  expect(inline).toContain('SKILL.md frontmatter permissions must not be empty');
  expect(block).toContain('SKILL.md frontmatter permissions must not be empty');
});

test('reports duplicate permissions value in SKILL.md frontmatter', () => {
  const errors = lintSkillWithFrontmatterLines('skill-permissions-duplicate', [
    'permissions:',
    '  - shell',
    '  - shell',
  ]);

  expect(errors).toContain('SKILL.md frontmatter permissions has duplicate value "shell"');
});

test('reports unknown frontmatter field alongside valid permissions in SKILL.md', () => {
  const errors = lintSkillWithFrontmatterLines('skill-permissions-other-unknown', [
    'permissions: [shell]',
    'unknown-field: some value',
  ]);

  expect(errors).toContain('SKILL.md frontmatter has unknown field "unknown-field"');
  expect(errors).not.toContain('frontmatter has unknown field "permissions"');
});

test('reports missing ### Inputs subsection in SKILL.md ## Overview', () => {
  const workspaceRoot = createWorkspace('skill-missing-inputs', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ omitInputs: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "## Overview" is missing required subsection "### Inputs"');
});

test('reports missing ### Outputs subsection in SKILL.md ## Overview', () => {
  const workspaceRoot = createWorkspace('skill-missing-outputs', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ omitOutputs: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "## Overview" is missing required subsection "### Outputs"');
});

test('reports missing ### Halt Conditions subsection in SKILL.md ## Overview', () => {
  const workspaceRoot = createWorkspace('skill-missing-halt-conditions', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ omitHaltConditions: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "## Overview" is missing required subsection "### Halt Conditions"');
});

test('reports SKILL.md ### Inputs missing #### Optional subsection', () => {
  const workspaceRoot = createWorkspace('skill-inputs-missing-optional', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ omitInputsOptional: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "### Inputs" section is missing "#### Optional"');
});

test('reports SKILL.md ### Inputs subsections out of order', () => {
  const workspaceRoot = createWorkspace('skill-inputs-out-of-order', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ swapInputsOrder: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "### Inputs" subsections must appear in order (#### Required, #### Optional)');
});

test('reports SKILL.md ### Outputs missing #### Changes subsection', () => {
  const workspaceRoot = createWorkspace('skill-outputs-missing-changes', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ omitOutputsChanges: true }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "### Outputs" section is missing "#### Changes"');
});

test('passes SKILL.md with valid None bullets in Inputs, Outputs, and Halt Conditions', () => {
  const workspaceRoot = createWorkspace('skill-valid-none-bullets', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({
      inputsRequired: '- None',
      inputsOptional: '- None',
      outputsContents: '- None',
      outputsChanges: '- None',
      haltConditions: '- None',
    }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('must be under 20 words or a single "None"');
});

test('reports SKILL.md bullet over 20 words in #### Required', () => {
  const workspaceRoot = createWorkspace('skill-required-bullet-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({
      inputsRequired: '- A file path description that is way too long to fit under the twenty word limit because it keeps adding extra words',
    }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "### Inputs" -> "#### Required" bullet must be under 20 words');
});

test('passes SKILL.md when both optional sections are omitted', () => {
  const workspaceRoot = createWorkspace('skill-optional-sections-omitted', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument(),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('### Runtime Requirements');
  expect(result.errors.join('\n')).not.toContain('### User Interaction');
});

test('reports empty ### Runtime Requirements section in SKILL.md', () => {
  const workspaceRoot = createWorkspace('skill-empty-runtime-requirements', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ runtimeRequirements: '' }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill section "### Runtime Requirements" must not be empty');
});

test('reports empty ### User Interaction section in SKILL.md', () => {
  const workspaceRoot = createWorkspace('skill-empty-user-interaction', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({ userInteraction: '' }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill section "### User Interaction" must not be empty');
});

test('passes SKILL.md with a long free-form Runtime Requirements bullet', () => {
  const workspaceRoot = createWorkspace('skill-runtime-requirements-free-form', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({
      runtimeRequirements: '- Write access to a directory that is not gitignored and has enough free disk space.',
    }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('### Runtime Requirements');
});

test('reports SKILL.md User Interaction bullet over 20 words', () => {
  const workspaceRoot = createWorkspace('skill-user-interaction-bullet-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': fullSkillDocument({
      userInteraction: '- A clarifying question that is much too long to fit under the twenty word limit because it keeps adding extra words',
    }),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "### User Interaction" bullet must be under 20 words');
});

test('reports SKILL.md top-level sections out of template order', () => {
  const workspaceRoot = createWorkspace('skill-sections-out-of-order', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '### Inputs',
      '',
      '#### Required',
      '- None',
      '',
      '#### Optional',
      '- None',
      '',
      '### Outputs',
      '',
      '#### Contents',
      '- None',
      '',
      '#### Changes',
      '- None',
      '',
      '### Halt Conditions',
      '- None',
      '',
      '## Anti-Patterns',
      '',
      '- **Mistake:** First mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Second mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Third mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill sections must appear in template order');
});

test('reports SKILL.md ## Overview subsections out of template order', () => {
  const workspaceRoot = createWorkspace('skill-overview-subsections-out-of-order', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '### Halt Conditions',
      '- None',
      '',
      '### Inputs',
      '',
      '#### Required',
      '- None',
      '',
      '#### Optional',
      '- None',
      '',
      '### Outputs',
      '',
      '#### Contents',
      '- None',
      '',
      '#### Changes',
      '- None',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      '',
      '## Anti-Patterns',
      '',
      '- **Mistake:** First mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Second mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Third mistake. **Why it happens:** Reason. **Instead:** Fix.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill "## Overview" subsections must appear in order');
});

test('reports skill Anti-Patterns section with fewer than 3 entries', () => {
  const workspaceRoot = createWorkspace('skill-anti-patterns-too-few', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      '',
      '## Anti-Patterns',
      '',
      '- **Mistake:** First mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Second mistake. **Why it happens:** Reason. **Instead:** Fix.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"## Anti-Patterns" section must include at least 3 entries (found 2)');
});

test('passes when skill Anti-Patterns section has at least 3 entries', () => {
  const workspaceRoot = createWorkspace('skill-anti-patterns-enough', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      '',
      '## Anti-Patterns',
      '',
      '- **Mistake:** First mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Second mistake. **Why it happens:** Reason. **Instead:** Fix.',
      '- **Mistake:** Third mistake. **Why it happens:** Reason. **Instead:** Fix.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('"## Anti-Patterns" section must include at least');
});

const DEPS_PREFLIGHT = [
  '### Pre-flight',
  '',
  'Check ../other/SKILL.md, ../.assets/note.md, ../scripts-pkg/src/index.ts and git exist, else halt.',
  '',
  '### Step 1',
  '',
  'Run [other](../other/SKILL.md) and read [note](../.assets/note.md#sec).'
].join('\n');

function depsErrors(name, deps, instructions, extraFiles = {}) {
  const metadata = ['metadata:', '  author: team', '  version: "1.0.0"', '  updated: 2026-12-21']
    .concat(Object.entries(deps).map(([key, value]) => `  ${key}: ${value}`));
  const skill = [
    '---', 'name: check-links', 'description: Test skill document', ...metadata, '---', '',
    '## Overview', '', 'Test skill overview.', '', '## Instructions', '', instructions, ''
  ].join('\n');
  const workspaceRoot = createWorkspace(name, {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex(['- [check-links](principles/skills/check-links/SKILL.md) - Check links']),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skill,
    '.xdrs/_local/adrs/principles/skills/other/SKILL.md': skillDocument('Other instructions.'),
    '.xdrs/_local/adrs/principles/skills/.assets/note.md': '# Note\n',
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/src/index.ts': 'export {};\n',
    ...extraFiles,
  });
  return lintWorkspace(workspaceRoot).errors.filter((error) => error.includes('_core-adr-policy-025')).join('\n');
}

const ALL_DEPS = {
  'deps-skills': '"../other/SKILL.md"',
  'deps-scripts': '"../scripts-pkg/src/index.ts"',
  'deps-res': '"../.assets/note.md"',
  'deps-bin': '"git"',
};

test('valid dependencies with Pre-flight first step and links pass (happy flow)', () => {
  expect(depsErrors('deps-happy', ALL_DEPS, DEPS_PREFLIGHT)).toBe('');
});

test('skill without dependencies and without Pre-flight passes (edge case)', () => {
  expect(depsErrors('deps-none', {}, '### Step 1\n\nDo it.')).toBe('');
});

test('Pre-flight first step without any dependency is reported (adversarial/invalid)', () => {
  expect(depsErrors('deps-preflight-without-deps', {}, '### Pre-flight\n\nCheck nothing.\n\n### Step 1\n\nDo it.'))
    .toContain('11-preflight-must-not-exist-without-dependencies');
});

test('dependency target that does not exist is reported for each file kind (policy/contract compliance)', () => {
  const errors = depsErrors('deps-missing-targets', {
    'deps-skills': '"../nope/SKILL.md"',
    'deps-scripts': '"../nope/src/index.ts"',
    'deps-res': '"../.assets/nope.md"',
  }, '### Pre-flight\n\n../nope/SKILL.md ../nope/src/index.ts ../.assets/nope.md');
  expect(errors).toContain('02-deps-skills-must-list-existing-skill-files');
  expect(errors).toContain('03-deps-scripts-must-list-existing-package-entry-files');
  expect(errors).toContain('04-deps-res-must-list-existing-runtime-resources');
});

test('YAML list, empty value, trailing comma and duplicate entries are reported (adversarial/invalid)', () => {
  expect(depsErrors('deps-yaml-list', { 'deps-bin': '[git, npx]' }, '### Pre-flight\n\ngit npx')).toContain('not a list');
  expect(depsErrors('deps-empty', { 'deps-bin': '""' }, '### Step 1\n\nDo it.')).toContain('must not be empty');
  expect(depsErrors('deps-trailing-comma', { 'deps-bin': '"git,"' }, '### Pre-flight\n\ngit')).toContain('has an empty entry');
  expect(depsErrors('deps-duplicate', { 'deps-skills': '"../other/SKILL.md, ../other/../other/SKILL.md"' }, '### Pre-flight\n\n../other/SKILL.md [o](../other/SKILL.md)'))
    .toContain('has duplicate entry');
});

test('deps-bin with a path or shell characters is reported (security)', () => {
  expect(depsErrors('deps-bin-path', { 'deps-bin': '"/usr/bin/git"' }, '### Pre-flight\n\n/usr/bin/git')).toContain('05-deps-bin-must-list-bare-command-names');
  expect(depsErrors('deps-bin-shell', { 'deps-bin': '"git;rm"' }, '### Pre-flight\n\ngit;rm')).toContain('05-deps-bin-must-list-bare-command-names');
});

test('deps-bin accepts an optional >= minimum version (happy flow)', () => {
  expect(depsErrors('deps-bin-version', { 'deps-bin': '"git>=2.40.1, node>=18, uvx"' }, '### Pre-flight\n\ngit>=2.40.1 node>=18 uvx')).toBe('');
});

test('deps-bin with an unquoted YAML value containing >= is parsed (model doubt)', () => {
  expect(depsErrors('deps-bin-unquoted', { 'deps-bin': 'git>=2.30, npx' }, '### Pre-flight\n\ngit>=2.30 npx')).toBe('');
});

test('deps-bin with an unsupported version syntax or duplicate name is reported (adversarial/invalid)', () => {
  for (const [name, entry] of [['at', 'node@18'], ['range', 'node>18'], ['space', 'node >= 18'], ['empty', 'node>='], ['words', 'node>=v18'], ['four', 'node>=1.2.3.4']]) {
    expect(depsErrors(`deps-bin-bad-${name}`, { 'deps-bin': `"${entry}"` }, `### Pre-flight\n\n${entry}`)).toContain('05-deps-bin-must-list-bare-command-names');
  }
  expect(depsErrors('deps-bin-dup-version', { 'deps-bin': '"node, node>=18"' }, '### Pre-flight\n\nnode node>=18')).toContain('has duplicate entry');
});

test('Pre-flight must mention a deps-bin entry with its version verbatim (policy/contract compliance)', () => {
  expect(depsErrors('deps-bin-version-preflight', { 'deps-bin': '"node>=18"' }, '### Pre-flight\n\nCheck node.\n\n### Step 1\n\nDo it.'))
    .toContain('Pre-flight step must mention declared dependency "node>=18" verbatim');
});

test('deps-scripts accepts index.js and __init__.py and rejects other files or directories (edge case)', () => {
  const extra = {
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/src/index.js': 'module.exports = {};\n',
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/py/__init__.py': '',
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/src/index.py': '',
  };
  const preflight = '### Pre-flight\n\n';
  expect(depsErrors('deps-scripts-js', { 'deps-scripts': '"../scripts-pkg/src/index.js"' }, preflight + '../scripts-pkg/src/index.js', extra)).toBe('');
  expect(depsErrors('deps-scripts-py', { 'deps-scripts': '"../scripts-pkg/py/__init__.py"' }, preflight + '../scripts-pkg/py/__init__.py', extra)).toBe('');
  expect(depsErrors('deps-scripts-bad', { 'deps-scripts': '"../scripts-pkg/src/index.py"' }, preflight + '../scripts-pkg/src/index.py', extra))
    .toContain('03-deps-scripts-must-list-existing-package-entry-files');
  expect(depsErrors('deps-scripts-dir', { 'deps-scripts': '"../scripts-pkg/src"' }, preflight + '../scripts-pkg/src', extra))
    .toContain('03-deps-scripts-must-list-existing-package-entry-files');
});

test('deps-res pointing to a directory is reported (edge case)', () => {
  expect(depsErrors('deps-res-dir', { 'deps-res': '"../.assets"' }, '### Pre-flight\n\n[a](../.assets)\n../.assets'))
    .toContain('04-deps-res-must-list-existing-runtime-resources');
});

test('dependency linked only in ## References is reported (policy/contract compliance)', () => {
  const instructions = '### Pre-flight\n\nCheck ../other/SKILL.md first.\n\n### Step 1\n\nDo it.\n\n## References\n\n- [other](../other/SKILL.md)';
  expect(depsErrors('deps-link-in-references', { 'deps-skills': '"../other/SKILL.md"' }, instructions))
    .toContain('08-runtime-dependencies-must-be-linked-in-instructions');
});

test('link with an anchor satisfies the Instructions link rule (edge case)', () => {
  expect(depsErrors('deps-anchor-link', { 'deps-res': '"../.assets/note.md"' }, '### Pre-flight\n\nCheck ../.assets/note.md exists.\n\n### Step 1\n\nSee [note](../.assets/note.md#sec).')).toBe('');
});

test('Pre-flight that is not the first step or omits an entry is reported (policy/contract compliance)', () => {
  expect(depsErrors('deps-preflight-second', { 'deps-bin': '"git"' }, '### Step 1\n\nDo it.\n\n### Pre-flight\n\ngit'))
    .toContain('09-preflight-must-be-first-step-when-dependencies-exist');
  expect(depsErrors('deps-preflight-incomplete', { 'deps-bin': '"git, npx"' }, '### Pre-flight\n\nCheck git.\n\n### Step 1\n\nDo it.'))
    .toContain('Pre-flight step must mention declared dependency "npx" verbatim');
});

test('first list item is the Pre-flight step when Instructions has no ### headings (edge case)', () => {
  expect(depsErrors('deps-list-preflight', { 'deps-bin': '"git"' }, '1. Pre-flight: check `git` is on the PATH, else halt.\n2. Do it.')).toBe('');
  expect(depsErrors('deps-list-no-preflight', { 'deps-bin': '"git"' }, '1. Do it.\n2. Pre-flight: check `git`.'))
    .toContain('09-preflight-must-be-first-step-when-dependencies-exist');
});

test('Pre-flight inside a code fence is ignored (model doubt)', () => {
  const instructions = '```\n### Pre-flight\ngit\n```\n\n### Step 1\n\nDo it.';
  expect(depsErrors('deps-fenced-preflight', { 'deps-bin': '"git"' }, instructions))
    .toContain('09-preflight-must-be-first-step-when-dependencies-exist');
});

test('unknown deps-* key is reported (adversarial/invalid)', () => {
  expect(depsErrors('deps-unknown-key', { 'deps-binaries': '"git"' }, '### Step 1\n\nDo it.')).toContain('unknown dependency key "deps-binaries"');
});

const SKILL_DIR = '.xdrs/_local/adrs/principles/skills/check-links';
const NODE_PKG = JSON.stringify({ devDependencies: { typescript: '^5.0.0' } });
const pkgErrors = (name, deps, preflight, files) => depsErrors(name, deps, `### Pre-flight\n\n${preflight}\n\n### Step 1\n\nDo it.`, files);

test('own scripts package with dependencies requires pnpm in deps-bin and "pnpm install" in Pre-flight (happy flow)', () => {
  const files = { [`${SKILL_DIR}/scripts/package.json`]: NODE_PKG, [`${SKILL_DIR}/scripts/pnpm-lock.yaml`]: 'lockfileVersion: 9\n' };
  expect(pkgErrors('pkg-pnpm-ok', { 'deps-bin': '"pnpm>=8"' }, 'Check pnpm>=8 exists, then run pnpm install in scripts when node_modules is missing.', files)).toBe('');
  expect(pkgErrors('pkg-pnpm-no-bin', { 'deps-bin': '"git"' }, 'Check git, run pnpm install.', files))
    .toContain('14-script-packages-must-declare-their-package-manager-and-install');
  expect(pkgErrors('pkg-pnpm-no-install', { 'deps-bin': '"pnpm"' }, 'Check pnpm exists.', files))
    .toContain('Pre-flight step must name "pnpm install"');
});

test('package-lock.json picks npm and a package without lockfile accepts either manager (edge case)', () => {
  const npmFiles = { [`${SKILL_DIR}/scripts/package.json`]: NODE_PKG, [`${SKILL_DIR}/scripts/package-lock.json`]: '{}' };
  expect(pkgErrors('pkg-npm-wrong', { 'deps-bin': '"pnpm"' }, 'Check pnpm, run pnpm install.', npmFiles)).toContain('must list "npm"');
  const bareFiles = { [`${SKILL_DIR}/scripts/package.json`]: NODE_PKG };
  expect(pkgErrors('pkg-bare-pnpm', { 'deps-bin': '"pnpm"' }, 'Check pnpm, run pnpm install.', bareFiles)).toBe('');
  expect(pkgErrors('pkg-bare-npm', { 'deps-bin': '"npm"' }, 'Check npm, run npm install.', bareFiles)).toBe('');
});

test('scripts package without dependencies or with unparseable package.json needs nothing (edge case)', () => {
  expect(depsErrors('pkg-no-deps', {}, '### Step 1\n\nDo it.', { [`${SKILL_DIR}/scripts/package.json`]: '{"name":"x"}' })).toBe('');
  expect(depsErrors('pkg-broken-json', {}, '### Step 1\n\nDo it.', { [`${SKILL_DIR}/scripts/package.json`]: '{not json' })).toBe('');
});

test('package.json of a deps-scripts target with dependencies requires its manager (integration)', () => {
  const files = {
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/package.json': NODE_PKG,
    '.xdrs/_local/adrs/principles/skills/scripts-pkg/pnpm-lock.yaml': 'lockfileVersion: 9\n',
  };
  expect(depsErrors('pkg-target', { 'deps-scripts': '"../scripts-pkg/src/index.ts"', 'deps-bin': '"git"' }, DEPS_PREFLIGHT, files))
    .toContain('14-script-packages-must-declare-their-package-manager-and-install');
  expect(depsErrors('pkg-target-ok', { 'deps-scripts': '"../scripts-pkg/src/index.ts"', 'deps-bin': '"pnpm"' }, DEPS_PREFLIGHT.replace('and git exist', 'and pnpm exist, run pnpm install if node_modules is missing'), files)).toBe('');
});

test('pyproject.toml requires uv>=0.3 and Pre-flight naming uv sync or uvx (policy/contract compliance)', () => {
  const files = { [`${SKILL_DIR}/scripts/pyproject.toml`]: '[project]\nname = "x"\ndependencies = []\n' };
  expect(pkgErrors('py-ok', { 'deps-bin': '"uv>=0.3"' }, 'Check uv>=0.3, then run uv sync when .venv is missing.', files)).toBe('');
  expect(pkgErrors('py-uvx', { 'deps-bin': '"uv>=0.4"' }, 'Check uv>=0.4. Runs through uvx, so no install is needed.', files)).toBe('');
  expect(pkgErrors('py-no-version', { 'deps-bin': '"uv"' }, 'Check uv, run uv sync.', files)).toContain('must list "uv>=0.3"');
  expect(pkgErrors('py-old-version', { 'deps-bin': '"uv>=0.2"' }, 'Check uv>=0.2, run uv sync.', files)).toContain('must list "uv>=0.3"');
  expect(pkgErrors('py-no-install', { 'deps-bin': '"uv>=0.3"' }, 'Check uv>=0.3 exists.', files)).toContain('Pre-flight step must name "uv sync" or "uvx"');
  expect(depsErrors('py-nothing', {}, '### Step 1\n\nDo it.', files)).toContain('14-script-packages');
});

test('does not require a shebang or header comment in scripts/ files', () => {
  const workspaceRoot = createWorkspace('skill-script-missing-header', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Test instructions.'),
    '.xdrs/_local/adrs/principles/skills/check-links/scripts/run.sh': [
      'echo "no header here"',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('scripts/run.sh');
});

test('accepts skill package names containing digits, including as a prefix', () => {
  const workspaceRoot = createWorkspace('skill-name-with-digits', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [2fa-setup](principles/skills/2fa-setup/SKILL.md) - 2FA setup'
    ]),
    '.xdrs/_local/adrs/principles/skills/2fa-setup/SKILL.md': [
      '---',
      'name: 2fa-setup',
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Test skill overview.',
      '',
      '## Instructions',
      '',
      'Test instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Invalid skill package name');
});

test('derives expected frontmatter name from the markdown heading title', () => {
  const workspaceRoot = createWorkspace('heading-name-match', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [002-scope-guidelines](principles/002-xdrs-scope-guidelines.md) - Scope guidelines'
    ]),
    '.xdrs/_local/adrs/principles/002-xdrs-scope-guidelines.md': [
      '---',
      'name: _local-adr-policy-002-xdrs-scope-guidelines-for-agentme',
      'description: Test XDRS element',
      '---',
      '',
      '# _local-adr-policy-002: XDRS scope guidelines for agentme',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Policy frontmatter name must be');
});

test('reports non-_local XDRS element linking to _local scope document', () => {
  const workspaceRoot = createWorkspace('non-local-links-to-local-xdrs-element', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Local decision.'),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument(
      'See [local doc](../../../_local/adrs/principles/001-main.md).'
    ),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Non-_local document must not link into _local scope');
});

test('allows _local XDRS element linking to another _local scope document', () => {
  const workspaceRoot = createWorkspace('local-links-to-local', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision',
      '- [002-second](principles/002-second.md) - Second decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      'description: Test XDRS element',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'See [second](002-second.md).',
      ''
    ].join('\n'),
    '.xdrs/_local/adrs/principles/002-second.md': [
      '---',
      'name: _local-adr-policy-002-second',
      'description: Second test XDRS element',
      '---',
      '',
      '# _local-adr-policy-002: Second decision',
      '',
      '## Context and Problem Statement',
      '',
      'Second body.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Non-_local document must not link into _local scope');
  expect(result.errors.join('\n')).not.toContain('Broken local link');
});

test('reports non-_local canonical index linking to _local scope document', () => {
  const workspaceRoot = createWorkspace('non-local-type-index-links-to-local', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Local decision.'),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [_local 001](../../_local/adrs/principles/001-main.md) - Cross-scope link'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Non-_local document must not link into _local scope');
});

test('allows relative parent directory links but reports broken ones in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('parent-dir-relative-link-in-xdrs-element', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [other](../other.md).'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Relative links to parent directories must use absolute paths');
  expect(result.errors.join('\n')).toContain('Broken local link');
  expect(result.errors.join('\n')).toContain('../other.md');
});

test('allows child directory relative non-asset links in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('child-dir-relative-link-in-xdrs-element', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [skill](skills/sample-skill/SKILL.md).'),
  });
  const skillDir = path.join(workspaceRoot, '.xdrs/_local/adrs/principles/skills/sample-skill');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '---\nname: sample-skill\ndescription: test skill\n---\n# Skill');

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Relative links to parent directories');
  expect(result.errors.join('\n')).not.toContain('Broken local link');
});

test('allows same-directory relative non-asset links in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('same-dir-relative-link-in-xdrs-element', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision',
      '- [002-other](principles/002-other.md) - Other decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [other](002-other.md).'),
    '.xdrs/_local/adrs/principles/002-other.md': xdrDocument('Other body.').replace('_local-adr-policy-001-main', '_local-adr-policy-002-other').replace('# _local-adr-policy-001: Main decision', '# _local-adr-policy-002: Other decision'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('absolute paths');
  expect(result.errors.join('\n')).not.toContain('Broken local link');
});

test('allows relative asset links in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('relative-asset-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See ![diagram](.assets/diagram.png).'),
  });
  const assetsDir = path.join(workspaceRoot, '.xdrs/_local/adrs/principles/.assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(assetsDir, 'diagram.png'), Buffer.alloc(0));

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Non-asset links must use absolute paths');
  expect(result.errors.join('\n')).not.toContain('Broken asset link');
});

test('reports absolute path link as error', () => {
  const workspaceRoot = createWorkspace('broken-absolute-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [missing](/.xdrs/_local/adrs/principles/999-nonexistent.md).'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Absolute path links are not allowed');
  expect(result.errors.join('\n')).toContain('999-nonexistent.md');
});

test('reports non-_local XDRS element linking to _local scope via absolute path', () => {
  const workspaceRoot = createWorkspace('abs-non-local-links-to-local', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Local decision.'),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument(
      'See [local doc](../../../_local/adrs/principles/001-main.md).'
    ),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Non-_local document must not link into _local scope');
});

test('allows index.md at scope level', () => {
  const workspaceRoot = createWorkspace('scope-index-allowed', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Test body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Unexpected file under scope');
});

test('reports scope index missing link to type index', () => {
  const workspaceRoot = createWorkspace('scope-index-missing-type-link', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\nNo type links here.\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index');
  expect(result.errors.join('\n')).toContain('is missing link to type index');
  expect(result.errors.join('\n')).toContain('adrs/index.md');
});

test('passes when scope index links to all type indexes', () => {
  const workspaceRoot = createWorkspace('scope-index-links-all-types', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('is missing link to type index');
});

test('reports broken link in scope index', () => {
  const workspaceRoot = createWorkspace('scope-index-broken-link', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\nTeam scope for tests.\n\n[ADRs](adrs/index.md)\n[Missing](missing/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Broken link in scope index');
  expect(result.errors.join('\n')).toContain('missing/index.md');
});

test('reports missing scope index', () => {
  const workspaceRoot = createWorkspace('missing-scope-index', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Test body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Missing required scope index');
  expect(result.errors.join('\n')).toContain('_local/index.md');
});

// ─── Scope type checks ────────────────────────────────────────────────────────

test('reports missing scope-type frontmatter in scope index', () => {
  const workspaceRoot = createWorkspace('scope-type-missing-frontmatter', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '# myteam Scope Overview\n\nNo frontmatter here.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index must start with a YAML frontmatter block');
  expect(result.errors.join('\n')).toContain('myteam/index.md');
});

test('reports missing scope-type field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-type-missing-field', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nsome-field: value\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter must include a scope-type field');
});

test('reports invalid scope-type value in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-type-invalid-value', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[_core](_core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: invalid-type\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    // _core with only 'core' scope-type — no invalid-type-scope-type policy
    ...coreWithScopeTypes([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('has no corresponding invalid-type-scope-type policy');
  expect(result.errors.join('\n')).toContain('myteam/index.md');
});

test('accepts all valid scope-type values', () => {
  const workspaceRoot = createWorkspace('valid-standard-type-check', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('has no corresponding');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter must include');
  expect(result.errors.join('\n')).not.toContain('Scope index must start with');
});

test('accepts scope-type reference when scope name follows {domain}-ref-{name} pattern', () => {
  const workspaceRoot = createWorkspace('valid-reference-type', {
    '.xdrs/index.md': rootIndex(['[security-ref-baseline](security-ref-baseline/index.md)']),
    '.xdrs/security-ref-baseline/index.md': '---\nscope-type: reference\nname: security-ref-baseline\ndescription: Security reference architecture baseline for all teams.\napply-to: All teams following security reference patterns\nvalid-from: 2026-01-01\n---\n\n# security-ref-baseline Scope Overview\n\nSecurity reference.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/security-ref-baseline/adrs/index.md': [
      '# security-ref-baseline ADR Index', '', 'Security reference ADRs.', '', '## principles', '',
      '- [001-baseline](principles/001-baseline.md) - Security baseline', ''
    ].join('\n'),
    '.xdrs/security-ref-baseline/adrs/principles/001-baseline.md': [
      '---', 'name: security-ref-baseline-adr-policy-001-baseline',
      'description: Security baseline policy', 'apply-to: All scopes', 'valid-from: 2026-01-01', '---', '',
      '# security-ref-baseline-adr-policy-001: Security baseline', '',
      '## Context and Problem Statement', '', 'Baseline context.', '',
      '## Decision Outcome', '', 'Baseline outcome.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('has no corresponding');
  expect(result.errors.join('\n')).not.toContain('Scope with type "reference"');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter must include');
});

test('reports scope-type reference when scope name does not contain reference', () => {
  const workspaceRoot = createWorkspace('scope-type-reference-invalid-name', {
    '.xdrs/index.md': rootIndex(['[security-baseline](security-baseline/index.md)']),
    '.xdrs/security-baseline/index.md': '---\nscope-type: reference\nname: security-baseline\ndescription: Security baseline policy decisions.\napply-to: All teams following security patterns\nvalid-from: 2026-01-01\n---\n\n# security-baseline Scope Overview\n\nSecurity baseline.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/security-baseline/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/security-baseline/adrs/principles/001-team.md': [
      '---', 'name: security-baseline-adr-policy-001-team',
      'description: Security baseline policy', 'apply-to: All scopes', 'valid-from: 2026-01-01', '---', '',
      '# security-baseline-adr-policy-001: Team decision', '',
      '## Context and Problem Statement', '', 'Body.', '',
      '## Decision Outcome', '', 'Outcome.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope with type "reference" must follow the naming pattern {domain}-ref-{name}');
});

test('accepts scope-type platform when scope name follows {domain}-plat-{name} pattern', () => {
  const workspaceRoot = createWorkspace('valid-platform-type', {
    '.xdrs/index.md': rootIndex(['[cloud-plat-infra](cloud-plat-infra/index.md)']),
    '.xdrs/cloud-plat-infra/index.md': '---\nscope-type: platform\nname: cloud-plat-infra\ndescription: Cloud platform infrastructure decisions for all teams.\napply-to: All teams using the cloud platform\nvalid-from: 2026-01-01\n---\n\n# cloud-plat-infra Scope Overview\n\nCloud platform.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/cloud-plat-infra/adrs/index.md': [
      '# cloud-plat-infra ADR Index', '', 'Cloud platform ADRs.', '', '## principles', '',
      '- [001-baseline](principles/001-baseline.md) - Cloud baseline', ''
    ].join('\n'),
    '.xdrs/cloud-plat-infra/adrs/principles/001-baseline.md': [
      '---', 'name: cloud-plat-infra-adr-policy-001-baseline',
      'description: Cloud platform baseline', 'apply-to: All scopes', 'valid-from: 2026-01-01', '---', '',
      '# cloud-plat-infra-adr-policy-001: Cloud baseline', '',
      '## Context and Problem Statement', '', 'Platform context.', '',
      '## Decision Outcome', '', 'Platform outcome.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('has no corresponding');
  expect(result.errors.join('\n')).not.toContain('Scope with type "platform"');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter must include');
});

test('reports scope-type platform when scope name does not contain platform', () => {
  const workspaceRoot = createWorkspace('scope-type-platform-invalid-name', {
    '.xdrs/index.md': rootIndex(['[cloud-infra](cloud-infra/index.md)']),
    '.xdrs/cloud-infra/index.md': '---\nscope-type: platform\nname: cloud-infra\ndescription: Cloud infrastructure decisions.\napply-to: All teams using cloud infrastructure\nvalid-from: 2026-01-01\n---\n\n# cloud-infra Scope Overview\n\nCloud infrastructure.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/cloud-infra/adrs/index.md': [
      '# cloud-infra ADR Index', '', 'Cloud infra ADRs.', '', '## principles', '',
      '- [001-infra](principles/001-infra.md) - Infra', ''
    ].join('\n'),
    '.xdrs/cloud-infra/adrs/principles/001-infra.md': [
      '---', 'name: cloud-infra-adr-policy-001-infra',
      'description: Cloud infra policy', 'apply-to: All scopes', 'valid-from: 2026-01-01', '---', '',
      '# cloud-infra-adr-policy-001: Infra', '',
      '## Context and Problem Statement', '', 'Body.', '',
      '## Decision Outcome', '', 'Outcome.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope with type "platform" must follow the naming pattern {domain}-plat-{name}');
});

test('reports scope-type core when scope name does not contain core', () => {
  const workspaceRoot = createWorkspace('scope-type-core-invalid-name', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: core\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\nTeam scope for tests.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope with type "core" must have "core" in its name');
});

test('accepts scope-type core when scope name contains core', () => {
  const workspaceRoot = createWorkspace('valid-core-type', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance scope for the myarea group of scopes.\napply-to: All scopes in the myarea group\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\nMeta-governance.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Scope with type "core"');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter');
});

test('reports scope-type _local used on non-_local scope', () => {
  const workspaceRoot = createWorkspace('scope-type-local-reserved', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: _local\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\nTeam scope for tests.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope type "_local" is reserved for the "_local" scope');
});

test('reports _local scope with wrong scope-type', () => {
  const workspaceRoot = createWorkspace('scope-type-local-wrong-type', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': '---\nscope-type: standard\nname: _local\ndescription: Local scope for tests.\napply-to: Test workspace only\nvalid-from: 2026-01-01\n---\n\n# _local Scope Overview\n\nLocal scope for tests.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Test body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Scope "_local" must have scope-type "_local"');
});

test('accepts custom scope-type when policy exists in core-type scope', () => {
  const workspaceRoot = createWorkspace('custom-scope-type-valid', {
    '.xdrs/index.md': rootIndex(['[my-custom](my-custom/index.md)']),
    '.xdrs/my-custom/index.md': '---\nscope-type: custom\nname: my-custom\ndescription: Custom scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-custom Scope Overview\n\nCustom.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-custom/adrs/index.md': teamAdrIndex([
      '- [001-custom](principles/001-custom.md) - Custom'
    ]),
    '.xdrs/my-custom/adrs/principles/001-custom.md': teamXdrDocument('Custom decision.'),
    ...coreWithScopeTypes(['custom']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('has no corresponding');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter');
});

test('accepts custom scope-type when policy exists in a non-core scope', () => {
  // domain-scope-type.md is in a platform-type scope (not a core scope), but lint should still find it
  const workspaceRoot = createWorkspace('custom-scope-type-in-non-core-scope', {
    '.xdrs/index.md': rootIndex(['[nnb-mt-domain](nnb-mt-domain/index.md)', '[my-plat-custom](my-plat-custom/index.md)']),
    '.xdrs/nnb-mt-domain/index.md': '---\nscope-type: domain\nname: nnb-mt-domain\ndescription: Domain scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# nnb-mt-domain Scope Overview\n\nDomain scope.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/nnb-mt-domain/adrs/index.md': teamAdrIndex([]),
    // scope-type 'domain' defined in a non-core platform scope (not _core)
    '.xdrs/my-plat-custom/index.md': '---\nscope-type: platform\nname: my-plat-custom\ndescription: Platform scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-plat-custom Scope Overview\n\nPlatform scope.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-plat-custom/adrs/index.md': [
      '# my-plat-custom ADR Index', '', 'Platform ADRs.', '', '## principles', '',
      '- [001-domain-scope-type](principles/001-domain-scope-type.md) - domain type', ''
    ].join('\n'),
    '.xdrs/my-plat-custom/adrs/principles/001-domain-scope-type.md': [
      '---', 'name: my-plat-custom-adr-policy-001-domain-scope-type',
      'description: Defines the domain scope type.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-plat-custom-adr-policy-001: domain scope type', '', '## Context and Problem Statement', '',
      'Defines the domain scope type.', '', '## Decision Outcome', '', 'Use scope-type: domain.', ''
    ].join('\n'),
    // _core only defines 'core' and 'platform' — no 'domain' here
    ...coreWithScopeTypes(['platform']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('has no corresponding');
  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter');
});

test('reports custom scope-type when no policy exists', () => {
  const workspaceRoot = createWorkspace('custom-scope-type-missing-policy', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': '---\nscope-type: unknown-type\nname: my-scope\ndescription: Unknown type scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-scope Scope Overview\n\nUnknown.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithScopeTypes([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('has no corresponding unknown-type-scope-type policy');
});

test('validates parent scope-type exists in inheritance chain', () => {
  const workspaceRoot = createWorkspace('scope-type-inheritance-valid', {
    '.xdrs/index.md': rootIndex(['[my-custom](my-custom/index.md)', '[_core](_core/index.md)']),
    '.xdrs/my-custom/index.md': '---\nscope-type: custom\nname: my-custom\ndescription: Custom scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-custom Scope Overview\n\nCustom.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-custom/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': '---\nscope-type: core\nname: _core\ndescription: Core scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# _core\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-standard-scope-type](principles/002-standard-scope-type.md) - standard type',
      '- [003-custom-scope-type](principles/003-custom-scope-type.md) - custom type',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': '---\nname: _core-adr-policy-001-core-scope-type\ndescription: core stub\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/_core/adrs/principles/002-standard-scope-type.md': '---\nname: _core-adr-policy-002-standard-scope-type\ndescription: standard stub\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/_core/adrs/principles/003-custom-scope-type.md': '---\nname: _core-adr-policy-003-custom-scope-type\ndescription: custom type with parent\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nCustom type.\n\n## Decision Outcome\n\nCustom.\n\n#### 01-parent-scope-type\n\nInstances inherit all rules from the `standard` scope type.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('declares parent');
  expect(result.errors.join('\n')).not.toContain('has no corresponding');
});

test('reports error when parent scope-type in chain does not exist', () => {
  const workspaceRoot = createWorkspace('scope-type-inheritance-missing-parent', {
    '.xdrs/index.md': rootIndex(['[my-custom](my-custom/index.md)', '[_core](_core/index.md)']),
    '.xdrs/my-custom/index.md': '---\nscope-type: custom\nname: my-custom\ndescription: Custom scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-custom Scope Overview\n\nCustom.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-custom/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': '---\nscope-type: core\nname: _core\ndescription: Core scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# _core\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-custom-scope-type](principles/002-custom-scope-type.md) - custom type',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': '---\nname: _core-adr-policy-001-core-scope-type\ndescription: core stub\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/_core/adrs/principles/002-custom-scope-type.md': '---\nname: _core-adr-policy-002-custom-scope-type\ndescription: custom type with missing parent\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nCustom.\n\n## Decision Outcome\n\nCustom.\n\n#### 01-parent-scope-type\n\nInstances inherit from the `nonexistent-parent` scope type.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('declares parent "nonexistent-parent" but no nonexistent-parent-scope-type policy exists');
});

test('reports cycle in scope-type inheritance chain', () => {
  const workspaceRoot = createWorkspace('scope-type-inheritance-cycle', {
    '.xdrs/index.md': rootIndex(['[my-custom](my-custom/index.md)', '[_core](_core/index.md)']),
    '.xdrs/my-custom/index.md': '---\nscope-type: child\nname: my-custom\ndescription: Custom scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-custom Scope Overview\n\nCustom.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-custom/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': '---\nscope-type: core\nname: _core\ndescription: Core scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# _core\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-parent-scope-type](principles/002-parent-scope-type.md) - parent type',
      '- [003-child-scope-type](principles/003-child-scope-type.md) - child type',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': '---\nname: _core-adr-policy-001-core-scope-type\ndescription: core stub\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/_core/adrs/principles/002-parent-scope-type.md': '---\nname: _core-adr-policy-002-parent-scope-type\ndescription: parent type that cycles back to child\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nParent.\n\n## Decision Outcome\n\nParent.\n\n#### 01-parent-scope-type\n\nInstances inherit from the `child` scope type.\n',
    '.xdrs/_core/adrs/principles/003-child-scope-type.md': '---\nname: _core-adr-policy-003-child-scope-type\ndescription: child type that points to parent\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nChild.\n\n## Decision Outcome\n\nChild.\n\n#### 01-parent-scope-type\n\nInstances inherit from the `parent` scope type.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('creates a cycle in the scope-type inheritance chain');
  expect(result.errors.join('\n')).toContain('my-custom/index.md');
});

// ─── Companion scope-type file checks ─────────────────────────────────────────

test('accepts companion scope-type file when primary exists in same type folder', () => {
  const workspaceRoot = createWorkspace('scope-type-companion-valid', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)', '[my-custom](my-custom/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance scope.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\nMeta-governance.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': [
      '# myarea-core ADR Index', '', 'ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-custom-scope-type](principles/002-custom-scope-type.md) - custom type primary',
      '- [003-custom-scope-type-writing-style](principles/003-custom-scope-type-writing-style.md) - custom type companion',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/adrs/principles/001-core-scope-type.md': '---\nname: myarea-core-adr-policy-001-core-scope-type\ndescription: Core type stub.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/myarea-core/adrs/principles/002-custom-scope-type.md': '---\nname: myarea-core-adr-policy-002-custom-scope-type\ndescription: Defines the custom scope type.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nDefines custom type.\n\n## Decision Outcome\n\nUse scope-type: custom.\n',
    '.xdrs/myarea-core/adrs/principles/003-custom-scope-type-writing-style.md': '---\nname: myarea-core-adr-policy-003-custom-scope-type-writing-style\ndescription: Writing style companion for custom scope type.\napply-to: All custom scopes\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nCompanion writing style rules.\n\n## Decision Outcome\n\nFollow writing style.\n',
    '.xdrs/my-custom/index.md': '---\nscope-type: custom\nname: my-custom\ndescription: Custom scope.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n# my-custom Scope Overview\n\nCustom.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/my-custom/adrs/index.md': teamAdrIndex([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('def-companion-files');
  expect(result.errors.join('\n')).not.toContain('has no corresponding');
});

test('reports companion scope-type file with no corresponding primary', () => {
  const workspaceRoot = createWorkspace('scope-type-companion-no-primary', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance scope.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\nMeta-governance.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': [
      '# myarea-core ADR Index', '', 'ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-custom-scope-type-extra](principles/002-custom-scope-type-extra.md) - companion with no primary',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/adrs/principles/001-core-scope-type.md': '---\nname: myarea-core-adr-policy-001-core-scope-type\ndescription: Core type stub.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/myarea-core/adrs/principles/002-custom-scope-type-extra.md': '---\nname: myarea-core-adr-policy-002-custom-scope-type-extra\ndescription: Companion file with no primary.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nNo primary exists.\n\n## Decision Outcome\n\nNo primary.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('def-companion-files');
  expect(result.errors.join('\n')).toContain('custom-scope-type');
});

test('reports companion scope-type file when primary is in a different type folder of same scope', () => {
  const workspaceRoot = createWorkspace('scope-type-companion-wrong-folder', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance scope.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\nMeta-governance.\n\n[ADRs](adrs/index.md)\n[BDRs](bdrs/index.md)\n',
    // Primary is in adrs/
    '.xdrs/myarea-core/adrs/index.md': [
      '# myarea-core ADR Index', '', 'ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-custom-scope-type](principles/002-custom-scope-type.md) - custom type primary',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/adrs/principles/001-core-scope-type.md': '---\nname: myarea-core-adr-policy-001-core-scope-type\ndescription: Core type stub.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/myarea-core/adrs/principles/002-custom-scope-type.md': '---\nname: myarea-core-adr-policy-002-custom-scope-type\ndescription: Defines the custom scope type.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nDefines custom type.\n\n## Decision Outcome\n\nUse scope-type: custom.\n',
    // Companion is in bdrs/ — different type folder from the primary (adrs/)
    '.xdrs/myarea-core/bdrs/index.md': [
      '# myarea-core BDR Index', '', 'BDRs.', '', '## principles', '',
      '- [001-custom-scope-type-extra](principles/001-custom-scope-type-extra.md) - companion in wrong folder',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/bdrs/principles/001-custom-scope-type-extra.md': '---\nname: myarea-core-bdr-policy-001-custom-scope-type-extra\ndescription: Companion file in wrong type folder.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nWrong folder.\n\n## Decision Outcome\n\nWrong folder.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('def-companion-files');
  expect(result.errors.join('\n')).toContain('custom-scope-type');
});

test('reports duplicate primary scope-type definitions in two type folders of same scope', () => {
  const workspaceRoot = createWorkspace('scope-type-duplicate-primary', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance scope.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\nMeta-governance.\n\n[ADRs](adrs/index.md)\n[BDRs](bdrs/index.md)\n',
    // Primary in adrs/
    '.xdrs/myarea-core/adrs/index.md': [
      '# myarea-core ADR Index', '', 'ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-custom-scope-type](principles/002-custom-scope-type.md) - custom type (adrs)',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/adrs/principles/001-core-scope-type.md': '---\nname: myarea-core-adr-policy-001-core-scope-type\ndescription: Core type stub.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nStub.\n\n## Decision Outcome\n\nStub.\n',
    '.xdrs/myarea-core/adrs/principles/002-custom-scope-type.md': '---\nname: myarea-core-adr-policy-002-custom-scope-type\ndescription: Defines the custom scope type (adrs).\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nDefines custom type.\n\n## Decision Outcome\n\nUse scope-type: custom.\n',
    // Duplicate primary also in bdrs/ — same scope-type name in two type folders
    '.xdrs/myarea-core/bdrs/index.md': [
      '# myarea-core BDR Index', '', 'BDRs.', '', '## principles', '',
      '- [001-custom-scope-type](principles/001-custom-scope-type.md) - custom type duplicate (bdrs)',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/bdrs/principles/001-custom-scope-type.md': '---\nname: myarea-core-bdr-policy-001-custom-scope-type\ndescription: Duplicate primary for custom scope type in bdrs.\napply-to: All\nvalid-from: 2026-01-01\n---\n\n## Context and Problem Statement\n\nDuplicate primary.\n\n## Decision Outcome\n\nDuplicate.\n',
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('02-def-naming');
  expect(result.errors.join('\n')).toContain('custom');
  expect(result.errors.join('\n')).toContain('myarea-core');
});

test('reports scope-type with reserved underscore prefix', () => {
  const workspaceRoot = createWorkspace('scope-type-underscore-prefix', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: _custom\nname: myteam\ndescription: Team scope for tests.\napply-to: Test team only\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\nTeam scope for tests.\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    ...coreWithScopeTypes([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('uses a reserved "_" prefix');
  expect(result.errors.join('\n')).toContain('myteam/index.md');
});

test('does not report underscore prefix error for valid _local scope type', () => {
  const workspaceRoot = createWorkspace('scope-type-local-no-prefix-error', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Test body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('uses a reserved "_" prefix');
});

test('reports follows that references the scope itself', () => {
  const workspaceRoot = createWorkspace('follows-self-reference', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\nfollows: myarea-core\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows must not reference the scope itself');
  expect(result.errors.join('\n')).toContain('myarea-core/index.md');
});

test('reports follows that references _core', () => {
  const workspaceRoot = createWorkspace('follows-core-reference', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: _core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows must not reference "_core" as it is always applied implicitly');
  expect(result.errors.join('\n')).toContain('myteam/index.md');
});

test('reports follows list that includes _core', () => {
  const workspaceRoot = createWorkspace('follows-list-includes-core', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows:\n  - myarea-core\n  - _core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision'
    ]),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows must not reference "_core" as it is always applied implicitly');
});

test('accepts multiple local meta-policies in same scope', () => {
  const workspaceRoot = createWorkspace('multiple-local-meta-policies', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision',
      '- [002-core](principles/002-core.md) - Local meta-policy primary',
      '- [003-core-writing](principles/003-core-writing.md) - Local meta-policy companion',
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myteam/adrs/principles/002-core.md': [
      '---',
      'name: myteam-adr-policy-002-core',
      'description: Local meta-policy for myteam.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-002: Core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines local authoring standards.',
      '',
      '## Decision Outcome',
      '',
      'Standard outcome.',
      ''
    ].join('\n'),
    '.xdrs/myteam/adrs/principles/003-core-writing.md': [
      '---',
      'name: myteam-adr-policy-003-core-writing',
      'description: Writing style meta-policy for myteam.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-003: Core writing',
      '',
      '## Context and Problem Statement',
      '',
      'Defines writing standards.',
      '',
      '## Decision Outcome',
      '',
      'Writing outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.15');
  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.13-local-naming]');
});

test('accepts single local meta-policy in a scope', () => {
  const workspaceRoot = createWorkspace('single-local-meta-policy', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision',
      '- [002-core](principles/002-core.md) - Local meta-policy',
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myteam/adrs/principles/002-core.md': [
      '---',
      'name: myteam-adr-policy-002-core',
      'description: Local meta-policy for myteam.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-002: Core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines local authoring standards.',
      '',
      '## Decision Outcome',
      '',
      'Standard outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.15');
  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.13-local-naming]');
});

test('errors when local meta-policy companion exists without primary in same type folder', () => {
  const workspaceRoot = createWorkspace('companion-without-primary', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-team](principles/001-team.md) - Team decision',
      '- [002-core-writing](principles/002-core-writing.md) - Companion without primary',
    ]),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myteam/adrs/principles/002-core-writing.md': [
      '---',
      'name: myteam-adr-policy-002-core-writing',
      'description: Writing style without primary.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-002: Core writing',
      '',
      '## Context and Problem Statement',
      '',
      'Companion only.',
      '',
      '## Decision Outcome',
      '',
      'Companion outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.15-local-primary-required]');
});

test('errors when local meta-policy same qualifier appears in two type folders', () => {
  const workspaceRoot = createWorkspace('duplicate-qualifier-across-types', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': [
      '---',
      'scope-type: standard',
      'name: myteam',
      'description: Team scope for tests.',
      'apply-to: Test team only',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam Scope Overview',
      '',
      '[ADRs](adrs/index.md)',
      '[EDRs](edrs/index.md)',
      ''
    ].join('\n'),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-core](principles/001-core.md) - Primary in adrs',
    ]),
    '.xdrs/myteam/adrs/principles/001-core.md': [
      '---',
      'name: myteam-adr-policy-001-core',
      'description: Primary in adrs.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-001: Core',
      '',
      '## Context and Problem Statement',
      '',
      'Primary in adrs.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
    '.xdrs/myteam/edrs/index.md': '# myteam EDR Index\n\n## principles\n\n- [001-core](principles/001-core.md) - Primary in edrs\n',
    '.xdrs/myteam/edrs/principles/001-core.md': [
      '---',
      'name: myteam-edr-policy-001-core',
      'description: Primary in edrs.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-edr-policy-001: Core',
      '',
      '## Context and Problem Statement',
      '',
      'Primary in edrs.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.16-local-unique-qualifier]');
});

test('errors when policy filename contains core as word outside principles', () => {
  const workspaceRoot = createWorkspace('core-word-outside-principles', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': '# myteam ADR Index\n\n## application\n\n- [101-some-core-thing](application/101-some-core-thing.md) - Uses core in slug\n',
    '.xdrs/myteam/adrs/application/101-some-core-thing.md': [
      '---',
      'name: myteam-adr-policy-101-some-core-thing',
      'description: Policy with core in non-principles.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-101: Some core thing',
      '',
      '## Context and Problem Statement',
      '',
      'Uses core in application subject.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.13-local-naming]');
});

test('errors when policy filename contains core as non-first word in principles', () => {
  const workspaceRoot = createWorkspace('core-non-first-in-principles', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': teamScopeIndex(),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex([
      '- [001-xdrs-core-like](principles/001-xdrs-core-like.md) - Core not first word',
    ]),
    '.xdrs/myteam/adrs/principles/001-xdrs-core-like.md': [
      '---',
      'name: myteam-adr-policy-001-xdrs-core-like',
      'description: Core is not first word.',
      'apply-to: myteam scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myteam-adr-policy-001: Xdrs core like',
      '',
      '## Context and Problem Statement',
      '',
      'Core not first.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.13-local-naming]');
});

test('accepts NNN-core-scope-type.md in principles without triggering core-word error', () => {
  const workspaceRoot = createWorkspace('core-scope-type-in-principles', {
    '.xdrs/index.md': rootIndex(['[myarea-core](myarea-core/index.md)']),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': '# myarea-core ADR Index\n\n## principles\n\n- [001-custom-scope-type](principles/001-custom-scope-type.md) - Scope type\n- [002-core-scope-type](principles/002-core-scope-type.md) - Core scope type def\n',
    '.xdrs/myarea-core/adrs/principles/001-custom-scope-type.md': [
      '---',
      'name: myarea-core-adr-policy-001-custom-scope-type',
      'description: Custom scope type.',
      'apply-to: myarea-core scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myarea-core-adr-policy-001: Custom scope type',
      '',
      '## Context and Problem Statement',
      '',
      'Defines custom scope type.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
    '.xdrs/myarea-core/adrs/principles/002-core-scope-type.md': [
      '---',
      'name: myarea-core-adr-policy-002-core-scope-type',
      'description: Core scope type definition.',
      'apply-to: myarea-core scope',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# myarea-core-adr-policy-002: Core scope type',
      '',
      '## Context and Problem Statement',
      '',
      'Defines core scope type.',
      '',
      '## Decision Outcome',
      '',
      'Outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.13-local-naming]');
});

test('reports missing name field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-missing-name', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter must include a non-empty name field');
});

test('reports name mismatch in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-name-mismatch', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: wrong-name\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter name must match scope directory name "myteam"');
});

test('reports missing description field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-missing-description', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\napply-to: Test team\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter must include a non-empty description field');
});

test('reports missing apply-to field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-missing-apply-to', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter must include an apply-to field');
});

test('reports missing valid-from field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-missing-valid-from', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter must include a valid-from field');
});

test('reports invalid valid-from date in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-invalid-valid-from', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: not-a-date\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter valid-from must be a valid ISO date YYYY-MM-DD');
});

test('reports unknown field in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('scope-index-unknown-field', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nunknown-field: value\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter has unknown field "unknown-field"');
});

test('accepts all valid scope index frontmatter fields', () => {
  const workspaceRoot = createWorkspace('valid-all-scope-fields', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nlicense: MIT\nmetadata:\n  owner: team\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter');
});

test('accepts follows as a list of core scope names in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('valid-scope-follows-list', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)', '[shared-standards-core](shared-standards-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows:\n  - myarea-core\n  - shared-standards-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-standards-core/index.md': '---\nscope-type: core\nname: shared-standards-core\ndescription: Shared standards for all areas.\napply-to: All scopes\nvalid-from: 2026-01-01\n---\n\n# shared-standards-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-standards-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/shared-standards-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter follows');
});

test('accepts follows as a single core scope name string in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('valid-scope-follows-string', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter follows');
});

test('accepts follows as a comma-separated list of core scope names in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('valid-scope-follows-comma', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)', '[shared-standards-core](shared-standards-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core, shared-standards-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-standards-core/index.md': '---\nscope-type: core\nname: shared-standards-core\ndescription: Shared standards for all areas.\napply-to: All scopes\nvalid-from: 2026-01-01\n---\n\n# shared-standards-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-standards-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/shared-standards-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('Scope index frontmatter follows');
});

test('reports invalid follows value in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('invalid-scope-follows', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: 123\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter follows must be a core scope name or list of core scope names');
});

test('reports error when follows references a scope not in workspace', () => {
  const workspaceRoot = createWorkspace('follows-missing-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: nonexistent-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows references scope "nonexistent-core" which does not exist in the workspace');
});

test.each([[true], [false]])('does not report a missing follows target of an external scope (ignoreExternal=%s) [022.06]', (ignoreExternal) => {
  const workspaceRoot = createWorkspace(`follows-missing-scope-external-${ignoreExternal}`, {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md) `read-only`', ACTIVATION_LEGEND]),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: nonexistent-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal });

  expect(result.errors.join('\n')).not.toContain('nonexistent-core');
  expect(result.errors.join('\n')).not.toContain('022.06');
});

test('does not report a missing extends target of an external scope [022.06]', () => {
  const workspaceRoot = createWorkspace('extends-missing-scope-external', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md) `read-only`', ACTIVATION_LEGEND]),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: ghost-lib\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('ghost-lib');
});

test('still reports a missing follows target of an untagged scope that is in .filedist.lock (regression) [022.14]', () => {
  const workspaceRoot = createWorkspace('follows-missing-scope-lock-untagged', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: nonexistent-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.filedist.lock': '.xdrs/myteam/index.md|some-package|1.0.0\n',
  });

  expect(lintWorkspace(workspaceRoot).errors.join('\n')).toContain('follows references scope "nonexistent-core" which does not exist in the workspace');
});

test('accepts follows scope that exists in workspace', () => {
  const workspaceRoot = createWorkspace('follows-existing-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('follows references scope');
});

test('reports follows scope that is not core-type', () => {
  const workspaceRoot = createWorkspace('follows-non-core-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-domain](myarea-domain/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-domain\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-domain/index.md': '---\nscope-type: standard\nname: myarea-domain\ndescription: Domain scope, not a core scope.\napply-to: All domain teams\nvalid-from: 2026-01-01\n---\n\n# myarea-domain Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-domain/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-domain/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows references scope "myarea-domain" which is not a core-type scope');
});

test('reports core scope-type combined with another type [011.10]', () => {
  const workspaceRoot = createWorkspace('follows-multi-type-core-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core, standard\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('follows references scope');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-011.10-no-type-combination]');
});

test('reports scope index apply-to exceeding 30 words', () => {
  const workspaceRoot = createWorkspace('scope-apply-to-too-long', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: All backend frontend mobile data and infrastructure teams in the organization that build deploy operate or maintain services on the shared platform including external contractors working on integration projects and testing\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter apply-to must be 30 words or fewer');
});

test('reports scope index description exceeding 40 words', () => {
  const workspaceRoot = createWorkspace('scope-description-too-long', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: This scope description is intentionally too long in order to verify that the linter correctly reports an error when the description field of a scope index frontmatter contains more than forty words in total which is supposed to exceed the enforced word count limit for descriptions\napply-to: Test team\nvalid-from: 2026-01-01\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('Scope index frontmatter description must be 40 words or fewer');
});

test('reports related-scopes as unknown frontmatter field in scope index (field removed)', () => {
  const workspaceRoot = createWorkspace('scope-related-scopes-unknown-field', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nrelated-scopes: sibling-team\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('unknown field "related-scopes"');
});

test('accepts extends: single scope name in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('extends-single-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[shared](shared/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: shared\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared/index.md': '---\nscope-type: standard\nname: shared\ndescription: Shared policies.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Shared decision']),
    '.xdrs/shared/adrs/principles/001-team.md': teamXdrDocument('Shared decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.filter((e) => /\[_core-adr-policy-010\.\d+-extends-/.test(e)).join('\n')).toBe('');
});

test('accepts extends: multiple scopes comma-separated in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('extends-multiple-scopes', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[shared-a](shared-a/index.md)', '[shared-b](shared-b/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: shared-a, shared-b\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-a/index.md': '---\nscope-type: standard\nname: shared-a\ndescription: Shared A.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-a Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-a/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Shared A decision']),
    '.xdrs/shared-a/adrs/principles/001-team.md': teamXdrDocument('Shared A decision.'),
    '.xdrs/shared-b/index.md': '---\nscope-type: standard\nname: shared-b\ndescription: Shared B.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-b Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-b/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Shared B decision']),
    '.xdrs/shared-b/adrs/principles/001-team.md': teamXdrDocument('Shared B decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.filter((e) => /\[_core-adr-policy-010\.\d+-extends-/.test(e)).join('\n')).toBe('');
});

test('accepts extends: YAML list format in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('extends-yaml-list', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[shared-a](shared-a/index.md)', '[shared-b](shared-b/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends:\n  - shared-a\n  - shared-b\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-a/index.md': '---\nscope-type: standard\nname: shared-a\ndescription: Shared A.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-a Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-a/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Shared A decision']),
    '.xdrs/shared-a/adrs/principles/001-team.md': teamXdrDocument('Shared A decision.'),
    '.xdrs/shared-b/index.md': '---\nscope-type: standard\nname: shared-b\ndescription: Shared B.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-b Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-b/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Shared B decision']),
    '.xdrs/shared-b/adrs/principles/001-team.md': teamXdrDocument('Shared B decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.filter((e) => /\[_core-adr-policy-010\.\d+-extends-/.test(e)).join('\n')).toBe('');
});

test('reports extends: referencing a missing scope', () => {
  const workspaceRoot = createWorkspace('extends-missing-scope', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: nonexistent-scope\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.32-extends-mandatory-presence]');
  expect(result.errors.join('\n')).toContain('nonexistent-scope');
});

test('reports extends: self-reference in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('extends-self-reference', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: myteam\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.30-extends-no-self]');
});

test('reports extends: referencing reserved scope _local', () => {
  const workspaceRoot = createWorkspace('extends-reserved-local', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: _local\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.29-extends-reserved-scopes]');
});

test('reports extends: referencing reserved scope _core', () => {
  const workspaceRoot = createWorkspace('extends-reserved-core', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: _core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.29-extends-reserved-scopes]');
});

test('reports extends: cycle between two scopes', () => {
  const workspaceRoot = createWorkspace('extends-cycle', {
    '.xdrs/index.md': rootIndex(['[scope-a](scope-a/index.md)', '[scope-b](scope-b/index.md)']),
    '.xdrs/scope-a/index.md': '---\nscope-type: standard\nname: scope-a\ndescription: Scope A.\napply-to: Scope A\nvalid-from: 2026-01-01\nextends: scope-b\n---\n\n# scope-a Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/scope-a/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - A decision']),
    '.xdrs/scope-a/adrs/principles/001-team.md': teamXdrDocument('A decision.'),
    '.xdrs/scope-b/index.md': '---\nscope-type: standard\nname: scope-b\ndescription: Scope B.\napply-to: Scope B\nvalid-from: 2026-01-01\nextends: scope-a\n---\n\n# scope-b Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/scope-b/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - B decision']),
    '.xdrs/scope-b/adrs/principles/001-team.md': teamXdrDocument('B decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.31-extends-no-cycle]');
});

test('reports extends: and follows: referencing same scope (disjoint violation)', () => {
  const workspaceRoot = createWorkspace('extends-follows-overlap', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core\nextends: myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Core decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Core decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-010.28-extends-disjoint]');
});

test('reports extends-referenced scope missing from root index [022.01]', () => {
  const workspaceRoot = createWorkspace('extends-only-scope-not-in-index', {
    // shared-policies is NOT linked in the root index — it is only referenced via extends:
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: shared-policies\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-policies/index.md': '---\nscope-type: standard\nname: shared-policies\ndescription: Shared policies.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-policies Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-policies/adrs/index.md': teamAdrIndex(['- [001-shared](principles/001-shared.md) - Shared decision']),
    '.xdrs/shared-policies/adrs/principles/001-shared.md': teamXdrDocument('Shared decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  // shared-policies must still be linked in the root index (no extends exemption)
  expect(result.errors.filter((e) => e.includes('Root index is missing scope index link') && e.includes('shared-policies')).join('\n')).toContain('[_core-adr-policy-022.01-root-index-completeness]');
  expect(result.errors.join('\n')).toContain('add the line: [View scope shared-policies](shared-policies/index.md)');
  // No extends: validation errors should fire for the extends: field
  expect(result.errors.filter((e) => /\[_core-adr-policy-010\.\d+-extends-/.test(e)).join('\n')).toBe('');
});

test('does not warn when extends-referenced scope also appears in root index', () => {
  const workspaceRoot = createWorkspace('extends-scope-in-root-index', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[myteam](myteam/index.md)', '[shared-policies](shared-policies/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nextends: shared-policies\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/shared-policies/index.md': '---\nscope-type: standard\nname: shared-policies\ndescription: Shared policies.\napply-to: All teams\nvalid-from: 2026-01-01\n---\n\n# shared-policies Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/shared-policies/adrs/index.md': teamAdrIndex(['- [001-shared](principles/001-shared.md) - Shared decision']),
    '.xdrs/shared-policies/adrs/principles/001-shared.md': teamXdrDocument('Shared decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('[_core-adr-policy-010.35-extends-index]');
  expect(result.errors.join('\n')).not.toContain('_core-adr-policy-022');
});



test('reports duplicate entries in follows list', () => {
  const workspaceRoot = createWorkspace('follows-duplicate-entries', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows:\n  - myarea-core\n  - myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows has duplicate entry "myarea-core"');
});

test('reports duplicate entries in follows comma-separated list', () => {
  const workspaceRoot = createWorkspace('follows-comma-duplicate-entries', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core, myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('follows has duplicate entry "myarea-core"');
});

test('reports related-scopes that references the scope itself (field now removed, reports unknown field)', () => {
  const workspaceRoot = createWorkspace('related-scopes-self-reference', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nrelated-scopes: myteam\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('unknown field "related-scopes"');
});

test('reports duplicate entries in related-scopes list (field now removed, reports unknown field)', () => {
  const workspaceRoot = createWorkspace('related-scopes-duplicate-entries', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[sibling-team](sibling-team/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nrelated-scopes:\n  - sibling-team\n  - sibling-team\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/sibling-team/index.md': '---\nscope-type: standard\nname: sibling-team\ndescription: Sibling team.\napply-to: Sibling team\nvalid-from: 2026-01-01\n---\n\n# sibling-team Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/sibling-team/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/sibling-team/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('unknown field "related-scopes"');
});

test('reports related-scopes entry already in follows (field now removed, reports unknown field)', () => {
  const workspaceRoot = createWorkspace('related-scopes-follows-overlap', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)', '[myarea-core](myarea-core/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nfollows: myarea-core\nrelated-scopes: myarea-core\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
    '.xdrs/myarea-core/index.md': '---\nscope-type: core\nname: myarea-core\ndescription: Meta-governance for myarea.\napply-to: All myarea scopes\nvalid-from: 2026-01-01\n---\n\n# myarea-core Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myarea-core/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myarea-core/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('unknown field "related-scopes"');
});

test('reports orphan asset files not referenced by any document', () => {
  const workspaceRoot = createWorkspace('orphan-asset', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See ![used](.assets/used.png).'),
    '.xdrs/_local/adrs/principles/.assets/used.png': Buffer.alloc(0),
    '.xdrs/_local/adrs/principles/.assets/orphan.png': Buffer.alloc(0),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Orphan asset file');
  expect(result.errors.join('\n')).toContain('orphan.png');
  expect(result.errors.join('\n')).not.toContain('used.png');
});

test('does not report asset files that are referenced', () => {
  const workspaceRoot = createWorkspace('no-orphan-asset', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See ![img](.assets/diagram.png).'),
    '.xdrs/_local/adrs/principles/.assets/diagram.png': Buffer.alloc(0),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Orphan asset file');
});

test('reports orphan asset in articles .assets directory', () => {
  const workspaceRoot = createWorkspace('orphan-article-asset', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide article'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': [
      '# _local-adr-article-001: Guide',
      '',
      'See ![used](.assets/used.png).',
      ''
    ].join('\n'),
    '.xdrs/_local/adrs/principles/articles/.assets/used.png': Buffer.alloc(0),
    '.xdrs/_local/adrs/principles/articles/.assets/unused.jpg': Buffer.alloc(0),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Orphan asset file');
  expect(result.errors.join('\n')).toContain('unused.jpg');
  expect(result.errors.join('\n')).not.toContain('used.png');
});

test('does not report orphan asset errors for unlinked files in a skill package .assets directory', () => {
  const workspaceRoot = createWorkspace('skill-assets-not-orphan', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Test instructions.'),
    '.xdrs/_local/adrs/principles/skills/check-links/.assets/template.json': '{}',
    '.xdrs/_local/adrs/principles/skills/check-links/.assets/run.sh': 'echo run\n',
    '.xdrs/_local/adrs/principles/skills/check-links/.assets/node_modules/pkg/index.js': 'module.exports = {};\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Orphan asset file');
});

test('allows SKILL.md links to the shared skills .assets directory', () => {
  const workspaceRoot = createWorkspace('skill-shared-assets-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Follow [shared check](../.assets/shared-check.md).'),
    '.xdrs/_local/adrs/principles/skills/.assets/shared-check.md': '# Shared check\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Asset links in');
  expect(result.errors.join('\n')).not.toContain('Broken asset link');
});

test('reports SKILL.md links to another skill package .assets directory', () => {
  const workspaceRoot = createWorkspace('skill-other-assets-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links',
      '- [other-skill](principles/skills/other-skill/SKILL.md) - Other skill'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Use [template](../other-skill/.assets/template.md).'),
    '.xdrs/_local/adrs/principles/skills/other-skill/SKILL.md': skillDocument('Test instructions.').replace('name: check-links', 'name: other-skill'),
    '.xdrs/_local/adrs/principles/skills/other-skill/.assets/template.md': '# Template\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Asset links in');
});

test('reports unexpected directories inside a skill package', () => {
  const workspaceRoot = createWorkspace('unexpected-skill-package-directory', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check local links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Skill body.'),
    '.xdrs/_local/adrs/principles/skills/check-links/extras/note.txt': 'unexpected',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Unexpected directory in skill package');
  expect(result.errors.join('\n')).toContain('extras');
});

test('allows nested directories in .assets', () => {
  const workspaceRoot = createWorkspace('asset-subdir-allowed', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main-decision',
      'description: Test XDRS element',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'See ![img](.assets/grouped/used.png).',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
    '.xdrs/_local/adrs/principles/.assets/grouped/used.png': Buffer.alloc(0),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('.assets directory must be flat');
});

// ─── Multi-type scope-type tests ──────────────────────────────────────────────

/**
 * Create a minimal structured scope-type policy for use in multi-type tests.
 */
function structuredScopeTypePolicy(scopeName, num, typeName) {
  return [
    '---',
    `name: ${scopeName}-adr-policy-${num}-${typeName}-scope-type`,
    `description: Defines the ${typeName} scope type.`,
    'apply-to: All XDRS scopes',
    'valid-from: 2026-01-01',
    '---',
    '',
    `# ${scopeName}-adr-policy-${num}: ${typeName} scope type`,
    '',
    '## Context and Problem Statement',
    '',
    `Defines the ${typeName} scope type.`,
    '',
    '## Decision Outcome',
    '',
    `Use scope-type: ${typeName} when appropriate.`,
    '',
    '### Details',
    '',
    '#### 01-rule-example',
    '',
    `Scopes of type \`${typeName}\` MUST follow these conventions.`,
    ''
  ].join('\n');
}

/**
 * Returns file paths → content for a _core scope with structured scope-type policies.
 */
function coreWithStructuredScopeTypes(types) {
  const allTypes = Array.from(new Set(['core', ...types]));
  const files = {};
  const policyEntries = allTypes.map((t, i) => {
    const num = String(i + 1).padStart(3, '0');
    const fileName = t === '_local' ? `${num}-local-scope-type.md` : `${num}-${t}-scope-type.md`;
    files[`.xdrs/_core/adrs/principles/${fileName}`] = structuredScopeTypePolicy('_core', num, t);
    return `- [${num}-${t}-scope-type](principles/${fileName}) - ${t} scope type`;
  });
  files['.xdrs/_core/adrs/index.md'] = [
    '# _core ADR Index', '', 'Core ADRs for tests.', '', '## principles', '',
    ...policyEntries, ''
  ].join('\n');
  files['.xdrs/_core/index.md'] = [
    '---', 'scope-type: core', 'name: _core', 'description: Core framework scope for tests.',
    'apply-to: All XDRS scopes', 'valid-from: 2026-01-01', '---', '',
    '# _core Scope Overview', '', 'Framework scope for tests.', '', '[ADRs](adrs/index.md)', ''
  ].join('\n');
  return files;
}

test('accepts multi-type scope-type array (two types)', () => {
  const workspaceRoot = createWorkspace('multi-type-valid-two', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa, customb', 'name: my-scope',
      'description: Multi-type scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Multi-type.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes(['customa', 'customb']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('scope-type');
});

test('accepts single-type scope-type string (backward compat)', () => {
  const workspaceRoot = createWorkspace('single-type-compat', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa', 'name: my-scope',
      'description: Single-type scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Single type.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes(['customa']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('scope-type');
});

test('reports scope-type with only commas (all empty elements)', () => {
  const workspaceRoot = createWorkspace('multi-type-empty-elements', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: ,', 'name: my-scope',
      'description: Empty elements scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Empty.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('invalid characters');
});

test('reports duplicate values in scope-type list', () => {
  const workspaceRoot = createWorkspace('multi-type-duplicate', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa, customa', 'name: my-scope',
      'description: Dup-type scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Dup.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes(['customa']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('duplicate value "customa"');
});

test('reports invalid characters in scope-type list element', () => {
  const workspaceRoot = createWorkspace('multi-type-invalid-chars', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: valid-type, bad type!', 'name: my-scope',
      'description: Invalid char scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Invalid.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes(['valid-type']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('invalid characters');
});

test('reports when one type in array has no corresponding scope-type policy', () => {
  const workspaceRoot = createWorkspace('multi-type-missing-one', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa, missing-type', 'name: my-scope',
      'description: One missing type.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'One missing.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    ...coreWithStructuredScopeTypes(['customa']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('missing-type');
  expect(result.errors.join('\n')).toContain('has no corresponding');
});

test('detects cross-type cycle in multi-type array via parent chain', () => {
  // typea's parent is typeb, typeb's parent is typea — cross-type cycle via array
  const workspaceRoot = createWorkspace('multi-type-cross-cycle', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: typea, typeb', 'name: my-scope',
      'description: Cross-cycle scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Cross cycle.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': [
      '---', 'scope-type: core', 'name: _core', 'description: Core scope.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '', '# _core', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-typea-scope-type](principles/002-typea-scope-type.md) - typea',
      '- [003-typeb-scope-type](principles/003-typeb-scope-type.md) - typeb',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': structuredScopeTypePolicy('_core', '001', 'core'),
    // typea declares parent typeb
    '.xdrs/_core/adrs/principles/002-typea-scope-type.md': [
      '---', 'name: _core-adr-policy-002-typea-scope-type', 'description: typea.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# _core-adr-policy-002: typea scope type', '', '## Context and Problem Statement', '',
      'typea.', '', '## Decision Outcome', '', 'Use typea.', '', '### Details', '',
      '#### 01-parent-scope-type', '',
      'Instances inherit all rules from the `typeb` scope type.', ''
    ].join('\n'),
    // typeb declares parent typea — creates cycle
    '.xdrs/_core/adrs/principles/003-typeb-scope-type.md': [
      '---', 'name: _core-adr-policy-003-typeb-scope-type', 'description: typeb.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# _core-adr-policy-003: typeb scope type', '', '## Context and Problem Statement', '',
      'typeb.', '', '## Decision Outcome', '', 'Use typeb.', '', '### Details', '',
      '#### 01-parent-scope-type', '',
      'Instances inherit all rules from the `typea` scope type.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('cycle');
});

test('reports scope-type policy missing ### Details section', () => {
  const workspaceRoot = createWorkspace('scope-type-missing-details', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa', 'name: my-scope',
      'description: Custom scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Custom.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': [
      '---', 'scope-type: core', 'name: _core', 'description: Core scope.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '', '# _core', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-customa-scope-type](principles/002-customa-scope-type.md) - customa',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': structuredScopeTypePolicy('_core', '001', 'core'),
    // Missing ### Details section
    '.xdrs/_core/adrs/principles/002-customa-scope-type.md': [
      '---', 'name: _core-adr-policy-002-customa-scope-type', 'description: customa.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# _core-adr-policy-002: customa scope type', '', '## Context and Problem Statement', '',
      'Defines customa.', '', '## Decision Outcome', '', 'Use customa.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('"### Details"');
  expect(result.errors.join('\n')).toContain('11-def-scope-type-must-be-structured');
});

test('reports scope-type policy missing at least one #### NN-rulename block', () => {
  const workspaceRoot = createWorkspace('scope-type-missing-rule-block', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa', 'name: my-scope',
      'description: Custom scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Custom.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([]),
    '.xdrs/_core/index.md': [
      '---', 'scope-type: core', 'name: _core', 'description: Core scope.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '', '# _core', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/_core/adrs/index.md': [
      '# _core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-core-scope-type](principles/001-core-scope-type.md) - core type',
      '- [002-customa-scope-type](principles/002-customa-scope-type.md) - customa',
      ''
    ].join('\n'),
    '.xdrs/_core/adrs/principles/001-core-scope-type.md': structuredScopeTypePolicy('_core', '001', 'core'),
    // Has ### Details but no #### NN-rulename blocks
    '.xdrs/_core/adrs/principles/002-customa-scope-type.md': [
      '---', 'name: _core-adr-policy-002-customa-scope-type', 'description: customa.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# _core-adr-policy-002: customa scope type', '', '## Context and Problem Statement', '',
      'Defines customa.', '', '## Decision Outcome', '', 'Use customa.', '', '### Details', '',
      'No rule blocks here — just prose.', ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('at least one structured rule block');
  expect(result.errors.join('\n')).toContain('11-def-scope-type-must-be-structured');
});

test('reports local meta-policy missing ### Details section', () => {
  // Local meta-policy without structured format
  const workspaceRoot = createWorkspace('local-meta-policy-unstructured', {
    '.xdrs/index.md': rootIndex(['[my-scope](my-scope/index.md)']),
    '.xdrs/my-scope/index.md': [
      '---', 'scope-type: customa', 'name: my-scope',
      'description: Custom scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope Scope Overview', '', 'Custom.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-scope/adrs/index.md': teamAdrIndex([
      '- [001-core](principles/001-core.md) - local meta-policy'
    ]),
    // Local meta-policy without ### Details
    '.xdrs/my-scope/adrs/principles/001-core.md': [
      '---', 'name: my-scope-adr-policy-001-core', 'description: Local meta-policy.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-scope-adr-policy-001: local meta', '', '## Context and Problem Statement', '',
      'Local conventions.', '', '## Decision Outcome', '', 'Use local conventions.', ''
    ].join('\n'),
    ...coreWithStructuredScopeTypes(['customa']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('"### Details"');
  expect(result.errors.join('\n')).toContain('19-local-must-be-structured');
});

test('reports policy in non-_core core-type scope missing structured format', () => {
  const workspaceRoot = createWorkspace('core-scope-policy-unstructured', {
    '.xdrs/index.md': rootIndex(['[my-core](my-core/index.md)']),
    '.xdrs/my-core/index.md': [
      '---', 'scope-type: core', 'name: my-core',
      'description: Core scope.', 'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-core Scope Overview', '', 'Core.', '', '[ADRs](adrs/index.md)', ''
    ].join('\n'),
    '.xdrs/my-core/adrs/index.md': [
      '# my-core ADR Index', '', 'Core ADRs.', '', '## principles', '',
      '- [001-standard-scope-type](principles/001-standard-scope-type.md) - standard type',
      ''
    ].join('\n'),
    // Policy without ### Details in a core-type scope that is not _core
    '.xdrs/my-core/adrs/principles/001-standard-scope-type.md': [
      '---', 'name: my-core-adr-policy-001-standard-scope-type', 'description: Standard type.',
      'apply-to: All', 'valid-from: 2026-01-01', '---', '',
      '# my-core-adr-policy-001: standard scope type', '', '## Context and Problem Statement', '',
      'Defines standard.', '', '## Decision Outcome', '', 'Use standard.', ''
    ].join('\n'),
    ...coreWithStructuredScopeTypes([]),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).toContain('"### Details"');
  expect(result.errors.join('\n')).toContain('12-def-core-scope-policies-must-be-structured');
});

test('does not require structured format for _core scope policies (exempt)', () => {
  // _core scope is exempt from rule 08c (all-policies-in-core-type-scope check)
  // The existing coreWithScopeTypes helper creates unstructured policies in _core
  // — this test verifies _core is NOT checked for 08c
  const workspaceRoot = createWorkspace('core-scope-exempt', {
    '.xdrs/index.md': rootIndex(),
    ...coreWithScopeTypes([]),  // intentionally unstructured - _core is exempt from 08c
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.join('\n')).not.toContain('12-def-core-scope-policies-must-be-structured');
});

// ─── compiled scope-type checks ───────────────────────────────────────────────

function compiledScopeIndex() {
  return [
    '---',
    'scope-type: compiled',
    'name: my-compiled',
    'description: Compiled scope for tests.',
    'apply-to: All consumers of compiled content',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# my-compiled Scope Overview',
    '',
    'Compiled scope for tests.',
    '',
    '[ADRs](adrs/index.md)',
    ''
  ].join('\n');
}

function compiledAdrIndex(entries) {
  return [
    '# my-compiled ADR Index',
    '',
    'Compiled ADRs for tests.',
    '',
    '## principles',
    '',
    ...entries,
    ''
  ].join('\n');
}

function validCompiledPolicy() {
  return [
    '---',
    'name: my-compiled-adr-policy-001-a01',
    'description: Compiled test policy.',
    'apply-to: All teams',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# my-compiled-adr-policy-001: A01',
    '',
    '## Context and Problem Statement',
    '',
    'External source defines this requirement.',
    '',
    '## Decision Outcome',
    '',
    'Follow the rule.',
    '',
    '### Details',
    '',
    '#### 01-rule',
    '',
    'MUST comply.',
    '',
    '## Source',
    '',
    '- source-1/standards/a01.md',
    ''
  ].join('\n');
}

function validCompiledMetaPolicy() {
  return [
    '---',
    'name: my-compiled-adr-policy-001-core',
    'description: Compilation meta-policy for adrs.',
    'apply-to: Compilation process for this scope',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# my-compiled-adr-policy-001: core',
    '',
    '## Context and Problem Statement',
    '',
    'Defines compilation configuration.',
    '',
    '## Decision Outcome',
    '',
    'Use the configured sources.',
    '',
    '### Details',
    '',
    '#### 01-rule',
    '',
    'MUST use configured sources.',
    '',
    '## Sources',
    '',
    '- [web] example-standards: https://example.com/standards',
    '',
    '## Selectors',
    '',
    '- Include all requirement sections.',
    '',
    '## Sync Settings',
    '',
    '- Source re-sync period days: 30',
    ''
  ].join('\n');
}

test('reports policy in compiled scope missing structured format', () => {
  const workspaceRoot = createWorkspace('compiled-scope-policy-unstructured', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-a01](principles/001-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': [
      '---',
      'name: my-compiled-adr-policy-001-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"### Details"');
  expect(result.errors.join('\n')).toContain('019.04-structured-format-required');
});

test('reports compiled policy missing ## Source section', () => {
  const workspaceRoot = createWorkspace('compiled-scope-missing-source', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-a01](principles/001-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': [
      '---',
      'name: my-compiled-adr-policy-001-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Compiled policy must include a "## Source" section');
  expect(result.errors.join('\n')).toContain('019.10-source-section');
});

test('reports compiled policy with markdown links in ## Source section', () => {
  const workspaceRoot = createWorkspace('compiled-scope-source-md-links', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-a01](principles/001-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': [
      '---',
      'name: my-compiled-adr-policy-001-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- [source-1/a01.md](source-1/a01.md)',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"## Source" section must not use markdown links');
  expect(result.errors.join('\n')).toContain('019.10-source-section');
});

test('accepts valid compiled policy with ## Source section and no markdown links', () => {
  const workspaceRoot = createWorkspace('compiled-scope-valid', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-a01](principles/001-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': validCompiledPolicy(),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('019');
});

test('reports compiled scope meta-policy missing ## Sources section', () => {
  const workspaceRoot = createWorkspace('compiled-meta-missing-sources', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Selectors',
      '',
      '- Include requirement sections.',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"## Sources" section');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('reports compiled scope meta-policy missing ## Selectors section', () => {
  const workspaceRoot = createWorkspace('compiled-meta-missing-selectors', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Sources',
      '',
      '- [web] https://example.com/standards',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"## Selectors" section');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('reports compiled scope meta-policy missing ## Sync Settings section', () => {
  const workspaceRoot = createWorkspace('compiled-meta-missing-sync-settings', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Sources',
      '',
      '- [web] example-standards: https://example.com/standards',
      '',
      '## Selectors',
      '',
      '- Include requirement sections.',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"## Sync Settings" section');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('reports missing Source re-sync period days in ## Sync Settings', () => {
  const workspaceRoot = createWorkspace('compiled-meta-missing-resync-period', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Sources',
      '',
      '- [web] example-standards: https://example.com/standards',
      '',
      '## Selectors',
      '',
      '- Include requirement sections.',
      '',
      '## Sync Settings',
      '',
      '- Source storage: temporary',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"Source re-sync period days: N" bullet with a positive integer');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('reports invalid Source storage value in ## Sync Settings', () => {
  const workspaceRoot = createWorkspace('compiled-meta-invalid-storage-value', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Sources',
      '',
      '- [web] example-standards: https://example.com/standards',
      '',
      '## Selectors',
      '',
      '- Include requirement sections.',
      '',
      '## Sync Settings',
      '',
      '- Source re-sync period days: 30',
      '- Source storage: permanent',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"Source storage" value must be "temporary" if present');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('reports compiled scope ## Sources bullet missing NAME slug', () => {
  const workspaceRoot = createWorkspace('compiled-meta-sources-missing-name', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': [
      '---',
      'name: my-compiled-adr-policy-001-core',
      'description: Compilation meta-policy.',
      'apply-to: Compilation process',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-001: core',
      '',
      '## Context and Problem Statement',
      '',
      'Defines compilation config.',
      '',
      '## Decision Outcome',
      '',
      'Use configured sources.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST use configured sources.',
      '',
      '## Sources',
      '',
      '- [web] https://example.com/standards',
      '',
      '## Selectors',
      '',
      '- Include requirement sections.',
      '',
      '## Sync Settings',
      '',
      '- Source re-sync period days: 30',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must include a NAME slug');
  expect(result.errors.join('\n')).toContain('019.07-compilation-meta-policy');
});

test('accepts valid compiled scope meta-policy with required sections', () => {
  const workspaceRoot = createWorkspace('compiled-meta-valid', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy',
      '- [002-a01](principles/002-a01.md) - A01'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': validCompiledMetaPolicy(),
    '.xdrs/my-compiled/adrs/principles/002-a01.md': [
      '---',
      'name: my-compiled-adr-policy-002-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-adr-policy-002: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '### Details',
      '',
      '#### 01-rule',
      '',
      'MUST comply.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('019');
});

test('skips ## Source check for local meta-policy files in compiled scope', () => {
  const workspaceRoot = createWorkspace('compiled-meta-no-source-required', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': validCompiledMetaPolicy(),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Compiled policy must include a "## Source" section');
});

test('does not report orphan asset errors for files under .assets/sources in a compiled scope', () => {
  const workspaceRoot = createWorkspace('compiled-sources-orphan-exempt', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': validCompiledMetaPolicy(),
    '.xdrs/my-compiled/adrs/principles/.assets/sources/example-standards/source.md': [
      '# Source',
      '',
      'last-fetch-timestamp: 2026-01-01 10:00:00',
      'last-compilation-timestamp: 2026-01-01 10:05:00',
      ''
    ].join('\n'),
    '.xdrs/my-compiled/adrs/principles/.assets/sources/example-standards/raw-standard.md': '# Raw fetched content\n',
    '.xdrs/my-compiled/adrs/principles/.assets/unused.png': Buffer.alloc(0),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('raw-standard.md');
  expect(result.errors.join('\n')).not.toContain('019.12-source-storage-and-tracking');
  expect(result.errors.join('\n')).toContain('Orphan asset file');
  expect(result.errors.join('\n')).toContain('unused.png');
});

test('reports missing source.md tracking file in a compiled source snapshot folder', () => {
  const workspaceRoot = createWorkspace('compiled-sources-missing-tracking-file', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': validCompiledMetaPolicy(),
    '.xdrs/my-compiled/adrs/principles/.assets/sources/example-standards/raw-standard.md': '# Raw fetched content\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must contain a "source.md" tracking file');
  expect(result.errors.join('\n')).toContain('019.12-source-storage-and-tracking');
});

test('reports malformed source.md tracking file content', () => {
  const workspaceRoot = createWorkspace('compiled-sources-malformed-tracking-file', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex([
      '- [001-core](principles/001-core.md) - meta-policy'
    ]),
    '.xdrs/my-compiled/adrs/principles/001-core.md': validCompiledMetaPolicy(),
    '.xdrs/my-compiled/adrs/principles/.assets/sources/example-standards/source.md': [
      'last-fetch-timestamp: not-a-date',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must start with a "# Source" heading');
  expect(result.errors.join('\n')).toContain('must include a "last-compilation-timestamp:" line');
  expect(result.errors.join('\n')).toContain('must match "YYYY-MM-DD HH:MM:SS"');
  expect(result.errors.join('\n')).toContain('019.12-source-storage-and-tracking');
});

test('reports document linking directly into a compiled-source snapshot path', () => {
  const workspaceRoot = createWorkspace('source-snapshot-link-forbidden', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [raw source](.assets/sources/example-standards/raw-standard.md).'),
    '.xdrs/_local/adrs/principles/.assets/sources/example-standards/raw-standard.md': '# Raw fetched content\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must not link directly to compiled-source snapshot content');
  expect(result.errors.join('\n')).toContain('019.14-source-documents-not-authoritative');
});

test('enforces compiled scope checks when scope-type is comma-separated with compiled', () => {
  const workspaceRoot = createWorkspace('compiled-multi-type-checks', {
    '.xdrs/index.md': rootIndex(['[my-compiled-scope](my-compiled-scope/index.md)']),
    '.xdrs/my-compiled-scope/index.md': [
      '---',
      'scope-type: compiled, standard',
      'name: my-compiled-scope',
      'description: Compiled standard scope for tests.',
      'apply-to: All consumers',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-scope Scope Overview',
      '',
      'Compiled standard.',
      '',
      '[ADRs](adrs/index.md)',
      ''
    ].join('\n'),
    '.xdrs/my-compiled-scope/adrs/index.md': [
      '# my-compiled-scope ADR Index', '', 'ADRs.', '', '## principles', '',
      '- [001-a01](principles/001-a01.md) - A01', ''
    ].join('\n'),
    '.xdrs/my-compiled-scope/adrs/principles/001-a01.md': [
      '---',
      'name: my-compiled-scope-adr-policy-001-a01',
      'description: Compiled test policy.',
      'apply-to: All teams',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# my-compiled-scope-adr-policy-001: A01',
      '',
      '## Context and Problem Statement',
      '',
      'External source.',
      '',
      '## Decision Outcome',
      '',
      'Follow rule.',
      '',
      '## Source',
      '',
      '- source-1/a01.md',
      ''
    ].join('\n'),
    ...coreWithStructuredScopeTypes(['standard', 'compiled']),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('"### Details"');
  expect(result.errors.join('\n')).toContain('019.04-structured-format-required');
});


function localScopeIndex() {
  return [
    '---',
    'scope-type: _local',
    'name: _local',
    'description: Local scope for tests.',
    'apply-to: Test workspace only',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# _local Scope Overview',
    '',
    'Local scope for tests.',
    '',
    '[ADRs](adrs/index.md)',
    ''
  ].join('\n');
}

/**
 * Returns an object of file paths → content for a minimal `_core` scope containing
 * stub scope-type definition policies for each listed type name.
 * Always includes 'core' so _core can validate itself.
 */
function coreWithScopeTypes(types) {
  const allTypes = Array.from(new Set(['core', ...types]));
  const files = {};
  const policyEntries = allTypes.map((t, i) => {
    const num = String(i + 1).padStart(3, '0');
    // _local uses 'local' in filename (no underscore allowed in NUMBERED_FILE_RE)
    const fileName = t === '_local' ? `${num}-local-scope-type.md` : `${num}-${t}-scope-type.md`;
    files[`.xdrs/_core/adrs/principles/${fileName}`] = [
      '---',
      `name: _core-adr-policy-${num}-${t}-scope-type`,
      `description: Defines the ${t} scope type.`,
      'apply-to: All XDRS scopes',
      'valid-from: 2026-01-01',
      '---',
      '',
      `# _core-adr-policy-${num}: ${t} scope type`,
      '',
      '## Context and Problem Statement',
      '',
      `Defines the ${t} scope type.`,
      '',
      '## Decision Outcome',
      '',
      `Use scope-type: ${t} when appropriate.`,
      ''
    ].join('\n');
    return `- [${num}-${t}-scope-type](principles/${fileName}) - ${t} scope type`;
  });
  files['.xdrs/_core/adrs/index.md'] = [
    '# _core ADR Index',
    '',
    'Core ADRs for tests.',
    '',
    '## principles',
    '',
    ...policyEntries,
    ''
  ].join('\n');
  files['.xdrs/_core/index.md'] = [
    '---',
    'scope-type: core',
    'name: _core',
    'description: Core framework scope for tests.',
    'apply-to: All XDRS scopes',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# _core Scope Overview',
    '',
    'Framework scope for tests.',
    '',
    '[ADRs](adrs/index.md)',
    ''
  ].join('\n');
  return files;
}

function teamScopeIndex() {
  return [
    '---',
    'scope-type: standard',
    'name: myteam',
    'description: Team scope for tests.',
    'apply-to: Test team only',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# myteam Scope Overview',
    '',
    'Team scope for tests.',
    '',
    '[ADRs](adrs/index.md)',
    ''
  ].join('\n');
}

function teamAdrIndex(entries) {
  return [
    '# myteam ADR Index',
    '',
    'Team ADRs for tests.',
    '',
    '## principles',
    '',
    ...entries,
    ''
  ].join('\n');
}

function teamXdrDocument(body) {
  return [
    '---',
    'name: myteam-adr-policy-001-team',
    'description: Team test XDRS element',
    '---',
    '',
    '# myteam-adr-policy-001: Team decision',
    '',
    '## Context and Problem Statement',
    '',
    body,
    '',
    '## Decision Outcome',
    '',
    'Test decision outcome.',
    ''
  ].join('\n');
}

function createWorkspace(name, files) {
  const workspaceRoot = path.join(tmpRoot, name);
  fs.mkdirSync(workspaceRoot, { recursive: true });

  // Detect all scope-type values used in the files being created.
  // If any non-_local scope types are present and _core is not already included,
  // auto-inject a minimal _core scope with the required scope-type policy stubs.
  const scopeTypeValues = new Set();
  for (const content of Object.values(files)) {
    if (typeof content !== 'string') continue;
    const matches = content.matchAll(/^scope-type:\s*(.+)$/gm);
    for (const m of matches) {
      const t = m[1].trim();
      if (t !== '_local') scopeTypeValues.add(t);
    }
  }
  const hasCoreScope = Object.keys(files).some((p) => p.includes('/_core/'));
  if (scopeTypeValues.size > 0 && !hasCoreScope) {
    const coreFiles = coreWithScopeTypes([...scopeTypeValues]);
    Object.assign(files, coreFiles);
  }

  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(workspaceRoot, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }

  return workspaceRoot;
}

function rootIndex(extraScopeLinks) {
  const lines = [
    '# XDRS Index',
    '',
    '## Scope Indexes',
    '',
    'XDRS scopes listed last override the ones listed first',
    '',
  ];
  if (extraScopeLinks) {
    lines.push(...extraScopeLinks, '');
  }
  lines.push(
    '### _local (reserved)',
    '',
    'Read _local scope index at `_local/index.md` when it exists.',
  );
  return lines.join('\n');
}

function localAdrIndex(entries) {
  return [
    '# _local ADR Index',
    '',
    'Local ADRs for tests.',
    '',
    '## principles',
    '',
    ...entries,
    ''
  ].join('\n');
}

function xdrDocument(body) {
  return [
    '---',
    'name: _local-adr-policy-001-main',
    'description: Test XDRS element',
    'apply-to: All scopes',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# _local-adr-policy-001: Main decision',
    '',
    '## Context and Problem Statement',
    '',
    body,
    '',
    '## Decision Outcome',
    '',
    'Test decision outcome.',
    ''
  ].join('\n');
}

function skillDocument(body) {
  return [
    '---',
    'name: check-links',
    'description: Test skill document',
    '---',
    '',
    '# Test skill',
    '',
    '## Overview',
    '',
    'Test skill overview.',
    '',
    '## Instructions',
    '',
    body,
    ''
  ].join('\n');
}

function fullSkillDocument(overrides = {}) {
  const {
    omitInputs = false,
    omitInputsOptional = false,
    swapInputsOrder = false,
    inputsRequired = '- A file path to scan',
    inputsOptional = '- None',
    runtimeRequirements = null,
    omitOutputs = false,
    omitOutputsChanges = false,
    outputsContents = '- A list of broken links',
    outputsChanges = '- None',
    omitHaltConditions = false,
    haltConditions = '- None',
    userInteraction = null,
  } = overrides;

  const lines = ['---', 'name: check-links', 'description: Test skill document', '---', '', '## Overview', '', 'Test skill overview.', ''];

  if (!omitInputs) {
    lines.push('### Inputs', '');
    if (omitInputsOptional) {
      lines.push('#### Required', inputsRequired, '');
    } else if (swapInputsOrder) {
      lines.push('#### Optional', inputsOptional, '', '#### Required', inputsRequired, '');
    } else {
      lines.push('#### Required', inputsRequired, '', '#### Optional', inputsOptional, '');
    }
  }

  if (!omitOutputs) {
    lines.push('### Outputs', '');
    if (omitOutputsChanges) {
      lines.push('#### Contents', outputsContents, '');
    } else {
      lines.push('#### Contents', outputsContents, '', '#### Changes', outputsChanges, '');
    }
  }

  if (!omitHaltConditions) {
    lines.push('### Halt Conditions', '', haltConditions, '');
  }

  if (userInteraction !== null) {
    lines.push('### User Interaction', '', userInteraction, '');
  }

  if (runtimeRequirements !== null) {
    lines.push('### Runtime Requirements', '', runtimeRequirements, '');
  }

  lines.push('## Instructions', '', 'Test instructions.', '');

  lines.push(
    '## Anti-Patterns',
    '',
    '- **Mistake:** First mistake. **Why it happens:** Reason. **Instead:** Fix.',
    '- **Mistake:** Second mistake. **Why it happens:** Reason. **Instead:** Fix.',
    '- **Mistake:** Third mistake. **Why it happens:** Reason. **Instead:** Fix.',
    ''
  );

  return lines.join('\n');
}

test('accepts a custom root folder name as the XDRS root when it contains index.md', () => {
  const doc = [
    '---',
    'name: _local-adr-policy-001-main-decision',
    'description: Test XDRS element',
    'apply-to: All scopes',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# _local-adr-policy-001: Main decision',
    '',
    '## Context and Problem Statement',
    '',
    'Custom root body.',
    '',
    '## Decision Outcome',
    '',
    'Test decision outcome.',
    ''
  ].join('\n');
  const workspaceRoot = createWorkspace('custom-root-folder', {
    'my-decisions/index.md': rootIndex(),
    'my-decisions/_local/index.md': localScopeIndex(),
    'my-decisions/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    'my-decisions/_local/adrs/principles/001-main.md': doc,
  });

  const result = lintWorkspace(path.join(workspaceRoot, 'my-decisions'));

  expect(result.errors).toHaveLength(0);
  expect(result.xdrsRoot).toBe(path.join(workspaceRoot, 'my-decisions'));
});

test('falls back to .xdrs subdirectory when given path has no index.md', () => {
  const doc = [
    '---',
    'name: _local-adr-policy-001-main-decision',
    'description: Test XDRS element',
    'apply-to: All scopes',
    'valid-from: 2026-01-01',
    '---',
    '',
    '# _local-adr-policy-001: Main decision',
    '',
    '## Context and Problem Statement',
    '',
    'Fallback body.',
    '',
    '## Decision Outcome',
    '',
    'Test decision outcome.',
    ''
  ].join('\n');
  const workspaceRoot = createWorkspace('fallback-to-xdrs', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': doc,
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors).toHaveLength(0);
  expect(result.xdrsRoot).toBe(path.join(workspaceRoot, '.xdrs'));
});

// ─── Emoji checks ─────────────────────────────────────────────────────────────

test('reports emoji in XDRS element body', () => {
  const workspaceRoot = createWorkspace('xdrs-element-emoji-body', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('This is great \uD83C\uDF89'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy must not contain emojis');
});

test('does not report emoji inside a code block in XDRS element documents', () => {
  const workspaceRoot = createWorkspace('xdrs-element-emoji-in-code-block', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('```\necho "hello \uD83C\uDF89"\n```'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('must not contain emojis');
});

// ─── Policy research section checks ───────────────────────────────────────────

function lintPolicyBody(name, body) {
  const workspaceRoot = createWorkspace(name, {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument(body),
  });
  return lintWorkspace(workspaceRoot).errors.join('\n');
}

test('reports a Considered Options section in a Policy', () => {
  const errors = lintPolicyBody('policy-considered-options', 'Context.\n\n## Considered Options\n\n* (CHOSEN) **A** - reason');

  expect(errors).toContain('Policy must not contain a "## Considered Options" section');
});

test('does not report Considered Options inside a code block in a Policy', () => {
  const errors = lintPolicyBody('policy-considered-options-code', '```markdown\n## Considered Options\n```');

  expect(errors).not.toContain('Considered Options');
});

test('accepts a valid Related Researches section in a Policy', () => {
  const errors = lintPolicyBody('policy-related-researches-valid', 'Context.\n\n## Related Researches\n\n- [Options study](https://example.com/study) - Compares three storage engines by cost and latency');

  expect(errors).not.toContain('Related Researches');
});

test('reports a Related Researches entry without a summary', () => {
  const errors = lintPolicyBody('policy-related-researches-no-summary', 'Context.\n\n## Related Researches\n\n- [Options study](https://example.com/study)');

  expect(errors).toContain('entries must be list items formatted as');
});

test('reports a Related Researches entry that is not a list item', () => {
  const errors = lintPolicyBody('policy-related-researches-prose', 'Context.\n\n## Related Researches\n\nSee the options study.');

  expect(errors).toContain('entries must be list items formatted as');
});

test('reports a Related Researches summary with 20 or more words', () => {
  const summary = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ');
  const errors = lintPolicyBody('policy-related-researches-long', `Context.\n\n## Related Researches\n\n- [Options study](https://example.com/study) - ${summary}`);

  expect(errors).toContain('summary must have fewer than 20 words');
});

test('accepts a Related Researches summary with 19 words', () => {
  const summary = Array.from({ length: 19 }, (_, i) => `w${i}`).join(' ');
  const errors = lintPolicyBody('policy-related-researches-19', `Context.\n\n## Related Researches\n\n- [Options study](https://example.com/study) - ${summary}`);

  expect(errors).not.toContain('Related Researches');
});

test('reports an empty Related Researches section in a Policy', () => {
  const errors = lintPolicyBody('policy-related-researches-empty', 'Context.\n\n## Related Researches\n');

  expect(errors).toContain('"## Related Researches" section must not be empty');
});

test('reports emoji in SKILL.md', () => {
  const workspaceRoot = createWorkspace('skill-emoji', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Step 1: do something \u2705'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill must not contain emojis');
});

test('reports emoji in article document', () => {
  const workspaceRoot = createWorkspace('article-emoji', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': articleDocument('Nice overview \uD83D\uDE80'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Article must not contain emojis');
});

test('reports emoji in research document', () => {
  const workspaceRoot = createWorkspace('research-emoji', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument('Some finding \uD83D\uDD2C', 'Question: Is this right?'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Research must not contain emojis');
});

test('reports emoji in initiative document', () => {
  const workspaceRoot = createWorkspace('initiative-emoji', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': initiativeDocument('Great initiative \uD83C\uDFAF'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Initiative must not contain emojis');
});

test('reports invalid initiative file name', () => {
  const workspaceRoot = createWorkspace('initiative-invalid-name', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [myinitiative](principles/initiatives/myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/myinitiative.md': initiativeDocument('Body text.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Invalid initiative file name');
});

test('reports invalid initiative file name for uppercase characters', () => {
  const workspaceRoot = createWorkspace('initiative-uppercase-name', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-MyInitiative](principles/initiatives/001-MyInitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-MyInitiative.md': initiativeDocument('Body text.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Invalid initiative file name');
});

test('reports duplicate initiative number', () => {
  const workspaceRoot = createWorkspace('initiative-duplicate-number', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-first](principles/initiatives/001-first.md) - First initiative',
      '- [001-second](principles/initiatives/001-second.md) - Second initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-first.md': initiativeDocument('First body.'),
    '.xdrs/_local/adrs/principles/initiatives/001-second.md': initiativeDocument('Second body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Duplicate initiative number 001');
});

test('reports initiative title not matching expected header format', () => {
  const workspaceRoot = createWorkspace('initiative-bad-header', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': [
      '# Wrong header',
      '',
      '## Executive Summary',
      '',
      'Summary.',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Proposed Solution',
      '',
      'We will fix it.',
      '',
      'Expected end date: 2026-12-31',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Initiative title must start with "# _local-adr-initiative-001:"');
});

test('reports missing Expected end date in initiative document', () => {
  const workspaceRoot = createWorkspace('initiative-missing-end-date', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': [
      '# _local-adr-initiative-001: My initiative',
      '',
      '## Executive Summary',
      '',
      'Summary.',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Proposed Solution',
      '',
      'We will fix it.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Initiative must include an Expected end date: field');
});

test('reports duplicate Expected end date in initiative document', () => {
  const workspaceRoot = createWorkspace('initiative-duplicate-end-date', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': [
      '# _local-adr-initiative-001: My initiative',
      '',
      '## Executive Summary',
      '',
      'Summary.',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Proposed Solution',
      '',
      'We will fix it.',
      '',
      'Expected end date: 2026-12-31',
      'Expected end date: 2027-01-15',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Initiative must not repeat Expected end date');
});

test('reports invalid Expected end date format in initiative document', () => {
  const workspaceRoot = createWorkspace('initiative-invalid-end-date', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': [
      '# _local-adr-initiative-001: My initiative',
      '',
      '## Executive Summary',
      '',
      'Summary.',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Proposed Solution',
      '',
      'We will fix it.',
      '',
      'Expected end date: 12/31/2026',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Initiative Expected end date: must be a valid ISO date');
});

test('reports Expected end date outside Proposed Solution in initiative document', () => {
  const workspaceRoot = createWorkspace('initiative-misplaced-end-date', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative'
    ]),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': [
      '# _local-adr-initiative-001: My initiative',
      '',
      '## Executive Summary',
      '',
      'Summary.',
      '',
      'Expected end date: 2026-12-31',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Proposed Solution',
      '',
      'We will fix it.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Expected end date: field must be inside the "## Proposed Solution" section');
});

// ─── Name / description length ────────────────────────────────────────────────

test('reports XDRS element frontmatter name exceeding 64 characters', () => {
  const longName = '_local-adr-policy-001-' + 'a'.repeat(50);
  const workspaceRoot = createWorkspace('xdrs-element-name-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      `name: ${longName}`,
      'description: Test XDRS element',
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter name must be 64 characters or fewer');
});

test('reports XDRS element frontmatter description exceeding 1024 characters', () => {
  const workspaceRoot = createWorkspace('xdrs-element-description-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': [
      '---',
      'name: _local-adr-policy-001-main',
      `description: ${'x'.repeat(1025)}`,
      '---',
      '',
      '# _local-adr-policy-001: Main decision',
      '',
      '## Context and Problem Statement',
      '',
      'Test body.',
      '',
      '## Decision Outcome',
      '',
      'Test decision outcome.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter description must be 1024 characters or fewer');
});

test('reports SKILL.md frontmatter name exceeding 64 characters', () => {
  const longName = 'check-links-' + 'a'.repeat(60);
  const workspaceRoot = createWorkspace('skill-name-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      `name: ${longName}`,
      'description: Test skill document',
      '---',
      '',
      '## Overview',
      '',
      'Overview.',
      '',
      '## Instructions',
      '',
      'Instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('SKILL.md frontmatter name must be 64 characters or fewer');
});

test('reports SKILL.md frontmatter description exceeding 1024 characters', () => {
  const workspaceRoot = createWorkspace('skill-description-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': [
      '---',
      'name: check-links',
      `description: ${'x'.repeat(1025)}`,
      '---',
      '',
      '## Overview',
      '',
      'Overview.',
      '',
      '## Instructions',
      '',
      'Instructions.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('SKILL.md frontmatter description must be 1024 characters or fewer');
});

// ─── Word count ───────────────────────────────────────────────────────────────

test('reports XDRS element document exceeding 2600 word limit', () => {
  const longBody = ('word '.repeat(2601)).trimEnd();
  const workspaceRoot = createWorkspace('xdrs-element-too-many-words', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument(longBody),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy exceeds maximum word count of 2600');
});

test('reports article exceeding 8000 word limit', () => {
  const longBody = ('word '.repeat(8001)).trimEnd();
  const workspaceRoot = createWorkspace('article-too-many-words', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': articleDocument(longBody),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Article exceeds maximum word count of 8000');
});

test('reports research exceeding 5000 word limit', () => {
  const longBody = ('word '.repeat(5001)).trimEnd();
  const workspaceRoot = createWorkspace('research-too-many-words', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument(longBody, 'Question: What is the answer?'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Research exceeds maximum word count of 5000');
});

test('reports SKILL.md exceeding 7000 word limit', () => {
  const longBody = ('word '.repeat(7001)).trimEnd();
  const workspaceRoot = createWorkspace('skill-too-many-words', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument(longBody),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Skill exceeds maximum word count of 7000');
});

// ─── Files outside .assets in skill package root ────────────────────────────

test('passes when extra files exist at skill package root', () => {
  const workspaceRoot = createWorkspace('extra-skill-file', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [check-links](principles/skills/check-links/SKILL.md) - Check links'
    ]),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillDocument('Body.'),
    '.xdrs/_local/adrs/principles/skills/check-links/extra.md': 'Allowed extra file',
    '.xdrs/_local/adrs/principles/skills/check-links/schema.json': '{"type":"object"}',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('extra.md');
  expect(result.errors.join('\n')).not.toContain('schema.json');
});

// ─── Research Question: in Introduction ──────────────────────────────────────

test('reports research ## Introduction missing Question: line', () => {
  const workspaceRoot = createWorkspace('research-no-question', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument('No question here.', null),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Research ## Introduction must contain a "Question:" line');
});

test('passes when research ## Introduction contains Question: line', () => {
  const workspaceRoot = createWorkspace('research-with-question', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument('Some context.', 'Question: Is this the right approach?'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Research ## Introduction must contain');
});

// ─── Slide / Presentation checks ─────────────────────────────────────────────

test('passes for valid slide file in .assets with marp frontmatter and backlink', () => {
  const workspaceRoot = createWorkspace('marp-valid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': slideDocument('[Parent](../001-main.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  const slideErrors = result.errors.filter((e) => /\bSlide\b/.test(e) || /\bSlide\b/i.test(e) && e.includes('slides'));
  expect(slideErrors).toHaveLength(0);
});

test('reports slide file missing marp: true in frontmatter', () => {
  const workspaceRoot = createWorkspace('slide-no-marp', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': [
      '---',
      'theme: default',
      '---',
      '',
      '# Slides',
      '',
      '[Parent](../001-main.md)',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide frontmatter must include marp: true as the first key');
});

test('reports slide file with marp: true not as the first frontmatter key', () => {
  const workspaceRoot = createWorkspace('slide-marp-not-first', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': [
      '---',
      'theme: default',
      'marp: true',
      '---',
      '',
      '# Slides',
      '',
      '[Parent](../001-main.md)',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide frontmatter must include marp: true as the first key');
});

test('reports slide file without any frontmatter', () => {
  const workspaceRoot = createWorkspace('slide-no-frontmatter', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': '# Slides\n\n[Parent](../001-main.md)\n',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide file must start with a YAML frontmatter block containing marp: true');
});

test('reports slide file missing backlink to parent document', () => {
  const workspaceRoot = createWorkspace('slide-no-backlink', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': slideDocument('No link back here.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide file must contain a link back to its parent document');
});

test('reports slide file name exceeding 64 characters', () => {
  const longName = '001-main-slides-' + 'a'.repeat(46) + '.md'; // > 64 chars
  const workspaceRoot = createWorkspace('slide-name-too-long', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument(`Body.\n\n[Slides](.assets/${longName})`),
    [`.xdrs/_local/adrs/principles/.assets/${longName}`]: slideDocument('[Parent](../001-main.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide file name must be 64 characters or fewer');
});

test('reports emojis in slide files', () => {
  const workspaceRoot = createWorkspace('slide-emoji', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Slides](.assets/001-main-slides.md)'),
    '.xdrs/_local/adrs/principles/.assets/001-main-slides.md': slideDocument('Great stuff! \u{1F680}\n\n[Parent](../001-main.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Slide must not contain emojis');
});

test('does not lint non-slide files in .assets as slides', () => {
  const workspaceRoot = createWorkspace('non-slide-asset', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('Body.\n\n[Schema](.assets/schema.json)'),
    '.xdrs/_local/adrs/principles/.assets/schema.json': '{"type":"object"}',
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Slide');
  expect(result.errors.join('\n')).not.toContain('marp');
});

test('passes for slide file in article .assets with backlink', () => {
  const workspaceRoot = createWorkspace('marp-article-valid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/index.md': localScopeIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': articleDocument('Body.\n\n[Slides](.assets/001-guide-slides.md)'),
    '.xdrs/_local/adrs/principles/articles/.assets/001-guide-slides.md': slideDocument('[Parent](../001-guide.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Slide');
  expect(result.errors.join('\n')).not.toContain('marp');
});

// ─── New helpers ──────────────────────────────────────────────────────────────

function slideDocument(body) {
  return [
    '---',
    'marp: true',
    '---',
    '',
    '# Presentation',
    '',
    body,
    ''
  ].join('\n');
}

function articleDocument(body) {
  return [
    '# _local-adr-article-001: Guide',
    '',
    '## Overview',
    '',
    'Overview text.',
    '',
    '## Content',
    '',
    body,
    '',
    '## References',
    '',
    '- No references.',
    ''
  ].join('\n');
}

function researchDocument(introBody, questionLine) {
  const introSection = questionLine
    ? `${introBody}\n\n${questionLine}`
    : introBody;
  return [
    '# _local-adr-research-001: Study',
    '',
    '## Abstract',
    '',
    'Single paragraph abstract.',
    '',
    '## Introduction',
    '',
    introSection,
    '',
    '## Methods',
    '',
    'Study methods.',
    '',
    '## Results',
    '',
    'Study results.',
    '',
    '## Discussion',
    '',
    'Discussion.',
    '',
    '## Conclusion',
    '',
    'Conclusion.',
    '',
    '## References',
    '',
    '- No references.',
    ''
  ].join('\n');
}

function initiativeDocument(body) {
  return [
    '# _local-adr-initiative-001: My initiative',
    '',
    '## Executive Summary',
    '',
    'Summary.',
    '',
    '## Context and Problem Statement',
    '',
    body,
    '',
    '## Proposed Solution',
    '',
    'We will fix it.',
    '',
    'Expected end date: 2026-12-31',
    ''
  ].join('\n');
}

// ─── Tests for Phase 1 new checks ────────────────────────────────────────────

test('reports root index linking directly to a type index', () => {
  const workspaceRoot = createWorkspace('root-index-type-link', {
    '.xdrs/index.md': [
      '# XDRS Index',
      '',
      '## Scope Indexes',
      '',
      'XDRS scopes listed last override the ones listed first',
      '',
      '[_local ADRs](_local/adrs/index.md)',
      '',
      '### _local (reserved)',
      '',
      'Read _local scope index at `_local/index.md` when it exists.',
    ].join('\n'),
    '.xdrs/_local/adrs/index.md': localAdrIndex([]),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Root index must not link directly to type indexes');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-001]');
});

test('does not report root index linking to scope indexes', () => {
  const workspaceRoot = createWorkspace('root-index-scope-link-ok', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([]),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Root index must not link directly to type indexes');
});

test('reports parent document missing link to its slide file', () => {
  const workspaceRoot = createWorkspace('parent-missing-slide-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': articleDocument('No link to slide here.'),
    '.xdrs/_local/adrs/principles/articles/.assets/001-guide-slides.md': slideDocument('[Parent](../001-guide.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Parent document must contain a link to its slide file');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-009]');
});

test('does not report parent document when it links to its slide file', () => {
  const workspaceRoot = createWorkspace('parent-has-slide-link', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide'
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': articleDocument('Body.\n\n[Slides](.assets/001-guide-slides.md)'),
    '.xdrs/_local/adrs/principles/articles/.assets/001-guide-slides.md': slideDocument('[Parent](../001-guide.md)'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('Parent document must contain a link to its slide file');
});

test('reports structured rule block with non-two-digit number', () => {
  const workspaceRoot = createWorkspace('structured-rule-bad-number', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 1-my-rule',
      '',
      'This rule MUST be followed.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('structured rule number must be exactly two digits');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.08-rule-block-must-use-standard-syntax]');
});

test('reports structured rule block with non-kebab-case title', () => {
  const workspaceRoot = createWorkspace('structured-rule-bad-title', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my rule title',
      '',
      'This rule MUST be followed.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('structured rule title must be in kebab-case');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.08-rule-block-must-use-standard-syntax]');
});

test('reports structured rule block with duplicate rule number', () => {
  const workspaceRoot = createWorkspace('structured-rule-dup-number', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-first-rule',
      '',
      'This rule MUST be followed.',
      '',
      '#### 01-second-rule',
      '',
      'This rule MUST also be followed.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Duplicate structured rule number "01"');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.02-rule-numbering-must-be-stable]');
});

test('reports structured rule block body missing normative language', () => {
  const workspaceRoot = createWorkspace('structured-rule-no-normative', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-rule',
      '',
      'This is a rule without normative keywords.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('structured rule body must contain normative language');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.03-rule-body-must-use-normative-language]');
});

test('reports structured rule block body with normative language only inside a code block', () => {
  const workspaceRoot = createWorkspace('structured-rule-normative-in-code-block', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-rule',
      '',
      'Here is an example:',
      '',
      '```',
      'You MUST do this.',
      '```',
      '',
      'No normative language in prose.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('structured rule body must contain normative language');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.03-rule-body-must-use-normative-language]');
});

test('accepts valid structured rule blocks', () => {
  const workspaceRoot = createWorkspace('structured-rule-valid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-first-rule',
      '',
      'This rule MUST be followed.',
      '',
      '#### 02-my-second-rule',
      '',
      'Implementors SHOULD consider this.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('structured rule');
});

test('reports structured rule block title with uppercase letters', () => {
  const workspaceRoot = createWorkspace('structured-rule-uppercase-title', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-code-MUST-be-linted',
      '',
      'This rule MUST be followed.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('structured rule title must be all lowercase');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.05-rule-title-must-be-all-lowercase]');
});

test('reports structured rule body with bold marks around normative keyword', () => {
  const workspaceRoot = createWorkspace('structured-rule-bold-normative', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-rule',
      '',
      'This rule **MUST** be followed.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must not use bold or italic marks around normative keywords');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.06-normative-keywords-must-not-use-emphasis-marks]');
});

test('reports structured rule body with italic marks around normative keyword', () => {
  const workspaceRoot = createWorkspace('structured-rule-italic-normative', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-rule',
      '',
      'This rule _SHOULD_ be considered.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('must not use bold or italic marks around normative keywords');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-008.06-normative-keywords-must-not-use-emphasis-marks]');
});

test('accepts normative keywords in plain text in structured rule body', () => {
  const workspaceRoot = createWorkspace('structured-rule-plain-normative', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument([
      '### Details',
      '',
      '#### 01-my-rule',
      '',
      'This rule MUST be followed and implementors SHOULD consider it carefully.',
    ].join('\n')),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('bold or italic marks');
});

test('reports research section exceeding word limit', () => {
  const body500words = Array(500).fill('word').join(' ');
  const workspaceRoot = createWorkspace('research-section-over-limit', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument(
      'Background text. Question: What is the answer?',
      null
    ).replace('Single paragraph abstract.', body500words),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Research ## Abstract section exceeds 200 words');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-006]');
});

test('accepts research sections within word limits', () => {
  const workspaceRoot = createWorkspace('research-section-within-limit', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-study](principles/researches/001-study.md) - Study'
    ]),
    '.xdrs/_local/adrs/principles/researches/001-study.md': researchDocument(
      'Background text.',
      'Question: What is the answer?'
    ),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).not.toContain('section exceeds');
});

test('reports policy frontmatter name ending with hyphen', () => {
  const workspaceRoot = createWorkspace('policy-name-trailing-hyphen', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-my-](principles/001-my-.md) - My decision'
    ]),
    '.xdrs/_local/adrs/principles/001-my-.md': [
      '---',
      'name: _local-adr-policy-001-my-',
      'description: Test policy',
      'apply-to: All scopes',
      'valid-from: 2026-01-01',
      '---',
      '',
      '# _local-adr-policy-001: My decision',
      '',
      '## Context and Problem Statement',
      '',
      'Body.',
      '',
      '## Decision Outcome',
      '',
      'Decision.',
      ''
    ].join('\n'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('Policy frontmatter name must not end with a hyphen');
  expect(result.errors.join('\n')).toContain('[_core-adr-policy-002]');
});

test('error messages include policy references', () => {
  const workspaceRoot = createWorkspace('policy-ref-in-errors', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-main](principles/001-main.md) - Main decision'
    ]),
    '.xdrs/_local/adrs/principles/001-main.md': xdrDocument('See [Missing](002-missing.md).'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(result.errors.join('\n')).toContain('[_core-adr-policy-');
  expect(result.errors.every((e) => e.includes('[_core-adr-policy-'))).toBe(true);
});

// ---------------------------------------------------------------------------
// Scope activation (_core-adr-policy-022) and scope-type hardening (011.10)
// ---------------------------------------------------------------------------



function scopeIndexWith(name, extraFields = '', scopeType = 'standard') {
  return `---\nscope-type: ${scopeType}\nname: ${name}\ndescription: Scope ${name}.\napply-to: Test teams\nvalid-from: 2026-01-01\n${extraFields}---\n\n# ${name} Scope Overview\n\n[ADRs](adrs/index.md)\n`;
}

function scopeFiles(name, extraFields = '', scopeType = 'standard') {
  return {
    [`.xdrs/${name}/index.md`]: scopeIndexWith(name, extraFields, scopeType),
    [`.xdrs/${name}/adrs/index.md`]: teamAdrIndex(['- [001-team](principles/001-team.md) - Decision']),
    [`.xdrs/${name}/adrs/principles/001-team.md`]: teamXdrDocument('Decision.'),
  };
}

const activationErrors = (result) => result.errors.filter((e) => e.includes('_core-adr-policy-022')).join('\n');

test('passes activation checks when only _core is installed and linked (smoke)', () => {
  const workspaceRoot = createWorkspace('activation-smoke', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)']),
    ...coreWithScopeTypes(['standard']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
  expect(Object.keys(result).sort()).toEqual(['errors', 'xdrsRoot']);
});

test('reports unlisted scope without type indexes with a paste-ready line [022.01]', () => {
  const workspaceRoot = createWorkspace('activation-unlisted-no-types', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)']),
    '.xdrs/lonely/index.md': scopeIndexWith('lonely'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('add the line: [View scope lonely](lonely/index.md) [_core-adr-policy-022.01-root-index-completeness]');
});

test('reports unlisted external scope even when external scopes are skipped [022.01]', () => {
  const workspaceRoot = createWorkspace('activation-unlisted-external', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)']),
    ...scopeFiles('vendor'),
  });
  const result = lintWorkspace(workspaceRoot);
  expect(activationErrors(result)).toContain('[View scope vendor](vendor/index.md)');
});

test('does not require _local to be listed in the root index', () => {
  const workspaceRoot = createWorkspace('activation-local-unlisted', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)']),
    '.xdrs/_local/index.md': localScopeIndex(),
    ...coreWithScopeTypes(['_local']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test('reports a scope linked twice, including ./x/index.md vs x/index.md [022.01]', () => {
  const workspaceRoot = createWorkspace('activation-duplicate-link', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md)', '[again](./myteam/index.md)']),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('Root index links scope "myteam" more than once');
});

test('ignores scope links inside fenced code blocks [022.01]', () => {
  const workspaceRoot = createWorkspace('activation-fenced-link', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '```', '[View scope myteam](myteam/index.md) `whatever`', '```']),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('missing scope index link');
  expect(activationErrors(result)).not.toContain('022.03');
});

test('recognises a tag separated by tabs and spaces [022.03]', () => {
  const workspaceRoot = createWorkspace('activation-tag-whitespace', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md) \t  `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test.each([
  ['uppercase value', '[View scope myteam](myteam/index.md) `DISABLED`'],
  ['unknown value', '[View scope myteam](myteam/index.md) `optional`'],
  ['duplicated tag', '[View scope myteam](myteam/index.md) `disabled` `disabled`'],
  ['unknown tag', '[View scope myteam](myteam/index.md) `readonly`'],
  ['uppercase tag', '[View scope myteam](myteam/index.md) `Read-Only`'],
  ['tag placed later on the line', '[View scope myteam](myteam/index.md) - team rules `disabled`'],
])('reports invalid activation tag: %s [022.03]', (_label, linkLine) => {
  const workspaceRoot = createWorkspace(`activation-invalid-tag-${_label.replace(/\s+/g, '-')}`, {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', linkLine, ACTIVATION_LEGEND]),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('[_core-adr-policy-022.03-activation-tag-syntax]');
});

test('does not treat inline code on the next line or on other lines as a tag [022.03]', () => {
  const workspaceRoot = createWorkspace('activation-tag-next-line', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md)', '`disabled`']),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test.each([['`disabled`'], ['`extends-only`'], ['`read-only` `disabled`']])('reports an activation tag %s on _core [022.03]', (tags) => {
  const workspaceRoot = createWorkspace(`activation-tag-core-${tags.replace(/\W+/g, '-')}`, {
    '.xdrs/index.md': rootIndex([`[_core](_core/index.md) ${tags}`, ACTIVATION_LEGEND]),
    ...coreWithScopeTypes(['standard']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('Scope "_core" must not carry an `extends-only` or `disabled` tag');
});

test('allows the read-only tag on _core [022.14]', () => {
  const workspaceRoot = createWorkspace('activation-readonly-core', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...coreWithScopeTypes(['standard']),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test.each([
  ['extends-only then read-only', '`extends-only` `read-only`'],
  ['read-only then extends-only', '`read-only` `extends-only`'],
  ['three tags', '`read-only` `disabled` `extends-only`'],
])('accepts combined tags: %s [022.14]', (_label, tags) => {
  const workspaceRoot = createWorkspace(`activation-combined-${_label.replace(/\s+/g, '-')}`, {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', `[View scope lib](lib/index.md) ${tags}`, ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
  });
  expect(lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n')).not.toContain('022.03');
});

test('reports a missing legend when only the read-only tag is used [022.09]', () => {
  const workspaceRoot = createWorkspace('activation-readonly-no-legend', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `read-only`']),
    ...scopeFiles('lib'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot))).toContain('missing the legend line');
});

test('reports the previous legend line as missing the current legend [022.09]', () => {
  const workspaceRoot = createWorkspace('activation-legacy-legend', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', 'Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends (see _core-adr-policy-022)']),
    ...scopeFiles('lib'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot))).toContain('missing the legend line');
});

test('a scope tagged only read-only is active and reaches extends-only scopes [022.04]', () => {
  const workspaceRoot = createWorkspace('activation-readonly-reaches-extends-only', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `extends-only`', '[View scope vendor](vendor/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('vendor', 'extends: lib\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot))).toBe('');
});

test('an extends-only scope reached only through a disabled read-only scope is reported [022.04]', () => {
  const workspaceRoot = createWorkspace('activation-readonly-disabled-no-reach', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `extends-only`', '[View scope vendor](vendor/index.md) `disabled` `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('vendor', 'extends: lib\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot))).toContain('no active scope extends it');
});

test('extends-only: true is not satisfied by the read-only tag alone [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-readonly-only', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib', 'extends-only: true\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toContain('must carry an activation tag');
});

test('reports extends-only: true without a tag and prints the exact line [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-no-tag', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md)']),
    ...scopeFiles('lib', 'extends-only: true\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('change it to: [View scope lib](lib/index.md) `extends-only`');
  expect(activationErrors(result)).toContain('[_core-adr-policy-022.07-extends-only-field]');
});

test('accepts extends-only: true with a disabled tag [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib', 'extends-only: true\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test('accepts consumer narrowing: extends-only: false with an extends-only tag [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-narrowing', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `extends-only`', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('lib', 'extends-only: false\n'),
    ...scopeFiles('myteam', 'extends: lib\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test.each([['quoted', '"true"'], ['capitalised', 'True']])('reports %s extends-only value in a local scope [022.07]', (_label, value) => {
  const workspaceRoot = createWorkspace(`activation-field-invalid-${_label}`, {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md)']),
    ...scopeFiles('lib', `extends-only: ${value}\n`),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('extends-only must be unquoted lowercase true or false');
});

test('does not report an invalid extends-only value in an external scope [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-invalid-external', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib', 'extends-only: yes\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
});

test('reports extends-only on core-type and _local scopes [022.07]', () => {
  const workspaceRoot = createWorkspace('activation-field-core-local', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope area-core](area-core/index.md) `extends-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('area-core', 'extends-only: true\n', 'core'),
    '.xdrs/_local/index.md': localScopeIndex().replace('valid-from: 2026-01-01', 'valid-from: 2026-01-01\nextends-only: true'),
    ...coreWithScopeTypes(['_local']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const errors = activationErrors(result);
  expect(errors).toContain('Core-type scope "area-core" must not be tagged `extends-only`');
  expect(errors).toContain('area-core/index.md [_core-adr-policy-022.07-extends-only-field]');
  expect(errors).toContain('_local/index.md [_core-adr-policy-022.07-extends-only-field]');
});

test('reports an error when no active scope extends an extends-only scope [022.04]', () => {
  const workspaceRoot = createWorkspace('activation-unused-extends-only', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `extends-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('Scope "lib" is tagged `extends-only` but no active scope extends it');
  expect(activationErrors(result)).toContain('add it to the extends: of an active scope or tag it `disabled`');
  expect(activationErrors(result)).toContain('[_core-adr-policy-022.04-extends-only]');
});

test('reports an extends-only scope reached only through a disabled scope, and the frozen extender [022.04, 022.06]', () => {
  const workspaceRoot = createWorkspace('activation-reach-through-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `extends-only`', '[View scope mid](mid/index.md) `disabled`', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'extends: lib\n'),
    ...scopeFiles('myteam', 'extends: mid\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('Scope "lib" is tagged `extends-only`');
  expect(activationErrors(result)).toContain('Local scope "myteam" is frozen (read-only) because extends: scope "mid" is tagged `disabled`');
});

test('reports a local scope following a disabled scope as frozen while it still reaches extends-only scopes [022.04, 022.06]', () => {
  const workspaceRoot = createWorkspace('activation-read-only-reaches', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope area-core](area-core/index.md) `disabled`', '[View scope lib](lib/index.md) `extends-only`', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('area-core', '', 'core'),
    ...scopeFiles('lib'),
    ...scopeFiles('myteam', 'follows: area-core\nextends: lib\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const errors = activationErrors(result);
  expect(errors).not.toContain('022.04');
  expect(errors).toContain('Local scope "myteam" is frozen (read-only) because follows: scope "area-core" is tagged `disabled` in the root index; enable it or remove the follows: reference: ');
  expect(errors).toContain('myteam/index.md [_core-adr-policy-022.06-read-only-dependencies]');
});

test('does not report an external scope extending a disabled scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-external-extends-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope vendor](vendor/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('vendor', 'extends: lib\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot))).toBe('');
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test('reports _local extending a disabled scope as frozen [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-local-extends-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    '.xdrs/_local/index.md': localScopeIndex().replace('valid-from: 2026-01-01', 'valid-from: 2026-01-01\nextends: lib'),
    ...coreWithScopeTypes(['standard', '_local']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('Local scope "_local" is frozen (read-only)');
});

test('reports a local scope whose type is defined only in a disabled scope as frozen [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-type-in-disabled-scope', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope widgets-core](widgets-core/index.md) `disabled`', '[View scope shop](shop/index.md)', ACTIVATION_LEGEND]),
    '.xdrs/widgets-core/index.md': scopeIndexWith('widgets-core', '', 'core'),
    '.xdrs/widgets-core/adrs/index.md': teamAdrIndex(['- [001-widget-scope-type](principles/001-widget-scope-type.md) - Widget type']),
    '.xdrs/widgets-core/adrs/principles/001-widget-scope-type.md': structuredScopeTypePolicy('widgets-core', '001', 'widget'),
    ...scopeFiles('shop', '', 'widget'),
    ...coreWithScopeTypes(['standard']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(result.errors.join('\n')).not.toContain('has no corresponding widget-scope-type policy');
  expect(activationErrors(result)).toContain('Local scope "shop" is frozen (read-only) because scope type "widget" is defined only in disabled scope(s) "widgets-core"');
});

test('does not report missing dependencies of a disabled scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-local-missing-deps', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('myteam', 'follows: ghost-core\nextends: ghost-lib\n', 'phantom'),
    ...coreWithScopeTypes(['standard']),
  });
  const errors = lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n');
  expect(errors).not.toContain('ghost-core');
  expect(errors).not.toContain('ghost-lib');
  expect(errors).not.toContain('phantom');
});

test('does not report a disabled scope extending a disabled scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-extends-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope mid](mid/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'extends: lib\n'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toBe('');
  expect(result.errors.join('\n')).not.toContain('frozen');
});

test('does not report a disabled scope following a disabled core scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-follows-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope area-core](area-core/index.md) `disabled`', '[View scope myteam](myteam/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('area-core', '', 'core'),
    ...scopeFiles('myteam', 'follows: area-core\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test('does not report a disabled scope whose type is defined only in a disabled scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-type-in-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope widgets-core](widgets-core/index.md) `disabled`', '[View scope shop](shop/index.md) `disabled`', ACTIVATION_LEGEND]),
    '.xdrs/widgets-core/index.md': scopeIndexWith('widgets-core', '', 'core'),
    '.xdrs/widgets-core/adrs/index.md': teamAdrIndex(['- [001-widget-scope-type](principles/001-widget-scope-type.md) - Widget type']),
    '.xdrs/widgets-core/adrs/principles/001-widget-scope-type.md': structuredScopeTypePolicy('widgets-core', '001', 'widget'),
    ...scopeFiles('shop', '', 'widget'),
    ...coreWithScopeTypes(['standard']),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test('does not report a disabled scope extending a scope with an invalid index [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-extends-invalid', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md)', '[View scope mid](mid/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    '.xdrs/lib/index.md': '# lib without frontmatter\n',
    ...scopeFiles('mid', 'extends: lib\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).not.toContain('Local scope "mid" is frozen');
});

test('does not report a disabled external scope extending a disabled or missing scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-external-extends', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope vendor](vendor/index.md) `disabled` `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('vendor', 'extends: lib, ghost-lib\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test('does not report a disabled scope with extends-only: true extending a disabled scope [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-extends-only-field', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope mid](mid/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'extends: lib\nextends-only: true\n'),
  });
  expect(activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }))).toBe('');
});

test('reports only the enabled extender in the chain enabled -> disabled -> disabled [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-chain-enabled-disabled-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope mid](mid/index.md) `disabled`', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'extends: lib\n'),
    ...scopeFiles('myteam', 'extends: mid\n'),
  });
  const errors = activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }));
  expect(errors).toContain('Local scope "myteam" is frozen (read-only) because extends: scope "mid" is tagged `disabled`');
  expect(errors).not.toContain('Local scope "mid"');
});

test('reports only the direct extender in the chain enabled -> enabled -> disabled [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-chain-enabled-enabled-disabled', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md) `disabled`', '[View scope mid](mid/index.md)', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'extends: lib\n'),
    ...scopeFiles('myteam', 'extends: mid\n'),
  });
  const errors = activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }));
  expect(errors).toContain('Local scope "mid" is frozen (read-only) because extends: scope "lib" is tagged `disabled`');
  expect(errors).not.toContain('Local scope "myteam"');
});

test('still reports an enabled scope extending a missing scope [010.32]', () => {
  const workspaceRoot = createWorkspace('activation-enabled-extends-missing', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md)']),
    ...scopeFiles('myteam', 'extends: ghost-lib\n'),
  });
  const errors = lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n');
  expect(errors).toContain('extends references scope "ghost-lib" which does not exist in the workspace');
});

test('still reports extends cycles and self-extends in disabled scopes [010.30, 010.31]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-structural', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope a](a/index.md) `disabled`', '[View scope b](b/index.md) `disabled`', '[View scope c](c/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('a', 'extends: b\n'),
    ...scopeFiles('b', 'extends: a\n'),
    ...scopeFiles('c', 'extends: c\n'),
  });
  const errors = lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n');
  expect(errors).toContain('Circular extends chain detected');
  expect(errors).toContain('must not reference the scope itself');
});

test('still reports a disabled scope following a non-core scope [001]', () => {
  const workspaceRoot = createWorkspace('activation-disabled-follows-non-core', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope lib](lib/index.md)', '[View scope mid](mid/index.md) `disabled`', ACTIVATION_LEGEND]),
    ...scopeFiles('lib'),
    ...scopeFiles('mid', 'follows: lib\n'),
  });
  const errors = lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n');
  expect(errors).toContain('follows references scope "lib" which is not a core-type scope');
});

test('reports an enabled scope type defined only in a disabled scope as frozen while a disabled user is exempt [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-type-enabled-vs-disabled-user', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope widgets-core](widgets-core/index.md) `disabled`', '[View scope shop](shop/index.md)', '[View scope kiosk](kiosk/index.md) `disabled`', ACTIVATION_LEGEND]),
    '.xdrs/widgets-core/index.md': scopeIndexWith('widgets-core', '', 'core'),
    '.xdrs/widgets-core/adrs/index.md': teamAdrIndex(['- [001-widget-scope-type](principles/001-widget-scope-type.md) - Widget type']),
    '.xdrs/widgets-core/adrs/principles/001-widget-scope-type.md': structuredScopeTypePolicy('widgets-core', '001', 'widget'),
    ...scopeFiles('shop', '', 'widget'),
    ...scopeFiles('kiosk', '', 'widget'),
    ...coreWithScopeTypes(['standard']),
  });
  const errors = activationErrors(lintWorkspace(workspaceRoot, { ignoreExternal: false }));
  expect(errors).toContain('Local scope "shop" is frozen (read-only)');
  expect(errors).not.toContain('Local scope "kiosk"');
});

test('prints frozen local scopes as errors and never prints warning or READ-ONLY lines [022.06]', () => {
  const workspaceRoot = createWorkspace('activation-cli-read-only', {
    '.xdrs/index.md': rootIndex(['[View scope _core](_core/index.md)', '[View scope area-core](area-core/index.md) `disabled`', '[View scope lib](lib/index.md) `disabled`', '[View scope myteam](myteam/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('area-core', '', 'core'),
    ...scopeFiles('lib'),
    ...scopeFiles('myteam', 'follows: area-core\nextends: lib\n'),
  });
  const { runLintCli } = require('./lint');
  const out = [];
  const errOut = [];
  const logSpy = jest.spyOn(console, 'log').mockImplementation((msg) => out.push(msg));
  const errSpy = jest.spyOn(console, 'error').mockImplementation((msg) => errOut.push(msg));
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation((msg) => out.push(msg));
  let code;
  try {
    code = runLintCli(['--all', workspaceRoot]);
  } finally {
    logSpy.mockRestore();
    errSpy.mockRestore();
    warnSpy.mockRestore();
  }
  expect(code).toBe(1);
  const frozenLines = errOut.filter((l) => l.includes('Local scope "myteam" is frozen (read-only)'));
  expect(frozenLines).toHaveLength(2);
  expect(frozenLines.every((l) => l.includes('[_core-adr-policy-022.06-read-only-dependencies]'))).toBe(true);
  expect([...out, ...errOut].join('\n')).not.toMatch(/\[warning\]|READ-ONLY/);
});

test('silently skips freeze-reference exempt checks [002.01]', () => {
  const frozen = (name) => teamXdrDocument('Frozen decision.')
    .replace(/^---\n/, `---\nfreeze-reference: true\n`)
    .replace(/^name: .*$/m, `name: ${name}`);
  const workspaceRoot = createWorkspace('freeze-reference-silent', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': scopeIndexWith('myteam'),
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [850-frozen](principles/850-frozen.md) - Frozen']),
    '.xdrs/myteam/adrs/principles/850-frozen.md': frozen('wrong-name'),
  });
  const errors = lintWorkspace(workspaceRoot, { ignoreExternal: false }).errors.join('\n');
  expect(errors).not.toContain('017.05');
  expect(errors).not.toContain('Policy frontmatter name must be');
  expect(errors).not.toContain('Policy title must start with');
});

test('dry-run workspace: disabled core, extends-only ref, unlisted legacy scope', () => {
  const workspaceRoot = createWorkspace('activation-dry-run', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope ecomm-core](ecomm-core/index.md) `disabled`', '[View scope payments-ref](payments-ref/index.md) `extends-only`', '[View scope checkout](checkout/index.md)', ACTIVATION_LEGEND]),
    ...scopeFiles('ecomm-core', '', 'core'),
    ...scopeFiles('payments-ref', 'extends-only: true\n'),
    ...scopeFiles('checkout', 'follows: ecomm-core\nextends: payments-ref\n'),
    ...scopeFiles('legacy'),
  });
  const disabledIndexBefore = fs.readFileSync(path.join(workspaceRoot, '.xdrs/ecomm-core/index.md'), 'utf8');
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const errors = activationErrors(result).split('\n');
  expect(errors).toHaveLength(2);
  expect(errors.join('\n')).toContain('[View scope legacy](legacy/index.md)');
  expect(errors.join('\n')).toContain('Local scope "checkout" is frozen (read-only) because follows: scope "ecomm-core" is tagged `disabled`');
  expect(fs.readFileSync(path.join(workspaceRoot, '.xdrs/ecomm-core/index.md'), 'utf8')).toBe(disabledIndexBefore);
});

test('reports activation tags without the legend line [022.09]', () => {
  const workspaceRoot = createWorkspace('activation-no-legend', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope myteam](myteam/index.md) `disabled`']),
    ...scopeFiles('myteam'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(activationErrors(result)).toContain('[_core-adr-policy-022.09-root-index-ownership]');
});

function coreWithParentType(typeName, parentType) {
  const files = coreWithScopeTypes(['standard', typeName]);
  const policyPath = Object.keys(files).find((p) => p.endsWith(`-${typeName}-scope-type.md`));
  const num = path.basename(policyPath).slice(0, 3);
  files[policyPath] = `${structuredScopeTypePolicy('_core', num, typeName)}\n#### 02-parent-scope-type\n\nInstances inherit all rules from the \`${parentType}\` scope type.\n`;
  return files;
}

test('treats a type whose parent chain reaches core as core-type (naming, follows, structured) [011.03]', () => {
  const workspaceRoot = createWorkspace('scope-type-inherited-core', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope gov](gov/index.md)', '[View scope myteam](myteam/index.md)']),
    ...scopeFiles('gov', '', 'governance'),
    ...scopeFiles('myteam', 'follows: gov\n'),
    ...coreWithParentType('governance', 'core'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const errors = result.errors.join('\n');
  expect(errors).toContain('gov/index.md [_core-adr-policy-011.03-naming-convention]');
  expect(errors).not.toContain('follows references scope "gov" which is not a core-type scope');
  expect(errors).toContain('_core-adr-policy-010.12-def-core-scope-policies-must-be-structured');
});

test('reports missing scope-type for local scopes only [010.10, 022.06]', () => {
  const noType = (name) => `---\nname: ${name}\ndescription: Scope ${name}.\napply-to: Test teams\nvalid-from: 2026-01-01\n---\n\n# ${name}\n`;
  const workspaceRoot = createWorkspace('scope-type-missing-local-external', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope localone](localone/index.md)', '[View scope vendor](vendor/index.md) `read-only`', ACTIVATION_LEGEND]),
    '.xdrs/localone/index.md': noType('localone'),
    '.xdrs/vendor/index.md': noType('vendor'),
    ...coreWithScopeTypes(['standard']),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const missingTypeErrors = result.errors.filter((e) => e.includes('must include a scope-type field'));
  expect(missingTypeErrors.join('\n')).toContain('localone/index.md');
  expect(missingTypeErrors.join('\n')).not.toContain('vendor/index.md');
  expect(result.errors.join('\n')).not.toContain('022.06');
});

test('reports missing parent type for local scopes only [010.09, 022.06]', () => {
  const workspaceRoot = createWorkspace('scope-type-missing-parent', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope localone](localone/index.md)', '[View scope vendor](vendor/index.md) `read-only`', ACTIVATION_LEGEND]),
    ...scopeFiles('localone', '', 'widget'),
    ...scopeFiles('vendor', '', 'widget'),
    ...coreWithParentType('widget', 'ghost'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  const parentErrors = result.errors.filter((e) => e.includes('declares parent "ghost"'));
  expect(parentErrors).toHaveLength(1);
  expect(parentErrors[0]).toContain('localone/index.md');
  expect(result.errors.join('\n')).not.toMatch(/vendor\/index\.md.*ghost/);
});

test('accepts compiled combined with a non-core type [011.10]', () => {
  const workspaceRoot = createWorkspace('scope-type-compiled-combo', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)', '[View scope sec-ref-owasp](sec-ref-owasp/index.md)']),
    ...scopeFiles('sec-ref-owasp', '', 'compiled, reference'),
  });
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });
  expect(result.errors.join('\n')).not.toContain('011.10');
});

// ---------------------------------------------------------------------------
// sync-date frontmatter (_core-adr-policy-024)
// ---------------------------------------------------------------------------

const SYNC_DATE_ERRORS = (result) => result.errors.filter((e) => e.includes('sync-date')).join('\n');

function syncDatePolicy(extraFrontmatter) {
  return [
    '---',
    'name: _local-adr-policy-001-main',
    'description: Test XDRS element',
    'apply-to: All scopes',
    'valid-from: 2026-01-01',
    ...extraFrontmatter,
    '---',
    '',
    '# _local-adr-policy-001: Main decision',
    '',
    '## Context and Problem Statement',
    '',
    'Test body.',
    '',
    '## Decision Outcome',
    '',
    'Test decision outcome.',
    ''
  ].join('\n');
}

test('accepts a valid sync-date in Policy frontmatter', () => {
  const workspaceRoot = createWorkspace('syncd-policy-valid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex(['- [001-main](principles/001-main.md) - Main decision']),
    '.xdrs/_local/adrs/principles/001-main.md': syncDatePolicy(['sync-date: 2026-11-04']),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(SYNC_DATE_ERRORS(result)).toBe('');
  expect(result.errors.join('\n')).not.toContain('unknown field');
});

test('reports invalid and empty sync-date in Policy frontmatter', () => {
  for (const [name, value] of [['syncd-policy-invalid', 'sync-date: yesterday'], ['syncd-policy-empty', 'sync-date:'], ['syncd-policy-quoted', 'sync-date: "2026-11-04"']]) {
    const workspaceRoot = createWorkspace(name, {
      '.xdrs/index.md': rootIndex(),
      '.xdrs/_local/adrs/index.md': localAdrIndex(['- [001-main](principles/001-main.md) - Main decision']),
      '.xdrs/_local/adrs/principles/001-main.md': syncDatePolicy([value]),
    });

    const result = lintWorkspace(workspaceRoot);

    expect(SYNC_DATE_ERRORS(result)).toContain('Policy frontmatter sync-date must be a valid ISO date YYYY-MM-DD');
  }
});

test('reports sync-date in a Policy of a compiled scope', () => {
  const policy = validCompiledPolicy().replace('valid-from: 2026-01-01\n', 'valid-from: 2026-01-01\nsync-date: 2026-11-04\n');
  const workspaceRoot = createWorkspace('syncd-compiled-policy', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex(),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex(['- [001-a01](principles/001-a01.md) - A01']),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': policy,
  });

  const result = lintWorkspace(workspaceRoot);

  expect(SYNC_DATE_ERRORS(result)).toContain('024.07-compiled-scopes');
});

test('accepts sync-date in the scope index of a compiled scope', () => {
  const workspaceRoot = createWorkspace('syncd-compiled-scope-index', {
    '.xdrs/index.md': rootIndex(['[my-compiled](my-compiled/index.md)']),
    '.xdrs/my-compiled/index.md': compiledScopeIndex().replace('valid-from: 2026-01-01\n', 'valid-from: 2026-01-01\nsync-date: 2026-11-04\n'),
    '.xdrs/my-compiled/adrs/index.md': compiledAdrIndex(['- [001-a01](principles/001-a01.md) - A01']),
    '.xdrs/my-compiled/adrs/principles/001-a01.md': validCompiledPolicy(),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(SYNC_DATE_ERRORS(result)).toBe('');
  expect(result.errors.join('\n')).not.toContain('unknown field');
});

test('reports invalid sync-date in scope index frontmatter', () => {
  const workspaceRoot = createWorkspace('syncd-scope-index-invalid', {
    '.xdrs/index.md': rootIndex(['[myteam](myteam/index.md)']),
    '.xdrs/myteam/index.md': '---\nscope-type: standard\nname: myteam\ndescription: Team.\napply-to: Test team\nvalid-from: 2026-01-01\nsync-date: 2026-13-45\n---\n\n# myteam Scope Overview\n\n[ADRs](adrs/index.md)\n',
    '.xdrs/myteam/adrs/index.md': teamAdrIndex(['- [001-team](principles/001-team.md) - Team decision']),
    '.xdrs/myteam/adrs/principles/001-team.md': teamXdrDocument('Team decision.'),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(SYNC_DATE_ERRORS(result)).toContain('Scope index frontmatter sync-date must be a valid ISO date YYYY-MM-DD');
});

test('validates metadata.sync-date in SKILL.md frontmatter', () => {
  const skillWith = (syncDate) => fullSkillDocument().replace(
    'description: Test skill document\n---',
    `description: Test skill document\nmetadata:\n  version: "1.0.0"\n  author: test\n  updated: 2026-11-04\n  sync-date: ${syncDate}\n---`
  );
  const build = (name, syncDate) => createWorkspace(name, {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex(['- [check-links](principles/skills/check-links/SKILL.md) - Check links']),
    '.xdrs/_local/adrs/principles/skills/check-links/SKILL.md': skillWith(syncDate),
  });

  const valid = lintWorkspace(build('syncd-skill-valid', '2026-11-04'));
  const invalid = lintWorkspace(build('syncd-skill-invalid', 'soon'));

  expect(SYNC_DATE_ERRORS(valid)).toBe('');
  expect(SYNC_DATE_ERRORS(invalid)).toContain('SKILL.md frontmatter metadata.sync-date must be a valid ISO date YYYY-MM-DD');
});

test('accepts sync-date-only frontmatter in article, research and initiative documents', () => {
  const fm = '---\nsync-date: 2026-11-04\n---\n\n';
  const workspaceRoot = createWorkspace('syncd-docs-valid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide',
      '- [001-study](principles/researches/001-study.md) - Study',
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative',
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': fm + articleDocument('Body.'),
    '.xdrs/_local/adrs/principles/researches/001-study.md': fm + researchDocument('Context.', 'Question: Is this right?'),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': fm + initiativeDocument('Body.'),
  });

  const result = lintWorkspace(workspaceRoot);

  expect(SYNC_DATE_ERRORS(result)).toBe('');
  expect(result.errors.join('\n')).not.toContain('title must start with');
  expect(result.errors.join('\n')).not.toContain('frontmatter');
});

test('reports unknown, missing and invalid frontmatter fields in article, research and initiative documents', () => {
  const workspaceRoot = createWorkspace('syncd-docs-invalid', {
    '.xdrs/index.md': rootIndex(),
    '.xdrs/_local/adrs/index.md': localAdrIndex([
      '- [001-guide](principles/articles/001-guide.md) - Guide',
      '- [001-study](principles/researches/001-study.md) - Study',
      '- [001-myinitiative](principles/initiatives/001-myinitiative.md) - My initiative',
    ]),
    '.xdrs/_local/adrs/principles/articles/001-guide.md': '---\nsync-date: 2026-11-04\nauthor: me\n---\n\n' + articleDocument('Body.'),
    '.xdrs/_local/adrs/principles/researches/001-study.md': '---\nsync-date: never\n---\n\n' + researchDocument('Context.', 'Question: Is this right?'),
    '.xdrs/_local/adrs/principles/initiatives/001-myinitiative.md': '---\nauthor: me\n---\n\n' + initiativeDocument('Body.'),
  });

  const result = lintWorkspace(workspaceRoot);
  const errors = result.errors.join('\n');

  expect(errors).toContain('Article frontmatter has unknown field "author" (only sync-date is allowed)');
  expect(errors).toContain('Research frontmatter sync-date must be a valid ISO date YYYY-MM-DD');
  expect(errors).toContain('Initiative frontmatter has unknown field "author" (only sync-date is allowed)');
  expect(errors).toContain('Initiative frontmatter must include a sync-date field when present');
});

test('reports a root index above the word cap (edge case)', () => {
  const filler = Array.from({ length: 2601 }, () => 'filler').join(' ');
  const workspaceRoot = createWorkspace('root-index-word-cap', {
    '.xdrs/index.md': `${rootIndex(['[_core](_core/index.md)'])}\n\n${filler}\n`,
    ...coreWithScopeTypes(['standard']),
  });

  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(activationErrors(result)).toContain('Root index exceeds 2600 words');
  expect(activationErrors(result)).toContain('[_core-adr-policy-022.13-root-index-word-cap]');
});

test('root index produced by the sync passes the root index checks (integration)', () => {
  const workspaceRoot = createWorkspace('root-index-sync-lint', {
    '.xdrs/index.md': rootIndex(['[_core](_core/index.md)']),
    ...scopeFiles('acme-base', 'extends-only: true\n', 'platform'),
    ...scopeFiles('acme-team', 'extends: acme-base\n'),
  });

  syncRootIndex(workspaceRoot);
  const result = lintWorkspace(workspaceRoot, { ignoreExternal: false });

  expect(result.errors.filter((e) => e.includes('Root index') || e.includes('_core-adr-policy-022'))).toEqual([]);
  expect(fs.readFileSync(path.join(workspaceRoot, '.xdrs', 'index.md'), 'utf8')).toContain('[View scope acme-base](acme-base/index.md) `extends-only`');
});
