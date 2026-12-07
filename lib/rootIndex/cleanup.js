'use strict';

const {
  PLACEHOLDER_RE,
  findFencedLines,
  isBlank,
  isSeparator,
  parseBlocks,
} = require('./parse');

function withoutRange(lines, from, to) {
  return [...lines.slice(0, from), ...lines.slice(to + 1)];
}

// Removes a block and the blank line that follows it.
function withoutBlock(lines, block) {
  const to = block.end + 1 < lines.length && isBlank(lines[block.end + 1]) ? block.end + 1 : block.end;
  return withoutRange(lines, block.start, to);
}

function removeLegacyPlaceholder(lines, report) {
  const fenced = findFencedLines(lines);
  const result = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (fenced[i] || !PLACEHOLDER_RE.test(lines[i])) {
      result.push(lines[i]);
      continue;
    }
    report.cleaned.push('removed legacy placeholder [OTHER SCOPES HERE]');
    // Avoid leaving two blank lines where the placeholder was.
    if (result.length > 0 && isBlank(result[result.length - 1]) && i + 1 < lines.length && isBlank(lines[i + 1])) i += 1;
  }
  return result;
}

function removeOrphanBlocks(lines, installed, report) {
  let result = lines;
  const blocks = parseBlocks(result, findFencedLines(result));
  const scopeBlocks = blocks.filter((block) => block.scopes.some((name) => name !== '_local'));
  if (installed.size === 0) {
    if (scopeBlocks.length > 0) report.warnings.push('No scope folders found; skipped removing blocks of missing scopes');
    return result;
  }
  for (const block of [...blocks].reverse()) {
    const names = block.scopes.filter((name) => name !== '_local');
    if (names.length === 0 || names.some((name) => installed.has(name))) continue;
    result = withoutBlock(result, block);
    report.removed.push(...names);
  }
  return result;
}

function removeEmptySections(lines, report) {
  let result = lines;
  const blocks = parseBlocks(result, findFencedLines(result));
  for (const block of [...blocks].reverse()) {
    if (block.scopes.length > 0) continue;
    const body = result.slice(block.start + 1, block.end + 1);
    if (!body.every((line) => isBlank(line) || isSeparator(line))) continue;
    result = withoutBlock(result, block);
    report.cleaned.push(`removed empty section "${block.name}"`);
  }
  return result;
}

function collapseDuplicateSeparators(lines, report) {
  const fenced = findFencedLines(lines);
  const result = [];
  let lastContent = null;
  for (let i = 0; i < lines.length; i += 1) {
    if (!fenced[i] && isSeparator(lines[i]) && lastContent !== null && !lastContent.fenced && isSeparator(lastContent.line)) {
      report.cleaned.push('removed duplicated separator');
      if (i + 1 < lines.length && isBlank(lines[i + 1])) i += 1;
      continue;
    }
    result.push(lines[i]);
    if (!isBlank(lines[i])) lastContent = { line: lines[i], fenced: fenced[i] };
  }
  return result;
}

// Removes what no longer belongs in the index: legacy placeholder, blocks of scopes that are gone,
// empty sections and duplicated separators (_core-adr-policy-022.12-root-index-ordering-and-cleanup).
function cleanupIndex(lines, installed, report) {
  let result = removeLegacyPlaceholder(lines, report);
  result = removeOrphanBlocks(result, installed, report);
  result = removeEmptySections(result, report);
  return collapseDuplicateSeparators(result, report);
}

module.exports = { cleanupIndex };
