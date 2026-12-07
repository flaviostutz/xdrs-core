'use strict';

const { RootIndexError, registerIndexSync, syncRootIndex } = require('./rootIndex');

module.exports = {
  ...require('./testPrompt'),
  RootIndexError,
  registerIndexSync,
  syncRootIndex,
};