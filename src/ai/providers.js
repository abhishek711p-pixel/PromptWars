/**
 * Model providers. Both return the model's raw text for a system + user
 * prompt and ask for JSON output. All calls run on the server; keys are read
 * from environment variables and never leave this module.
 */

const DEFAULT_TIMEOUT_MS = 15000;
const RETRY_DELAY_MS = 1200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MODEL_COOLDOWN_MS = 60000;

/** A briefly overloaded model (503) gets one short retry. */
const isBusy = (err) => err instanceof ProviderError && err.status === 503;
/** A model out of quota (429) or overloaded is rested for a while instead of being hammered. */
const shouldRest = (err) => err instanceof ProviderError && (err.status === 429 || err.status === 503 || err.status === 404);

/**
 * Runs a request down a list of models. Each model that fails with a quota,
 * overload or not-found error is skipped for a cooldown period, so a model
 * that is out of quota costs nothing on later requests.
 */
function createModelRunner(chain, { retryDelayMs, onFailure, cooldownMs = MODEL_COOLDOWN_MS, now = () => Date.now() }) {
  const restingUntil = new Map();

  /** One model: a single retry when it is briefly busy, then a rest if it is out of quota or overloaded. */
  async function tryModel(model, call) {
    try {
      const result = await call(model);
      restingUntil.delete(model);
      return result;
    } catch (err) {
      if (err instanceof ProviderError && !err.retryable) throw err;
      onFailure?.(model, err);
      if (!isBusy(err)) throw err;
      await sleep(retryDelayMs);
    }
    try {
      const result = await call(model);
      restingUntil.delete(model);
      return result;
    } catch (err) {
      onFailure?.(model, err);
      throw err;
    }
  }

  return async function run(call) {
    const ready = chain.filter((m) => (restingUntil.get(m) ?? 0) <= now());
    let lastError;
    for (const model of ready.length > 0 ? ready : chain) {
      try {
        return await tryModel(model, call);
      } catch (err) {
        if (err instanceof ProviderError && !err.retryable) throw err;
        lastError = err;
        if (shouldRest(err)) restingUntil.set(model, now() + cooldownMs);
      }
    }
    throw lastError ?? new ProviderError('No model configured', { retryable: false });
  };
}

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
  retryDelayMs = RETRY_DELAY_MS,
  fetchImpl = globalThis.fetch,
  cooldownMs = MODEL_COOLDOWN_MS,
  now = () => Date.now(),
  onFailure = (model, err) => console.warn(`Gemini model ${model} failed: ${err.message}`),
}) {
  if (!apiKey) throw new ProviderError('GEMINI_API_KEY is not set', { retryable: false });
  const chain = models.filter(Boolean);

  async function callGemini(model, { system, user, temperature }) {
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
  }

  const run = createModelRunner(chain, { retryDelayMs, onFailure, cooldownMs, now });

  return {
    name: 'gemini',
    generate: ({ system, user, temperature = 0.2 }) => run((model) => callGemini(model, { system, user, temperature })),
  };
}

/**
 * Any OpenAI-compatible chat API (Groq, OpenRouter). Free tiers only.
 */
export function createOpenAICompatibleProvider({
  name,
  baseUrl,
  apiKey,
  models,
  extraHeaders = {},
  jsonMode = true,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryDelayMs = RETRY_DELAY_MS,
  fetchImpl = globalThis.fetch,
  cooldownMs = MODEL_COOLDOWN_MS,
  now = () => Date.now(),
  onFailure = (model, err) => console.warn(`${name} model ${model} failed: ${err.message}`),
}) {
  if (!apiKey) throw new ProviderError(`${name} API key is not set`, { retryable: false });
  const chain = models.filter(Boolean);
  if (chain.length === 0) throw new ProviderError(`${name} model is not set`, { retryable: false });

  async function call(model, { system, user, temperature }) {
    const data = await postJson(`${baseUrl}/chat/completions`, {
      headers: { Authorization: `Bearer ${apiKey}`, ...extraHeaders },
      body: {
        model,
        temperature,
        // Some free models reject response_format; the prompt and parser still enforce JSON.
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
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
  }

  const run = createModelRunner(chain, { retryDelayMs, onFailure, cooldownMs, now });

  return {
    name,
    generate: ({ system, user, temperature = 0.2 }) => run((model) => call(model, { system, user, temperature })),
  };
}

/**
 * Tries providers in order. A provider that fails is skipped for a cooldown
 * period, then tried again automatically, so the primary comes back by
 * itself once its quota or outage clears.
 */
export function createProviderChain(providers, { cooldownMs = 60000, now = () => Date.now(), onSwitch = null } = {}) {
  const coolingUntil = new Map();

  return {
    name: providers.map((p) => p.name).join(' > '),
    providers,
    async generate(request) {
      const ready = providers.filter((p) => (coolingUntil.get(p.name) ?? 0) <= now());
      // If every provider is cooling down, still try them all rather than giving up.
      const order = ready.length > 0 ? ready : providers;
      let lastError;
      for (const provider of order) {
        try {
          const result = await provider.generate(request);
          coolingUntil.delete(provider.name);
          return { ...result, provider: provider.name };
        } catch (err) {
          lastError = err;
          coolingUntil.set(provider.name, now() + cooldownMs);
          onSwitch?.(provider.name, err);
        }
      }
      throw lastError ?? new ProviderError('No AI provider available');
    },
  };
}

const splitList = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

function extraGemini(env, onFailure, name, apiKey) {
  return {
    ...createGeminiProvider({
      apiKey,
      models: [env.GEMINI_MODEL || 'gemini-3.5-flash-lite', ...splitList(env.GEMINI_FALLBACK_MODELS)],
      onFailure,
    }),
    name,
  };
}

const PROVIDER_FACTORIES = {
  gemini: (env, onFailure) =>
    createGeminiProvider({
      apiKey: env.GEMINI_API_KEY,
      models: [env.GEMINI_MODEL || 'gemini-3.5-flash-lite', ...splitList(env.GEMINI_FALLBACK_MODELS)],
      onFailure,
    }),
  // Optional extra Gemini keys from separate Google AI Studio projects (each has its own quota).
  ...Object.fromEntries(
    [2, 3, 4, 5, 6].map((n) => [`gemini${n}`, (env, onFailure) => extraGemini(env, onFailure, `gemini${n}`, env[`GEMINI_API_KEY_${n}`])]),
  ),
  groq: (env, onFailure) =>
    createOpenAICompatibleProvider({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: env.GROQ_API_KEY,
      models: [env.GROQ_MODEL, ...splitList(env.GROQ_FALLBACK_MODELS)],
      onFailure,
    }),
  openrouter: (env, onFailure) =>
    createOpenAICompatibleProvider({
      name: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: env.OPENROUTER_API_KEY,
      jsonMode: false,
      models: [env.OPENROUTER_MODEL, ...splitList(env.OPENROUTER_FALLBACK_MODELS)],
      onFailure,
    }),
};

/**
 * Builds the provider chain from environment variables, in the order given by
 * LLM_PROVIDERS (default: gemini, gemini2 to gemini6, groq, openrouter). Providers without a key are
 * skipped. Returns null when none is configured, so the app runs in labelled
 * fallback mode.
 */
export function createProviderFromEnv(env = process.env) {
  const quiet = env.NODE_ENV === 'test';
  const onFailure = quiet ? null : undefined;
  const order = splitList(env.LLM_PROVIDERS || 'gemini,gemini2,gemini3,gemini4,gemini5,gemini6,groq,openrouter').map((n) => n.toLowerCase());

  const providers = [];
  for (const name of order) {
    const factory = PROVIDER_FACTORIES[name];
    if (!factory) continue;
    try {
      providers.push(factory(env, onFailure));
    } catch {
      // Provider not configured (no key or model): skip it.
    }
  }

  if (providers.length === 0) {
    if (!quiet) console.warn('No AI provider configured. Running in labelled fallback mode.');
    return null;
  }
  if (!quiet) console.warn(`AI providers in failover order: ${providers.map((p) => p.name).join(' > ')}`);
  return createProviderChain(providers, {
    onSwitch: quiet ? null : (name, err) => console.warn(`Provider ${name} failed (${err.message}); trying the next one.`),
  });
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
