import { describe, it, expect, vi } from 'vitest';
import { createProviderChain, createProviderFromEnv, createOpenAICompatibleProvider, ProviderError } from '../src/ai/providers.js';

const ok = (name) => ({ name, generate: vi.fn(async () => ({ text: '{}', model: `${name}-model` })) });
const down = (name) => ({ name, generate: vi.fn(async () => { throw new ProviderError('HTTP 503', { status: 503 }); }) });

describe('provider failover chain', () => {
  it('uses the first healthy provider', async () => {
    const chain = createProviderChain([ok('gemini'), ok('groq')]);
    expect((await chain.generate({})).provider).toBe('gemini');
  });

  it('switches to the next provider when one fails', async () => {
    const chain = createProviderChain([down('gemini'), ok('groq'), ok('openrouter')]);
    expect((await chain.generate({})).provider).toBe('groq');
  });

  it('skips a failed provider during its cooldown, then tries it again', async () => {
    let clock = 0;
    const gemini = down('gemini');
    const chain = createProviderChain([gemini, ok('groq')], { cooldownMs: 60000, now: () => clock });
    await chain.generate({});
    await chain.generate({});
    expect(gemini.generate).toHaveBeenCalledTimes(1);

    clock = 61000;
    gemini.generate.mockImplementation(async () => ({ text: '{}', model: 'm' }));
    expect((await chain.generate({})).provider).toBe('gemini');
  });

  it('still tries every provider when all are cooling down', async () => {
    const groq = down('groq');
    const chain = createProviderChain([down('gemini'), groq], { now: () => 0 });
    await expect(chain.generate({})).rejects.toThrow(ProviderError);
    groq.generate.mockImplementation(async () => ({ text: '{}', model: 'm' }));
    expect((await chain.generate({})).provider).toBe('groq');
  });

  it('throws when every provider fails, so the app uses the labelled fallback', async () => {
    const chain = createProviderChain([down('gemini'), down('groq')]);
    await expect(chain.generate({})).rejects.toThrow(ProviderError);
  });
});

describe('createProviderFromEnv', () => {
  it('builds the chain in the configured order and skips providers without keys', () => {
    const chain = createProviderFromEnv({
      NODE_ENV: 'test',
      LLM_PROVIDERS: 'gemini,groq,openrouter',
      GEMINI_API_KEY: 'g',
      GROQ_API_KEY: 'q',
      GROQ_MODEL: 'some-model',
    });
    expect(chain.providers.map((p) => p.name)).toEqual(['gemini', 'groq']);
  });

  it('adds a second Gemini key as its own provider with separate quota', () => {
    const chain = createProviderFromEnv({ NODE_ENV: 'test', GEMINI_API_KEY: 'a', GEMINI_API_KEY_2: 'b', GEMINI_API_KEY_3: 'c' });
    expect(chain.providers.map((p) => p.name)).toEqual(['gemini', 'gemini2', 'gemini3']);
  });

  it('returns null when no provider is configured', () => {
    expect(createProviderFromEnv({ NODE_ENV: 'test' })).toBeNull();
  });
});

describe('OpenAI-compatible provider (Groq, OpenRouter)', () => {
  it('sends the key as a bearer header and reads the JSON reply', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"a":1}' } }] }) });
    const provider = createOpenAICompatibleProvider({ name: 'groq', baseUrl: 'https://x/v1', apiKey: 'secret', models: ['m'], fetchImpl, onFailure: null });
    expect((await provider.generate({ system: 's', user: 'u' })).text).toBe('{"a":1}');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer secret');
    expect(JSON.parse(init.body).response_format).toEqual({ type: 'json_object' });
  });

  it('can omit response_format for models that do not support it', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{}' } }] }) });
    const provider = createOpenAICompatibleProvider({ name: 'openrouter', baseUrl: 'https://x/v1', apiKey: 'k', models: ['m:free'], jsonMode: false, fetchImpl, onFailure: null });
    await provider.generate({ system: 's', user: 'u' });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).response_format).toBeUndefined();
  });
});
