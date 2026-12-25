// Maps low-level failures to short messages a user can understand.

/** One-line error text safe for logs and user-facing fallbacks (secrets masked). */
export function safeError(error, max = 300) {
  const raw = String(error?.description ?? error?.message ?? error ?? '');
  return raw
    .replace(/sk-[A-Za-z0-9_-]+/gi, 'sk-***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function friendlyError(error) {
  const raw = String(error?.message ?? error ?? '');

  if (/401|403|unauthorized|invalid.*key|api key/i.test(raw)) {
    return '🔑 AI-сервис не принял ключ доступа. Проверь ключ и адрес шлюза в Настройках → Провайдер.';
  }
  if (/429|too many|rate limit|quota/i.test(raw)) {
    return '⏳ Слишком много запросов к AI-сервису. Подожди немного и попробуй снова.';
  }
  if (/^AI 5\d\d:|temporarily unavailable|service unavailable|bad gateway|gateway timeout|maintenance/i.test(raw)) {
    return '🔧 AI-сервис сейчас временно недоступен. Попробуй ещё раз чуть позже.';
  }
  if (/timeout|timed out|network|fetch failed|ECONN|ENOTFOUND/i.test(raw)) {
    return '🌐 Не удалось связаться с AI-сервисом. Попробуй ещё раз через минуту.';
  }
  if (/stream|empty body/i.test(raw)) {
    return '📡 AI-сервис прервал ответ. Попробуй повторить запрос.';
  }

  const safe = raw
    .replace(/sk-[A-Za-z0-9_-]+/gi, 'sk-***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***')
    .replace(/`/g, 'ˋ')
    .slice(0, 240);
  return `😔 Не получилось получить ответ.\n\n\`${safe || 'unknown error'}\``;
}
