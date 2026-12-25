// tasks/guest_answer.js — generates a Guest Mode answer and edits the inline message.
//
// The handler answers the short-lived guest query at once with a placeholder,
// gets `inline_message_id` back, and enqueues this task with ids only. Here we
// stream the asker's agent, edit the inline rich message with a ~1.2 s throttle
// (showing the current agent phase), and finish with one edit containing the
// full answer, stats and buttons. If streaming fails, we fall back to buffered
// completeDetailed().

import { api } from 'sdk';
import { completeDetailed, completeStream } from '../lib/ai.js';
import { DEFAULT_MODEL, SYSTEM_PROMPT } from '../lib/config.js';
import { bumpUsage, getAgent, getModel } from '../lib/users.js';
import { cleanText, noSetupMarkdown, userContent } from '../lib/guest.js';
import { providerFor } from '../lib/provider.js';
import { answerMarkdown, clampPlain, plainText } from '../lib/rich.js';
import { phaseMarkdown } from '../lib/status.js';
import { createThrottledEditor, statusMarkdown } from '../lib/streaming.js';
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

/**
 * Build the stats object for a Guest Mode answer from the completion result.
 */
function buildStats({ model, requestedModel, usage, elapsedMs }) {
  const completionTokens = usage?.completion_tokens;
  const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens;

  return {
    model,
    requestedModel,
    provider: providerFor(model),
    elapsedMs,
    completionTokens,
    reasoningTokens,
    tokensPerSecond:
      Number.isFinite(completionTokens) && elapsedMs > 0
        ? completionTokens / (elapsedMs / 1000)
        : null,
  };
}

function partialMarkdown(phase, text) {
  return statusMarkdown(phase, text);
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

    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent(question, context) },
    ];
    const activeModel = model || DEFAULT_MODEL;
    const editor = createThrottledEditor((markdown) => editGuest(inlineMessageId, markdown));

    let answer = '';
    let stats = null;
    let streamed = false;
    let usedModel = activeModel;

    try {
      const result = await completeStream(
        messages,
        activeModel,
        agent,
        {
          onEvent: ({ phase, text }) => {
            editor.push(partialMarkdown(phase, text));
          },
        },
        3000,
      );

      if (result.text.trim()) {
        streamed = true;
        answer = result.text;
        usedModel = result.model || activeModel;
        await bumpUsage(userId, result.usage).catch(() => {});
        stats = buildStats({
          model: usedModel,
          requestedModel: model,
          usage: result.usage,
          elapsedMs: result.elapsedMs,
        });
      }
    } catch (error) {
      console.warn('guest stream failed, falling back to buffered:', safeError(error));
    }

    if (!streamed) {
      editor.push(phaseMarkdown('thinking'));
      try {
        const result = await completeDetailed(messages, activeModel, agent, 3000);
        answer = result.text;
        usedModel = result.model || activeModel;
        await bumpUsage(userId, result.usage).catch(() => {});
        stats = buildStats({
          model: usedModel,
          requestedModel: model,
          usage: result.usage,
          elapsedMs: result.elapsedMs,
        });
      } catch (error) {
        console.error('guest AI failed:', safeError(error));
        answer = friendlyError(error);
      }
    }

    const markdown = answerMarkdown(answer, {
      guest: true,
      question: title,
      stats,
    });

    if (stats) {
      const used = stats.requestedModel !== stats.model ? `${stats.requestedModel} → ${stats.model}` : stats.model;
      console.log(
        `guest answer${streamed ? ' (stream)' : ' (buffered)'}: ${String(answer).length} chars · ${used} (${stats.provider}) · ` +
          `${stats.elapsedMs} ms · ${stats.tokensPerSecond ? stats.tokensPerSecond.toFixed(1) : '?'} tok/s · ` +
          `${stats.completionTokens ?? '?'} tok · ${editor.edits} partial edits`,
      );
    } else {
      console.log(`guest answer: ${String(answer).length} chars`);
    }

    await editor.finish(markdown);
  } catch (error) {
    console.error('guest answer task failed:', safeError(error));
    await editGuest(
      inlineMessageId,
      answerMarkdown(friendlyError(error), { guest: true, question: title }),
    );
  }
}
