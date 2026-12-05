/**
 * Model providers. Both return the model's raw text for a system + user
 * prompt and ask for JSON output. All calls run on the server; keys are read
 * from environment variables and never leave this module.
 */

const DEFAULT_TIMEOUT_MS = 20000;

export class ProviderError extends Error {
  constructor(message, { status = null, retryable = true } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryable = retryable;
  }
}

async function postJson(url, { headers, body, timeoutMs, fetchImpl }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      // Never echo the provider body to clients; it can contain request details.
      const retryable = res.status === 429 || res.status === 404 || res.status >= 500;
      throw new ProviderError(`Provider returned HTTP ${res.status}`, { status: res.status, retryable });
    }
    return await res.json();
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    const reason = err?.name === 'AbortError' ? 'timed out' : 'network error';
    throw new ProviderError(`Provider request ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Google Gemini via the Generative Language REST API, with a model fallback chain. */
export function createGeminiProvider({
  apiKey,
  models,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
}) {
  if (!apiKey) throw new ProviderError('GEMINI_API_KEY is not set', { retryable: false });
  const chain = models.filter(Boolean);

  return {
    name: 'gemini',
    async generate({ system, user, temperature = 0.2 }) {
      let lastError;
      for (const model of chain) {
        try {
          const data = await postJson(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              headers: { 'x-goog-api-key': apiKey },
              body: {
                systemInstruction: { parts: [{ text: system }] },
                contents: [{ role: 'user', parts: [{ text: user }] }],
                generationConfig: { temperature, responseMimeType: 'application/json' },
              },
              timeoutMs,
              fetchImpl,
            },
          );
          const parts = data?.candidates?.[0]?.content?.parts ?? [];
          const text = parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text)
            .join('');
          if (!text) throw new ProviderError('Provider returned an empty response');
          return { text, model };
        } catch (err) {
          lastError = err;
          if (err instanceof ProviderError && !err.retryable) throw err;
        }
      }
      throw lastError ?? new ProviderError('No Gemini model configured', { retryable: false });
    },
  };
}

/** OpenRouter backup provider (OpenAI-compatible API). Use free models only. */
export function createOpenRouterProvider({
  apiKey,
  models,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
}) {
  if (!apiKey) throw new ProviderError('OPENROUTER_API_KEY is not set', { retryable: false });
  const chain = models.filter(Boolean);

  return {
    name: 'openrouter',
    async generate({ system, user, temperature = 0.2 }) {
      let lastError;
      for (const model of chain) {
        try {
          const data = await postJson('https://openrouter.ai/api/v1/chat/completions', {
            headers: { Authorization: `Bearer ${apiKey}` },
            body: {
              model,
              temperature,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: system },
                { role: 'user', content: user },
              ],
            },
            timeoutMs,
            fetchImpl,
          });
          const text = data?.choices?.[0]?.message?.content;
          if (!text) throw new ProviderError('Provider returned an empty response');
          return { text, model };
        } catch (err) {
          lastError = err;
          if (err instanceof ProviderError && !err.retryable) throw err;
        }
      }
      throw lastError ?? new ProviderError('No OpenRouter model configured', { retryable: false });
    },
  };
}

const splitList = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

/**
 * Builds the configured provider from environment variables.
 * Returns null when no key is configured, so the app runs in labelled fallback mode.
 */
export function createProviderFromEnv(env = process.env) {
  const which = (env.LLM_PROVIDER || 'gemini').toLowerCase();
  try {
    if (which === 'openrouter') {
      return createOpenRouterProvider({
        apiKey: env.OPENROUTER_API_KEY,
        models: [env.OPENROUTER_MODEL, ...splitList(env.OPENROUTER_FALLBACK_MODELS)],
      });
    }
    return createGeminiProvider({
      apiKey: env.GEMINI_API_KEY,
      models: [env.GEMINI_MODEL || 'gemini-3.5-flash', ...splitList(env.GEMINI_FALLBACK_MODELS)],
    });
  } catch (err) {
    if (env.NODE_ENV !== 'test') console.warn(`AI provider unavailable: ${err.message}. Running in fallback mode.`);
    return null;
  }
}

/** Extracts the first JSON object from model text, tolerating code fences. */
export function parseModelJson(text) {
  const cleaned = String(text).replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) throw new ProviderError('Model did not return JSON');
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new ProviderError('Model did not return valid JSON');
    }
  }
}
