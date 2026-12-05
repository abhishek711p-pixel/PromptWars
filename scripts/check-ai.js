/**
 * Checks every configured AI provider and model with one tiny request.
 * Usage: npm run check:ai   (reads .env; prints names and status only, never keys)
 */
import { createProviderFromEnv } from '../src/ai/providers.js';

const chain = createProviderFromEnv({ ...process.env, NODE_ENV: 'test' });
if (!chain) {
  console.error('No AI provider configured. Add at least GEMINI_API_KEY to .env');
  process.exit(1);
}

console.log(`Provider order: ${chain.name}\n`);
for (const provider of chain.providers) {
  const started = Date.now();
  try {
    const { model, text } = await provider.generate({
      system: 'Reply with a JSON object only.',
      user: 'Return {"ok": true}.',
      temperature: 0,
    });
    console.log(`OK    ${provider.name.padEnd(10)} ${model}  ${Date.now() - started} ms  ${text.trim().slice(0, 30)}`);
  } catch (err) {
    console.log(`FAIL  ${provider.name.padEnd(10)} ${err.message}`);
  }
}
