'use strict';

const fs = require('fs');
const path = require('path');

const { RootIndexError, transformIndex } = require('./transform');
const { isDirectory, isFile, readScopes } = require('./scopes');

const DEFAULT_TEMPLATE_PATH = path.join(__dirname, '..', '..', 'templates', 'root-index', 'index.md');

// A folder holding an index.md (or named .xdrs) is the XDRS root itself; otherwise its .xdrs subfolder is.
function resolveXdrsRoot(target) {
  const resolved = path.resolve(target);
  if (isFile(path.join(resolved, 'index.md')) || path.basename(resolved) === '.xdrs') return resolved;
  return path.join(resolved, '.xdrs');
}

function writeFileAtomic(filePath, content) {
  const tmpPath = path.join(path.dirname(filePath), `.index.md.${process.pid}.tmp`);
  const mode = isFile(filePath) ? fs.statSync(filePath).mode & 0o777 : 0o644;
  try {
    fs.writeFileSync(tmpPath, content);
    fs.chmodSync(tmpPath, mode);
    fs.renameSync(tmpPath, filePath);
  } catch (error) {
    fs.rmSync(tmpPath, { force: true });
    throw error;
  }
}

/**
 * Adds installed scopes to the root index of an XDRS workspace and cleans up what is gone
 * (_core-adr-policy-022.10 to 022.13). Writes the file only when its content changes.
 *
 * @param {string} [target] Workspace folder (its `.xdrs` is used) or the XDRS root folder. Defaults to cwd.
 * Scopes are tagged `read-only` when they have a file in the nearest `.filedist.lock` (unless `ignoreFiledist`) or their
 * folder name matches one of `readOnlyPatterns` (_core-adr-policy-022.14-read-only-tag).
 *
 * @param {{cleanupOrphans?: boolean, regenerate?: boolean, templatePath?: string, readOnlyPatterns?: string[], ignoreFiledist?: boolean}} [options]
 * @returns {{indexPath: string, changed: boolean, created: boolean, added: string[], removed: string[], cleaned: string[], tagged: string[], warnings: string[]}}
 * @throws {RootIndexError} when the XDRS root is missing or the index cannot fit in the word cap.
 */
function syncRootIndex(target = '.', options = {}) {
  const { cleanupOrphans = true, regenerate = false, templatePath = DEFAULT_TEMPLATE_PATH, readOnlyPatterns = [], ignoreFiledist = false } = options;
  const xdrsRoot = resolveXdrsRoot(target);
  if (!isDirectory(xdrsRoot)) throw new RootIndexError(`XDRS root not found: ${xdrsRoot}`);

  const indexPath = path.join(xdrsRoot, 'index.md');
  const created = !isFile(indexPath);
  const original = fs.readFileSync(created ? templatePath : indexPath, 'utf8');

  const result = transformIndex(original, readScopes(xdrsRoot, { readOnlyPatterns, ignoreFiledist }), { cleanupOrphans, regenerate });
  const changed = created || result.content !== original;
  if (changed) writeFileAtomic(indexPath, result.content);

  const { content, ...report } = result;
  return { indexPath, changed, created, ...report };
}

module.exports = { RootIndexError, resolveXdrsRoot, syncRootIndex };
