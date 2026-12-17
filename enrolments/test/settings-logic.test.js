import { describe, expect, test } from 'vitest';
import {
  dollarsToCents,
  centsToDollars,
  isTime,
  splitLocal,
  joinLocal,
  blankForm,
  termToForm,
  formToPayload,
  toggleChosenClass,
  exceptionCandidates,
  sessionSummary,
  perthLabel,
  dayLabel,
  PLAN_CHECKLIST,
  groupSessionsByWeekday,
  locationChips,
  emptyFilterMessage,
  chosenInTimetableOrder,
  slotLabel,
} from '../settings-logic.js';

// The settings page (enrolments/settings.html) turns what staff type into the
// Worker's term body and back. Those conversions are pinned here; the HTML is
// not unit-tested (spec vouchers#143: staff pages are checked by hand).

// The Worker's answer for a saved term (GET /v1/staff/enrolments/terms/:id),
// as payments-worker/test/enrolment-settings.test.js pins it.
const SAVED = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Term 1 2027',
  term_starts_on: '2027-02-02',
  term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00',
  public_opens_at: '2027-01-19T08:00',
  enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  confirmation_email_copy: 'See you on the wall!',
  plan_one: { id: '41', name: 'Term 1 2027' },
  plan_two: { id: '42', name: 'Term 1 2027 – 2 sessions' },
  plans_start_on: '2027-01-19',
  classes: [
    {
      id: 'c1', class_name: 'Stone Monkeys', location_name: null, term_price_cents: 25000,
      second_session_price_cents: 15050, two_session: false, second_session_classes: ['Team'],
    },
    {
      id: 'c2', class_name: 'Team', location_name: null, term_price_cents: 48000,
      second_session_price_cents: null, two_session: true, second_session_classes: [],
      pairs: [{
        id: 'p1',
        main: { class_name: 'Team', weekday: 'Tuesday', start_time: '17:30', location_name: 'Main' },
        partner: { class_name: 'Punks in the Gym', weekday: 'Thursday', start_time: '16:00', location_name: 'Squad Space' },
      }],
    },
  ],
};

describe('money', () => {
  test.each([
    ['250', 25000], ['250.5', 25050], ['250.50', 25050], [' $1,250.00 ', 125000], ['0', 0],
  ])('%s dollars is %i cents', (input, cents) => {
    expect(dollarsToCents(input)).toBe(cents);
  });

  test.each(['', 'abc', '-5', '1.234', '12.3.4'])('%s is not an amount', (input) => {
    expect(dollarsToCents(input)).toBeNull();
  });

  test.each([[25000, '250.00'], [15050, '150.50'], [0, '0.00'], [null, '']])('%s cents shows as %s', (c, s) => {
    expect(centsToDollars(c)).toBe(s);
  });
});

describe('Perth date and time fields', () => {
  test('a stored Perth time splits into the date and time fields and joins back', () => {
    expect(splitLocal('2027-01-12T08:00')).toEqual({ date: '2027-01-12', time: '08:00' });
    expect(splitLocal(null)).toEqual({ date: '', time: '' });
    expect(joinLocal('2027-01-12', '8:00')).toBe('2027-01-12T08:00');
    expect(joinLocal('2027-01-12', '')).toBeNull();
  });

  test.each([['08:00', true], ['8:00', true], ['23:59', true], ['24:00', false], ['08:60', false], ['8am', false]])(
    '%s is a time: %s', (value, ok) => { expect(isTime(value)).toBe(ok); },
  );

  test('labels spell the month out, in Perth wall-clock', () => {
    expect(perthLabel('2027-01-12T08:00')).toBe('Tuesday 12 January 2027, 8:00 am');
    expect(perthLabel('2027-02-09T21:00')).toBe('Tuesday 9 February 2027, 9:00 pm');
    expect(perthLabel('2027-02-09T12:30')).toBe('Tuesday 9 February 2027, 12:30 pm');
    expect(perthLabel('2027-02-09T00:15')).toBe('Tuesday 9 February 2027, 12:15 am');
    expect(dayLabel('2027-09-01')).toBe('Wed 1 September 2027');
    expect(dayLabel('')).toBe('Choose a date');
  });
});

describe('form ↔ term', () => {
  test('a new term starts with a 30-minute hold and nothing chosen', () => {
    const form = blankForm();
    expect(form.hold_minutes).toBe('30');
    expect(form.classes).toEqual([]);
    expect(form.plan_one_id).toBe('');
  });

  test('a saved term round-trips through the form unchanged', () => {
    const form = termToForm(SAVED);
    expect(form.priority.date).toBe('2027-01-12');
    expect(form.priority.time).toBe('08:00');
    expect(form.classes[0].term_price).toBe('250.00');
    expect(form.classes[0].second_session_price).toBe('150.50');

    const out = formToPayload(form);
    expect(out.errors).toEqual([]);
    expect(out.payload).toEqual({
      name: 'Term 1 2027',
      term_starts_on: '2027-02-02',
      term_ends_on: '2027-04-09',
      priority_opens_at: '2027-01-12T08:00',
      public_opens_at: '2027-01-19T08:00',
      enrolment_closes_at: '2027-02-09T21:00',
      hold_minutes: 30,
      mid_term_online: false,
      waiver_url: 'https://urbanjungleirc.com/waiver',
      confirmation_email_copy: 'See you on the wall!',
      plan_one_id: '41',
      plan_two_id: '42',
      plans_start_on: '2027-01-19',
      classes: [
        {
          id: 'c1', display_name: 'Stone Monkeys', ages: null, description: null, sort_order: 0,
          invitation_only: false, non_refundable_fee_cents: 5000,
          class_name: 'Stone Monkeys', location_name: null, term_price_cents: 25000,
          second_session_price_cents: 15050, two_session: false, second_session_classes: ['Team'],
          pairs: [],
        },
        {
          id: 'c2', display_name: 'Team', ages: null, description: null, sort_order: 0,
          invitation_only: false, non_refundable_fee_cents: 5000,
          class_name: 'Team', location_name: null, term_price_cents: 48000,
          second_session_price_cents: null, two_session: true, second_session_classes: [],
          pairs: [{
            id: 'p1',
            main: { class_name: 'Team', weekday: 'Tuesday', start_time: '17:30', location_name: 'Main' },
            partner: { class_name: 'Punks in the Gym', weekday: 'Thursday', start_time: '16:00', location_name: 'Squad Space' },
          }],
        },
      ],
    });
  });

  test('names every field staff still have to fix, in words', () => {
    const form = termToForm(SAVED);
    form.name = '';
    form.public.time = '8am';
    form.hold_minutes = '20';
    form.classes[0].term_price = 'lots';
    const { errors, payload } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toEqual([
      'Give the term a name.',
      'Public enrolment opens: enter a time as HH:MM (24-hour), e.g. 08:00.',
      'Hold length must be a whole number of minutes, 30 or more (Stripe Checkout cannot expire sooner).',
      'Stone Monkeys: enter the term price in dollars.',
    ]);
  });

  test('a waiver link is required: new families are sent it (vouchers review B9)', () => {
    const form = termToForm(SAVED);
    form.waiver_url = '   ';
    const { errors, payload } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toEqual(['Add the waiver link — families new to Urban Jungle are sent it to sign the waiver.']);
  });

  test('a two-session class sends no second-session price or exceptions', () => {
    const form = termToForm(SAVED);
    form.classes[1].second_session_price = '99';
    form.classes[1].second_session_classes = ['Stone Monkeys'];
    const { payload } = formToPayload(form);
    expect(payload.classes[1]).toMatchObject({ second_session_price_cents: null, second_session_classes: [] });
  });
});

describe('choosing classes', () => {
  const wombats = { name: 'Wombats', sessions: [{ weekday: 'Tuesday', start_time: '16:00', location_name: 'UJ', dates: 10 }] };

  test('toggling a Clubworx class adds it with blank prices, and toggling again removes it', () => {
    const added = toggleChosenClass([], wombats.name);
    expect(added).toEqual([{
      id: null, key: expect.any(String), display_name: 'Wombats', ages: '', description: '', sort_order: '',
      invitation_only: false, fee: '50.00',
      class_name: 'Wombats', location_name: null, term_price: '', second_session_price: '',
      two_session: false, second_session_classes: [], pairs: [],
    }]);
    expect(toggleChosenClass(added, wombats.name)).toEqual([]);
  });

  test('removing a class also removes it from the other classes\' exceptions', () => {
    const chosen = termToForm(SAVED).classes;
    const out = toggleChosenClass(chosen, 'Team');
    expect(out.map((c) => c.class_name)).toEqual(['Stone Monkeys']);
    expect(out[0].second_session_classes).toEqual([]);
  });

  test('exception candidates are the other chosen classes', () => {
    const chosen = termToForm(SAVED).classes;
    expect(exceptionCandidates(chosen, 'Stone Monkeys')).toEqual(['Team']);
  });

  test('sessions read as short day and time', () => {
    expect(sessionSummary([
      { weekday: 'Tuesday', start_time: '16:00', dates: 10 },
      { weekday: 'Thursday', start_time: '09:30', dates: 9 },
    ])).toBe('Tue 4:00 pm · Thu 9:30 am');
  });
});

test('the plan checklist covers every step from the spec', () => {
  const text = PLAN_CHECKLIST.join(' ');
  expect(text).toMatch(/[Rr]ename both plans/);
  expect(text).toMatch(/start date/);
  expect(text).toMatch(/expiry date|expire/);
  expect(text).toMatch(/General Gym Entry/);
  expect(text).toMatch(/Term to Term class/);
});

// The class list as GET /v1/staff/enrolments/clubworx/classes returns it:
// alphabetical by name, each with its weekly sessions (vouchers#157).
const CLUBWORX = [
  {
    name: 'Punks in the Gym',
    sessions: [
      { weekday: 'Tuesday', start_time: '16:00', location_name: 'Squad Space', dates: 10, first_date: '2027-02-02' },
    ],
  },
  {
    name: 'Stone Monkeys',
    sessions: [
      { weekday: 'Monday', start_time: '16:30', location_name: 'Main Wall', dates: 10, first_date: '2027-02-08' },
      { weekday: 'Saturday', start_time: '09:00', location_name: 'Main Wall', dates: 9, first_date: '2027-02-06' },
    ],
  },
  {
    name: 'Wombats',
    sessions: [
      { weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space', dates: 10, first_date: '2027-02-08' },
      { weekday: 'Sunday', start_time: '10:00', location_name: 'Squad Space', dates: 9, first_date: '2027-02-07' },
    ],
  },
];

const rowsOf = (days) => days.map((d) => [d.weekday, d.sessions.map((s) => `${s.start_time} ${s.class_name}`)]);

describe('class list grouped by weekday', () => {
  test('days run Monday first, sessions by start time within each day', () => {
    expect(rowsOf(groupSessionsByWeekday(CLUBWORX))).toEqual([
      ['Monday', ['16:00 Wombats', '16:30 Stone Monkeys']],
      ['Tuesday', ['16:00 Punks in the Gym']],
      ['Saturday', ['09:00 Stone Monkeys']],
      ['Sunday', ['10:00 Wombats']],
    ]);
  });

  test('a class on several days appears under each, and any of its rows picks the class', () => {
    const days = groupSessionsByWeekday(CLUBWORX);
    const stone = days.flatMap((d) => d.sessions).filter((s) => s.class_name === 'Stone Monkeys');
    expect(stone.map((s) => s.weekday)).toEqual(['Monday', 'Saturday']);

    const picked = toggleChosenClass([], stone[1].class_name);
    expect(picked.map((c) => c.class_name)).toEqual(['Stone Monkeys']);
    expect(toggleChosenClass(picked, stone[0].class_name)).toEqual([]);
  });

  test('location chips are All plus each location in the term\'s events, alphabetical', () => {
    expect(locationChips(CLUBWORX)).toEqual(['All', 'Main Wall', 'Squad Space']);
    expect(locationChips([])).toEqual(['All']);
  });

  test('a location chip narrows the list to that location', () => {
    expect(rowsOf(groupSessionsByWeekday(CLUBWORX, { location: 'Squad Space' }))).toEqual([
      ['Monday', ['16:00 Wombats']],
      ['Tuesday', ['16:00 Punks in the Gym']],
      ['Sunday', ['10:00 Wombats']],
    ]);
    expect(groupSessionsByWeekday(CLUBWORX, { location: 'All' })).toEqual(groupSessionsByWeekday(CLUBWORX));
  });

  test('the search matches part of a class name in any case', () => {
    expect(rowsOf(groupSessionsByWeekday(CLUBWORX, { search: '  wom ' }))).toEqual([
      ['Monday', ['16:00 Wombats']],
      ['Sunday', ['10:00 Wombats']],
    ]);
  });

  test('location and search filter together — both must match', () => {
    expect(rowsOf(groupSessionsByWeekday(CLUBWORX, { location: 'Main Wall', search: 'monkeys' }))).toEqual([
      ['Monday', ['16:30 Stone Monkeys']],
      ['Saturday', ['09:00 Stone Monkeys']],
    ]);
    expect(groupSessionsByWeekday(CLUBWORX, { location: 'Main Wall', search: 'wombats' })).toEqual([]);
  });

  test('when the filters hide everything, the message names the filters', () => {
    expect(emptyFilterMessage({ location: 'Main Wall', search: 'wombats' }))
      .toBe('No classes at Main Wall match "wombats". Clear the search or choose All.');
    expect(emptyFilterMessage({ location: 'All', search: 'zzz' }))
      .toBe('No classes match "zzz". Clear the search to see them all.');
    expect(emptyFilterMessage({ location: 'Main Wall', search: '' }))
      .toBe('No classes at Main Wall. Choose All to see them all.');
  });

  test('chosen class cards are in timetable order: first weekday, then start time', () => {
    const chosen = ['Wombats', 'Punks in the Gym', 'Stone Monkeys']
      .reduce((acc, name) => toggleChosenClass(acc, name), []);
    expect(chosenInTimetableOrder(chosen, CLUBWORX).map((c) => c.class_name))
      .toEqual(['Wombats', 'Stone Monkeys', 'Punks in the Gym']);
  });

  test('chosen classes not in the loaded list keep their order, after the rest', () => {
    const chosen = ['Team', 'Punks in the Gym', 'Alpha', 'Wombats']
      .reduce((acc, name) => toggleChosenClass(acc, name), []);
    expect(chosenInTimetableOrder(chosen, CLUBWORX).map((c) => c.class_name))
      .toEqual(['Wombats', 'Punks in the Gym', 'Team', 'Alpha']);
    expect(chosenInTimetableOrder(chosen, []).map((c) => c.class_name))
      .toEqual(['Team', 'Punks in the Gym', 'Alpha', 'Wombats']);
  });

  test('a session row reads as its start time and location', () => {
    expect(slotLabel({ weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space' })).toBe('4:00 pm · Squad Space');
    expect(slotLabel({ weekday: 'Saturday', start_time: '09:00', location_name: null })).toBe('9:00 am');
  });
});
