// tasks/answer.js — generates and delivers an AI answer in the background.
//
// Handlers only store the user message and enqueue this task, because an AI
// call routinely takes longer than the update handler's wall-clock budget.
// Input is JSON with ids only — the agent key is read from the database here.

import { addMessage, deleteMessage, getHistory, lastMessage } from '../lib/repo.js';
import { getAgent, getModel } from '../lib/users.js';
import { generate } from '../lib/generate.js';
import { sendScreen } from '../lib/ui.js';
import { agentBrokenScreen, plainErrorScreen } from '../lib/screens.js';
import { friendlyError, safeError } from '../lib/errors.js';

export default async function (input = {}) {
  const chatId = Number(input.chatId);
  const userId = Number(input.userId);
  if (!chatId || !userId) return;

  const chatType = input.chatType === 'private' ? 'private' : 'group';
  const isPrivate = chatType === 'private';
  const threadId = input.threadId ?? undefined;
  const replyTo = input.replyTo ?? undefined;

  const sendError = async (screen) => {
    if (!isPrivate) return;
    await sendScreen(chatId, screen, { replyTo, threadId }).catch(() => {});
  };

  try {
    // On retry keep the previous answer in the DB until the new one is ready,
    // so a failed or delayed generation never leaves the user without it.
    let retryOf = null;
    if (input.action === 'retry') {
      const newest = await lastMessage(chatId);
      if (newest?.role === 'assistant') retryOf = newest.id;
    }

    const history = await getHistory(chatId);
    if (retryOf && history[history.length - 1]?.role === 'assistant') {
      history.pop();
    }
    if (!history.length || history[history.length - 1].role !== 'user') return;

    const [model, agent] = await Promise.all([getModel(userId), getAgent(userId)]);

    if (!agent) {
      await sendError(plainErrorScreen('Агент не настроен. Пройди настройку заново.'));
      return;
    }
    if (!model) {
      await sendError(plainErrorScreen('Модель не выбрана. Открой /model и выбери модель.'));
      return;
    }

    const answer = await generate({
      chatId,
      chatType,
      messages: history,
      model,
      agent,
      replyTo,
      threadId,
      userId,
    });

    await addMessage(chatId, 'assistant', answer);
    if (retryOf) await deleteMessage(retryOf);
  } catch (error) {
    const raw = safeError(error, 400);
    console.error('answer task failed:', raw);

    if (/401|403|unauthori[sz]ed|invalid.*key|authentication/i.test(raw)) {
      await sendError(agentBrokenScreen('Шлюз не принял твой ключ (401).'));
      return;
    }
    await sendError(plainErrorScreen(friendlyError(error)));
  }
}
