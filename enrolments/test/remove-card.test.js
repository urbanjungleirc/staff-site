// Removing a class card asks twice: the confirm box, then its name typed (Jiri, 19 Dec 2026).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { removeCardPhrase, removeCardConfirmed } from '../settings-logic.js';

describe('removing a class card', () => {
  it('asks for the card\'s name, or "remove" when it has none yet', () => {
    expect(removeCardPhrase({ display_name: '  Stone Monkeys ' })).toBe('Stone Monkeys');
    expect(removeCardPhrase({ display_name: '' })).toBe('remove');
    expect(removeCardPhrase({})).toBe('remove');
  });

  it('is confirmed only by that name typed, case and spaces aside', () => {
    const card = { display_name: 'Stone Monkeys' };
    expect(removeCardConfirmed(card, 'stone monkeys ')).toBe(true);
    expect(removeCardConfirmed(card, 'Stone Monkey')).toBe(false);
    expect(removeCardConfirmed(card, '')).toBe(false);
    expect(removeCardConfirmed(card, undefined)).toBe(false);
    expect(removeCardConfirmed({ display_name: '' }, 'Remove')).toBe(true);
  });

  it('the page opens the dialog instead of removing at once, and re-checks before removing', () => {
    const html = readFileSync(new URL('../settings.html', import.meta.url), 'utf8');
    expect(html).toContain('@click="askRemoveCard(c)"');
    expect(html).not.toContain('@click="removeOption(c)"');
    expect(html).toMatch(/confirmRemoveCard\(\)[\s\S]*removeCardConfirmed/);
    expect(html).toContain(':disabled="!removeCardOk()"');
  });
});
