import { describe, expect, test } from 'vitest';
import {
  cardHeading, cardProblem, sessionCards, termStatus, formSnapshot, formChanged, restoreForm,
  termToForm, blankForm, copyToForm, moveCard, setSoldAs,
} from '../settings-logic.js';

// The settings page's layout A (vouchers#189): every class card has a heading
// strip that can be read without opening the card.

const card = (over = {}) => ({
  id: 'o1', display_name: 'Punks In The Gym', ages: '13–18', description: '', invitation_only: false, fee: '',
  class_name: 'Punks in the Gym & Team', location_name: null, term_price: '395.00', two_session: false,
  allow_second_day: false, second_day_price: '', pairs: [], addons: [], ...over,
});

describe('cardHeading', () => {
  test('a one-day card: name, ages, how it is sold and its price', () => {
    expect(cardHeading(card())).toEqual({
      name: 'Punks In The Gym', ages: '13–18', sold: 'One day a week · $395',
      secondDay: null, addon: null, invitationOnly: false,
    });
  });

  test('a fixed pair, an invitation-only card, cents kept', () => {
    const h = cardHeading(card({ display_name: 'Team', two_session: true, term_price: '530.50', invitation_only: true }));
    expect(h.sold).toBe('Fixed pair · $530.50');
    expect(h.invitationOnly).toBe(true);
  });

  test('the second-day price when allowed, and only then', () => {
    expect(cardHeading(card({ allow_second_day: true, second_day_price: '100' })).secondDay).toBe('2nd day $100');
    expect(cardHeading(card({ allow_second_day: false, second_day_price: '100' })).secondDay).toBeNull();
    expect(cardHeading(card({ two_session: true, allow_second_day: true, second_day_price: '100' })).secondDay).toBeNull();
  });

  test('the special add-on by name, marked when invitation only; not on a fixed pair', () => {
    const addon = { display_name: 'Team Development', invitation_only: true };
    expect(cardHeading(card({ addons: [addon] })).addon).toBe('+ Team Development (invite)');
    expect(cardHeading(card({ addons: [{ ...addon, invitation_only: false }] })).addon).toBe('+ Team Development');
    expect(cardHeading(card({ two_session: true, addons: [addon] })).addon).toBeNull();
  });

  test('a new card: the class name stands in, else a placeholder; no price yet', () => {
    expect(cardHeading(card({ display_name: '  ', term_price: '' }))).toMatchObject({
      name: 'Punks in the Gym & Team', sold: 'One day a week · no price yet',
    });
    expect(cardHeading(card({ display_name: '', class_name: '', ages: '' })).name).toBe('New card');
  });
});

const CLASSES = [
  { name: 'Punks in the Gym & Team', sessions: [
    { weekday: 'Wednesday', start_time: '17:00', location_name: null, first_date: '2027-06-02', dates: 5 },
    { weekday: 'Monday', start_time: '17:00', location_name: null, first_date: '2027-05-31', dates: 5 },
  ] },
  { name: 'Wombats', sessions: [] },
];
const MON = { class_name: 'Punks in the Gym & Team', weekday: 'Monday', start_time: '17:00', location_name: null };
const WED = { ...MON, weekday: 'Wednesday' };

describe('cardProblem', () => {
  test('a sound card has none', () => {
    expect(cardProblem(card(), CLASSES)).toBeNull();
    expect(cardProblem(card({ two_session: true, pairs: [{ main: MON, partner: WED }] }), CLASSES)).toBeNull();
  });

  test('no class, or a class with no sessions this term', () => {
    expect(cardProblem(card({ class_name: '' }), CLASSES)).toBe('No Clubworx class chosen');
    expect(cardProblem(card({ class_name: 'Wombats' }), CLASSES)).toBe('No Clubworx sessions this term');
    expect(cardProblem(card({ class_name: 'Gone' }), CLASSES)).toBe('No Clubworx sessions this term');
  });

  test('sessions are only judged once there are some to judge by', () => {
    expect(cardProblem(card({ class_name: 'Wombats' }), [])).toBeNull();
  });

  test('no term price', () => {
    expect(cardProblem(card({ term_price: 'abc' }), CLASSES)).toBe('No term price');
  });

  test('a fixed pair with no pairs, or a pair to fix', () => {
    expect(cardProblem(card({ two_session: true }), CLASSES)).toBe('No pairs yet');
    expect(cardProblem(card({ two_session: true, pairs: [{ main: MON, partner: null }] }), CLASSES)).toBe('A pair needs fixing');
  });

  test('a special add-on to fix; ignored on a fixed pair, which does not send it', () => {
    const addon = { display_name: 'Team Development', class_name: 'Punks in the Gym & Team', weekdays: ['Friday'], price: '180' };
    expect(cardProblem(card({ addons: [addon] }), CLASSES)).toBe('The special add-on needs fixing');
    expect(cardProblem(card({ addons: [{ ...addon, weekdays: ['Monday'] }] }), CLASSES)).toBeNull();
    expect(cardProblem(card({ two_session: true, pairs: [{ main: MON, partner: WED }], addons: [addon] }), CLASSES)).toBeNull();
  });
});

describe('sessionCards', () => {
  const TIMETABLE = [
    { name: 'Stone Monkeys', sessions: [
      { weekday: 'Sunday', start_time: '10:00', location_name: 'Main' },
      { weekday: 'Saturday', start_time: '09:00', location_name: 'Main' },
      { weekday: 'Tuesday', start_time: '16:00', location_name: 'Main' },
      { weekday: 'Saturday', start_time: '08:00', location_name: 'Main' },
    ] },
    { name: 'Wombats', sessions: [] },
  ];

  test("a class's sessions this term, Monday to Sunday, then by start time", () => {
    expect(sessionCards('Stone Monkeys', TIMETABLE)).toEqual([
      { key: 'Tuesday|16:00|Main', day: 'Tue', time: '4:00 pm', location: 'Main' },
      { key: 'Saturday|08:00|Main', day: 'Sat', time: '8:00 am', location: 'Main' },
      { key: 'Saturday|09:00|Main', day: 'Sat', time: '9:00 am', location: 'Main' },
      { key: 'Sunday|10:00|Main', day: 'Sun', time: '10:00 am', location: 'Main' },
    ]);
  });

  test('none for a class with no sessions, not in the list, or not chosen', () => {
    expect(sessionCards('Wombats', TIMETABLE)).toEqual([]);
    expect(sessionCards('Gone', TIMETABLE)).toEqual([]);
    expect(sessionCards('', TIMETABLE)).toEqual([]);
    expect(sessionCards('Stone Monkeys', [])).toEqual([]);
  });
});

describe('termStatus', () => {
  // A saved term as the Worker answers it: windows in Perth wall-clock time.
  const JUNE = {
    name: 'June Term', term_starts_on: '2027-05-31', term_ends_on: '2027-06-30',
    priority_opens_at: '2026-12-16T08:00', public_opens_at: '2027-04-01T08:00', enrolment_closes_at: '2027-06-06T21:00',
  };
  // Instants in UTC; Perth is eight hours ahead.
  const at = (iso) => new Date(iso);

  test('before priority opens: not open yet, every date still to come', () => {
    expect(termStatus(JUNE, at('2026-12-15T23:59:00Z'))).toEqual({
      label: 'Not open yet', tone: 'upcoming',
      line: 'Mon 31 May – Wed 30 Jun 2027 · Priority opens Wed 16 Dec · Public opens Thu 1 Apr · Closes Sun 6 Jun',
    });
  });

  test('priority open, in Perth time (00:00 UTC is 8:00 am Perth)', () => {
    expect(termStatus(JUNE, at('2026-12-16T00:00:00Z'))).toMatchObject({
      label: 'Priority enrolment open', tone: 'open',
      line: 'Mon 31 May – Wed 30 Jun 2027 · Priority opened Wed 16 Dec · Public opens Thu 1 Apr · Closes Sun 6 Jun',
    });
  });

  test('public enrolment open', () => {
    expect(termStatus(JUNE, at('2027-04-01T00:00:00Z'))).toMatchObject({
      label: 'Enrolment open', tone: 'open',
      line: 'Mon 31 May – Wed 30 Jun 2027 · Priority opened Wed 16 Dec · Public opened Thu 1 Apr · Closes Sun 6 Jun',
    });
  });

  test('closed', () => {
    expect(termStatus(JUNE, at('2027-06-06T13:00:00Z'))).toMatchObject({
      label: 'Closed', tone: 'closed',
      line: 'Mon 31 May – Wed 30 Jun 2027 · Priority opened Wed 16 Dec · Public opened Thu 1 Apr · Closed Sun 6 Jun',
    });
  });

  test('a term across two years names both', () => {
    const summer = { ...JUNE, term_starts_on: '2026-12-28', term_ends_on: '2027-01-29' };
    expect(termStatus(summer, at('2026-01-01T00:00:00Z')).line).toMatch(/^Mon 28 Dec 2026 – Fri 29 Jan 2027 · /);
  });

  test('a new term not yet saved', () => {
    expect(termStatus(null, at('2027-01-01T00:00:00Z'))).toEqual({ label: 'Not saved yet', tone: 'new', line: '' });
  });
});

describe('formChanged (unsaved changes)', () => {
  const SAVED = {
    id: 't1', name: 'June Term', term_starts_on: '2027-05-31', term_ends_on: '2027-06-30',
    priority_opens_at: '2026-12-16T08:00', public_opens_at: '2027-04-01T08:00', enrolment_closes_at: '2027-06-06T21:00',
    hold_minutes: 30, waiver_url: 'https://example.com/waiver', non_refundable_fee_cents: 5000,
    classes: [
      { id: 'o1', display_name: 'Punks', class_name: 'Punks in the Gym & Team', term_price_cents: 39500, sort_order: 0,
        addons: [{ id: 'a1', display_name: 'Team Development', class_name: 'Team', weekdays: ['Friday'], price_cents: 18000 }] },
      { id: 'o2', display_name: 'Team', class_name: 'Punks in the Gym & Team', term_price_cents: 53000, two_session: true, sort_order: 1 },
    ],
  };
  const loaded = () => {
    const form = termToForm(SAVED);
    return { form, snapshot: formSnapshot(form) };
  };

  test('a form as loaded has none', () => {
    const { form, snapshot } = loaded();
    expect(formChanged(form, snapshot)).toBe(false);
  });

  test('a typed change has; typing it back has none', () => {
    const { form, snapshot } = loaded();
    form.name = 'June Term 2027';
    expect(formChanged(form, snapshot)).toBe(true);
    form.name = 'June Term';
    expect(formChanged(form, snapshot)).toBe(false);
  });

  test('a change deep in a card, a moved card, a ticked day', () => {
    const a = loaded();
    a.form.classes[0].addons[0].weekdays.push('Monday');
    expect(formChanged(a.form, a.snapshot)).toBe(true);
    const b = loaded();
    b.form.classes = moveCard(b.form.classes, b.form.classes[1], -1);
    expect(formChanged(b.form, b.snapshot)).toBe(true);
    const c = loaded();
    c.form.priority.time = '09:00';
    expect(formChanged(c.form, c.snapshot)).toBe(true);
  });

  test('a card rebuilt with the same values is not a change', () => {
    const { form, snapshot } = loaded();
    const [first] = form.classes;
    form.classes = [setSoldAs(setSoldAs(first, 'fixed_pair'), 'one_day'), form.classes[1]];
    expect(formChanged(form, snapshot)).toBe(false);
  });

  test("a new term: blank is not a change, the latest term's copy is", () => {
    const blank = blankForm();
    const snapshot = formSnapshot(blank);
    expect(formChanged(blank, snapshot)).toBe(false);
    expect(formChanged(copyToForm({ classes: SAVED.classes }), snapshot)).toBe(true);
  });

  test('nothing loaded yet: no change', () => {
    expect(formChanged(blankForm(), null)).toBe(false);
  });

  test('Discard: the snapshot restores the form as it was, a fresh copy each time', () => {
    const { form, snapshot } = loaded();
    form.name = 'Changed';
    form.classes[0].addons = [];
    const back = restoreForm(snapshot);
    expect(back).toEqual(termToForm(SAVED));
    expect(formChanged(back, snapshot)).toBe(false);
    back.name = 'Again';
    expect(restoreForm(snapshot).name).toBe('June Term');
  });
});
