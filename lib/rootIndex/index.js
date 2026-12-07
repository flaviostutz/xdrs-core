'use strict';

const { registerIndexSync } = require('./autorun');
const { runIndexCli } = require('./cli');
const { MAX_ROOT_INDEX_WORDS, countWords } = require('./budget');
const { RootIndexError, syncRootIndex } = require('./sync');

module.exports = {
  MAX_ROOT_INDEX_WORDS,
  RootIndexError,
  countWords,
  registerIndexSync,
  runIndexCli,
  syncRootIndex,
};
