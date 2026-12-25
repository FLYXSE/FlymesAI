// Generates an answer with live status / streaming previews and sends the
// final result as a Telegram rich message.
//
// Private chats stream partial drafts (`sendRichMessageDraft`) with per-phase
// <tg-thinking> labels; group chats post a rich "Думаю…" placeholder and edit
// it in place with the final answer. Any stream failure falls back to the
// buffered completeDetailed() path.

import { completeDetailed, completeStream } from './ai.js';
import { SYSTEM_PROMPT } from './config.js';
import { answerMarkdown } from './rich.js';
import { phaseDraft } from './status.js';
import { createThrottledEditor, statusMarkdown } from './streaming.js';
import { editRich, sendChatAction, sendDraft, sendRich } from './telegram.js';
import { friendlyError } from './errors.js';
import { bumpUsage } from './users.js';

const DRAFT_INTERVAL_MS = 1100;

export async function generate({ chatId, chatType, messages, model, agent, replyTo, threadId, userId }) {
  const payload = [{ role: 'system', content: SYSTEM_PROMPT }, ...messages];
  const isPrivate = chatType === 'private';

  let answer = '';
  let usage = null;

  if (isPrivate) {
    const draftId = (Date.now() % 2147483647) || 1;
    let lastDraftAt = 0;
    let draftInFlight = false;
    let lastPhase = 'thinking';

    // Instant "Thinking…" placeholder.
    void sendDraft(chatId, draftId, phaseDraft('thinking'), threadId);

    try {
      const result = await completeStream(payload, model, agent, {
        onEvent: ({ phase, text }) => {
          if (phase !== lastPhase) {
            lastPhase = phase;
            lastDraftAt = Date.now();
            void sendDraft(chatId, draftId, phaseDraft(phase), threadId);
            return;
          }
          if (!text) return;
          const now = Date.now();
          if (draftInFlight || now - lastDraftAt < DRAFT_INTERVAL_MS) return;
          lastDraftAt = now;
          draftInFlight = true;
          sendDraft(chatId, draftId, text, threadId).finally(() => {
            draftInFlight = false;
          });
        },
      });
      answer = result.text;
      usage = result.usage;
    } catch (err) {
      console.warn('streaming failed, falling back to buffered:', err?.message ?? err);
      void sendDraft(chatId, draftId, phaseDraft('thinking'), threadId);
      answer = '';
    }

    if (!answer.trim()) {
      const result = await completeDetailed(payload, model, agent);
      answer = result.text;
      usage = result.usage;
    }

    console.log(`ai answer: ${answer.length} chars (${model})`);
    await sendRich(chatId, { markdown: answerMarkdown(answer, { model }) }, { replyTo, threadId });
  } else {
    await sendChatAction(chatId, 'typing', threadId);

    let messageId = null;
    try {
      const placeholder = await sendRich(
        chatId,
        { markdown: statusMarkdown('thinking', '', { withText: false }) },
        { replyTo, threadId },
      );
      messageId = placeholder?.message_id ?? null;
    } catch (err) {
      console.warn('group placeholder failed, will send the answer directly:', err?.description ?? err?.message ?? err);
    }
    const editor = messageId
      ? createThrottledEditor((markdown) => editRich(chatId, messageId, { markdown }))
      : null;

    try {
      const result = await completeStream(payload, model, agent, {
        onEvent: ({ phase }) => {
          editor?.push(statusMarkdown(phase, '', { withText: false }));
        },
      });
      answer = result.text;
      usage = result.usage;
    } catch (err) {
      console.warn('group streaming failed, falling back to buffered:', err?.message ?? err);
      editor?.push(statusMarkdown('thinking', '', { withText: false }));
      answer = '';
    }

    if (!answer.trim()) {
      try {
        const result = await completeDetailed(payload, model, agent);
        answer = result.text;
        usage = result.usage;
      } catch (err) {
        // Leave a readable error in the placeholder instead of a stuck status.
        const errorMarkdown = answerMarkdown(friendlyError(err), { model });
        if (editor) {
          await editor.finish(errorMarkdown).catch(() => {});
        } else {
          await sendRich(chatId, { markdown: errorMarkdown }, { replyTo, threadId }).catch(() => {});
        }
        throw err;
      }
    }

    console.log(`ai answer: ${answer.length} chars (${model})`);
    const finalMarkdown = answerMarkdown(answer, { model });
    if (editor) {
      try {
        await editor.finish(finalMarkdown);
      } catch (err) {
        console.warn('group final edit failed, sending a new message:', err?.description ?? err?.message ?? err);
        await sendRich(chatId, { markdown: finalMarkdown }, { replyTo, threadId });
      }
    } else {
      await sendRich(chatId, { markdown: finalMarkdown }, { replyTo, threadId });
    }
  }

  if (userId) await bumpUsage(userId, usage).catch(() => {});

  return answer.trim();
}
