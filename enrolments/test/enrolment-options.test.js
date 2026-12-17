import { describe, expect, test } from 'vitest';
import {
  termToForm, formToPayload, toggleChosenClass, addOption, removeOption, exceptionCandidates, optionKey,
} from '../settings-logic.js';

// Enrolment options (vouchers#169): what parents buy, each pointing at one
// Clubworx class. Two options may share a class (Punks and Team on "Punks in
// the Gym & Team"). The Worker's term shape, as
// payments-worker/test/enrolment-settings.test.js pins it.

const SHARED = 'Punks in the Gym & Team';
const PUNKS_ID = '00000000-0000-4000-9000-000000000001';
const TEAM_ID = '00000000-0000-4000-9000-000000000002';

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
  confirmation_email_copy: null,
  plan_one: null,
  plan_two: null,
  plans_start_on: null,
  classes: [
    {
      id: PUNKS_ID, class_name: SHARED, display_name: 'Punks', ages: '12–17 years', description: 'One day a week.',
      sort_order: 3, invitation_only: false, non_refundable_fee_cents: 5000, location_name: null,
      term_price_cents: 39500, second_session_price_cents: 10000, two_session: false, second_session_classes: [],
      pairs: [],
    },
    {
      id: TEAM_ID, class_name: SHARED, display_name: 'Team', ages: '12–17 years', description: 'Two days a week.',
      sort_order: 4, invitation_only: true, non_refundable_fee_cents: 7550, location_name: null,
      term_price_cents: 53000, second_session_price_cents: null, two_session: true, second_session_classes: [],
      pairs: [{
        id: 'p1',
        main: { class_name: SHARED, weekday: 'Monday', start_time: '17:00', location_name: null },
        partner: { class_name: SHARED, weekday: 'Wednesday', start_time: '17:00', location_name: null },
      }],
    },
  ],
};

describe('enrolment options on the settings form (vouchers#169)', () => {
  test('a saved option round-trips: its id, name, ages, description, order, invitation and fee', () => {
    const form = termToForm(SAVED);
    expect(form.classes[1]).toMatchObject({
      id: TEAM_ID, class_name: SHARED, display_name: 'Team', ages: '12–17 years', description: 'Two days a week.',
      sort_order: '4', invitation_only: true, fee: '75.50',
    });
    const { errors, payload } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes.map((c) => [
      c.id, c.class_name, c.display_name, c.ages, c.description, c.sort_order, c.invitation_only, c.non_refundable_fee_cents,
    ])).toEqual([
      [PUNKS_ID, SHARED, 'Punks', '12–17 years', 'One day a week.', 3, false, 5000],
      [TEAM_ID, SHARED, 'Team', '12–17 years', 'Two days a week.', 4, true, 7550],
    ]);
  });

  test('a new option is named after its Clubworx class, with the $50 fee, and sends no id', () => {
    const [option] = toggleChosenClass([], 'Wombats');
    expect(option).toMatchObject({
      id: null, class_name: 'Wombats', display_name: 'Wombats', ages: '', description: '', sort_order: '',
      invitation_only: false, fee: '50.00',
    });
    option.term_price = '250';
    const { payload } = formToPayload({ ...termToForm(SAVED), classes: [option] });
    expect(payload.classes[0]).toEqual(expect.objectContaining({
      class_name: 'Wombats', display_name: 'Wombats', ages: null, description: null, sort_order: 0,
      invitation_only: false, non_refundable_fee_cents: 5000,
    }));
    expect(payload.classes[0]).not.toHaveProperty('id');
  });

  test('another option can be added on a class already chosen, and removed on its own', () => {
    const chosen = termToForm(SAVED).classes;
    const more = addOption(chosen, SHARED);
    expect(more).toHaveLength(3);
    expect(more[2]).toMatchObject({ id: null, class_name: SHARED, display_name: '', fee: '50.00' });
    expect(new Set(more.map(optionKey)).size).toBe(3);

    const fewer = removeOption(more, more[0]);
    expect(fewer.map((c) => c.display_name)).toEqual(['Team', '']);
  });

  test('removing the last option on a class drops it from the other options\' exceptions; removing one of two does not', () => {
    const chosen = [
      ...termToForm(SAVED).classes,
      { ...toggleChosenClass([], 'Stone Monkeys')[0], second_session_classes: [SHARED] },
    ];
    const oneLeft = removeOption(chosen, chosen[0]);
    expect(oneLeft.at(-1).second_session_classes).toEqual([SHARED]);
    const none = removeOption(oneLeft, oneLeft[0]);
    expect(none.at(-1).second_session_classes).toEqual([]);
  });

  test('exception candidates are the other Clubworx classes chosen, each once', () => {
    const chosen = [...termToForm(SAVED).classes, toggleChosenClass([], 'Stone Monkeys')[0]];
    expect(exceptionCandidates(chosen, 'Stone Monkeys')).toEqual([SHARED]);
    expect(exceptionCandidates(chosen, SHARED)).toEqual(['Stone Monkeys']);
  });

  test('names what to fix: a name used twice, a fee that is not dollars, an order that is not a whole number', () => {
    const form = termToForm(SAVED);
    form.classes[1].display_name = ' punks ';
    form.classes[0].fee = 'fifty';
    form.classes[0].sort_order = '1.5';
    const { errors, payload } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toEqual([
      'Punks: the non-refundable fee is not an amount in dollars.',
      'Punks: the sort order must be a whole number.',
      '"punks" is the name of two options — give each option its own name.',
    ]);
  });

  test('a blank display name falls back to the Clubworx class, so two blank options on one class clash', () => {
    const form = termToForm(SAVED);
    form.classes[0].display_name = '';
    form.classes[1].display_name = '  ';
    const { errors } = formToPayload(form);
    expect(errors).toEqual([`"${SHARED}" is the name of two options — give each option its own name.`]);
  });
});
