// handlers/callback_query.js — inline buttons on menu screens and AI answers.

import { api } from 'sdk';
import {
  ONBOARD,
  addModel,
  clearOnboard,
  ensureUser,
  getAgent,
  getModel,
  getUser,
  getUiState,
  listModels,
  patchUiState,
  removeModel,
  setModel,
  setOnboard,
} from '../lib/users.js';
import { checkConnection, getModels } from '../lib/agent.js';
import { PROVIDER_PRESETS } from '../lib/provider.js';
import { clearHistory } from '../lib/repo.js';
import { regenerate } from '../lib/chatflow.js';
import { isSubscribed } from '../lib/subscription.js';
import { editScreen, sendScreen } from '../lib/ui.js';
import {
  PAGE_SIZE,
  agentBrokenScreen,
  askApiKeyScreen,
  askCustomUrlScreen,
  deleteModelsScreen,
  gatewayModelsScreen,
  helpScreen,
  mainMenuScreen,
  manualModelScreen,
  modelInPrivateScreen,
  modelsScreen,
  newDialogScreen,
  plainErrorScreen,
  profileScreen,
  providerCheckScreen,
  providerPresetsScreen,
  providerScreen,
  settingsScreen,
  subCheckFailedScreen,
  subGateScreen,
} from '../lib/screens.js';
import { friendlyError, safeError } from '../lib/errors.js';

export default async function (query) {
  const message = query.message;
  const chatId = message?.chat?.id;
  const chatType = message?.chat?.type ?? 'private';
  const isPrivate = chatType === 'private';
  const threadId = message?.message_thread_id;
  const data = query.data ?? '';
  const userId = query.from?.id;

  let answered = false;
  const toast = (text, alert = false) => {
    if (answered) return Promise.resolve();
    answered = true;
    return api
      .answerCallbackQuery({
        callback_query_id: query.id,
        ...(text ? { text } : {}),
        ...(alert ? { show_alert: true } : {}),
      })
      .catch(() => {});
  };

  if (!userId) {
    await toast();
    return;
  }

  const show = async (screen) => {
    if (!chatId) return null;
    if (message?.message_id) return editScreen(message, screen);
    return sendScreen(chatId, screen, { threadId });
  };

  const showMain = async () => {
    const user = await getUser(userId);
    await show(mainMenuScreen(user));
  };

  try {
    await ensureUser(userId, query.from ?? {});

    // ── Subscription re-check ──────────────────────────────────────────────
    if (data === 'sub:check') {
      if (await isSubscribed(userId, { force: true })) {
        await toast('Подписка подтверждена');
        await showMain();
        return;
      }
      await toast('Пока не вижу подписку', true);
      if (isPrivate) await show(subCheckFailedScreen());
      return;
    }

    // Everything else is behind the hard subscription gate.
    if (!(await isSubscribed(userId))) {
      if (isPrivate) {
        await toast('Сначала подпишись на канал', true);
        await show(subGateScreen());
      } else {
        // Groups stay quiet — no gate spam.
        await toast();
      }
      return;
    }

    // ── Model actions are private-only ─────────────────────────────────────
    const isModelAction =
      data === 'models' ||
      data === 'models:del' ||
      data === 'models:add' ||
      data === 'models:manual' ||
      data === 'mA' ||
      data === 'mD' ||
      data === 'mX' ||
      data.startsWith('m:') ||
      data.startsWith('mp:') ||
      data.startsWith('md:') ||
      data.startsWith('mdp:') ||
      data.startsWith('gp:') ||
      data.startsWith('ga:');
    if (isModelAction && !isPrivate) {
      await toast('Модель меняется только в личке');
      await show(modelInPrivateScreen());
      return;
    }

    // ── Navigation ─────────────────────────────────────────────────────────
    switch (data) {
      case 'welcome':
      case 'menu:main':
      case 'home': {
        await toast();
        await showMain();
        return;
      }

      case 'menu:settings': {
        await toast();
        await show(settingsScreen());
        return;
      }

      case 'menu:profile': {
        await toast();
        const [user, agent, models, model] = await Promise.all([
          getUser(userId),
          getAgent(userId),
          listModels(userId),
          getModel(userId),
        ]);
        await show(
          profileScreen(user, {
            apiKey: agent?.apiKey ?? '',
            models,
            model,
            subscribed: true,
          }),
        );
        return;
      }

      case 'help':
      case 'menu:help': {
        await toast();
        await show(helpScreen(await listModels(userId)));
        return;
      }

      case 'new': {
        if (chatId) await clearHistory(chatId);
        await toast('Новый диалог начат');
        await show(newDialogScreen());
        return;
      }

      // ── Provider ─────────────────────────────────────────────────────────
      case 'provider':
      case 'onb:url': {
        await toast();
        if (!isPrivate) {
          await show(modelInPrivateScreen());
          return;
        }
        const agent = await getAgent(userId);
        const user = await getUser(userId);
        if (data === 'onb:url') {
          await setOnboard(userId, ONBOARD.PROVIDER_URL);
          await show(askCustomUrlScreen());
          return;
        }
        await show(providerScreen({ user, apiKey: agent?.apiKey ?? '' }));
        return;
      }

      case 'prov:edit': {
        if (!isPrivate) {
          await toast('Настройка — в личке');
          return;
        }
        await clearOnboard(userId);
        const state = await getUiState(userId);
        await toast();
        await show(providerPresetsScreen(state.pendingBaseUrl));
        return;
      }

      case 'prov:cancel':
      case 'onb:cancel': {
        await clearOnboard(userId);
        await patchUiState(userId, { pendingBaseUrl: null });
        await toast('Отменено');
        if (!isPrivate) return;
        const [user, agent] = await Promise.all([getUser(userId), getAgent(userId)]);
        await show(providerScreen({ user, apiKey: agent?.apiKey ?? '' }));
        return;
      }

      case 'prov:check': {
        if (!isPrivate) {
          await toast('Проверка — в личке');
          return;
        }
        const agent = await getAgent(userId);
        if (!agent) {
          await toast('Сначала подключи провайдера', true);
          await show(providerPresetsScreen(''));
          return;
        }
        const result = await checkConnection(agent.baseUrl, agent.apiKey);
        if (result.ok) {
          await patchUiState(userId, { gatewayModels: result.models, gatewayPage: 0 });
          await toast('Подключение работает');
          await show(
            providerCheckScreen({
              ok: true,
              baseUrl: result.baseUrl,
              count: result.models.length,
            }),
          );
        } else {
          await toast('Подключение не работает', true);
          await show(
            providerCheckScreen({
              ok: false,
              baseUrl: result.baseUrl ?? agent.baseUrl,
              reason: result.error,
            }),
          );
        }
        return;
      }

      // ── Provider presets ────────────────────────────────────────────────
      case 'pr:custom': {
        if (!isPrivate) {
          await toast('Настройка — в личке');
          return;
        }
        await patchUiState(userId, { pendingBaseUrl: null, gatewayModels: null });
        await setOnboard(userId, ONBOARD.PROVIDER_URL);
        await toast();
        await show(askCustomUrlScreen());
        return;
      }

      // ── Models ──────────────────────────────────────────────────────────
      case 'models': {
        await toast();
        const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
        await show(modelsScreen(models.map((m) => m.id), current, 0));
        return;
      }

      case 'models:del': {
        await toast();
        const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
        await show(deleteModelsScreen(models.map((m) => m.id), current, 0));
        return;
      }

      case 'models:add': {
        const agent = await getAgent(userId);
        if (!agent) {
          await toast('Сначала подключи провайдера', true);
          await show(providerPresetsScreen(''));
          return;
        }

        const state = await getUiState(userId);
        let gatewayModels = Array.isArray(state.gatewayModels) ? state.gatewayModels : null;

        if (!gatewayModels?.length) {
          try {
            const listed = await getModels(agent.baseUrl, agent.apiKey);
            if (listed.ok && listed.models.length) {
              gatewayModels = listed.models;
              await patchUiState(userId, { gatewayModels, gatewayPage: 0 });
            }
          } catch {
            // fall through to manual input
          }
        }

        if (!gatewayModels?.length) {
          await setOnboard(userId, ONBOARD.MODEL_ADD);
          await toast('Список шлюза недоступен — введи id вручную');
          await show(manualModelScreen());
          return;
        }

        await clearOnboard(userId);
        const models = await listModels(userId);
        await toast();
        await show(
          gatewayModelsScreen(
            gatewayModels,
            models.map((m) => m.id),
            0,
          ),
        );
        return;
      }

      case 'models:manual':
      case 'mA': {
        await setOnboard(userId, ONBOARD.MODEL_ADD);
        await toast();
        await show(manualModelScreen());
        return;
      }

      case 'mX': {
        await clearOnboard(userId);
        await toast();
        const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
        await show(modelsScreen(models.map((m) => m.id), current, 0));
        return;
      }

      case 'mD': {
        await toast();
        const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
        await show(deleteModelsScreen(models.map((m) => m.id), current, 0));
        return;
      }

      // ── AI answer button ─────────────────────────────────────────────────
      case 'retry': {
        if (!chatId) {
          await toast();
          return;
        }
        let queued = false;
        try {
          queued = await regenerate({ chatId, chatType, threadId, userId });
        } catch (error) {
          console.error('retry enqueue failed:', safeError(error));
          await toast('Не получилось повторить — попробуй ещё раз', true);
          return;
        }
        if (!queued) {
          await toast('Пока нечего повторять — сначала задай вопрос', true);
          return;
        }
        await toast('Повторяю ответ…');
        return;
      }

      case 'noop': {
        await toast();
        return;
      }
    }

    // ── Indexed model callbacks (callback_data ≤ 64 bytes) ────────────────
    if (data.startsWith('m:')) {
      const index = Number(data.slice(2));
      const models = await listModels(userId);
      const model = models[index];
      if (!model) {
        await toast('Модель уже удалена из списка', true);
        const current = await getModel(userId);
        await show(modelsScreen(models.map((m) => m.id), current, 0));
        return;
      }
      await setModel(userId, model.id);
      await toast(`Модель: ${model.id}`);
      await show(modelsScreen(models.map((m) => m.id), model.id, Math.floor(index / PAGE_SIZE)));
      return;
    }

    if (data.startsWith('mp:')) {
      const page = Math.max(0, Number(data.slice(3)) || 0);
      const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
      await toast();
      await show(modelsScreen(models.map((m) => m.id), current, page));
      return;
    }

    if (data.startsWith('md:')) {
      const index = Number(data.slice(3));
      const models = await listModels(userId);
      const target = models[index];
      if (!target) {
        await toast('Модель уже удалена из списка', true);
        const [fresh, current] = await Promise.all([listModels(userId), getModel(userId)]);
        await show(deleteModelsScreen(fresh.map((m) => m.id), current, 0));
        return;
      }
      const removed = await removeModel(userId, target.id);
      if (!removed.ok) {
        await toast(removed.error, true);
        return;
      }
      const [fresh, current] = await Promise.all([listModels(userId), getModel(userId)]);
      await toast(`Удалено: ${removed.id}`);
      await show(
        deleteModelsScreen(
          fresh.map((m) => m.id),
          current,
          Math.floor(index / PAGE_SIZE),
        ),
      );
      return;
    }

    if (data.startsWith('mdp:')) {
      const page = Math.max(0, Number(data.slice(4)) || 0);
      const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
      await toast();
      await show(deleteModelsScreen(models.map((m) => m.id), current, page));
      return;
    }

    if (data.startsWith('gp:')) {
      const page = Math.max(0, Number(data.slice(3)) || 0);
      const state = await getUiState(userId);
      const gatewayModels = Array.isArray(state.gatewayModels) ? state.gatewayModels : [];
      const models = await listModels(userId);
      await toast();
      if (!gatewayModels.length) {
        await setOnboard(userId, ONBOARD.MODEL_ADD);
        await show(manualModelScreen());
        return;
      }
      await show(gatewayModelsScreen(gatewayModels, models.map((m) => m.id), page));
      return;
    }

    if (data.startsWith('ga:')) {
      const index = Number(data.slice(3));
      const state = await getUiState(userId);
      const gatewayModels = Array.isArray(state.gatewayModels) ? state.gatewayModels : [];
      const target = gatewayModels[index];
      if (!target) {
        await toast('Список шлюза устарел — открой «Добавить модель» ещё раз', true);
        return;
      }

      const before = await listModels(userId);
      const present = before.some((m) => m.id === target);
      let message = '';

      if (present) {
        const removed = await removeModel(userId, target);
        if (!removed.ok) {
          await toast(removed.error, true);
          return;
        }
        message = `Убрано: ${target}`;
      } else {
        const added = await addModel(userId, target);
        if (!added.ok) {
          await toast(added.error, true);
          return;
        }
        message = `Добавлено: ${target}`;
      }

      const after = await listModels(userId);
      await toast(message);
      await show(
        gatewayModelsScreen(
          gatewayModels,
          after.map((m) => m.id),
          Math.floor(index / PAGE_SIZE),
        ),
      );
      return;
    }

    // ── Provider preset selection ─────────────────────────────────────────
    if (data.startsWith('pr:')) {
      if (!isPrivate) {
        await toast('Настройка — в личке');
        return;
      }
      const key = data.slice(3);
      const preset = PROVIDER_PRESETS.find((p) => p.key === key);
      if (!preset) {
        await toast('Неизвестный провайдер', true);
        return;
      }
      await patchUiState(userId, {
        pendingBaseUrl: preset.baseUrl,
        gatewayModels: null,
        gatewayPage: 0,
      });
      await setOnboard(userId, ONBOARD.PROVIDER_KEY);
      await toast(`Провайдер: ${preset.title}`);
      await show(askApiKeyScreen(preset.baseUrl));
      return;
    }

    await toast();
  } catch (error) {
    console.error('callback handler failed:', safeError(error));
    const raw = String(error?.message ?? '');
    try {
      if (/401|403|unauthori[sz]ed|invalid.*key|authentication/i.test(raw)) {
        await toast();
        await show(agentBrokenScreen('Шлюз не принял твой ключ (401).'));
      } else {
        await toast();
        await show(plainErrorScreen(friendlyError(error)));
      }
    } catch {
      // ignore
    }
  }
}
