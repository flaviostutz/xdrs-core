#!/usr/bin/env node
'use strict';

const { registerIndexSync } = require('xdrs-core');

// adds the scopes installed by this package to the consumer's root index (use --index=false to skip)
const args = registerIndexSync(process.argv.slice(2));
require('filedist').binpkg(__dirname, args);
