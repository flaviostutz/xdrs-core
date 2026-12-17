'use strict';

const path = require('path');

const { syncRootIndex } = require('./sync');

// Flags of the filedist CLI that take a value; `postExtractCmd` appends them to the command.
const FLAGS_WITH_VALUE = new Set(['--output', '-o', '--files', '--exclude', '--content-regex', '--presets', '--config']);

const HELP = `Usage: xdrs-core index [options] [path]

Adds installed scopes to the root index (.xdrs/index.md), keeping existing order, tags and
hand-edited text. Creates the index from the packaged template when it does not exist.

Arguments:
  path                        Workspace folder (its .xdrs is used) or the XDRS root folder (default: .)

Options:
  --output, -o <dir>          Same as path; lets the command run as a filedist postExtractCmd
  --cleanup-orphans[=bool]    Remove blocks of scopes that are gone, legacy placeholders and empty
                              sections (default: true)
  --read-only=<globs>         Tag scopes whose folder name matches as read-only (comma list or repeated;
                              commas inside braces are kept). Scopes with a file in the nearest
                              .filedist.lock are tagged too. Tags are only added, never removed
  --ignore-filedist[=bool]    Do not detect read-only scopes from .filedist.lock (default: false)
  --regenerate[=bool]         Also reorder blocks by scope type and fill missing descriptions (default: false)
  --verbose, -v               Also report when the index is already up to date
  --help, -h                  Show this help

Examples:
  npx xdrs-core index
  npx xdrs-core index ./output
  npx xdrs-core index --cleanup-orphans=false
  npx xdrs-core index --regenerate
  npx xdrs-core index --read-only="acme-*,shared" --ignore-filedist=true
`;

function parseBoolean(name, value) {
  if (value === undefined || value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid value for ${name}: "${value}" (expected true or false)`);
}

// Parses the arguments of `xdrs-core index`. Unknown flags are ignored because filedist forwards its own
// flags to a postExtractCmd.
function parseIndexArgs(argv) {
  const options = { cleanupOrphans: true, regenerate: false, readOnlyPatterns: [], ignoreFiledist: false, verbose: false, help: false, target: null };
  let output = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const [name, inlineValue] = arg.startsWith('--') && arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    if (name === '--help' || name === '-h') options.help = true;
    else if (name === '--verbose' || name === '-v') options.verbose = true;
    else if (name === '--cleanup-orphans') options.cleanupOrphans = parseBoolean(name, inlineValue);
    else if (name === '--regenerate') options.regenerate = parseBoolean(name, inlineValue);
    else if (name === '--ignore-filedist') options.ignoreFiledist = parseBoolean(name, inlineValue);
    else if (name === '--read-only') {
      // only the `--read-only=<globs>` form is supported: filedist may read a separate value as a positional argument
      if (inlineValue === undefined) throw new Error('--read-only requires a value: --read-only=<globs>');
      options.readOnlyPatterns.push(inlineValue);
    }
    else if (name === '--output' || name === '-o') {
      output = inlineValue !== undefined ? inlineValue : argv[(i += 1)];
    } else if (arg.startsWith('-')) {
      if (inlineValue === undefined && FLAGS_WITH_VALUE.has(arg)) i += 1;
    } else if (options.target === null) {
      options.target = arg;
    }
  }
  options.target = options.target ?? output ?? '.';
  return options;
}

function runIndexCli(argv, io = { log: console.log, error: console.error }) {
  let options;
  try {
    options = parseIndexArgs(argv);
  } catch (error) {
    io.error(`Error: ${error.message}`);
    return 1;
  }
  if (options.help) {
    io.log(HELP);
    return 0;
  }

  try {
    const result = syncRootIndex(options.target, options);
    const display = path.relative(process.cwd(), result.indexPath) || result.indexPath;
    for (const warning of result.warnings) io.error(`Warning: ${warning}`);
    if (result.changed) {
      io.log(`Root index ${result.created ? 'created' : 'updated'}: ${display}`);
      for (const name of result.added) io.log(`  + ${name}`);
      for (const name of result.removed) io.log(`  - ${name}`);
      for (const name of [...new Set(result.tagged)]) io.log(`  # tagged read-only: ${name}`);
      for (const text of [...new Set(result.cleaned)]) io.log(`  ~ ${text}`);
    } else if (options.verbose) {
      io.log(`Root index is up to date: ${display}`);
    }
    return 0;
  } catch (error) {
    io.error(`Error: ${error.message}`);
    return 1;
  }
}

module.exports = { HELP, parseIndexArgs, runIndexCli };
