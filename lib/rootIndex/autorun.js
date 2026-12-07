'use strict';

const { runIndexCli } = require('./cli');

const SYNC_COMMANDS = new Set(['install', 'update', 'remove']);
const FILEDIST_COMMANDS = new Set(['install', 'check', 'list', 'remove', 'init', 'presets', 'update']);

// Mirrors how filedist picks the command: the first argument (after an optional --config pair), `install` by default.
function filedistCommand(args) {
  const rest = args[0] === '--config' ? args.slice(2) : args;
  return FILEDIST_COMMANDS.has(rest[0]) ? rest[0] : 'install';
}

function changesScopes(args) {
  if (args.includes('--dry-run') || args.includes('--help') || args.includes('-h')) return false;
  return SYNC_COMMANDS.has(filedistCommand(args));
}

function outputDirOf(args) {
  for (let i = 0; i < args.length; i += 1) {
    if ((args[i] === '--output' || args[i] === '-o') && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith('--output=')) return args[i].slice('--output='.length);
  }
  return '.';
}

// Runs the root index sync (_core-adr-policy-022.11-root-index-sync-triggers) once the process exits,
// because filedist's bin shim calls process.exit when it finishes. Only synchronous work is allowed here.
function syncOnExit(args) {
  const output = outputDirOf(args);
  process.on('exit', (code) => {
    if (code !== 0) return;
    if (runIndexCli([output]) !== 0) process.exitCode = 1;
  });
}

/**
 * Prepares the arguments of a filedist bin shim so that the root index is synced after a successful
 * install, update or remove. Strips `--index=false` (the opt-out) and returns the arguments to give to filedist.
 *
 * @param {string[]} args Command line arguments, normally `process.argv.slice(2)`.
 * @returns {string[]} Arguments to pass on to filedist.
 */
function registerIndexSync(args) {
  const enabled = !args.includes('--index=false');
  const filedistArgs = args.filter((arg) => arg !== '--index=false' && arg !== '--index=true');
  if (enabled && changesScopes(filedistArgs)) syncOnExit(filedistArgs);
  return filedistArgs;
}

module.exports = { filedistCommand, registerIndexSync };
