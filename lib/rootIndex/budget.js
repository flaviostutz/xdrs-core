'use strict';

// Root index size budget (_core-adr-policy-022.13-root-index-word-cap).
const MAX_ROOT_INDEX_WORDS = 2600;
const MIN_DESCRIPTION_WORDS = 10;
const TRUNCATION_MARK = '[...]';

function countWords(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

// Words used by a description of `length` words when only `keep` words are kept (the mark counts as one word).
function cost(length, keep) {
  return length <= keep ? length : keep + 1;
}

function truncateWords(words, keep) {
  return words.length <= keep ? words.join(' ') : `${words.slice(0, keep).join(' ')} ${TRUNCATION_MARK}`;
}

// Shortens descriptions evenly ("water-filling") so that their total cost fits in `allowance` words.
// Returns the kept word count per description, or null when it does not fit with MIN_DESCRIPTION_WORDS each.
function allocateKeeps(lengths, allowance) {
  const total = (keeps) => keeps.reduce((sum, keep, i) => sum + cost(lengths[i], keep), 0);
  if (lengths.length === 0) return [];
  if (total(lengths) <= allowance) return [...lengths];

  let level = Math.max(...lengths);
  let keeps = lengths.map((len) => Math.min(len, level));
  while (total(keeps) > allowance) {
    level -= 1;
    if (level < MIN_DESCRIPTION_WORDS) return null;
    keeps = lengths.map((len) => Math.min(len, level));
  }

  // Spend what is left of the allowance by giving one more word at a time to truncated descriptions.
  let grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < keeps.length; i += 1) {
      if (keeps[i] >= lengths[i]) continue;
      const next = total(keeps) - cost(lengths[i], keeps[i]) + cost(lengths[i], keeps[i] + 1);
      if (next <= allowance) {
        keeps[i] += 1;
        grew = true;
      }
    }
  }
  return keeps;
}

// Returns the description texts that fit in `allowance` words, or null when they cannot fit.
function fitDescriptions(descriptions, allowance) {
  const wordLists = descriptions.map((text) => text.split(/\s+/).filter(Boolean));
  const keeps = allocateKeeps(wordLists.map((words) => words.length), allowance);
  if (!keeps) return null;
  return wordLists.map((words, i) => truncateWords(words, keeps[i]));
}

module.exports = {
  MAX_ROOT_INDEX_WORDS,
  MIN_DESCRIPTION_WORDS,
  TRUNCATION_MARK,
  countWords,
  fitDescriptions,
};
