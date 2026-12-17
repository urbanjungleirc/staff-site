import { describe, expect, test } from 'vitest';
import {
  termToForm,
  formToPayload,
  toggleChosenClass,
  groupSessionsByWeekday,
  partnerFromRow,
  partnerKey,
  partnerLabel,
  partnerProblem,
  classesForLayout,
  chosenInTimetableOrder,
} from '../settings-logic.js';

// A two-session class = the main session the parent picks + one required
// partner session (vouchers#160). The partner is picked from the term's session
// groups, laid out as in the class list (vouchers#157).

const PUNKS = { class_name: 'Punks in the Gym', weekday: 'Thursday', start_time: '16:00', location_name: 'Squad Space' };

const CLASSES = [
  { name: 'Punks in the Gym', sessions: [
    { weekday: 'Thursday', start_time: '16:00', location_name: 'Squad Space', dates: 10, first_date: '2027-02-04' },
    { weekday: 'Monday', start_time: '16:00', location_name: 'Main', dates: 10, first_date: '2027-02-08' },
  ] },
  { name: 'Team', sessions: [
    { weekday: 'Tuesday', start_time: '17:30', location_name: 'Main', dates: 10, first_date: '2027-02-02' },
  ] },
];

const TERM = {
  id: 't1', name: 'Term 1 2027', term_starts_on: '2027-02-02', term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00', public_opens_at: '2027-01-19T08:00', enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30, waiver_url: 'https://urbanjungleirc.com/waiver', plan_one: null, plan_two: null,
  classes: [{ class_name: 'Team', term_price_cents: 48000, two_session: true, second_session_classes: [], partner: { ...PUNKS } }],
};

describe('partner session picker', () => {
  test('a row picked from the grouped list becomes the partner, and is found again by its key', () => {
    const thursday = groupSessionsByWeekday(CLASSES).find((d) => d.weekday === 'Thursday');
    const row = thursday.sessions[0];
    const partner = partnerFromRow(row);
    expect(partner).toEqual(PUNKS);
    expect(partnerKey(partner)).toBe(row.key);
    expect(partnerKey(null)).toBe('');
  });

  test('the partner in words, or a prompt when none is chosen', () => {
    expect(partnerLabel(PUNKS)).toBe('Punks in the Gym · Thursday 4:00 pm · Squad Space');
    expect(partnerLabel({ ...PUNKS, location_name: null })).toBe('Punks in the Gym · Thursday 4:00 pm');
    expect(partnerLabel(null)).toBe('Choose the partner session');
  });

  test('a new class has no partner; the saved partner survives the form round trip', () => {
    expect(toggleChosenClass([], { name: 'Team' })[0].partner).toBeNull();
    const form = termToForm(TERM);
    expect(form.classes[0].partner).toEqual(PUNKS);
    expect(form.classes[0].partner).not.toBe(TERM.classes[0].partner);
    expect(formToPayload(form).payload.classes[0].partner).toEqual(PUNKS);
  });

  test('a two-session class with no partner cannot be sent, and the message names the class', () => {
    const form = termToForm(TERM);
    form.classes[0].partner = null;
    const { payload, errors } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toEqual(['Team: choose its partner session — a two-session class needs one.']);
  });

  test('a class that is not two-session sends no partner, even one left from before', () => {
    const form = termToForm(TERM);
    form.classes[0].two_session = false;
    expect(formToPayload(form).payload.classes[0].partner).toBeNull();
  });

  test('partner problems: none, missing, or no longer in the sessions read for the term', () => {
    const team = termToForm(TERM).classes[0];
    expect(partnerProblem(team, CLASSES)).toBeNull();
    expect(partnerProblem({ ...team, two_session: false, partner: null }, CLASSES)).toBeNull();
    expect(partnerProblem({ ...team, partner: null }, CLASSES))
      .toBe('Choose the partner session — this class can’t be saved without one.');
    expect(partnerProblem({ ...team, partner: { ...PUNKS, start_time: '16:30' } }, CLASSES))
      .toBe('Punks in the Gym · Thursday 4:30 pm · Squad Space is not in the sessions read for this term — choose another.');
    // Nothing loaded to check against: no claim either way.
    expect(partnerProblem({ ...team, partner: { ...PUNKS, start_time: '16:30' } }, [])).toBeNull();
  });
});

describe('a saved term laid out without a Clubworx reload', () => {
  test('uses the saved session groups when Clubworx has not been read on this page', () => {
    const saved = { ...TERM, saved_classes: CLASSES };
    expect(classesForLayout([], saved)).toBe(CLASSES);
    expect(classesForLayout([], null)).toEqual([]);
    expect(classesForLayout([], { ...TERM })).toEqual([]);
    const fresh = [{ name: 'Wombats', sessions: [] }];
    expect(classesForLayout(fresh, saved)).toBe(fresh);
  });

  test('so chosen cards come out in timetable order from the saved groups', () => {
    const chosen = [{ class_name: 'Punks in the Gym' }, { class_name: 'Team' }];
    const ordered = chosenInTimetableOrder(chosen, classesForLayout([], { saved_classes: CLASSES }));
    expect(ordered.map((c) => c.class_name)).toEqual(['Punks in the Gym', 'Team']); // Monday 4 pm, then Tuesday
    const reversed = chosenInTimetableOrder([...chosen].reverse(), classesForLayout([], { saved_classes: CLASSES }));
    expect(reversed.map((c) => c.class_name)).toEqual(['Punks in the Gym', 'Team']);
  });
});
