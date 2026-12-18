// The portal's own confirm box, in place of window.confirm (vouchers#178).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { confirmDialogState } from '../confirm-dialog.js';

describe('confirmDialogState', () => {
  it('asks, and answers true on Confirm', async () => {
    const c = confirmDialogState();
    const answer = c.askConfirm('Retry Ava?', 'Retry');
    expect(c.confirmBox).toMatchObject({ text: 'Retry Ava?', okLabel: 'Retry' });
    c.answerConfirm(true);
    expect(await answer).toBe(true);
    expect(c.confirmBox).toBeNull();
  });

  it('answers false on Cancel, and anything but true is a no', async () => {
    const c = confirmDialogState();
    const a = c.askConfirm('Remove?');
    expect(c.confirmBox.okLabel).toBe('Confirm');
    c.answerConfirm('yes');
    expect(await a).toBe(false);
  });

  it('a second question cancels the first rather than leaving it hanging', async () => {
    const c = confirmDialogState();
    const first = c.askConfirm('One?');
    const second = c.askConfirm('Two?');
    expect(await first).toBe(false);
    c.answerConfirm(true);
    expect(await second).toBe(true);
  });

  it('answering with nothing open does nothing', () => {
    const c = confirmDialogState();
    expect(() => c.answerConfirm(true)).not.toThrow();
  });
});

describe('no native browser controls on the enrolment pages', () => {
  for (const page of ['index.html', 'settings.html', 'students.html']) {
    it(`${page} uses no window.confirm and no <select>`, () => {
      const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
      expect(html).not.toMatch(/window\.confirm|[^.\w]confirm\(|<select(\s|>(?!\.))/);
    });
  }
});
