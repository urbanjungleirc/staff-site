import { describe, expect, test } from 'vitest';
import { addonClassChoices, noSessionsWarning } from '../settings-logic.js';

// vouchers#178: the add-on's class is picked from the portal combobox, each
// choice naming its days and start times; and an option whose class has no
// sessions in the term says so (the parent page would read "No sessions this term").

const CLASSES = [
  { name: 'Stone Monkeys', sessions: [
    { weekday: 'Saturday', start_time: '09:00', location_name: 'Main' },
    { weekday: 'Tuesday', start_time: '16:00', location_name: 'Main' },
    { weekday: 'Saturday', start_time: '08:00', location_name: 'Main' },
  ] },
  { name: 'Punks in the Gym & Team', sessions: [
    { weekday: 'Monday', start_time: '17:00', location_name: 'Main' },
    { weekday: 'Friday', start_time: '17:00', location_name: 'Main' },
  ] },
  { name: 'Adults', sessions: [] },
];

describe('addonClassChoices', () => {
  test('one choice per class, by its first session (weekday then time), with its days and times sorted', () => {
    expect(addonClassChoices(CLASSES, '')).toEqual([
      { name: 'Punks in the Gym & Team', when: 'Monday 5:00 pm · Friday 5:00 pm' },
      { name: 'Stone Monkeys', when: 'Tuesday 4:00 pm · Saturday 8:00 am · Saturday 9:00 am' },
      { name: 'Adults', when: 'No sessions this term' },
    ]);
  });

  test('the add-on\'s own class stays offered when the list does not hold it', () => {
    expect(addonClassChoices(CLASSES, 'Team Dev')[0]).toEqual({ name: 'Team Dev', when: 'Not in the sessions read for this term' });
    expect(addonClassChoices([], 'Team Dev')).toEqual([{ name: 'Team Dev', when: '' }]);
  });
});

describe('noSessionsWarning', () => {
  test('an option whose class has no sessions between the term dates', () => {
    expect(noSessionsWarning({ class_name: 'Wombats' }, CLASSES)).toBe(
      'Wombats has no sessions between the term dates, so parents will see "No sessions this term" and cannot pick it. Check the class name or the term dates in Clubworx.',
    );
    expect(noSessionsWarning({ class_name: 'Adults' }, CLASSES)).toMatch(/^Adults has no sessions/);
  });

  test('silent when the class has sessions, or nothing has been read yet', () => {
    expect(noSessionsWarning({ class_name: 'Stone Monkeys' }, CLASSES)).toBeNull();
    expect(noSessionsWarning({ class_name: 'Wombats' }, [])).toBeNull();
  });
});
