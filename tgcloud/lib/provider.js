// Which company actually serves a model id.
//
// The gateway (OpenAI-compatible) does not report a provider, so we guess it
// from the model id prefix and fall back to the gateway itself (Elisart).
const PREFIXES = [
  [/^grok/i, 'xAI'],
  [/^qwen/i, 'Alibaba'],
  [/^deepseek/i, 'DeepSeek'],
  [/^(glm|chatglm)/i, 'Zhipu AI'],
  [/^(kimi|moonshot)/i, 'Moonshot AI'],
  [/^(gpt|chatgpt|o[1-4](-|$))/i, 'OpenAI'],
  [/^claude/i, 'Anthropic'],
  [/^(gemini|gemma)/i, 'Google'],
  [/^llama/i, 'Meta'],
  [/^(mistral|mixtral|codestral)/i, 'Mistral AI'],
  [/^command/i, 'Cohere'],
  [/^sonar/i, 'Perplexity'],
  [/^phi/i, 'Microsoft'],
  [/^(ernie|wenxin)/i, 'Baidu'],
  [/^yi(-|$)/i, '01.AI'],
];

export function providerFor(modelId) {
  const id = String(modelId ?? '').trim();
  if (!id) return '';

  const match = PREFIXES.find(([re]) => re.test(id));
  return match ? match[1] : 'OpenAI-compatible';
}

/** Hostname of a gateway URL (used when the model prefix says nothing). */
export function providerHost(baseUrl) {
  try {
    return new URL(String(baseUrl ?? '')).host;
  } catch {
    return String(baseUrl ?? '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
}

/** Human-readable provider: known model family or the gateway hostname. */
export function providerLabel(modelId, baseUrl) {
  const id = String(modelId ?? '').trim();
  const match = id ? PREFIXES.find(([re]) => re.test(id)) : null;
  if (match) return match[1];
  const host = providerHost(baseUrl);
  return host || 'OpenAI-compatible';
}


// Well-known OpenAI-compatible gateways shown as buttons in the provider menu.
export const PROVIDER_PRESETS = [
  { key: 'openai', title: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { key: 'openrouter', title: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { key: 'deepseek', title: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { key: 'groq', title: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
  { key: 'together', title: 'Together', baseUrl: 'https://api.together.xyz/v1' },
  { key: 'cerebras', title: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1' },
];
