// The two conversation flows shared by the message and callback handlers.
//
// AI calls are slow (often > 3 s), while a Telegram update handler has a short
// wall-clock budget. Both flows only write the user message and enqueue the
// background `answer` task; that task owns generation and delivery.

import { tasks } from 'sdk';
import { addMessage, canRetry } from './repo.js';

/**
 * Store the user's message and enqueue answering it in the background.
 * `userId` owns the agent and the model; `chatId` owns the history.
 */
export async function answerQuestion({ chatId, chatType, threadId, replyTo, text, author, userId }) {
  const content = chatType === 'private' ? text : `[${author ?? 'user'}]: ${text}`;

  await addMessage(chatId, 'user', content);
  await tasks.enqueue('answer', {
    action: 'answer',
    chatId,
    chatType,
    threadId: threadId ?? null,
    replyTo: replyTo ?? null,
    userId,
  });
}

/**
 * Enqueue regeneration of the latest answer (or answering the latest unanswered
 * question). Returns false when there is nothing to retry.
 */
export async function regenerate({ chatId, chatType, threadId, replyTo, userId }) {
  if (!(await canRetry(chatId))) return false;

  await tasks.enqueue('answer', {
    action: 'retry',
    chatId,
    chatType,
    threadId: threadId ?? null,
    replyTo: replyTo ?? null,
    userId,
  });
  return true;
}