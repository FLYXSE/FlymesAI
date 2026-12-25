// Shared phase labels for streamed answers (Guest Mode, groups, private drafts).

import { md, plain } from './emoji.js';

const PHASES = {
  thinking: { emoji: 'think', label: 'Думаю…' },
  reasoning: { emoji: 'brain', label: 'Анализирую…' },
  searching: { emoji: 'search', label: 'Ищу…' },
  writing: { emoji: 'speech', label: 'Пишу…' },
};

function phaseInfo(phase) {
  return PHASES[phase] ?? PHASES.thinking;
}

/** Rich-markdown status for a phase (e.g. while waiting in Guest Mode). */
export function phaseMarkdown(phase) {
  const { emoji, label } = phaseInfo(phase);
  return `${md(emoji)} ${label}`;
}

/** Plain status text for logs/plain fallbacks. */
export function phasePlain(phase) {
  const { emoji, label } = phaseInfo(phase);
  return `${plain(emoji)} ${label}`;
}

/** `<tg-thinking>` line used by private-chat drafts. */
export function phaseDraft(phase) {
  return `<tg-thinking>${phasePlain(phase)}</tg-thinking>`;
}
