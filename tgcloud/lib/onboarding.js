// Text-input steps: provider URL / API key and manual model id.
//
// Step names live in users.onboard:
//   provider-url  — waiting for a custom BASE_URL
//   provider-key  — waiting for the API key (URL is kept in the pending UI state)
//   model-add     — waiting for a model id typed by hand
// Any slash-command clears the step first, so /cancel and /help always work.

import { api } from 'sdk';
import { DEFAULT_MODEL } from './config.js';
import { normalizeBaseUrl, validateAgent } from './agent.js';
import {
  ONBOARD,
  addModel,
  clearOnboard,
  getModel,
  getUser,
  getUiState,
  listModels,
  patchUiState,
  saveAgentCredentials,
  setOnboard,
  setUiState,
} from './users.js';
import {
  askApiKeyScreen,
  askCustomUrlScreen,
  modelsScreen,
  providerErrorScreen,
  providerKeyErrorScreen,
} from './screens.js';

/** Delete the user's message so a pasted secret does not stay in the chat. */
async function deleteUserMessage(message) {
  try {
    await api.deleteMessage({ chat_id: message.chat.id, message_id: message.message_id });
  } catch {
    // No permission or already gone — nothing to do; the key is never echoed.
  }
}

async function currentModelsView(userId, notice = '', page = 0) {
  const [models, current] = await Promise.all([listModels(userId), getModel(userId)]);
  return modelsScreen(models.map((m) => m.id), current, page, notice);
}

/**
 * Consume the message if it answers an onboarding step.
 * @param {object} message Telegram Message
 * @param {(screen: object) => Promise<unknown>} send
 * @returns {Promise<boolean>} true when the message was handled
 */
export async function handleOnboarding(message, send) {
  const userId = message.from?.id;
  if (!userId) return false;

  const user = await getUser(userId);
  const step = user?.onboard;
  if (!step) return false;

  const text = String(message.text ?? message.caption ?? '').trim();

  // Commands fall through so /cancel and /help are never swallowed.
  if (!text || text.startsWith('/')) {
    await clearOnboard(userId);
    return false;
  }

  if (step === ONBOARD.PROVIDER_URL) {
    const baseUrl = normalizeBaseUrl(text);
    if (!baseUrl) {
      await send(
        providerErrorScreen('Это не похоже на URL. Пример: https://api.openai.com/v1', {
          retryData: 'pr:custom',
        }),
      );
      return true;
    }

    await patchUiState(userId, { pendingBaseUrl: baseUrl, gatewayModels: null, gatewayPage: 0 });
    await setOnboard(userId, ONBOARD.PROVIDER_KEY);
    await send(askApiKeyScreen(baseUrl));
    return true;
  }

  if (step === ONBOARD.PROVIDER_KEY) {
    await deleteUserMessage(message);

    const state = await getUiState(userId);
    const baseUrl = normalizeBaseUrl(state.pendingBaseUrl ?? user?.baseUrl ?? '');
    if (!baseUrl) {
      await setOnboard(userId, ONBOARD.PROVIDER_URL);
      await send(askCustomUrlScreen());
      return true;
    }

    const result = await validateAgent(baseUrl, text, DEFAULT_MODEL);
    if (!result.ok) {
      await send(providerKeyErrorScreen(result.error, baseUrl));
      return true;
    }

    await saveAgentCredentials(userId, { baseUrl: result.baseUrl, apiKey: text });
    await patchUiState(userId, {
      pendingBaseUrl: null,
      gatewayModels: result.models,
      gatewayPage: 0,
    });

    const models = await listModels(userId);
    await send(
      gatewayModelsScreen(
        result.models,
        models.map((m) => m.id),
        0,
        { connectedBaseUrl: result.baseUrl },
      ),
    );
    return true;
  }

  if (step === ONBOARD.MODEL_ADD) {
    await clearOnboard(userId);
    const added = await addModel(userId, text);

    if (!added.ok) {
      await send(await currentModelsView(userId, `⚠️ ${added.error}`));
      return true;
    }

    // Adding a model does not switch to it — the user picks it in the list.
    await send(await currentModelsView(userId, `✅ Модель ${added.id} добавлена.`));
    return true;
  }

  // Unknown step (e.g. left over from an older build) — drop it and continue.
  await clearOnboard(userId);
  await setUiState(userId, {});
  return false;
}
