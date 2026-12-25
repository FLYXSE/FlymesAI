// handlers/message.js — ordinary messages (private chats and groups).
//
// Order of gates:
//   1. subscription to the required channel (admins skip it; groups stay quiet)
//   2. onboarding text steps (provider URL/key, manual model id), private only
//   3. commands
//   4. the actual AI question

import { BOT_USERNAME } from '../lib/config.js';
import {
  addModel,
  clearOnboard,
  clearUiState,
  ensureUser,
  getAgent,
  getModel,
  getUser,
  getUiState,
  listModels,
  removeModel,
} from '../lib/users.js';
import { clearHistory, touchChat } from '../lib/repo.js';
import { answerQuestion, regenerate } from '../lib/chatflow.js';
import { isSubscribed } from '../lib/subscription.js';
import { handleOnboarding } from '../lib/onboarding.js';
import { sendChatAction } from '../lib/telegram.js';
import { sendScreen } from '../lib/ui.js';
import {
  agentBrokenScreen,
  askCustomUrlScreen,
  gatewayModelsScreen,
  helpScreen,
  mainMenuScreen,
  manualModelScreen,
  modelInPrivateScreen,
  modelsScreen,
  newDialogScreen,
  plainErrorScreen,
  providerPresetsScreen,
  providerScreen,
  setupInPrivateScreen,
  subGateScreen,
  unknownCommandScreen,
} from '../lib/screens.js';
import { friendlyError, safeError } from '../lib/errors.js';

const BOT_LOWER = BOT_USERNAME.toLowerCase();

function parseCommand(text) {
  const match = /^\/([a-z0-9_]+)(?:@([a-z0-9_]+))?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  if (match[2] && match[2].toLowerCase() !== BOT_LOWER) return null;
  return { name: match[1].toLowerCase(), args: (match[3] ?? '').trim() };
}

async function openModelsScreen(userId) {
  const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
  return modelsScreen(models.map((m) => m.id), current, 0);
}

export default async function (message, ctx) {
  const chatId = message.chat?.id;
  const userId = message.from?.id;
  if (!chatId || !userId) return;

  const chatType = message.chat.type ?? 'private';
  const threadId = message.message_thread_id;
  const replyTo = message.message_id;
  const isPrivate = chatType === 'private';

  const send = (screen) => sendScreen(chatId, screen, { replyTo, threadId });

  try {
    await touchChat(message);
    await ensureUser(userId, message.from);

    const text = (message.text ?? message.caption ?? '').trim();

    // ── 1. Subscription gate ────────────────────────────────────────────────
    if (!(await isSubscribed(userId))) {
      // In a group a gate message would be spam; the author gets it in private.
      if (isPrivate) await send(subGateScreen());
      return;
    }

    // ── 2. Onboarding text steps ────────────────────────────────────────────
    // Only private chats: a group must not see (or swallow) someone's key.
    if (isPrivate && (await handleOnboarding(message, send))) return;

    if (!text) {
      if (isPrivate) await send(await openModelsScreen(userId));
      return;
    }

    const command = parseCommand(text);

    // ── 3. Commands ─────────────────────────────────────────────────────────
    if (command) {
      switch (command.name) {
        case 'start': {
          const arg = command.args.toLowerCase();
          if (arg.startsWith('model')) {
            if (!isPrivate) {
              await send(modelInPrivateScreen());
              return;
            }
            await send(await openModelsScreen(userId));
            return;
          }
          if (arg.startsWith('setup')) {
            if (!isPrivate) {
              await send(setupInPrivateScreen());
              return;
            }
            await clearOnboard(userId);
            await send(providerPresetsScreen(''));
            return;
          }
          if (!isPrivate) {
            await send(setupInPrivateScreen());
            return;
          }
          await clearOnboard(userId);
          await send(mainMenuScreen(await getUser(userId)));
          return;
        }

        case 'menu': {
          if (!isPrivate) {
            await send(setupInPrivateScreen());
            return;
          }
          await clearOnboard(userId);
          await send(mainMenuScreen(await getUser(userId)));
          return;
        }

        case 'help':
          await send(helpScreen(await listModels(userId)));
          return;

        case 'agent': {
          if (!isPrivate) {
            await send(setupInPrivateScreen());
            return;
          }
          await clearOnboard(userId);
          const [user, agent] = await Promise.all([getUser(userId), getAgent(userId)]);
          await send(providerScreen({ user, apiKey: agent?.apiKey ?? '' }));
          return;
        }

        case 'new':
        case 'reset':
        case 'clear':
          await clearHistory(chatId);
          await send(newDialogScreen());
          return;

        case 'model':
        case 'models': {
          if (!isPrivate) {
            await send(modelInPrivateScreen());
            return;
          }

          const [sub, ...rest] = command.args.split(/\s+/).filter(Boolean);
          const action = (sub ?? '').toLowerCase();
          const arg = rest.join(' ').trim();

          if (action === 'add') {
            if (!arg) {
              await send(await openModelsScreen(userId));
              return;
            }
            const added = await addModel(userId, arg);
            const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
            await send(
              modelsScreen(
                models.map((m) => m.id),
                current,
                0,
                added.ok ? `✅ Модель ${added.id} добавлена.` : `⚠️ ${added.error}`,
              ),
            );
            return;
          }

          if (action === 'del' || action === 'delete' || action === 'remove') {
            if (!arg) {
              const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
              await send(modelsScreen(models.map((m) => m.id), current, 0));
              return;
            }
            const removed = await removeModel(userId, arg);
            const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
            await send(
              modelsScreen(
                models.map((m) => m.id),
                current,
                0,
                removed.ok ? `🗑 Модель ${removed.id} убрана.` : `⚠️ ${removed.error}`,
              ),
            );
            return;
          }

          await send(await openModelsScreen(userId));
          return;
        }

        case 'cancel': {
          await clearOnboard(userId);
          await clearUiState(userId);
          if (!isPrivate) return;
          const [user, agent] = await Promise.all([getUser(userId), getAgent(userId)]);
          await send(providerScreen({ user, apiKey: agent?.apiKey ?? '' }));
          return;
        }

        case 'retry': {
          const queued = await regenerate({ chatId, chatType, threadId, replyTo, userId });
          if (!queued) {
            if (isPrivate) {
              await send(plainErrorScreen('Пока нечего повторять — сначала задай вопрос.'));
            }
            return;
          }
          await sendChatAction(chatId, 'typing', threadId);
          return;
        }

        case 'id':
          await sendScreen(
            chatId,
            {
              banner: 'help',
              text: `<b>Chat:</b> <code>${chatId}</code>\n<b>Type:</b> <code>${chatType}</code>\n<b>User:</b> <code>${userId}</code>`,
            },
            { replyTo, threadId },
          );
          return;

        default:
          await send(unknownCommandScreen(command.name));
          return;
      }
    }

    // ── 4. AI question ──────────────────────────────────────────────────────
    if (!isPrivate) {
      // In a group the author still needs the agent and a model.
      if (!(await getAgent(userId)) || !(await getModel(userId))) {
        await send(setupInPrivateScreen());
        return;
      }
    } else {
      const agent = await getAgent(userId);
      if (!agent) {
        await clearOnboard(userId);
        await send(providerPresetsScreen(''));
        return;
      }

      const model = await getModel(userId);
      if (!model) {
        const state = await getUiState(userId);
        const gatewayModels = Array.isArray(state.gatewayModels) ? state.gatewayModels : [];
        if (gatewayModels.length) {
          const models = await listModels(userId);
          await send(
            gatewayModelsScreen(
              gatewayModels,
              models.map((m) => m.id),
              0,
              { connectedBaseUrl: agent.baseUrl },
            ),
          );
        } else {
          await send(await openModelsScreen(userId));
        }
        return;
      }
    }

    const author = message.from?.first_name ?? message.from?.username ?? 'user';
    await sendChatAction(chatId, 'typing', threadId);
    await answerQuestion({ chatId, chatType, threadId, replyTo, text, author, userId });
  } catch (error) {
    console.error('message handler failed:', safeError(error));

    const raw = String(error?.message ?? '');
    // A rejected key is the one error worth a dedicated screen.
    if (/401|403|unauthori[sz]ed|invalid.*key|authentication/i.test(raw)) {
      if (isPrivate) await send(agentBrokenScreen('Шлюз не принял твой ключ (401).')).catch(() => {});
      return;
    }

    if (isPrivate) await send(plainErrorScreen(friendlyError(error))).catch(() => {});
  }
}
