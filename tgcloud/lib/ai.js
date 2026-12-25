// Thin client for OpenAI-compatible endpoints.
// Uses the platform `fetch` (no npm packages are available at runtime).
//
// Every entry point takes the caller's agent ({ baseUrl, apiKey }) — there is
// no global key any more, since each user brings their own gateway.

import { fetch } from 'sdk';
import { AI_MAX_TOKENS } from './config.js';

function requestHeaders(apiKey, { stream = false } = {}) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: stream ? 'text/event-stream' : 'application/json',
  };
}

async function post(agent, body, { stream = false } = {}) {
  const res = await fetch(`${agent.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: requestHeaders(agent.apiKey, { stream }),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data?.error?.message ?? JSON.stringify(data);
    } catch {
      try {
        detail = await res.text();
      } catch {
        detail = '';
      }
    }
    throw new Error(`AI ${res.status}: ${detail || res.statusText || 'request failed'}`.slice(0, 400));
  }

  return res;
}

/**
 * Buffered completion with metadata: the assistant text plus which model the
 * gateway actually used, the token usage and how long the request took.
 */
export async function completeDetailed(messages, model, agent, maxTokens = AI_MAX_TOKENS) {
  const started = Date.now();

  const res = await post(agent, {
    model,
    messages,
    temperature: 0.7,
    max_tokens: maxTokens,
    // Buffered answers are shown after a "typing…" pause, so prefer speed here.
    reasoning_effort: 'low',
    stream: false,
  });

  const data = await res.json();
  const elapsedMs = Date.now() - started;

  const choice = data?.choices?.[0];
  const content = choice?.message?.content ?? '';

  if (!content && choice?.finish_reason === 'length') {
    return {
      text: '_Ответ получился слишком длинным. Попробуй переформулировать вопрос короче._',
      model: data?.model ?? model,
      usage: data?.usage ?? null,
      elapsedMs,
    };
  }

  return {
    text: String(content).trim(),
    model: data?.model ?? model,
    usage: data?.usage ?? null,
    elapsedMs,
  };
}

/** Buffered completion. Returns the assistant text. */
export async function complete(messages, model, agent, maxTokens = AI_MAX_TOKENS) {
  const { text } = await completeDetailed(messages, model, agent, maxTokens);
  return text;
}

function streamCallbacks(handlers) {
  if (typeof handlers === 'function') return { onText: handlers, onEvent: null };
  if (handlers && typeof handlers === 'object') return handlers;
  return {};
}

function nonEmpty(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') return Object.keys(value).length > 0;
  return Boolean(value);
}

/**
 * Streaming completion (SSE). Reports content (`delta.content`), reasoning
 * (`delta.reasoning_content` / `delta.reasoning`), tool/search events and the
 * final `usage` chunk. `handlers` is either `onText(fullTextSoFar)` or an
 * object `{ onText, onEvent }`; `onEvent` receives `{ phase, text, reasoning,
 * usage, model }` where phase is `thinking | reasoning | searching | writing`.
 * Returns `{ text, reasoning, usage, model, elapsedMs }`. Throws on transport/
 * API errors so the caller can fall back to `completeDetailed()`.
 */
export async function completeStream(messages, model, agent, handlers, maxTokens = AI_MAX_TOKENS) {
  const { onText, onEvent } = streamCallbacks(handlers);
  const started = Date.now();
  const body = {
    model,
    messages,
    temperature: 0.7,
    max_tokens: maxTokens,
    stream: true,
  };

  let res;
  try {
    // Ask OpenAI-compatible gateways to include token usage in the final SSE
    // chunk. Older gateways may reject the option with 400 — retry without it.
    res = await post(
      agent,
      { ...body, stream_options: { include_usage: true } },
      { stream: true },
    );
  } catch (error) {
    if (!/^AI 400:/.test(String(error?.message ?? ''))) throw error;
    res = await post(agent, body, { stream: true });
  }

  if (!res.body) throw new Error('AI stream: empty body');

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let text = '';
  let reasoning = '';
  let usage = null;
  let responseModel = model;
  let phase = 'thinking';

  const emit = (nextPhase = phase) => {
    phase = nextPhase;
    onEvent?.({ phase, text, reasoning, usage, model: responseModel });
  };

  const handleLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;

    try {
      const json = JSON.parse(payload);
      if (json?.model) responseModel = json.model;
      if (json?.usage && typeof json.usage === 'object') usage = json.usage;

      const choice = json?.choices?.[0];
      const delta = choice?.delta ?? {};
      const reasoningDelta = delta.reasoning_content ?? delta.reasoning;
      const contentDelta = delta.content;
      const toolDelta =
        nonEmpty(delta.tool_calls) ||
        nonEmpty(delta.function_call) ||
        nonEmpty(choice?.message?.tool_calls) ||
        nonEmpty(json?.search_results) ||
        nonEmpty(delta.annotations);

      let nextPhase = phase;
      let changed = false;

      if (toolDelta && nextPhase !== 'searching' && !contentDelta) {
        nextPhase = 'searching';
        changed = true;
      }
      if (reasoningDelta) {
        reasoning += String(reasoningDelta);
        if (nextPhase !== 'reasoning' && nextPhase !== 'writing') {
          nextPhase = 'reasoning';
          changed = true;
        }
      }
      if (contentDelta) {
        text += String(contentDelta);
        if (nextPhase !== 'writing') {
          nextPhase = 'writing';
          changed = true;
        }
        onText?.(text);
      }

      if (changed || reasoningDelta || contentDelta || (json?.usage && typeof json.usage === 'object')) {
        emit(nextPhase);
      }
    } catch {
      // Ignore keep-alive / malformed chunks.
    }
  };

  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });

    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      handleLine(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) handleLine(buffer);

  return {
    text: text.trim(),
    reasoning: reasoning.trim(),
    usage,
    model: responseModel,
    elapsedMs: Date.now() - started,
  };
}