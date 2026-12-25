// handlers/guest_message.js — Guest Mode.
//
// When someone mentions @FlymesAI in a chat the bot isn't a member of,
// Telegram delivers a `guest_message` update. The bot gets exactly one reply,
// posted into that chat via answerGuestQuery().
//
// Each asker is answered with *their own* agent (BASE_URL + key + model);
// guest mode has no chat of its own, so no history is used.
//
// The AI call happens in tasks/guest_answer.js: the guest query is short-lived,
// so we answer it immediately with a placeholder and keep the returned
// inline_message_id for the task to edit/stream into.

import { api, tasks } from 'sdk';
import { cleanText, greetingMarkdown, noSetupMarkdown, noSubscriptionMarkdown } from '../lib/guest.js';
import { ensureUser, getAgent } from '../lib/users.js';
import { isSubscribed } from '../lib/subscription.js';
import { answerMarkdown } from '../lib/rich.js';
import { phaseMarkdown } from '../lib/status.js';
import { safeError } from '../lib/errors.js';

async function answerGuest(queryId, question, markdown) {
  return api.answerGuestQuery({
    guest_query_id: String(queryId),
    result: {
      type: 'article',
      id: `g${Date.now().toString(36)}`,
      title: question ? question.slice(0, 60) : 'AI FLYMES',
      input_message_content: {
        rich_message: { markdown },
      },
    },
  });
}

export default async function (message) {
  const queryId = message?.guest_query_id;
  if (!queryId) return;

  const userId = message.from?.id;
  const question = cleanText(message.text ?? message.caption ?? '');
  const context =
    message.reply_to_message?.text ??
    message.reply_to_message?.caption ??
    message.quote?.text ??
    '';

  if (userId) await ensureUser(userId, message.from ?? {});

  let quickAnswer = null;
  if (!userId) {
    quickAnswer = noSubscriptionMarkdown();
  } else if (!(await isSubscribed(userId))) {
    quickAnswer = noSubscriptionMarkdown();
  } else if (!(await getAgent(userId))) {
    quickAnswer = noSetupMarkdown();
  } else if (!question) {
    quickAnswer = greetingMarkdown();
  }

  if (quickAnswer) {
    const title = question || cleanText(context);
    try {
      await answerGuest(
        queryId,
        title,
        answerMarkdown(quickAnswer, { guest: true, question: title }),
      );
    } catch (error) {
      console.error('answerGuestQuery failed:', safeError(error));
    }
    return;
  }

  // Answer the short-lived guest query right away so it cannot expire while
  // the model is generating; then let the background task stream/edit it.
  let sent;
  try {
    sent = await answerGuest(queryId, question, phaseMarkdown('thinking'));
  } catch (error) {
    console.error('answerGuestQuery failed:', safeError(error));
    return;
  }

  const inlineMessageId = sent?.inline_message_id;
  if (!inlineMessageId) {
    console.error('guest answer: missing inline_message_id');
    return;
  }

  try {
    await tasks.enqueue('guest_answer', {
      inlineMessageId,
      userId,
      question,
      context: cleanText(context).slice(0, 4000),
    });
  } catch (error) {
    console.error('guest task enqueue failed:', safeError(error));
    try {
      await api.editMessageText({
        inline_message_id: inlineMessageId,
        rich_message: {
          markdown: answerMarkdown('😔 Не получилось запустить ответ. Попробуй ещё раз.', {
            guest: true,
            question,
          }),
        },
      });
    } catch (editError) {
      console.error('guest placeholder edit failed:', safeError(editError));
    }
  }
}
