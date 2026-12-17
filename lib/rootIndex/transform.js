'use strict';

const { MAX_ROOT_INDEX_WORDS, countWords, fitDescriptions } = require('./budget');
const { cleanupIndex } = require('./cleanup');
const {
  findDescription,
  findFencedLines,
  findScopeLinks,
  isBlank,
  joinLines,
  parseBlocks,
  scopeLinkMatches,
  splitContent,
} = require('./parse');
const { DEFAULT_RANK } = require('./scopes');

// Lint imports this legend (_core-adr-policy-022.09-root-index-ownership), so both always agree.
const ACTIVATION_LEGEND_TEXT = 'Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends; `read-only` scopes MUST NOT be edited (see _core-adr-policy-022)';
// Legend written before the `read-only` tag existed; the sync replaces it by the current one.
const LEGACY_LEGEND_TEXT = 'Scopes tagged `disabled` MUST be ignored; `extends-only` scopes apply only via extends (see _core-adr-policy-022)';

class RootIndexError extends Error {}

function buildBlock(scope) {
  const tag = (scope.extendsOnly ? ' `extends-only`' : '') + (scope.readOnly ? ' `read-only`' : '');
  return [`### ${scope.name}`, '', `[View scope ${scope.name}](${scope.name}/index.md)${tag}`, '', '---'];
}

const compareNames = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byRankThenName = (a, b) => a.rank - b.rank || compareNames(a.name, b.name);

function scopeBlocksOf(lines, info) {
  return parseBlocks(lines, findFencedLines(lines))
    .map((block) => {
      const names = block.scopes.filter((name) => name !== '_local');
      return { ...block, name: names[0], rank: names.length ? (info.get(names[0])?.rank ?? DEFAULT_RANK) : null };
    })
    .filter((block) => block.rank !== null);
}

// Inserts one scope block after the last block of equal or lower rank, before the first block of a
// higher rank, or before the _local section (_core-adr-policy-022.12-root-index-ordering-and-cleanup).
function insertScope(lines, scope, info) {
  const block = buildBlock(scope);
  const scopeBlocks = scopeBlocksOf(lines, info);
  const anchor = [...scopeBlocks].reverse().find((candidate) => candidate.rank <= scope.rank);
  if (anchor) {
    const separator = anchor.hasSeparator ? [] : ['---'];
    return [...lines.slice(0, anchor.end + 1), ...separator, '', ...block, ...lines.slice(anchor.end + 1)];
  }
  if (scopeBlocks.length > 0) {
    return [...lines.slice(0, scopeBlocks[0].start), ...block, '', ...lines.slice(scopeBlocks[0].start)];
  }
  const localBlock = parseBlocks(lines, findFencedLines(lines)).find((candidate) => /^_local\b/.test(candidate.name));
  if (localBlock) {
    return [...lines.slice(0, localBlock.start), ...block, '', ...lines.slice(localBlock.start)];
  }
  const end = lines.length > 0 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
  return [...lines.slice(0, end), '', ...block, ...lines.slice(end)];
}

// Appends `read-only` after the tags of every link of a read-only scope that does not carry it yet; never removes tags
// (_core-adr-policy-022.10-root-index-sync).
function tagExistingLinks(lines, info, report) {
  const fenced = findFencedLines(lines);
  return lines.map((line, index) => {
    if (fenced[index]) return line;
    let result = line;
    for (const { name, end } of scopeLinkMatches(line).reverse()) {
      if (!info.get(name)?.readOnly) continue;
      const tags = result.slice(end).match(/^(?:[ \t]*`[^`]*`)*/)[0];
      if (/`read-only`/.test(tags)) continue;
      result = `${result.slice(0, end + tags.length)} \`read-only\`${result.slice(end + tags.length)}`;
      report.tagged.push(name);
    }
    return result;
  });
}

function upgradeLegend(lines) {
  return lines.map((line) => (line.trim() === LEGACY_LEGEND_TEXT ? ACTIVATION_LEGEND_TEXT : line));
}

function ensureLegend(lines) {
  if (lines.some((line) => line.includes(ACTIVATION_LEGEND_TEXT))) return lines;
  const first = parseBlocks(lines, findFencedLines(lines))[0];
  const at = first ? first.start : lines.length;
  return [...lines.slice(0, at), ACTIVATION_LEGEND_TEXT, '', ...lines.slice(at)];
}

// Reorders the blocks of listed scopes by rank and name, keeping the text between blocks in place.
function reorderBlocks(lines, info) {
  const slots = scopeBlocksOf(lines, info);
  if (slots.length < 2) return lines;
  const sorted = [...slots].sort(byRankThenName);
  const result = lines.slice(0, slots[0].start);
  sorted.forEach((block, i) => {
    result.push(...lines.slice(block.start, block.end + 1));
    if (i + 1 < slots.length) result.push(...lines.slice(slots[i].end + 1, slots[i + 1].start));
  });
  result.push(...lines.slice(slots[slots.length - 1].end + 1));
  return result;
}

// A description is managed by the tool when it equals the frontmatter description or is a word prefix
// of it ending with the truncation mark.
function isManagedText(text, full) {
  if (text === full) return true;
  if (!text.endsWith(' [...]')) return false;
  const prefix = text.slice(0, -' [...]'.length).trim();
  return prefix !== '' && (full === prefix || full.startsWith(`${prefix} `));
}

function findManagedDescriptions(lines, info, fresh, regenerate) {
  const managed = [];
  for (const block of scopeBlocksOf(lines, info)) {
    const scope = info.get(block.name);
    if (new Set(block.scopes.filter((name) => name !== '_local')).size !== 1 || !scope || !scope.description) continue;
    const description = findDescription(lines, block);
    if (!description) continue;
    const isManaged = description.text === ''
      ? fresh.has(scope.name) || regenerate
      : isManagedText(description.text, scope.description);
    if (isManaged) managed.push({ scope, description });
  }
  return managed;
}

// Recomputes the descriptions managed by the tool so the whole file fits in the word cap.
function applyDescriptions(lines, info, fresh, regenerate) {
  const managed = findManagedDescriptions(lines, info, fresh, regenerate);
  const kept = lines.filter((_, i) => !managed.some(({ description }) => description.text !== '' && i >= description.from && i <= description.to));
  const allowance = MAX_ROOT_INDEX_WORDS - countWords(joinLines(kept, '\n'));
  const texts = fitDescriptions(managed.map(({ scope }) => scope.description), allowance);
  if (!texts) {
    throw new RootIndexError(`Root index cannot fit in ${MAX_ROOT_INDEX_WORDS} words even with descriptions shortened to the minimum; shorten or remove hand-edited text`);
  }

  const result = [...lines];
  const order = managed.map((entry, i) => ({ ...entry, text: texts[i] })).sort((a, b) => b.description.linkLine - a.description.linkLine);
  for (const { description, text } of order) {
    if (description.text !== '') {
      result.splice(description.from, description.to - description.from + 1, text);
    } else {
      const afterBlank = description.linkLine > 0 && isBlank(result[description.linkLine - 1]);
      result.splice(description.linkLine, 0, ...(afterBlank ? [text, ''] : ['', text, '']));
    }
  }
  return result;
}

// Computes the new root index content. `scopes` come from readScopes; the input content is never mutated.
function transformIndex(content, scopes, options) {
  const { cleanupOrphans, regenerate } = options;
  const report = { added: [], removed: [], cleaned: [], tagged: [], warnings: [] };
  const info = new Map(scopes.map((scope) => [scope.name, scope]));
  const { lines: original, eol } = splitContent(content);
  let lines = original;

  if (cleanupOrphans) lines = cleanupIndex(lines, new Set(info.keys()), report);

  const linked = findScopeLinks(lines, findFencedLines(lines));
  const inBlocks = new Set(scopeBlocksOf(lines, info).flatMap((block) => block.scopes));
  const missing = scopes.filter((scope) => !linked.has(scope.name)).sort(byRankThenName);
  for (const scope of scopes) {
    if (linked.has(scope.name) && !inBlocks.has(scope.name)) {
      report.warnings.push(`Scope "${scope.name}" is linked outside a block; left as is`);
    }
  }

  const fresh = new Set();
  for (const scope of missing) {
    lines = insertScope(lines, scope, info);
    fresh.add(scope.name);
    report.added.push(scope.name);
    if (scope.readOnly) report.tagged.push(scope.name);
  }
  lines = tagExistingLinks(lines, info, report);
  lines = upgradeLegend(lines);
  if (missing.some((scope) => scope.extendsOnly || scope.readOnly) || report.tagged.length > 0) lines = ensureLegend(lines);
  if (regenerate) lines = reorderBlocks(lines, info);
  lines = applyDescriptions(lines, info, fresh, regenerate);

  const result = joinLines(lines, eol);
  if (countWords(result) > MAX_ROOT_INDEX_WORDS) {
    throw new RootIndexError(`Root index has ${countWords(result)} words, above the ${MAX_ROOT_INDEX_WORDS} words limit; shorten or remove hand-edited text`);
  }
  report.warnings.push(...(scopes.warnings || []));
  for (const scope of scopes) report.warnings.push(...scope.warnings);
  return { content: result, ...report };
}

module.exports = { ACTIVATION_LEGEND_TEXT, LEGACY_LEGEND_TEXT, RootIndexError, transformIndex };
