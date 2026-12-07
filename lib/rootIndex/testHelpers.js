'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const TEMPLATE_PATH = path.join(__dirname, '..', '..', 'templates', 'root-index', 'index.md');

function createWorkspace(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
}

function writeScope(workspace, name, { type = 'standard', description = `Description of ${name}`, extra = '' } = {}) {
  const dir = path.join(workspace, '.xdrs', name);
  fs.mkdirSync(dir, { recursive: true });
  const descriptionLine = description === null ? '' : `description: ${description}\n`;
  const typeLine = type === null ? '' : `scope-type: ${type}\n`;
  fs.writeFileSync(path.join(dir, 'index.md'), `---\nname: ${name}\n${descriptionLine}${typeLine}${extra}---\n\n# ${name}\n`);
}

function indexPath(workspace) {
  return path.join(workspace, '.xdrs', 'index.md');
}

function writeIndex(workspace, content) {
  fs.mkdirSync(path.join(workspace, '.xdrs'), { recursive: true });
  fs.writeFileSync(indexPath(workspace), content);
}

function readIndex(workspace) {
  return fs.readFileSync(indexPath(workspace), 'utf8');
}

function templateContent() {
  return fs.readFileSync(TEMPLATE_PATH, 'utf8');
}

// Scope names in the order their links appear in the index.
function linkedScopes(content) {
  return [...content.matchAll(/\[View scope ([^\]]+)\]/g)].map((match) => match[1]);
}

module.exports = { createWorkspace, indexPath, linkedScopes, readIndex, templateContent, writeIndex, writeScope };
