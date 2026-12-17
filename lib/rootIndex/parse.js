'use strict';

// Markdown parsing helpers for the root index (_core-adr-policy-022.10-root-index-sync).
// A block spans from a `###` heading to the next `---` line (inclusive), or to the line before the
// next heading of any level 1-3 when there is no separator.

const SCOPE_LINK_RE = /!?\[[^\]]*\]\(\s*(?:\.\/)?([^/)\s]+)\/index\.md\s*\)/g;
const PLACEHOLDER_RE = /^\s*\[OTHER SCOPES HERE\]\s*$/;

function splitContent(content) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return { lines: content.split(/\r?\n/), eol };
}

function joinLines(lines, eol) {
  return lines.join(eol);
}

// Marks the lines that are inside fenced code blocks (fence lines included).
function findFencedLines(lines) {
  const fenced = new Array(lines.length).fill(false);
  let fence = null;
  lines.forEach((line, index) => {
    const match = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      fenced[index] = true;
      if (match && match[1][0] === fence.char && match[1].length >= fence.length) fence = null;
    } else if (match) {
      fenced[index] = true;
      fence = { char: match[1][0], length: match[1].length };
    }
  });
  return fenced;
}

function isBlank(line) {
  return line.trim() === '';
}

function isSeparator(line) {
  return /^---\s*$/.test(line);
}

function scopeLinksOf(line) {
  const names = [];
  for (const match of line.matchAll(SCOPE_LINK_RE)) {
    if (match[1] !== '.' && match[1] !== '..') names.push(match[1]);
  }
  return names;
}

// Scope links of one line with the offset where each link ends (where its tags start), outside any check of fences.
function scopeLinkMatches(line) {
  const links = [];
  for (const match of line.matchAll(SCOPE_LINK_RE)) {
    if (match[1] !== '.' && match[1] !== '..') links.push({ name: match[1], end: match.index + match[0].length });
  }
  return links;
}

// Returns the list of blocks with the scopes they link (excluding fenced lines).
function parseBlocks(lines, fenced) {
  const blocks = [];
  let current = null;

  const close = (end, hasSeparator) => {
    current.end = end;
    current.hasSeparator = hasSeparator;
    current.scopes = [];
    for (let i = current.start; i <= end; i += 1) {
      if (fenced[i]) continue;
      current.scopes.push(...scopeLinksOf(lines[i]));
    }
    blocks.push(current);
    current = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    if (fenced[i]) continue;
    const heading = lines[i].match(/^(#{1,3})\s+(.*?)\s*$/);
    if (heading) {
      if (current) close(i - 1, false);
      if (heading[1].length === 3) current = { start: i, name: heading[2] };
    } else if (current && isSeparator(lines[i])) {
      close(i, true);
    }
  }
  if (current) close(lines.length - 1, false);
  return blocks;
}

// First occurrence of each scope link outside fenced code: Map scopeName -> line index.
function findScopeLinks(lines, fenced) {
  const links = new Map();
  lines.forEach((line, index) => {
    if (fenced[index]) return;
    for (const name of scopeLinksOf(line)) {
      if (!links.has(name)) links.set(name, index);
    }
  });
  return links;
}

// Locates the description of a single-scope block: the non-blank lines between the heading and the link line.
function findDescription(lines, block) {
  let linkLine = -1;
  for (let i = block.start + 1; i <= block.end; i += 1) {
    if (scopeLinksOf(lines[i]).length > 0) {
      linkLine = i;
      break;
    }
  }
  if (linkLine < 0) return null;
  let from = block.start + 1;
  let to = linkLine - 1;
  while (from <= to && isBlank(lines[from])) from += 1;
  while (to >= from && isBlank(lines[to])) to -= 1;
  const text = from <= to ? lines.slice(from, to + 1).join(' ').replace(/\s+/g, ' ').trim() : '';
  return { linkLine, from, to, text };
}

module.exports = {
  PLACEHOLDER_RE,
  findDescription,
  findFencedLines,
  findScopeLinks,
  isBlank,
  isSeparator,
  joinLines,
  parseBlocks,
  scopeLinkMatches,
  scopeLinksOf,
  splitContent,
};
