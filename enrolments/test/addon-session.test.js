import { describe, expect, test } from 'vitest';
import { chooseAddonSession, addonWhen, addonProblem, newAddon } from '../settings-logic.js';

// The special add-on's class is picked under a weekday in the class picker, so
// that pick IS the day it books: no separate "Day(s) it books" step.

const PUNKS = 'Punks in the Gym & Team';
const CLASSES = [
  { name: PUNKS, sessions: [
    { weekday: 'Tuesday', start_time: '17:00' },
    { weekday: 'Thursday', start_time: '17:00' },
    { weekday: 'Friday', start_time: '19:00' },
  ] },
  { name: 'Idle class', sessions: [] },
];

describe('choosing the add-on\'s session', () => {
  test('a class picked under a weekday books that day only', () => {
    const a = chooseAddonSession({ ...newAddon(), display_name: 'Team Development' }, PUNKS, 'Friday');
    expect(a.class_name).toBe(PUNKS);
    expect(a.weekdays).toEqual(['Friday']);
    expect(a.display_name).toBe('Team Development');
  });

  test('re-picking another day of the same class moves the day', () => {
    const a = chooseAddonSession({ ...newAddon(), class_name: PUNKS, weekdays: ['Friday'] }, PUNKS, 'Tuesday');
    expect(a.weekdays).toEqual(['Tuesday']);
  });

  test('a pick with no weekday (saved choice, no sessions) keeps the saved days of the same class, else none', () => {
    const saved = { ...newAddon(), class_name: PUNKS, weekdays: ['Friday'] };
    expect(chooseAddonSession(saved, PUNKS, 'Saved choice').weekdays).toEqual(['Friday']);
    expect(chooseAddonSession(saved, 'Idle class', 'No sessions this term').weekdays).toEqual([]);
  });

  test('returns a new object', () => {
    const a = newAddon();
    expect(chooseAddonSession(a, PUNKS, 'Friday')).not.toBe(a);
    expect(a.weekdays).toEqual([]);
  });
});

describe('what the add-on books, in words', () => {
  test('its day and start time from the sessions read', () => {
    expect(addonWhen({ class_name: PUNKS, weekdays: ['Friday'] }, CLASSES)).toBe('Friday 7:00 pm');
  });

  test('before sessions are read, its saved days', () => {
    expect(addonWhen({ class_name: PUNKS, weekdays: ['Friday'] }, [])).toBe('Friday');
  });

  test('nothing when no class or day is chosen', () => {
    expect(addonWhen({ class_name: '', weekdays: [] }, CLASSES)).toBe('');
    expect(addonWhen({ class_name: PUNKS, weekdays: [] }, CLASSES)).toBe('');
  });

  test('a missing day asks for the session, not a tick', () => {
    expect(addonProblem({ class_name: PUNKS, weekdays: [] }, CLASSES)).toBe('Choose the session it books.');
  });
});
