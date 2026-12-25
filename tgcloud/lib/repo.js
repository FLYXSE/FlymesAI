// Database helpers for chats and conversation history.
//
// History stays keyed by chat (a group shares one context), while the model and
// agent belong to the user — see lib/users.js.

import { db } from 'sdk';
import { eq, desc, sql } from 'sdk/db';
import { chats, messages } from '../schema.js';
import { HISTORY_CHARS, HISTORY_MESSAGES } from './config.js';

/** Create or refresh the chat row. */
export async function touchChat(message) {
  const chat = message.chat;
  const values = {
    id: chat.id,
    type: chat.type ?? 'private',
    title: chat.title ?? null,
    username: chat.username ?? null,
  };

  await db
    .insert(chats)
    .values(values)
    .onConflictDoUpdate({
      target: chats.id,
      set: {
        type: values.type,
        title: values.title,
        username: values.username,
        lastSeen: sql`(unixepoch())`,
      },
    })
    .run();
}

export async function addMessage(chatId, role, content) {
  await db.insert(messages).values({ chatId, role, content }).run();
}

/** Last N messages, oldest first, trimmed to a rough character budget. */
export async function getHistory(chatId) {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.chatId, chatId))
    .orderBy(desc(messages.id))
    .limit(HISTORY_MESSAGES)
    .all();

  const picked = [];
  let budget = HISTORY_CHARS;

  for (const row of rows) {
    if (budget <= 0) break;
    const content = row.content.length > budget ? row.content.slice(row.content.length - budget) : row.content;
    picked.push({ role: row.role, content });
    budget -= content.length;
  }

  return picked.reverse();
}

export async function clearHistory(chatId) {
  await db.delete(messages).where(eq(messages.chatId, chatId)).run();
}

export async function deleteMessage(id) {
  if (!id) return;
  await db.delete(messages).where(eq(messages.id, id)).run();
}

export async function lastMessage(chatId) {
  return db
    .select()
    .from(messages)
    .where(eq(messages.chatId, chatId))
    .orderBy(desc(messages.id))
    .limit(1)
    .get();
}

/** True when the latest message can be answered or regenerated. */
export async function canRetry(chatId) {
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.chatId, chatId))
    .orderBy(desc(messages.id))
    .limit(2)
    .all();

  const last = rows[0];
  if (!last) return false;
  if (last.role === 'user') return true;
  return last.role === 'assistant' && rows[1]?.role === 'user';
}