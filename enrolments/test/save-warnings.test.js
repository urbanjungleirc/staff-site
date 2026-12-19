import { describe, expect, test } from 'vitest';
import { saveWarnings } from '../settings-logic.js';

// vouchers#198: a session group left with no sessions still saves; the Worker's
// save response carries `warnings`, one sentence each, for staff to see.

describe('saveWarnings', () => {
  test('the save response’s warnings, in its order', () => {
    const warnings = [
      'Wombats: test - Punks, Wednesday 4:00 pm, Main has no sessions in Clubworx this term — parents see "No sessions this term" for it',
      'Team: Stone Team, Friday 5:00 pm, Main (in the pair Tuesday 5:30 pm + Friday 5:00 pm) has no sessions in Clubworx this term — parents see "No sessions this term" for it',
    ];
    expect(saveWarnings({ term: {}, warnings })).toEqual(warnings);
  });

  test('none when the save has none, or the response carries none', () => {
    expect(saveWarnings({ term: {}, warnings: [] })).toEqual([]);
    expect(saveWarnings({ term: {} })).toEqual([]);
    expect(saveWarnings(null)).toEqual([]);
  });

  test('blank or non-text entries are dropped', () => {
    expect(saveWarnings({ warnings: ['', '  ', null, 7, 'Wombats: check it'] })).toEqual(['Wombats: check it']);
  });
});
