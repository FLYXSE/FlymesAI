// Stage 1 screens: subscription gate, main menu, settings, provider, models,
// profile, help and model pickers. Ordinary HTML messages with video banners
// and inline keyboards (see lib/ui.js); rich messages stay for AI answers.

import { BOT_USERNAME, CHANNEL_URL, MODEL_IDS } from './config.js';
import { html } from './emoji.js';
import { PROVIDER_PRESETS, providerLabel } from './provider.js';
import { btn, esc, kb, urlBtn } from './ui.js';

export const PAGE_SIZE = 8;

const backTo = (data) => btn('Назад', data, { icon: 'arrowLeft' });
const homeBtn = () => btn('Главное меню', 'menu:main', { icon: 'settings' });

function digits(value) {
  return String(Math.max(0, Math.round(Number(value) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function dateRu(value) {
  const date = value instanceof Date ? value : new Date(Number(value) * 1000 || value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function maskKey(encrypted, decrypted) {
  const key = String(decrypted ?? '');
  if (!key) return '—';
  if (key.length <= 8) return `${key.slice(0, 2)}…${key.slice(-2)}`;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

// ── Subscription gate ────────────────────────────────────────────────────────

export function subGateScreen() {
  return {
    banner: 'sub',
    text: [
      `${html('lock')} <b>Нужна подписка</b>`,
      '',
      'Чтобы пользоваться ботом, подпишись на канал <b>README.md</b>.',
      '',
      `1. Открой канал: ${html('channel')} <a href="${CHANNEL_URL}">@FLYXSE_README</a>`,
      '2. Нажми «Подписаться».',
      '3. Вернись сюда и нажми «Я подписался» — проверю ещё раз.',
    ].join('\n'),
    keyboard: kb([
      [urlBtn('Открыть канал', CHANNEL_URL, { icon: 'channel', style: 'primary' })],
      [btn('Я подписался', 'sub:check', { icon: 'check', style: 'success' })],
    ]),
  };
}

export function subCheckFailedScreen() {
  return {
    ...subGateScreen(),
    text: `${html('warning')} <b>Пока не вижу подписку</b>\n\nПодпишись на канал <b>README.md</b> и нажми кнопку ещё раз.`,
  };
}

// ── Main menu ────────────────────────────────────────────────────────────────

export function mainMenuScreen(user) {
  const name = user?.firstName ? esc(user.firstName) : 'друг';
  return {
    banner: 'main',
    text: [
      `${html('sparkles')} <b>[AI] FLYMES</b>`,
      '',
      `Привет, <b>${name}</b>! Я AI-ассистент на базе <b>твоего AI-ключа</b>.`,
      'Пиши вопрос — отвечу с таблицами, списками, кодом и формулами.',
      '',
      `Меня можно позвать в любой чат: упомяни <code>@${BOT_USERNAME}</code>.`,
    ].join('\n'),
    keyboard: kb([
      [btn('Настройки', 'menu:settings', { icon: 'settings', style: 'primary' })],
      [btn('Мой профиль', 'menu:profile', { icon: 'profile' }), btn('Помощь', 'menu:help', { icon: 'question' })],
      [btn('Новый диалог', 'new', { icon: 'sparkles' })],
    ]),
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

export function settingsScreen() {
  return {
    banner: 'settings',
    text: [
      `${html('settings')} <b>Настройки</b>`,
      '',
      'Здесь подключается твой провайдер и выбираются модели.',
      'Ключ хранится в зашифрованном виде только для тебя.',
    ].join('\n'),
    keyboard: kb([
      [btn('Провайдер', 'provider', { icon: 'key', style: 'primary' })],
      [btn('Модели', 'models', { icon: 'puzzle' })],
      [backTo('menu:main')],
    ]),
  };
}

// ── Provider ─────────────────────────────────────────────────────────────────

export function providerScreen({ user, apiKey }) {
  const linked = Boolean(user?.baseUrl && apiKey);
  const lines = [
    `${html('key')} <b>Провайдер</b>`,
    '',
    linked
      ? `${html('check')} <b>Подключён:</b> <code>${esc(user.baseUrl)}</code>`
      : `${html('warning')} <b>Провайдер не подключён</b>`,
  ];

  if (linked) {
    lines.push(`Провайдер: <b>${esc(providerLabel(user.model, user.baseUrl))}</b>`);
    lines.push(`Ключ: <code>${esc(maskKey(user.apiKey, apiKey))}</code>`);
  } else {
    lines.push('Выбери готовый шлюз или введи свой адрес, затем пришли API-ключ.');
  }

  const rows = [];
  if (linked) {
    rows.push([btn('Проверить подключение', 'prov:check', { icon: 'refresh', style: 'primary' })]);
    rows.push([btn('Изменить подключение', 'prov:edit', { icon: 'settings' })]);
  } else {
    rows.push([btn('Подключить', 'prov:edit', { icon: 'key', style: 'primary' })]);
  }
  rows.push([backTo('menu:settings')]);

  return { banner: 'provider', text: lines.join('\n'), keyboard: kb(rows) };
}

export function providerPresetsScreen(pendingBaseUrl) {
  const rows = [];
  for (let i = 0; i < PROVIDER_PRESETS.length; i += 2) {
    const pair = PROVIDER_PRESETS.slice(i, i + 2).map((preset) =>
      btn(preset.title, `pr:${preset.key}`, { icon: 'key' }),
    );
    rows.push(pair);
  }
  rows.push([btn('Другой (свой URL)', 'pr:custom', { icon: 'add' })]);
  rows.push([backTo('provider')]);

  const current = pendingBaseUrl ? `\n\nВыбран адрес: <code>${esc(pendingBaseUrl)}</code>` : '';
  return {
    banner: 'provider',
    text: [
      `${html('key')} <b>Выбери провайдера</b>`,
      '',
      'Нажми на готовый шлюз — останется прислать только API-ключ.',
      'Или выбери «Другой» и пришли свой BASE_URL (обычно оканчивается на <code>/v1</code>).',
    ].join('\n') + current,
    keyboard: kb(rows),
  };
}

export function askApiKeyScreen(baseUrl) {
  return {
    banner: 'provider',
    text: [
      `${html('key')} <b>Шаг 2 из 2 — API-ключ</b>`,
      '',
      `Шлюз: <code>${esc(baseUrl)}</code>`,
      'Пришли <b>API-ключ</b> одним сообщением.',
      '',
      `${html('shield')} Ключ шифруется и сохраняется только для тебя.`,
      `${html('trash')} Твоё сообщение с ключом я сразу удалю из чата.`,
    ].join('\n'),
    keyboard: kb([[btn('Отмена', 'prov:cancel', { icon: 'cross' })]]),
  };
}

export function askCustomUrlScreen() {
  return {
    banner: 'provider',
    text: [
      `${html('key')} <b>Свой BASE_URL</b>`,
      '',
      'Пришли адрес своего шлюза одним сообщением. Обычно он оканчивается на <code>/v1</code>:',
      '',
      '<code>https://api.openai.com/v1</code>',
      '<code>http://localhost:11434/v1</code>',
    ].join('\n'),
    keyboard: kb([[btn('Отмена', 'prov:cancel', { icon: 'cross' })]]),
  };
}

export function providerReadyScreen(baseUrl, modelCount) {
  return {
    banner: 'provider',
    text: [
      `${html('party')} <b>Агент подключён</b>`,
      '',
      `${html('check')} Шлюз <code>${esc(baseUrl)}</code> ответил.`,
      `${html('puzzle')} Моделей доступно: <b>${modelCount}</b>`,
      '',
      'Теперь добавь нужные модели в свой список — или сразу задай вопрос.',
    ].join('\n'),
    keyboard: kb([
      [btn('Выбрать модели', 'models:add', { icon: 'puzzle', style: 'primary' })],
      [homeBtn()],
    ]),
  };
}

export function providerErrorScreen(error, { retryData = 'prov:edit' } = {}) {
  return {
    banner: 'error',
    text: [
      `${html('warning')} <b>Не получилось</b>`,
      '',
      esc(error),
      '',
      'Пришли значение ещё раз — или нажми «Отмена».',
    ].join('\n'),
    keyboard: kb([
      [btn('Попробовать снова', retryData, { icon: 'refresh', style: 'primary' })],
      [btn('Отмена', 'prov:cancel', { icon: 'cross' })],
    ]),
  };
}

export function providerKeyErrorScreen(error, baseUrl) {
  return {
    banner: 'error',
    text: [
      `${html('warning')} <b>Не удалось подключиться</b>`,
      '',
      `Шлюз: <code>${esc(baseUrl)}</code>`,
      esc(error),
      '',
      'Пришли API-ключ ещё раз одним сообщением — или смени адрес шлюза.',
    ].join('\n'),
    keyboard: kb([
      [btn('Сменить адрес', 'prov:edit', { icon: 'settings', style: 'primary' })],
      [btn('Отмена', 'prov:cancel', { icon: 'cross' })],
    ]),
  };
}

export function providerCheckScreen({ ok, baseUrl, count, reason }) {
  if (ok) {
    return {
      banner: 'provider',
      text: [
        `${html('check')} <b>Подключение работает</b>`,
        '',
        `Шлюз: <code>${esc(baseUrl)}</code>`,
        `Моделей доступно: <b>${count}</b>`,
      ].join('\n'),
      keyboard: kb([
        [btn('Проверить ещё раз', 'prov:check', { icon: 'refresh' })],
        [btn('К моделям', 'models', { icon: 'puzzle', style: 'primary' })],
        [backTo('provider')],
      ]),
    };
  }
  return {
    banner: 'error',
    text: [
      `${html('cross')} <b>Подключение не работает</b>`,
      '',
      `Шлюз: <code>${esc(baseUrl ?? '—')}</code>`,
      `Причина: ${esc(reason ?? 'неизвестная ошибка')}`,
    ].join('\n'),
    keyboard: kb([
      [btn('Проверить ещё раз', 'prov:check', { icon: 'refresh', style: 'primary' })],
      [btn('Изменить подключение', 'prov:edit', { icon: 'settings' })],
      [backTo('provider')],
    ]),
  };
}

// ── Models ───────────────────────────────────────────────────────────────────

export function modelsScreen(ids, current, page = 0, notice = '') {
  const total = ids.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const start = safePage * PAGE_SIZE;
  const slice = ids.slice(start, start + PAGE_SIZE);

  const rows = [];
  for (let i = 0; i < slice.length; i += 2) {
    rows.push(
      slice.slice(i, i + 2).map((id, offset) => {
        const index = start + i + offset;
        const active = id === current;
        return btn(`${active ? '✓ ' : ''}${id}`, `m:${index}`, {
          ...(active ? { icon: 'check', style: 'primary' } : {}),
        });
      }),
    );
  }

  if (pages > 1) {
    const nav = [];
    if (safePage > 0) nav.push(btn('Назад', `mp:${safePage - 1}`, { icon: 'arrowLeft' }));
    nav.push(btn(`${safePage + 1} / ${pages}`, 'noop'));
    if (safePage < pages - 1) nav.push(btn('Вперёд', `mp:${safePage + 1}`, { icon: 'arrowRight' }));
    rows.push(nav);
  }

  const head = total
    ? `Сейчас выбрана: <code>${esc(current || '—')}</code>\nВ списке: <b>${total}</b> из ${pages} стр.`
    : 'Список пуст. Добавь модель из списка шлюза или введи id вручную.';

  rows.push([btn('Добавить модель', 'models:add', { icon: 'add', style: 'success' }), btn('Удалить модель', 'models:del', { icon: 'trash' })]);
  rows.push([backTo('menu:settings')]);

  return {
    banner: 'models',
    text: [
      `${html('settings')} <b>Модели AI</b>`,
      '',
      notice ? `${esc(notice)}\n` : '',
      head,
      '',
      '<i>Нажми на модель, чтобы сделать её активной. Модель запоминается отдельно для каждого пользователя.</i>',
    ]
      .filter((line, index, arr) => !(line === '' && arr[index - 1] === ''))
      .join('\n'),
    keyboard: kb(rows),
  };
}

export function deleteModelsScreen(ids, current, page = 0) {
  const total = ids.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const start = safePage * PAGE_SIZE;
  const slice = ids.slice(start, start + PAGE_SIZE);

  const rows = slice.map((id, offset) => {
    const index = start + offset;
    return [btn(`${id}${id === current ? ' (активна)' : ''}`, `md:${index}`, { icon: 'trash' })];
  });

  if (pages > 1) {
    const nav = [];
    if (safePage > 0) nav.push(btn('Назад', `mdp:${safePage - 1}`, { icon: 'arrowLeft' }));
    nav.push(btn(`${safePage + 1} / ${pages}`, 'noop'));
    if (safePage < pages - 1) nav.push(btn('Вперёд', `mdp:${safePage + 1}`, { icon: 'arrowRight' }));
    rows.push(nav);
  }

  if (total <= 1) {
    rows.push([btn('Нельзя удалить последнюю', 'noop', { icon: 'warning' })]);
  }
  rows.push([backTo('models')]);

  return {
    banner: 'models',
    text: [
      `${html('trash')} <b>Удалить модель</b>`,
      '',
      total <= 1
        ? 'В списке одна модель — её удалить нельзя. Сначала добавь другую.'
        : `Нажми на модель, чтобы убрать её из списка. Текущая: <code>${esc(current || '—')}</code>.`,
    ].join('\n'),
    keyboard: kb(rows),
  };
}

/** Pick a model from the gateway's /models list (one tap adds it). */
export function gatewayModelsScreen(gatewayModels, userModels, page = 0, { connectedBaseUrl = '' } = {}) {
  const total = gatewayModels.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const start = safePage * PAGE_SIZE;
  const slice = gatewayModels.slice(start, start + PAGE_SIZE);
  const have = new Set(userModels);

  const rows = [];
  for (let i = 0; i < slice.length; i += 2) {
    rows.push(
      slice.slice(i, i + 2).map((id, offset) => {
        const index = start + i + offset;
        const added = have.has(id);
        return btn(`${added ? '✓ ' : ''}${id}`, `ga:${index}`, {
          ...(added ? { icon: 'check' } : { icon: 'add' }),
        });
      }),
    );
  }

  if (pages > 1) {
    const nav = [];
    if (safePage > 0) nav.push(btn('Назад', `gp:${safePage - 1}`, { icon: 'arrowLeft' }));
    nav.push(btn(`${safePage + 1} / ${pages}`, 'noop'));
    if (safePage < pages - 1) nav.push(btn('Вперёд', `gp:${safePage + 1}`, { icon: 'arrowRight' }));
    rows.push(nav);
  }

  rows.push([btn('Ввести вручную', 'models:manual', { icon: 'keyboard' }), btn('Готово', 'models', { icon: 'check', style: 'success' })]);
  rows.push([backTo('models')]);

  return {
    banner: 'model_add',
    text: [
      connectedBaseUrl ? `${html('party')} <b>Агент подключён</b>` : `${html('add')} <b>Добавить модель</b>`,
      '',
      connectedBaseUrl ? `${html('check')} Шлюз <code>${esc(connectedBaseUrl)}</code> ответил.` : '',
      `Моделей у шлюза: <b>${total}</b>. Нажми, чтобы добавить или убрать.`,
      'Добавление не переключает активную модель — выбери её потом в списке.',
    ]
      .filter((line, index, arr) => !(line === '' && arr[index - 1] === ''))
      .join('\n'),
    keyboard: kb(rows),
  };
}

export function manualModelScreen() {
  return {
    banner: 'model_add',
    text: [
      `${html('add')} <b>Добавить модель вручную</b>`,
      '',
      'Отправь <b>id модели</b> одним сообщением — например, <code>deepseek-v4.1-flash</code>.',
      '',
      '<i>Разрешены латиница, цифры и символы . _ : / - (до 60 знаков).</i>',
    ].join('\n'),
    keyboard: kb([
      [btn('К списку шлюза', 'models:add', { icon: 'puzzle' })],
      [backTo('models')],
    ]),
  };
}

// ── Profile ──────────────────────────────────────────────────────────────────

export function profileScreen(user, { apiKey, models, model, subscribed }) {
  const linked = Boolean(user?.baseUrl && apiKey);
  const name = user?.firstName ? esc(user.firstName) : '—';
  const username = user?.username ? `@${esc(user.username)}` : '—';

  return {
    banner: 'profile',
    text: [
      `${html('profile')} <b>Мой профиль</b>`,
      '',
      `${html('user')} Имя: <b>${name}</b>`,
      `Логин: ${username}`,
      `ID: <code>${esc(user?.id ?? '—')}</code>`,
      `Подписка: ${subscribed ? `${html('check')} активна` : `${html('cross')} нет`}`,
      `Регистрация: ${dateRu(user?.createdAt)}`,
      '',
      `${html('key')} Провайдер: ${linked ? `<code>${esc(user.baseUrl)}</code>` : 'не подключён'}`,
      linked ? `Семейство: <b>${esc(providerLabel(model, user.baseUrl))}</b>` : '',
      `Активная модель: <code>${esc(model || '—')}</code>`,
      `Моделей в списке: <b>${models.length}</b>`,
      '',
      `${html('chart')} Запросов: <b>${digits(user?.requests)}</b>`,
      `Токенов: <b>${digits(user?.promptTokens)}</b> prompt · <b>${digits(user?.completionTokens)}</b> completion`,
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: kb([
      [btn('Настройки', 'menu:settings', { icon: 'settings' }), btn('Помощь', 'menu:help', { icon: 'question' })],
      [homeBtn()],
    ]),
  };
}

// ── Help ─────────────────────────────────────────────────────────────────────

export function helpScreen(models = []) {
  const list = models.length ? models : MODEL_IDS.map((id) => ({ id, label: id }));
  const modelList = list.map((m) => `• <code>${esc(m.id)}</code>`).join('\n');

  return {
    banner: 'help',
    text: [
      `${html('robot')} <b>Что я умею</b>`,
      '',
      '• Отвечаю на любые вопросы и держу контекст диалога.',
      '• Работаю на <b>твоём</b> шлюзе: BASE_URL и ключ ты задаёшь сам.',
      '• Оформляю ответы как <b>rich messages</b>: заголовки, списки, таблицы, код, формулы LaTeX.',
      `• Работаю в личке, в группах и в <b>guest mode</b> — по упоминанию <code>@${BOT_USERNAME}</code>.`,
      '',
      `${html('keyboard')} <b>Команды</b>`,
      '<code>/start</code>, <code>/menu</code> — главное меню',
      '<code>/new</code> — новый диалог',
      '<code>/retry</code> — ответить заново',
      '<code>/model</code> — модели',
      '<code>/agent</code> — провайдер',
      '<code>/help</code> — эта справка',
      '',
      `${html('puzzle')} <b>Твои модели</b>`,
      modelList || '<i>список пуст</i>',
    ].join('\n'),
    keyboard: kb([
      [btn('Настройки', 'menu:settings', { icon: 'settings', style: 'primary' }), homeBtn()],
    ]),
  };
}

// ── Group / chat helpers ─────────────────────────────────────────────────────

export function setupInPrivateScreen() {
  return {
    banner: 'provider',
    text: [
      `${html('magic')} <b>Сначала настрой агента</b>`,
      '',
      'Каждый работает на своём AI-ключе, поэтому настройка живёт в личном чате.',
    ].join('\n'),
    keyboard: kb([
      [urlBtn('Открыть личку', `https://t.me/${BOT_USERNAME}?start=setup`, { icon: 'speech', style: 'primary' })],
    ]),
  };
}

export function modelInPrivateScreen() {
  return {
    banner: 'models',
    text: [
      `${html('settings')} <b>Модель меняется в личке</b>`,
      '',
      'Список моделей и переключение доступны только в личном чате со мной.',
    ].join('\n'),
    keyboard: kb([
      [urlBtn('Открыть личку', `https://t.me/${BOT_USERNAME}?start=model`, { icon: 'speech', style: 'primary' })],
    ]),
  };
}

export function newDialogScreen() {
  return {
    banner: 'main',
    text: `${html('sparkles')} <b>Новый диалог начат.</b>\n\nКонтекст очищен — спрашивай что угодно.`,
    keyboard: kb([[homeBtn()]]),
  };
}

export function agentBrokenScreen(reason) {
  return {
    banner: 'error',
    text: [
      `${html('ban')} <b>Агент не отвечает</b>`,
      '',
      esc(reason),
      '',
      'Ключ или адрес могли измениться. Пройди настройку заново.',
    ].join('\n'),
    keyboard: kb([
      [btn('Настроить заново', 'prov:edit', { icon: 'settings', style: 'primary' })],
      [homeBtn()],
    ]),
  };
}

export function plainErrorScreen(error) {
  return {
    banner: 'error',
    text: [
      `${html('warning')} <b>Ошибка</b>`,
      '',
      esc(error),
    ].join('\n'),
    keyboard: kb([[homeBtn()]]),
  };
}

export function unknownCommandScreen(name) {
  return {
    banner: 'error',
    text: `${html('question')} Неизвестная команда <code>/${esc(name)}</code>. Список команд — /help.`,
    keyboard: kb([[homeBtn()]]),
  };
}
