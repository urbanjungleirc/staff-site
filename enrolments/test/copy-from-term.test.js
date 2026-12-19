import { describe, expect, test } from 'vitest';
import { blankForm, copyToForm, copyProblems, formToPayload, optionKey } from '../settings-logic.js';

// COPY FROM TERM (vouchers#176): "New term" starts from the latest term's
// options (with their second-day prices), pairs and add-ons (the Worker's terms/:id/copy,
// which carries no ids). Dates, windows and plans stay blank. After staff read
// the new term's sessions from Clubworx, any pair or add-on whose sessions are
// missing is flagged before saving.

const PUNKS = 'Punks in the Gym';
const MON = { class_name: 'Team', weekday: 'Monday', start_time: '17:00', location_name: 'Main' };
const WED = { class_name: 'Team', weekday: 'Wednesday', start_time: '17:00', location_name: 'Main' };
const TUE = { class_name: 'Team', weekday: 'Tuesday', start_time: '17:00', location_name: 'Main' };
const THU = { class_name: 'Team', weekday: 'Thursday', start_time: '17:00', location_name: 'Main' };
const TEAM_DEV = {
  display_name: 'Team Development', class_name: PUNKS, weekdays: ['Friday'],
  price_cents: 18000, invitation_only: true, non_refundable_fee_cents: 5000,
};

// What GET terms/:id/copy answers.
const COPY = {
  from: { id: 't1', name: 'Term 2 2027' },
  hold_minutes: 45,
  mid_term_online: true,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  confirmation_email_copy: 'See you on the wall!',
  plan_one: { id: '41', name: 'Term 2 2027' },
  plan_two: { id: '42', name: 'Term 2 2027 – 2 sessions' },
  classes: [
    {
      class_name: 'Stone Monkeys', display_name: 'Stone Monkeys', ages: '8–12 years', description: 'Climbing games',
      sort_order: 2, invitation_only: false, non_refundable_fee_cents: 4000, location_name: null,
      term_price_cents: 39500, two_session: false, another_day_price_cents: 10000, pairs: [], addons: [{ ...TEAM_DEV }],
    },
    {
      class_name: PUNKS, display_name: 'Team', ages: '10–17 years', description: null,
      sort_order: 4, invitation_only: true, non_refundable_fee_cents: 5000, location_name: null,
      term_price_cents: 53000, two_session: true,
      pairs: [{ main: { ...MON }, partner: { ...WED } }, { main: { ...TUE }, partner: { ...THU } }], addons: [],
    },
  ],
};

// A copy with its pairs picked again (they are not copied, Jiri 19 Dec 2026).
const withPairs = (form) => {
  form.classes[1].pairs = [
    { key: 'p1', id: null, main: { ...MON }, partner: { ...WED } },
    { key: 'p2', id: null, main: { ...TUE }, partner: { ...THU } },
  ];
  return form;
};

describe('the form filled from a copied term', () => {
  test('options, add-ons, checkout and plans are filled; dates, windows and the plans\' start are blank', () => {
    const form = copyToForm(COPY);
    const blank = blankForm();
    expect(form.id).toBeNull();
    for (const f of ['name', 'term_starts_on', 'term_ends_on', 'priority', 'public', 'closes', 'plans_start_on']) {
      expect(form[f]).toEqual(blank[f]);
    }
    // Jiri, 19 Dec 2026: checkout and the membership plans rarely change, so they are copied.
    expect([form.plan_one_id, form.plan_two_id, form.waiver_url, form.confirmation_email_copy, form.hold_minutes, form.mid_term_online])
      .toEqual(['41', '42', 'https://urbanjungleirc.com/waiver', 'See you on the wall!', '45', true]);
    expect(form.classes.map((c) => [c.allow_second_day, c.second_day_price])).toEqual([[true, '100.00'], [false, '']]);
    expect(form.classes.map((c) => [c.display_name, c.class_name, c.term_price, c.fee, c.invitation_only]))
      .toEqual([
        ['Stone Monkeys', 'Stone Monkeys', '395.00', '40.00', false],
        ['Team', PUNKS, '530.00', '50.00', true],
      ]);
    expect(form.classes[0]).toMatchObject({ ages: '8–12 years', description: 'Climbing games', two_session: false });
    // Jiri, 19 Dec 2026: pairs are the old term's sessions — staff pick them again.
    expect(form.classes[1].pairs).toEqual([]);
    expect(form.classes[0].addons).toEqual([expect.objectContaining({
      display_name: 'Team Development', class_name: PUNKS, weekdays: ['Friday'], price: '180.00', invitation_only: true, fee: '50.00',
    })]);
  });

  test('nothing carries an id, and every option, pair and add-on has its own key for the page', () => {
    const form = copyToForm(COPY);
    const items = [...form.classes, ...form.classes.flatMap((c) => [...c.pairs, ...c.addons])];
    expect(items.every((x) => x.id === null)).toBe(true);
    const keys = [...form.classes.map(optionKey), ...form.classes.flatMap((c) => [...c.pairs, ...c.addons].map((x) => x.key))];
    expect(keys.every((k) => typeof k === 'string' && k !== '')).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('once its dates are set the copy saves as a new term, with no old ids in the payload', () => {
    const form = withPairs(copyToForm(COPY));
    Object.assign(form, {
      name: 'Term 3 2027', term_starts_on: '2027-07-20', term_ends_on: '2027-09-24',
      priority: { date: '2027-07-01', time: '08:00' }, public: { date: '2027-07-08', time: '08:00' },
      closes: { date: '2027-07-27', time: '21:00' }, waiver_url: 'https://urbanjungleirc.com/waiver',
    });
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes.map((c) => c.another_day_price_cents)).toEqual([10000, null]);
    for (const o of payload.classes) {
      expect(o).not.toHaveProperty('id');
      for (const p of o.pairs ?? []) expect(p).not.toHaveProperty('id');
      for (const a of o.addons ?? []) expect(a).not.toHaveProperty('id');
    }
    expect(payload.classes[0].addons).toEqual([TEAM_DEV]);
    expect(payload.classes[1].pairs).toEqual([{ main: MON, partner: WED }, { main: TUE, partner: THU }]);
  });
});

describe('pairs and add-ons whose sessions are missing, after the read', () => {
  // The new term's Clubworx read: Team no longer runs on Thursday, and Punks has no Friday session.
  const READ = [
    { name: 'Stone Monkeys', sessions: [
      { weekday: 'Tuesday', start_time: '16:00', location_name: 'Main', dates: 10, first_date: '2027-07-20' },
    ] },
    { name: 'Team', sessions: [
      { weekday: 'Monday', start_time: '17:00', location_name: 'Main', dates: 9, first_date: '2027-07-26' },
      { weekday: 'Tuesday', start_time: '17:00', location_name: 'Main', dates: 10, first_date: '2027-07-20' },
      { weekday: 'Wednesday', start_time: '17:00', location_name: 'Main', dates: 10, first_date: '2027-07-21' },
    ] },
    { name: PUNKS, sessions: [
      { weekday: 'Monday', start_time: '17:00', location_name: 'Squad Space', dates: 9, first_date: '2027-07-26' },
    ] },
  ];

  test('nothing is flagged before the sessions are read', () => {
    expect(copyProblems(copyToForm(COPY), [])).toEqual([]);
  });

  test('each missing pair and add-on is named with its option and what is missing', () => {
    expect(copyProblems(withPairs(copyToForm(COPY)), READ)).toEqual([
      'Stone Monkeys — add-on Team Development: Punks in the Gym has no sessions on Friday in the sessions read for this term — choose another session.',
      'Team — pair Team · Tuesday 5:00 pm · Main + Team · Thursday 5:00 pm · Main: '
        + 'Team · Thursday 5:00 pm · Main is not in the sessions read for this term — choose another.',
    ]);
  });

  test('nothing is flagged when every pair and add-on has its sessions', () => {
    const read = READ.map((c) => ({ ...c, sessions: [...c.sessions] }));
    read[1].sessions.push({ weekday: 'Thursday', start_time: '17:00', location_name: 'Main', dates: 10, first_date: '2027-07-22' });
    read[2].sessions.push({ weekday: 'Friday', start_time: '17:00', location_name: 'Squad Space', dates: 10, first_date: '2027-07-23' });
    expect(copyProblems(copyToForm(COPY), read)).toEqual([]);
  });
});
