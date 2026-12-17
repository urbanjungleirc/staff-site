import { describe, expect, test } from 'vitest';
import { lateStartWarning } from '../settings-logic.js';

// "Plans start on" later than the term's first class leaves children uncovered
// by the membership for it (vouchers#168). The first class is the earliest
// session of the term's options, pairs and add-ons — of the sessions read from
// Clubworx on the page but not yet saved, else of the saved ones; before
// sessions are read it is the first day of term. The warning never blocks saving.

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

  // Sessions read from Clubworx on the page but not yet saved: the form's options are
  // about to be saved against those, so they are what the plans must cover.
  const READ_CLASSES = [
    { name: 'Team', sessions: [{ weekday: 'Monday', start_time: '17:00', first_date: '2027-05-31' }] },
    { name: 'Stone Monkeys', sessions: [{ weekday: 'Thursday', start_time: '16:00', first_date: '2027-06-03' }] },
  ];

  test('sessions read from Clubworx but not yet saved come first', () => {
    expect(lateStartWarning(form({ plans_start_on: '2027-06-01' }), SAVED_CLASSES, READ_CLASSES))
      .toBe('The membership starts after the first class (Mon 31 May) — children won’t be covered for it.');
  });

  test('with nothing read on the page, the saved sessions still count', () => {
    expect(lateStartWarning(form(), SAVED_CLASSES, [])).toMatch(/Tue 1 June/);
  });

  test('no warning when there is no first class to compare with yet', () => {
    expect(lateStartWarning(form({ term_starts_on: '', classes: [] }), [])).toBeNull();
  });
});
