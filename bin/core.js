#!/usr/bin/env node
'use strict';

const { runLintCli } = require('../lib/lint');
const { registerIndexSync, runIndexCli } = require('../lib/rootIndex');

const args = process.argv.slice(2);

if (args.includes('--version')) {
	// the version is stamped into package.json at publish time (see `make publish`)
	console.log(require('../package.json').version);
} else if (args[0] === 'lint') {
	process.exitCode = runLintCli(args.slice(1));
} else if (args[0] === 'index') {
	process.exitCode = runIndexCli(args.slice(1));
} else {
	// the root index is synced when the process exits, unless disabled with --index=false
	require('filedist').binpkg(__dirname, registerIndexSync(args));
}
