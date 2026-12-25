// tasks/guest_answer.js — generates a Guest Mode answer and edits the inline message.
//
// The handler answers the short-lived guest query at once with a placeholder,
// gets `inline_message_id` back, and enqueues this task with ids only. Here we
// call the asker's agent and replace the placeholder with the final answer.

import { api } from 'sdk';
import { completeDetailed } from '../lib/ai.js';
import { DEFAULT_MODEL, SYSTEM_PROMPT } from '../lib/config.js';
import { bumpUsage, getAgent, getModel } from '../lib/users.js';
import { cleanText, noSetupMarkdown, userContent } from '../lib/guest.js';
import { providerFor } from '../lib/provider.js';
import { answerMarkdown, clampPlain, plainText } from '../lib/rich.js';
import { friendlyError, safeError } from '../lib/errors.js';

async function editGuest(inlineMessageId, markdown) {
  try {
    await api.editMessageText({
      inline_message_id: inlineMessageId,
      rich_message: { markdown },
    });
    return true;
  } catch (error) {
    const detail = safeError(error, 500);
    if (/message is not modified/i.test(detail)) return true;
    console.warn('guest rich edit failed, falling back to text:', detail);
  }

  try {
    await api.editMessageText({
      inline_message_id: inlineMessageId,
      text: clampPlain(plainText({ markdown })),
    });
    return true;
  } catch (error) {
    const detail = safeError(error, 500);
    if (/message is not modified/i.test(detail)) return true;
    console.error('guest edit failed:', detail);
    return false;
  }
}

export default async function (input = {}) {
  const inlineMessageId = input.inlineMessageId;
  if (!inlineMessageId) return;

  const userId = Number(input.userId);
  const question = cleanText(input.question);
  const context = cleanText(input.context);
  const title = question || context;

  if (!userId) {
    await editGuest(inlineMessageId, answerMarkdown(noSetupMarkdown(), { guest: true, question: title }));
    return;
  }

  try {
    const [agent, model] = await Promise.all([getAgent(userId), getModel(userId)]);

    if (!agent) {
      await editGuest(inlineMessageId, answerMarkdown(noSetupMarkdown(), { guest: true, question: title }));
      return;
    }

    let answer;
    let stats;

    try {
      const result = await completeDetailed(
        [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent(question, context) },
        ],
        model || DEFAULT_MODEL,
        agent,
        3000,
      );

      answer = result.text;
      await bumpUsage(userId, result.usage).catch(() => {});

      const completionTokens = result.usage?.completion_tokens;
      const reasoningTokens = result.usage?.completion_tokens_details?.reasoning_tokens;

      stats = {
        model: result.model,
        requestedModel: model,
        provider: providerFor(result.model),
        elapsedMs: result.elapsedMs,
        completionTokens,
        reasoningTokens,
        tokensPerSecond:
          Number.isFinite(completionTokens) && result.elapsedMs > 0
            ? completionTokens / (result.elapsedMs / 1000)
            : null,
      };
    } catch (error) {
      console.error('guest AI failed:', safeError(error));
      answer = friendlyError(error);
    }

    const markdown = answerMarkdown(answer, {
      guest: true,
      question: title,
      stats,
    });

    if (stats) {
      const used = stats.requestedModel !== stats.model ? `${stats.requestedModel} → ${stats.model}` : stats.model;
      console.log(
        `guest answer: ${String(answer).length} chars · ${used} (${stats.provider}) · ` +
          `${stats.elapsedMs} ms · ${stats.tokensPerSecond ? stats.tokensPerSecond.toFixed(1) : '?'} tok/s · ` +
          `${stats.completionTokens ?? '?'} tok`,
      );
    }

    await editGuest(inlineMessageId, markdown);
  } catch (error) {
    console.error('guest answer task failed:', safeError(error));
    await editGuest(
      inlineMessageId,
      answerMarkdown(friendlyError(error), { guest: true, question: title }),
    );
  }
}
