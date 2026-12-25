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
      // Read the body once: non-JSON error pages (e.g. 503 maintenance HTML)
      // must not be consumed by a failed res.json() before res.text().
      const raw = await res.text();
      try {
        const data = JSON.parse(raw);
        detail = data?.error?.message ?? data?.message ?? raw;
      } catch {
        detail = raw;
      }
      detail = String(detail ?? '').replace(/\s+/g, ' ').trim();
    } catch {
      detail = '';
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
    // Same speed preference as completeDetailed(): reasoning models otherwise
    // spend a long time streaming `reasoning_content` before answering.
    reasoning_effort: 'low',
    stream: true,
  };

  // Try richest request first, then drop options older gateways reject with 400.
  const variants = [
    { ...body, stream_options: { include_usage: true } },
    body,
    (() => {
      const { reasoning_effort: _ignored, ...rest } = body;
      return rest;
    })(),
  ];

  let res;
  let lastError;
  for (const payload of variants) {
    try {
      res = await post(agent, payload, { stream: true });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (!/^AI 400:/.test(String(error?.message ?? ''))) throw error;
    }
  }
  if (lastError) throw lastError;

  if (!res.body) throw new Error('AI stream: empty body');

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let text = '';
  let reasoning = '';
  let usage = null;
  let responseModel = model;
  let phase = 'thinking';
  let done = false;

  const emit = (nextPhase = phase) => {
    phase = nextPhase;
    onEvent?.({ phase, text, reasoning, usage, model: responseModel });
  };

  const handleLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;
    const payload = line.slice(5).trim();
    if (!payload) return false;
    if (payload === '[DONE]') return true;

    let json;
    try {
      json = JSON.parse(payload);
    } catch {
      // Ignore keep-alive / malformed chunks.
      return false;
    }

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

    if (
      changed ||
      reasoningDelta ||
      contentDelta ||
      (json?.usage && typeof json.usage === 'object')
    ) {
      emit(nextPhase);
    }
    return false;
  };

  // Stop as soon as the gateway sends `[DONE]`: some gateways/proxies keep the
  // SSE connection open afterwards, and waiting for EOF would hang the task.
  outer: for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });

    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (handleLine(line)) {
        done = true;
        break outer;
      }
    }

    // Some gateways omit the trailing newline on the final `[DONE]` event.
    const tail = buffer.trim();
    if (tail.startsWith('data:') && tail.slice(5).trim() === '[DONE]') {
      done = true;
      break;
    }
  }

  if (!done) {
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
  }

  return {
    text: text.trim(),
    reasoning: reasoning.trim(),
    usage,
    model: responseModel,
    elapsedMs: Date.now() - started,
  };
}