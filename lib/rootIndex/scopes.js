'use strict';

const fs = require('fs');
const path = require('path');
const { minimatch } = require('minimatch');

const { lockTrackedScopes } = require('./lock');

// Rank used to order scopes in the root index: core < reference < platform < standard.
// Custom, compiled and unranked types count as standard (_core-adr-policy-022.12).
const TYPE_RANKS = { core: 0, reference: 1, platform: 2, standard: 3 };
const DEFAULT_RANK = TYPE_RANKS.standard;

function isFile(filePath) {
  try { return fs.statSync(filePath).isFile(); } catch { return false; }
}

function isDirectory(dirPath) {
  try { return fs.statSync(dirPath).isDirectory(); } catch { return false; }
}

function frontmatterOf(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  return match ? match[1] : null;
}

function parseScopeTypes(raw) {
  const inner = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  return inner.split(',').map((type) => type.trim()).filter(Boolean);
}

function rankOf(types) {
  if (types.length === 0) return DEFAULT_RANK;
  return Math.max(...types.map((type) => (type in TYPE_RANKS ? TYPE_RANKS[type] : DEFAULT_RANK)));
}

function unquote(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

// Reduces a description to plain single-line text so it cannot alter the root index structure.
function sanitizeDescription(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[#>\-*+=~\s]+/, '')
    .trim();
}

// Returns the single-line description of a frontmatter block, or null when it is missing or not a plain single line.
function readDescription(frontmatter) {
  const lines = frontmatter.split(/\r?\n/);
  const index = lines.findIndex((line) => /^description:/.test(line));
  if (index < 0) return null;
  const raw = lines[index].slice('description:'.length).trim();
  if (!raw || /^[>|][+-]?\d*$/.test(raw)) return null;
  if (index + 1 < lines.length && /^[ \t]+\S/.test(lines[index + 1])) return null;
  return sanitizeDescription(unquote(raw)) || null;
}

function readField(frontmatter, key) {
  const match = frontmatter.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'));
  return match ? match[1].trim() : null;
}

// Reads what the root index needs from one scope folder; returns null when the folder is not a scope.
function readScope(xdrsRoot, name) {
  const indexPath = path.join(xdrsRoot, name, 'index.md');
  if (!isFile(indexPath)) return null;

  const scope = { name, rank: DEFAULT_RANK, description: null, extendsOnly: false, readOnly: false, warnings: [] };
  let content;
  try {
    content = fs.readFileSync(indexPath, 'utf8');
  } catch {
    scope.warnings.push(`Scope "${name}": cannot read ${name}/index.md; listed without description`);
    return scope;
  }

  const frontmatter = frontmatterOf(content);
  if (frontmatter === null) {
    scope.warnings.push(`Scope "${name}": ${name}/index.md has no frontmatter; listed without description`);
    return scope;
  }

  const rawTypes = readField(frontmatter, 'scope-type');
  scope.rank = rankOf(rawTypes ? parseScopeTypes(rawTypes) : []);
  scope.extendsOnly = readField(frontmatter, 'extends-only') === 'true';
  scope.description = readDescription(frontmatter);
  if (!scope.description) {
    scope.warnings.push(`Scope "${name}": missing or non single-line description in ${name}/index.md; listed without description`);
  }
  return scope;
}

// Splits a glob list on commas that are not inside braces, so `{a,b}` stays one pattern.
function splitGlobList(text) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '{') depth += 1;
    if (char === '}' && depth > 0) depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

// Marks the scopes that are read-only: lock-tracked (unless ignoreFiledist) OR matching a glob on the folder name
// (_core-adr-policy-022.14-read-only-tag). `_local` is never listed, so it is never marked.
function markReadOnly(xdrsRoot, scopes, { readOnlyPatterns = [], ignoreFiledist = false }) {
  const warnings = [];
  const tracked = ignoreFiledist ? new Set() : lockTrackedScopes(xdrsRoot, warnings);
  const patterns = readOnlyPatterns.flatMap(splitGlobList);
  for (const scope of scopes) {
    scope.readOnly = tracked.has(scope.name) || patterns.some((pattern) => minimatch(scope.name, pattern));
  }
  return warnings;
}

// Every folder under the XDRS root with an index.md is a scope, except _local (never listed).
// The returned array also carries `warnings` that are not tied to one scope.
function readScopes(xdrsRoot, options = {}) {
  const scopes = [];
  for (const entry of fs.readdirSync(xdrsRoot).sort()) {
    if (entry === '_local' || entry.startsWith('.')) continue;
    if (!isDirectory(path.join(xdrsRoot, entry))) continue;
    const scope = readScope(xdrsRoot, entry);
    if (scope) scopes.push(scope);
  }
  scopes.warnings = markReadOnly(xdrsRoot, scopes, options);
  return scopes;
}

module.exports = {
  DEFAULT_RANK,
  TYPE_RANKS,
  isDirectory,
  isFile,
  readScopes,
  splitGlobList,
  sanitizeDescription,
};
