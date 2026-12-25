// Shared helpers for Guest Mode (handlers/guest_message.js and tasks/guest_answer.js).

import { BOT_USERNAME } from './config.js';

export function cleanText(value) {
  return String(value ?? '')
    .replace(new RegExp(`@${BOT_USERNAME}`, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function noSetupMarkdown() {
  return [
    `Привет! Я **${BOT_USERNAME}** — AI-ассистент.`,
    '',
    'Чтобы я мог ответить здесь, настрой агента в личке: пришли BASE_URL и свой API-ключ.',
    '',
    `[Открыть личку](https://t.me/${BOT_USERNAME})`,
  ].join('\n');
}

export function noSubscriptionMarkdown() {
  return [
    `Привет! Я **${BOT_USERNAME}** — AI-ассистент.`,
    '',
    'Чтобы я отвечал, подпишись на канал и настрой агента в личке.',
    '',
    `[Открыть личку](https://t.me/${BOT_USERNAME})`,
  ].join('\n');
}

export function greetingMarkdown() {
  return `Привет! Я **${BOT_USERNAME}** — AI-ассистент.\n\nУпомяни меня вместе с вопросом, например: \`@${BOT_USERNAME} объясни квантовую запутанность\`. Я отвечу прямо в этом чате.`;
}

export function userContent(question, context) {
  if (!context) return question;
  return `Сообщение, на которое ответили:\n"""\n${context.slice(0, 4000)}\n"""\n\nВопрос:\n${question}`;
}
