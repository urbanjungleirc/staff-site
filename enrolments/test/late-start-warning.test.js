import { describe, expect, test } from 'vitest';
import { lateStartWarning } from '../settings-logic.js';

// "Plans start on" later than the term's first class leaves children uncovered
// by the membership for it (vouchers#168). The first class is the earliest
// saved session of the term's chosen classes; before sessions are read it is
// the first day of term. The warning never blocks saving.

const form = (over = {}) => ({
  term_starts_on: '2027-05-31',
  plans_start_on: '2027-06-03',
  classes: [{ class_name: 'Team' }, { class_name: 'Stone Monkeys' }],
  ...over,
});

// The saved term's session groups (`saved_classes` from the Worker).
const SAVED_CLASSES = [
  { name: 'Team', sessions: [
    { weekday: 'Wednesday', start_time: '17:00', first_date: '2027-06-02' },
    { weekday: 'Tuesday', start_time: '17:00', first_date: '2027-06-01' },
  ] },
  { name: 'Stone Monkeys', sessions: [
    { weekday: 'Thursday', start_time: '16:00', first_date: '2027-06-03' },
  ] },
];

describe('late-start warning', () => {
  test('warns, naming the first class, when plans start after the earliest saved session', () => {
    expect(lateStartWarning(form(), SAVED_CLASSES))
      .toBe('The membership starts after the first class (Tue 1 June) — children won’t be covered for it.');
  });

  test('before sessions are read, warns against the first day of term', () => {
    expect(lateStartWarning(form({ plans_start_on: '2027-06-01' }), []))
      .toBe('The membership starts after the first class (Mon 31 May) — children won’t be covered for it.');
    expect(lateStartWarning(form({ plans_start_on: '2027-06-01' }), undefined)).toMatch(/Mon 31 May/);
  });

  test('sessions of classes no longer chosen do not count', () => {
    const chosenOnlyMonkeys = form({ classes: [{ class_name: 'Stone Monkeys' }], plans_start_on: '2027-06-02' });
    expect(lateStartWarning(chosenOnlyMonkeys, SAVED_CLASSES)).toBeNull();
  });

  test.each([
    ['on the first class', '2027-06-01'],
    ['before the first class', '2027-05-18'],
    ['blank', ''],
  ])('no warning when the plan starts %s', (_, plansStartOn) => {
    expect(lateStartWarning(form({ plans_start_on: plansStartOn }), SAVED_CLASSES)).toBeNull();
  });

  test('no warning when there is no first class to compare with yet', () => {
    expect(lateStartWarning(form({ term_starts_on: '', classes: [] }), [])).toBeNull();
  });
});
