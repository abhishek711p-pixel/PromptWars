/**
 * Checks which configured Gemini models answer with your key.
 * Usage: npm run check:ai   (reads .env; prints model names and status only, never the key)
 */
import { createGeminiProvider } from '../src/ai/providers.js';

const models = [process.env.GEMINI_MODEL, ...(process.env.GEMINI_FALLBACK_MODELS || '').split(',')]
  .map((m) => (m || '').trim())
  .filter(Boolean);

if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is missing in .env');
  process.exit(1);
}

for (const model of models) {
  const provider = createGeminiProvider({ apiKey: process.env.GEMINI_API_KEY, models: [model], timeoutMs: 30000 });
  const started = Date.now();
  try {
    const { text } = await provider.generate({
      system: 'Reply with a JSON object only.',
      user: 'Return {"ok": true}.',
      temperature: 0,
    });
    console.log(`OK    ${model}  ${Date.now() - started} ms  ${text.trim().slice(0, 40)}`);
  } catch (err) {
    console.log(`FAIL  ${model}  ${err.message}`);
  }
}
