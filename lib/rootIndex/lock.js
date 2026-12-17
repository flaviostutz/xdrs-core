'use strict';

const fs = require('fs');
const path = require('path');

// Reads the .filedist.lock written by filedist to find which scopes were installed from an external package
// (_core-adr-policy-022.14-read-only-tag). Only the root index sync reads the lock; lint and agents rely on the tag.

function isFile(filePath) {
  try { return fs.statSync(filePath).isFile(); } catch { return false; }
}

// Finds the nearest .filedist.lock starting at startDir and walking up, since filedist may be run from a parent of the XDRS root.
function findFiledistLock(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(dir, '.filedist.lock');
    if (isFile(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function unquoteYamlScalar(value) {
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

// Returns absolute paths of all files tracked in the nearest .filedist.lock. Supports the YAML lockfile written by filedist
// (files: { <outputDir>: ["<path>|<package>|<version>|..."] }, paths relative to <outputDir>) and the legacy format
// with one "<path>|<package>|<version>" entry per line (paths relative to the lockfile directory).
function loadFiledistPaths(startDir) {
  const lockPath = findFiledistLock(startDir);
  if (!lockPath) return new Set();
  const lockDir = path.dirname(lockPath);
  const content = fs.readFileSync(lockPath, 'utf8');
  const paths = new Set();
  let inFiles = false;
  let outputDir = '.';
  for (const line of content.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      continue;
    }
    if (/^\S/.test(line)) inFiles = false;
    if (inFiles) {
      const dirMatch = line.match(/^ {2}(\S.*?):\s*$/);
      if (dirMatch) {
        outputDir = unquoteYamlScalar(dirMatch[1]);
        continue;
      }
    }
    const entry = unquoteYamlScalar(line.trim().replace(/^-\s+/, ''));
    const parts = entry.split('|');
    if (parts.length >= 2) {
      const baseDir = inFiles ? path.join(lockDir, outputDir) : lockDir;
      paths.add(path.normalize(path.join(baseDir, parts[0])));
    }
  }
  return paths;
}

// Names of the scopes (first folder under xdrsRoot) that have at least one file tracked in the lock.
// An unreadable lock gives an empty set and a warning instead of failing the sync.
function lockTrackedScopes(xdrsRoot, warnings = []) {
  const scopes = new Set();
  let paths;
  try {
    paths = loadFiledistPaths(path.dirname(path.resolve(xdrsRoot)));
  } catch (error) {
    warnings.push(`Cannot read .filedist.lock (${error.message}); no scope was detected as read-only from it`);
    return scopes;
  }
  for (const filePath of paths) {
    const relative = path.relative(path.resolve(xdrsRoot), filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) continue;
    const [scopeName] = relative.split(path.sep);
    if (scopeName) scopes.add(scopeName);
  }
  return scopes;
}

module.exports = { findFiledistLock, loadFiledistPaths, lockTrackedScopes };
