import { describe, expect, test } from 'vitest';
import { classesReadLabel } from '../settings-logic.js';

// "Classes read from Clubworx: <Perth date/time>" beside the reload button
// (vouchers#156). The Worker answers a saved term's classes_read_at as a UTC
// instant (payments-worker/test/enrolment-settings.test.js); staff see Perth.

describe('classesReadLabel', () => {
  test('a saved term shows when its sessions were read, in Perth time', () => {
    expect(classesReadLabel({ classes_read_at: '2027-01-05T02:30:00.000Z' }))
      .toBe('Classes read from Clubworx: Tuesday 5 January 2027, 10:30 am');
  });

  test('a UTC evening is the next morning in Perth', () => {
    expect(classesReadLabel({ classes_read_at: '2026-12-16T23:05:00+00:00' }))
      .toBe('Classes read from Clubworx: Thursday 17 December 2026, 7:05 am');
  });

  test('a term saved before saved sessions existed asks for a save', () => {
    expect(classesReadLabel({ classes_read_at: null }))
      .toBe('Classes not read from Clubworx yet — save the term to read them.');
  });

  test('a new term (nothing saved yet) says saving reads them', () => {
    expect(classesReadLabel(null)).toBe('Classes are read from Clubworx when you save the term.');
  });

  test('an unreadable stamp is treated as not read', () => {
    expect(classesReadLabel({ classes_read_at: 'not a time' }))
      .toBe('Classes not read from Clubworx yet — save the term to read them.');
  });
});
