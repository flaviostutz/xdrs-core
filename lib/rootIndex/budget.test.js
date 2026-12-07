'use strict';

const { MAX_ROOT_INDEX_WORDS, MIN_DESCRIPTION_WORDS, countWords, fitDescriptions } = require('./budget');

const words = (count, prefix = 'w') => Array.from({ length: count }, (_, i) => `${prefix}${i}`).join(' ');

describe('budget', () => {
  it('counts words ignoring surrounding whitespace (happy flow)', () => {
    expect(countWords('  one two\n three  ')).toBe(3);
    expect(countWords('   ')).toBe(0);
  });

  it('keeps descriptions untouched when they fit (happy flow)', () => {
    expect(fitDescriptions(['a b c', 'd e'], 100)).toEqual(['a b c', 'd e']);
    expect(fitDescriptions([], 0)).toEqual([]);
  });

  it('shortens descriptions evenly down to the allowance (water-filling)', () => {
    const result = fitDescriptions([words(40, 'a'), words(40, 'b'), 'short one'], 60);
    const total = result.reduce((sum, text) => sum + countWords(text), 0);

    expect(total).toBeLessThanOrEqual(60);
    expect(result[2]).toBe('short one');
    expect(result[0]).toMatch(/ \[\.\.\.\]$/);
    expect(Math.abs(countWords(result[0]) - countWords(result[1]))).toBeLessThanOrEqual(1);
  });

  it('never shortens below the minimum words and returns null when it cannot fit (edge case)', () => {
    expect(fitDescriptions([words(30), words(30)], 2 * (MIN_DESCRIPTION_WORDS + 1))).not.toBeNull();
    expect(fitDescriptions([words(30), words(30)], 2 * MIN_DESCRIPTION_WORDS)).toBeNull();
  });

  it('exposes the root index cap used by lint (regression)', () => {
    expect(MAX_ROOT_INDEX_WORDS).toBe(2600);
  });
});
