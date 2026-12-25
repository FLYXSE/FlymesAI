// Shared throttled editor and status builders for streaming answers.
//
// The Serverless runtime has no timers (no setTimeout), so throttling is
// timer-free: pushes check the time since the last edit and coalesce into the
// newest pending markdown, flushed when the in-flight edit settles.

import { phaseMarkdown } from './status.js';

export const EDIT_INTERVAL_MS = 1200;

/**
 * Throttled editor: keeps the latest markdown, sends at most once per
 * `intervalMs`, never overlaps calls and exposes `finish(markdown)` which
 * waits for an in-flight edit and sends the final text.
 */
export function createThrottledEditor(editFn, intervalMs = EDIT_INTERVAL_MS) {
  let lastSent = null;
  let pending = null;
  let chain = Promise.resolve();
  let lastRunAt = 0;
  let edits = 0;
  let inFlight = false;

  const flush = () => {
    if (inFlight || !pending || pending === lastSent) return;
    if (Date.now() - lastRunAt < intervalMs) return;

    const markdown = pending;
    pending = null;
    lastSent = markdown;
    lastRunAt = Date.now();
    inFlight = true;
    edits += 1;
    chain = chain
      .then(async () => {
        await editFn(markdown);
      })
      .catch(() => {})
      .then(() => {
        inFlight = false;
        // Flush the newest state once the in-flight edit settles if the
        // throttle window has already elapsed.
        flush();
      });
  };

  return {
    push(markdown) {
      if (!markdown || markdown === lastSent) return;
      pending = markdown;
      flush();
    },
    async finish(markdown) {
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
