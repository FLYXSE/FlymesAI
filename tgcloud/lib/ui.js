// Ordinary messages with HTML formatting + inline keyboards, and a safe
// screen-replacement edit. This is the UI layer for menus; rich messages are
// reserved for AI answers (see lib/rich.js / lib/generate.js).
//
// A "screen" is { banner?, text, keyboard? }:
//   banner   — name of a video in gif/ (e.g. 'main' → ASSETS_BASE_URL/main.mp4)
//   text     — HTML for parse_mode: 'HTML' (use html() from lib/emoji.js)
//   keyboard — inline keyboard object from kb()/btn()/urlBtn()
//
// If the banner URL is unavailable or the animation cannot be sent, the screen
// degrades to a plain text message. If the Bot API rejects custom emoji (the
// owner has no Premium at the moment), the same screen is retried once with
// plain glyphs.

import { api } from 'sdk';
import { ASSETS_BASE_URL } from './config.js';
import { idOf, plain } from './emoji.js';

const TEXT_LIMIT = 4096;
const CAPTION_LIMIT = 1024;

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function bannerUrl(name) {
  if (!name || !ASSETS_BASE_URL) return null;
  return `${String(ASSETS_BASE_URL).replace(/\/+$/, '')}/${name}.mp4`;
}

// ── keyboards ────────────────────────────────────────────────────────────────

/**
 * Inline button. `opts.icon` is an emoji name from lib/emoji.js: when the set
 * has a custom emoji it becomes the button icon, otherwise the plain glyph is
 * prepended to the label.
 */
export function btn(text, data, opts = {}) {
  const emojiId = opts.icon ? idOf(opts.icon) : null;
  const label = opts.icon && !emojiId ? `${plain(opts.icon)} ${text}` : text;
  const button = { text: label, callback_data: data };
  if (opts.style) button.style = opts.style;
  if (emojiId) button.icon_custom_emoji_id = emojiId;
  return button;
}

export function urlBtn(text, url, opts = {}) {
  const emojiId = opts.icon ? idOf(opts.icon) : null;
  const label = opts.icon && !emojiId ? `${plain(opts.icon)} ${text}` : text;
  const button = { text: label, url };
  if (opts.style) button.style = opts.style;
  if (emojiId) button.icon_custom_emoji_id = emojiId;
  return button;
}

/** Build an inline keyboard from rows of buttons. Empty rows are dropped. */
export function kb(rows) {
  const inline_keyboard = rows.filter((row) => Array.isArray(row) && row.length);
  return { inline_keyboard };
}

// ── custom emoji fallback ────────────────────────────────────────────────────

function isCustomEmojiError(err) {
  const text = `${err?.description ?? ''} ${err?.message ?? ''}`;
  return /custom[_ ]?emoji/i.test(text);
}

function stripEmoji(html) {
  return String(html ?? '').replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/g, '$1');
}

function stripKeyboardIcons(keyboard) {
  if (!keyboard?.inline_keyboard) return keyboard;
  return {
    inline_keyboard: keyboard.inline_keyboard.map((row) =>
      row.map((b) => {
        const copy = { ...b };
        delete copy.icon_custom_emoji_id;
        return copy;
      }),
    ),
  };
}

function plainScreen(screen) {
  return { ...screen, text: stripEmoji(screen.text), keyboard: stripKeyboardIcons(screen.keyboard) };
}

// ── sending & editing ────────────────────────────────────────────────────────

function fit(text, limit) {
  const s = String(text ?? '');
  return s.length <= limit ? s : `${s.slice(0, limit - 1)}…`;
}

async function sendAnimation(chatId, url, screen, opts) {
  const { replyTo, threadId } = opts;
  return api.sendAnimation({
    chat_id: chatId,
    animation: url,
    caption: fit(screen.text, CAPTION_LIMIT),
    parse_mode: 'HTML',
    ...(screen.keyboard ? { reply_markup: screen.keyboard } : {}),
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    ...(threadId ? { message_thread_id: threadId } : {}),
  });
}

async function sendText(chatId, screen, opts) {
  const { replyTo, threadId } = opts;
  return api.sendMessage({
    chat_id: chatId,
    text: fit(screen.text, TEXT_LIMIT),
    parse_mode: 'HTML',
    ...(screen.keyboard ? { reply_markup: screen.keyboard } : {}),
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    ...(threadId ? { message_thread_id: threadId } : {}),
  });
}

/**
 * Send a screen: an animation with a caption when a banner is available,
 * otherwise a plain HTML message. Returns the sent Message.
 */
export async function sendScreen(chatId, screen, opts = {}) {
  const url = bannerUrl(screen.banner);
  const useAnimation = Boolean(url) && String(screen.text ?? '').length <= CAPTION_LIMIT;

  const attempt = async (scr) => {
    if (useAnimation) {
      try {
        return await sendAnimation(chatId, url, scr, opts);
      } catch (err) {
        console.warn('sendAnimation failed, falling back to text:', err?.description ?? err?.message ?? err);
      }
    }
    return sendText(chatId, scr, opts);
  };

  try {
    return await attempt(screen);
  } catch (err) {
    if (!isCustomEmojiError(err)) throw err;
    return attempt(plainScreen(screen));
  }
}

function isMediaMessage(message) {
  return Boolean(message?.animation || message?.video || message?.photo || message?.document);
}

function shownBannerName(message) {
  const media = message?.animation || message?.document || message?.video;
  const raw = media?.file_name || media?.animation || '';
  if (!raw) return '';
  const base = String(raw).split('?')[0].split('/').pop();
  const match = /^(.+)\.mp4$/i.exec(base);
  return match ? match[1] : base;
}

function isNotModified(err) {
  return /message is not modified/i.test(`${err?.description ?? ''} ${err?.message ?? ''}`);
}

/**
 * Replace the screen shown by `message` (the CallbackQuery message).
 * Edits in place; when the message shape doesn't match the new screen (or the
 * API refuses the edit), sends a fresh screen and deletes the old message.
 */
export async function editScreen(message, screen) {
  const chatId = message?.chat?.id;
  if (!chatId || !message?.message_id) return null;

  const media = isMediaMessage(message);

  const tryEdit = (scr) => {
    const url = bannerUrl(scr.banner);
    const useMedia = media && Boolean(url) && String(scr.text ?? '').length <= CAPTION_LIMIT;
    const params = { chat_id: chatId, message_id: message.message_id };

    if (useMedia) {
      // Same banner already on the message: edit only the caption/keyboard.
      // editMessageMedia rejects identical media, and re-uploading a video on
      // every tap makes the message flicker.
      const shown = shownBannerName(message);
      if (shown && shown === scr.banner) {
        return api.editMessageCaption({
          ...params,
          caption: fit(scr.text, CAPTION_LIMIT),
          parse_mode: 'HTML',
          ...(scr.keyboard ? { reply_markup: scr.keyboard } : {}),
        });
      }
      return api.editMessageMedia({
        ...params,
        media: {
          type: 'animation',
          media: url,
          caption: fit(scr.text, CAPTION_LIMIT),
          parse_mode: 'HTML',
        },
        ...(scr.keyboard ? { reply_markup: scr.keyboard } : {}),
      });
    }
    if (media) {
      // Media message → text screen (a different banner failed / no banner).
      return Promise.reject(new Error('screen shape changed'));
    }
    if (url && String(scr.text ?? '').length <= CAPTION_LIMIT) {
      // Text message → banner screen: replace so the screen gets its video.
      return Promise.reject(new Error('screen shape changed'));
    }
    return api.editMessageText({
      ...params,
      text: fit(scr.text, TEXT_LIMIT),
      parse_mode: 'HTML',
      ...(scr.keyboard ? { reply_markup: scr.keyboard } : {}),
    });
  };

  try {
    return await tryEdit(screen);
  } catch (err) {
    if (isNotModified(err)) return message;
    if (isCustomEmojiError(err)) {
      try {
        return await tryEdit(plainScreen(screen));
      } catch (err2) {
        if (isNotModified(err2)) return message;
        if (isCustomEmojiError(err2)) throw err2;
        if (media && bannerUrl(screen.banner) && String(screen.text ?? '').length <= CAPTION_LIMIT) {
          try {
            return await editMediaCaption(message, plainScreen(screen));
          } catch {
            // fall through to replace
          }
        }
        return replaceMessage(message, plainScreen(screen));
      }
    }
    console.warn('editScreen fell back to replace:', err?.description ?? err?.message ?? err);
    return replaceMessage(message, screen);
  }
}

async function editMediaCaption(message, screen) {
  return api.editMessageCaption({
    chat_id: message.chat.id,
    message_id: message.message_id,
    caption: fit(screen.text, CAPTION_LIMIT),
    parse_mode: 'HTML',
    ...(screen.keyboard ? { reply_markup: screen.keyboard } : {}),
  });
}

async function replaceMessage(message, screen) {
  const chatId = message.chat.id;
  const sent = await sendScreen(chatId, screen, { threadId: message.message_thread_id });
  await api.deleteMessage({ chat_id: chatId, message_id: message.message_id }).catch(() => {});
  return sent;
}
