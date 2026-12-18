import { describe, expect, test } from 'vitest';
import { noSessionsWarning } from '../settings-logic.js';

// vouchers#178: an option whose class has no sessions in the term says so (the
// parent page would read "No sessions this term"). The add-on's class picker,
// also #178, is now the card's own (classPickerGroups, vouchers#185).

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
