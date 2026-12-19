import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  needsProfile, candidateLabel, profileConfirmText, profileResultText, canRetry, canMarkDone, rowNotes, reviewReasonText,
} from '../dashboard-logic.js';

// Choose Clubworx profile (ADR 0022, vouchers#216): a paid public-window child
// whose name matched profiles fulfilment could not be sure of.

const waiting = (over = {}) => ({
  id: 'e1', child_name: 'Zed Jones', class_name: 'Wombats', status: 'needs_follow_up', contact_key: null,
  needs_review: true, review_reason: 'possible_match',
  review_candidates: [
    { contact_key: 'ck-a', name: 'Zed Jones', email: 'dad@example.com', view: 'members' },
    { contact_key: 'ck-b', name: 'Zed Jones', email: 'gran@example.com', view: 'prospects' },
  ],
  last_error: 'Pick the right Clubworx profile for Zed Jones (2 possible matches)', ...over,
});

describe('Choose Clubworx profile', () => {
  test('is offered only while a possible_match child has no key', () => {
    expect(needsProfile(waiting())).toBe(true);
    expect(needsProfile(waiting({ contact_key: 'ck-a' }))).toBe(false);
    expect(needsProfile(waiting({ review_reason: 'no_match' }))).toBe(false);
  });

  test('Retry and Mark done stay hidden until a profile is chosen', () => {
    expect(canRetry(waiting())).toBe(false);
    expect(canMarkDone(waiting())).toBe(false);
    expect(canRetry(waiting({ review_reason: null }))).toBe(true);
  });

  test('a candidate reads name · email · membership', () => {
    expect(candidateLabel({ name: 'Zed Jones', email: 'dad@example.com', member: true })).toBe('Zed Jones · dad@example.com · current member');
    expect(candidateLabel({ name: '', email: null, member: false })).toBe('No name · no email · no current membership');
  });

  test('confirm and result texts', () => {
    expect(profileConfirmText(waiting(), { name: 'Zed Jones', email: 'dad@example.com', member: true })).toMatch(/^Use Zed Jones · dad@example.com/);
    expect(profileConfirmText(waiting(), null)).toMatch(/^Create a new Clubworx profile for Zed Jones/);
    expect(profileResultText(waiting(), { create_new: false, queued: true })).toMatch(/^Profile chosen for Zed Jones/);
    expect(profileResultText(waiting(), { create_new: true, queued: false })).toMatch(/hourly sweep/);
  });

  test('the row note asks for the choice, not a duplicate check', () => {
    const notes = rowNotes({ lines: [waiting()] }).map((n) => n.text).join(' ');
    expect(notes).toMatch(/2 Clubworx profiles may be this child — press Choose Clubworx profile/);
    expect(notes).not.toMatch(/a new Clubworx contact was made/);
    expect(reviewReasonText('possible_match')).toMatch(/several Clubworx profiles/);
  });

  test('the panel renders candidate data with x-text only', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const start = html.indexOf('<!-- Choose Clubworx profile');
    const panel = html.slice(start, html.indexOf('<ul class="space-y-1.5" x-show="rowNotes(r).length">', start));
    expect(panel).toMatch(/x-text="candidateLabel\(c\)"/);
    expect(panel).not.toMatch(/x-html/);
  });
});
