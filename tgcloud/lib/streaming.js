// Shared throttled editor and status builders for streaming answers.

import { phaseMarkdown } from './status.js';

export const EDIT_INTERVAL_MS = 1200;

/**
 * Throttled editor: keeps the latest markdown, sends at most once per
 * `intervalMs`, never overlaps calls and exposes `finish(markdown)` which
 * cancels a pending timer, waits for an in-flight edit and sends the final text.
 */
export function createThrottledEditor(editFn, intervalMs = EDIT_INTERVAL_MS) {
  let lastSent = null;
  let pending = null;
  let timer = null;
  let chain = Promise.resolve();
  let lastRunAt = 0;
  let edits = 0;

  const run = (markdown) => {
    if (!markdown || markdown === lastSent) return chain;
    lastSent = markdown;
    lastRunAt = Date.now();
    chain = chain
      .then(async () => {
        edits += 1;
        await editFn(markdown);
      })
      .catch(() => {});
    return chain;
  };

  const schedule = () => {
    if (timer) return;
    const wait = Math.max(0, intervalMs - (Date.now() - lastRunAt));
    timer = setTimeout(() => {
      timer = null;
      if (pending) {
        const next = pending;
        pending = null;
        run(next);
      }
    }, wait);
  };

  return {
    push(markdown) {
      if (!markdown || markdown === lastSent) return;
      pending = markdown;
      if (!timer && Date.now() - lastRunAt >= intervalMs) {
        pending = null;
        run(markdown);
      } else {
        schedule();
      }
    },
    async finish(markdown) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      pending = null;
      await chain;
      lastSent = markdown;
      await editFn(markdown);
    },
    get edits() {
      return edits;
    },
  };
}

/** Status-only markdown for a phase (groups) or phase + partial answer (guest). */
export function statusMarkdown(phase, text = '', { withText = true } = {}) {
  const body = String(text ?? '').trim();
  if (withText && phase === 'writing' && body) {
    return `${phaseMarkdown('writing')}\n\n${body}`;
  }
  return phaseMarkdown(phase);
}
