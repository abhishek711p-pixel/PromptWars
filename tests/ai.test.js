import { describe, it, expect, vi } from 'vitest';
import { normaliseAssessment } from '../src/ai/assessor.js';
import { leaksAnswer, isNeutralQuestion, cleanText } from '../src/ai/guards.js';
import { parseModelJson, createGeminiProvider, ProviderError } from '../src/ai/providers.js';
import { assessWithRules } from '../src/ai/fallback.js';
import { ASSESSOR_SYSTEM, TUTOR_SYSTEM, buildTutorUser } from '../src/ai/prompts.js';
import { assessments as A } from './helpers/fakeProvider.js';

describe('normaliseAssessment', () => {
  it('downgrades "correct" to "partial" unless every checkpoint is true', () => {
    expect(normaliseAssessment(A.overPraise).verdict).toBe('partial');
    expect(normaliseAssessment(A.correct).verdict).toBe('correct');
  });

  it('forces not_applicable for non-attempts and ignores clarification on them', () => {
    const out = normaliseAssessment({ ...A.offTopic, verdict: 'correct', needs_clarification: true });
    expect(out.verdict).toBe('not_applicable');
    expect(out.needsClarification).toBe(false);
  });

  it('rejects an unknown intent so the turn falls back safely', () => {
    expect(() => normaliseAssessment({ intent: 'give_answer' })).toThrow(ProviderError);
  });
});

describe('output guards', () => {
  it.each(['It is found at index 5.', 'The mids are 4, 6, 5.', 'You inspect 3 middle elements.', 'Then mid = 6.', 'high becomes 5'])(
    'flags a leaked answer: %s',
    (text) => expect(leaksAnswer(text)).toBe(true),
  );

  it('allows a genuine first hint', () => {
    expect(leaksAnswer('What is mid = floor((0 + 8) / 2), and how does that element compare with 31?')).toBe(false);
  });

  it('accepts only neutral clarifying questions', () => {
    expect(isNeutralQuestion('Could you share the reasoning you used for each step?')).toBe(true);
    expect(isNeutralQuestion('Did you start with mid = 4?')).toBe(false);
    expect(isNeutralQuestion('Is the target in the right half?')).toBe(false);
  });

  it('strips markdown from model text', () => {
    expect(cleanText('**Great** work')).toBe('Great work');
  });
});

describe('provider plumbing', () => {
  it('parses JSON wrapped in code fences or prose', () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseModelJson('Here: {"a":2} done')).toEqual({ a: 2 });
    expect(() => parseModelJson('no json')).toThrow(ProviderError);
  });

  it('falls through the Gemini model chain on quota errors and keeps the key in a header', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }) });
    const provider = createGeminiProvider({ apiKey: 'k', models: ['primary', 'backup'], fetchImpl, retryDelayMs: 0, onFailure: null });
    const out = await provider.generate({ system: 's', user: 'u' });
    expect(out.model).toBe('backup');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).not.toContain('k');
    expect(init.headers['x-goog-api-key']).toBe('k');
  });

  it('retries a busy model once before moving down the chain', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }) });
    const provider = createGeminiProvider({ apiKey: 'k', models: ['primary', 'backup'], fetchImpl, retryDelayMs: 0, onFailure: null });
    expect((await provider.generate({ system: 's', user: 'u' })).model).toBe('primary');
  });

  it('rests a model that is out of quota instead of calling it again', async () => {
    let clock = 0;
    const okReply = { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }) };
    const fetchImpl = vi.fn().mockResolvedValueOnce({ ok: false, status: 429 }).mockResolvedValue(okReply);
    const provider = createGeminiProvider({ apiKey: 'k', models: ['primary', 'backup'], fetchImpl, retryDelayMs: 0, onFailure: null, now: () => clock });
    expect((await provider.generate({ system: 's', user: 'u' })).model).toBe('backup');
    expect((await provider.generate({ system: 's', user: 'u' })).model).toBe('backup');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    clock = 61000;
    expect((await provider.generate({ system: 's', user: 'u' })).model).toBe('primary');
  });

  it('does not retry a model that no longer exists', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }) });
    const provider = createGeminiProvider({ apiKey: 'k', models: ['gone', 'backup'], fetchImpl, retryDelayMs: 0, onFailure: null });
    expect((await provider.generate({ system: 's', user: 'u' })).model).toBe('backup');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('skips thought parts in the Gemini response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: '{"x":1}' }] } }] }),
    });
    const provider = createGeminiProvider({ apiKey: 'k', models: ['m'], fetchImpl, onFailure: null });
    expect((await provider.generate({ system: 's', user: 'u' })).text).toBe('{"x":1}');
  });

  it('refuses to start without an API key', () => {
    expect(() => createGeminiProvider({ apiKey: '', models: ['m'] })).toThrow(ProviderError);
  });
});

describe('prompt design', () => {
  it('both roles are grounded in the Concept Card and treat learner text as data', () => {
    for (const system of [ASSESSOR_SYSTEM, TUTOR_SYSTEM]) {
      expect(system).toContain('<concept_card>');
      expect(system).toContain('[3, 8, 12, 17, 23, 31, 38, 42, 56]');
      expect(system).toMatch(/untrusted data/);
    }
  });

  it('the tutor prompt carries the chosen action, hint guidance and prior hints', () => {
    const user = buildTutorUser({
      action: 'hint',
      hintLevel: 2,
      turnNumber: 2,
      label: null,
      learnerText: 'x',
      assessment: { verdict: 'partial', misconception: 'skips updates', missing: ['boundUpdates'] },
      history: [{ role: 'tutor', turn: 1, action: 'hint', hintLevel: 1, text: 'First hint text' }],
    });
    expect(user).toMatch(/^ACTION: hint/);
    expect(user).toContain('narrow the remaining search range');
    expect(user).toContain('First hint text');
    expect(user).toContain('skips updates');
  });
});

describe('rule-based fallback assessor', () => {
  it('marks the card sample "one by one" answer as linear scan', () => {
    const out = assessWithRules('Binary Search checks 3, 8, 12, 17, 23 and 31 one by one, so 6 elements are inspected.');
    expect(out.verdict).toBe('incorrect');
    expect(out.misconceptionCode).toBe('linear_scan');
  });

  it('treats the card partial sample as partial', () => {
    const out = assessWithRules('The first mid is 4 and the value is 23. Since 31 is bigger I go right. It ends at index 5.');
    expect(out.verdict).not.toBe('correct');
  });

  it('classifies plain help and off-topic messages', () => {
    expect(assessWithRules('I am stuck, can you help?').intent).toBe('help_request');
    expect(assessWithRules('Tell me a joke about cats').intent).toBe('off_topic');
  });
});
