import { describe, expect, test } from 'vitest';
import {
  locationChoices,
  ALL_LOCATIONS,
  classPickerGroups,
  groupSessionsByWeekday,
} from '../settings-logic.js';

// vouchers#193: the location the class and session pickers list is a staff
// choice, "All locations" by default, read from the sessions (no room names here).

const PUNKS = 'Punks in the Gym & Team';
const CLASSES = [
  { name: PUNKS, sessions: [
    { weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space' },
    { weekday: 'Tuesday', start_time: '17:00', location_name: 'Squad Space' },
    { weekday: 'Friday', start_time: '19:00', location_name: 'Main Wall' },
  ] },
  { name: 'Adult Intro', sessions: [
    { weekday: 'Monday', start_time: '18:00', location_name: 'Main Wall' },
  ] },
  { name: 'Open Gym', sessions: [
    { weekday: 'Sunday', start_time: '10:00', location_name: null },
  ] },
  { name: 'Idle class', sessions: [] },
];

describe('the location choice', () => {
  test('"All locations" first (the default), then each location in the sessions read, A–Z', () => {
    expect(locationChoices(CLASSES)).toEqual([
      { value: ALL_LOCATIONS, label: 'All locations' },
      { value: 'Main Wall', label: 'Main Wall' },
      { value: 'Squad Space', label: 'Squad Space' },
    ]);
  });

  test('only "All locations" before sessions are read', () => {
    expect(locationChoices([])).toEqual([{ value: ALL_LOCATIONS, label: 'All locations' }]);
    expect(locationChoices(undefined)).toEqual([{ value: ALL_LOCATIONS, label: 'All locations' }]);
  });

  test('the class picker under one location lists only classes with a session there, on those days', () => {
    const groups = classPickerGroups(CLASSES, '', 'Squad Space');
    expect(groups.map((g) => [g.weekday, g.classes.map((c) => c.name)])).toEqual([
      ['Monday', [PUNKS]],
      ['Tuesday', [PUNKS]],
    ]);
    // Each entry still reads with all of its class's days.
    expect(groups[0].classes[0].when).toBe('Monday 4:00 pm · Tuesday 5:00 pm · Friday 7:00 pm');
  });

  test('the class picker under All locations is unchanged', () => {
    expect(classPickerGroups(CLASSES, '', ALL_LOCATIONS)).toEqual(classPickerGroups(CLASSES, ''));
    expect(classPickerGroups(CLASSES, '', null)).toEqual(classPickerGroups(CLASSES, ''));
  });

  test('a card\'s class held at another location is not mistaken for a saved choice missing from Clubworx', () => {
    const groups = classPickerGroups(CLASSES, 'Adult Intro', 'Squad Space');
    expect(groups.some((g) => g.weekday === 'Saved choice')).toBe(false);
  });

  test('the pair pickers\' session list follows the same choice', () => {
    const days = groupSessionsByWeekday(CLASSES, { location: 'Main Wall' });
    expect(days.map((d) => [d.weekday, d.sessions.map((s) => s.class_name)])).toEqual([
      ['Monday', ['Adult Intro']],
      ['Friday', [PUNKS]],
    ]);
  });
});
