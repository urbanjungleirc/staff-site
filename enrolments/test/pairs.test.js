import { describe, expect, test } from 'vitest';
import {
  termToForm,
  formToPayload,
  addCard,
  groupSessionsByWeekday,
  groupFromRow,
  groupKey,
  groupLabel,
  newPair,
  pairProblem,
  pairCounts,
  lateStartWarning,
  classesForLayout,
} from '../settings-logic.js';

// A two-day enrolment option (e.g. Team) sells fixed PAIRS of session groups
// (vouchers#171): Mon 5pm + Wed 5pm, Tue 5pm + Thu 5pm. Each pair's two groups
// are picked from the term's session groups, laid out as in the class list.

const SHARED = 'Punks in the Gym & Team';
const MON = { class_name: SHARED, weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space' };
const WED = { class_name: SHARED, weekday: 'Wednesday', start_time: '16:00', location_name: 'Squad Space' };
const TUE = { class_name: SHARED, weekday: 'Tuesday', start_time: '17:00', location_name: 'Squad Space' };
const THU = { class_name: SHARED, weekday: 'Thursday', start_time: '17:00', location_name: 'Squad Space' };

// The term's session groups (saved_classes / the Clubworx read): a term that
// starts on a Tuesday, so Monday has one session fewer.
const CLASSES = [
  { name: SHARED, sessions: [
    { weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space', dates: 9, first_date: '2027-06-07' },
    { weekday: 'Tuesday', start_time: '17:00', location_name: 'Squad Space', dates: 10, first_date: '2027-06-01' },
    { weekday: 'Wednesday', start_time: '16:00', location_name: 'Squad Space', dates: 10, first_date: '2027-06-02' },
    { weekday: 'Thursday', start_time: '17:00', location_name: 'Squad Space', dates: 10, first_date: '2027-06-03' },
  ] },
  { name: 'Wombats', sessions: [
    { weekday: 'Friday', start_time: '16:00', location_name: 'Main', dates: 10, first_date: '2027-05-28' },
  ] },
];

const TERM = {
  id: 't1', name: 'Term 2 2027', term_starts_on: '2027-06-01', term_ends_on: '2027-08-06',
  priority_opens_at: '2027-05-12T08:00', public_opens_at: '2027-05-19T08:00', enrolment_closes_at: '2027-06-09T21:00',
  hold_minutes: 30, waiver_url: 'https://urbanjungleirc.com/waiver', plan_one: null, plan_two: null,
  classes: [{
    id: 'o1', class_name: SHARED, display_name: 'Team', term_price_cents: 53000, two_session: true,
    pairs: [{ id: 'p1', main: { ...MON }, partner: { ...WED } }, { id: 'p2', main: { ...TUE }, partner: { ...THU } }],
  }],
};

describe('choosing a pair\'s sessions', () => {
  test('a row picked from the grouped list becomes a pair group, and is found again by its key', () => {
    const monday = groupSessionsByWeekday(CLASSES).find((d) => d.weekday === 'Monday');
    const g = groupFromRow(monday.sessions[0]);
    expect(g).toEqual(MON);
    expect(groupKey(g)).toBe(monday.sessions[0].key);
    expect(groupKey(null)).toBe('');
  });

  test('a group in words, or a prompt when none is chosen', () => {
    expect(groupLabel(MON)).toBe(`${SHARED} · Monday 4:00 pm · Squad Space`);
    expect(groupLabel({ ...MON, location_name: null })).toBe(`${SHARED} · Monday 4:00 pm`);
    expect(groupLabel(null)).toBe('Choose a session');
  });

  test('a new pair has neither session chosen; a new option has no pairs', () => {
    expect(newPair()).toMatchObject({ id: null, main: null, partner: null });
    expect(newPair().key).not.toBe(newPair().key);
    expect(addCard([])[0].pairs).toEqual([]);
  });
});

describe('pairs on the form', () => {
  test('saved pairs survive the form round trip, ids kept', () => {
    const form = termToForm(TERM);
    expect(form.classes[0].pairs.map((p) => [p.id, p.main, p.partner])).toEqual([['p1', MON, WED], ['p2', TUE, THU]]);
    expect(form.classes[0].pairs[0].main).not.toBe(TERM.classes[0].pairs[0].main);
    expect(formToPayload(form).payload.classes[0].pairs).toEqual([
      { id: 'p1', main: MON, partner: WED },
      { id: 'p2', main: TUE, partner: THU },
    ]);
  });

  test('a new pair is sent without an id', () => {
    const form = termToForm(TERM);
    form.classes[0].pairs.push({ ...newPair(), main: { ...MON }, partner: { ...THU } });
    expect(formToPayload(form).payload.classes[0].pairs[2]).toEqual({ main: MON, partner: THU });
  });

  test('a two-day option with no pairs cannot be sent, and the message names the option', () => {
    const form = termToForm(TERM);
    form.classes[0].pairs = [];
    const { payload, errors } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toEqual(['Team: add at least one pair of sessions — an option sold two days a week needs one.']);
  });

  test('a pair with a session not chosen, or the same session twice, cannot be sent', () => {
    const form = termToForm(TERM);
    form.classes[0].pairs[0].partner = null;
    form.classes[0].pairs[1].partner = { ...TUE };
    expect(formToPayload(form).errors).toEqual([
      'Team: choose both sessions of each pair.',
      'Team: a pair’s two sessions are the same session — choose two different days or times.',
    ]);
  });

  test('an option not sold two days a week sends no pairs, even ones left from before', () => {
    const form = termToForm(TERM);
    form.classes[0].two_session = false;
    expect(formToPayload(form).payload.classes[0].pairs).toEqual([]);
  });

  // vouchers#230: a two-day card has no Clubworx class picker; the save sends its first pair's main class.
  test('a two-day card sends its first pair\'s main class as its class', () => {
    const form = termToForm(TERM);
    form.classes[0].class_name = '';
    form.classes[0].pairs[0].main = { ...MON, class_name: 'Wombats' };
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes[0].class_name).toBe('Wombats');
  });

  test('a two-day card with no pairs and no class is asked for pairs, not for a class', () => {
    const form = termToForm(TERM);
    form.classes[0].pairs = [];
    form.classes[0].class_name = '';
    expect(formToPayload(form).errors).toEqual(['Team: add at least one pair of sessions — an option sold two days a week needs one.']);
  });
});

describe('pair problems', () => {
  test('none, not chosen, the same twice, or no longer in the sessions read for the term', () => {
    const pair = { main: { ...MON }, partner: { ...WED } };
    expect(pairProblem(pair, CLASSES)).toBeNull();
    expect(pairProblem({ ...pair, partner: null }, CLASSES)).toBe('Choose both sessions of this pair.');
    expect(pairProblem({ ...pair, partner: { ...MON } }, CLASSES))
      .toBe('Choose two different sessions — these are the same.');
    expect(pairProblem({ ...pair, partner: { ...WED, start_time: '16:30' } }, CLASSES))
      .toBe(`${SHARED} · Wednesday 4:30 pm · Squad Space is not in the sessions read for this term — choose another.`);
    // Nothing loaded to check against: no claim either way.
    expect(pairProblem({ ...pair, partner: { ...WED, start_time: '16:30' } }, [])).toBeNull();
  });
});

describe('pair session counts and first dates (vouchers#171)', () => {
  test('each day\'s count and first date; highlighted when the counts differ', () => {
    expect(pairCounts({ main: MON, partner: WED }, CLASSES)).toEqual({
      text: 'Mon 4:00 pm — 9 sessions from 7 Jun · Wed 4:00 pm — 10 sessions from 2 Jun',
      differ: true,
    });
    expect(pairCounts({ main: TUE, partner: THU }, CLASSES)).toEqual({
      text: 'Tue 5:00 pm — 10 sessions from 1 Jun · Thu 5:00 pm — 10 sessions from 3 Jun',
      differ: false,
    });
  });

  test('one session is "1 session"; nothing to show until both are chosen and read', () => {
    const one = [{ name: SHARED, sessions: [{ ...CLASSES[0].sessions[0], dates: 1 }, CLASSES[0].sessions[2]] }];
    expect(pairCounts({ main: MON, partner: WED }, one).text).toMatch(/^Mon 4:00 pm — 1 session from 7 Jun/);
    expect(pairCounts({ main: MON, partner: null }, CLASSES)).toBeNull();
    expect(pairCounts({ main: MON, partner: { ...WED, start_time: '18:00' } }, CLASSES)).toBeNull();
    expect(pairCounts({ main: MON, partner: WED }, [])).toBeNull();
  });
});

describe('the late-start warning counts a pair\'s sessions of other classes', () => {
  test('a pair group in a class not on offer can be the first class', () => {
    const form = {
      term_starts_on: '2027-06-01', plans_start_on: '2027-06-01',
      classes: [{ class_name: SHARED, two_session: true, pairs: [{ main: { ...TUE }, partner: { class_name: 'Wombats', weekday: 'Friday', start_time: '16:00', location_name: 'Main' } }] }],
    };
    expect(lateStartWarning(form, CLASSES)).toMatch(/\(Fri 28 May\)/);
  });
});

describe('a saved term laid out without a Clubworx reload', () => {
  test('uses the saved session groups when Clubworx has not been read on this page', () => {
    const saved = { ...TERM, saved_classes: CLASSES };
    expect(classesForLayout([], saved)).toBe(CLASSES);
    expect(classesForLayout([], null)).toEqual([]);
    const fresh = [{ name: 'Wombats', sessions: [] }];
    expect(classesForLayout(fresh, saved)).toBe(fresh);
  });

});
