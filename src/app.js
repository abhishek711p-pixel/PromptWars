import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTutorService } from './tutorService.js';
import { createProviderFromEnv } from './ai/providers.js';
import { InvalidTokenError, resolveSecret } from './engine/stateToken.js';
import { RunCompleteError } from './engine/flow.js';
import { anonymousSession } from './session/anonymousSession.js';
import { createStoreFromEnv } from './store/index.js';
import { createLearnerRoutes, StoreUnavailableError } from './routes/learnerRoutes.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const limiter = (limit, message) =>
  rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message } });

/**
 * Builds the Express application. Kept separate from server.js so tests can
 * inject a fake AI provider, a store and a secret without opening a port.
 */
export function createApp({
  provider = createProviderFromEnv(),
  secret = resolveSecret(),
  logger = console,
  rateLimitMax = 120,
  aiRateLimitMax = 20,
  store = createStoreFromEnv(process.env, logger),
  secureCookies = process.env.NODE_ENV === 'production',
} = {}) {
  const app = express();
  const tutor = createTutorService({ provider, secret, logger });
  const learner = createLearnerRoutes({ store, logger });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'img-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'frame-ancestors': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
        },
      },
    }),
  );
  // Gzip responses: the lesson and question payloads shrink by about 80 percent.
  app.use(compression());
  // The signed run-state token carries the short conversation, so allow a little headroom.
  app.use(express.json({ limit: '64kb' }));

  const apiLimiter = limiter(rateLimitMax, 'Too many requests. Please wait a moment and try again.');
  const aiLimiter = limiter(aiRateLimitMax, 'The tutor is getting a lot of messages. Please wait a minute and try again.');
  app.use('/api/', apiLimiter);
  app.use('/api/', anonymousSession({ secret, secure: secureCookies }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', storage: store.kind, persistent: store.persistent, progressStorage: 'browser' });
  });

  app.get('/api/problem', (_req, res) => {
    res.json(tutor.problem());
  });

  app.post('/api/runs', (req, res, next) => {
    try {
      const problemId = typeof req.body?.problemId === 'string' ? req.body.problemId : undefined;
      const customToken = typeof req.body?.customToken === 'string' ? req.body.customToken : undefined;
      res.status(201).json(tutor.startRun({ problemId, customToken }));
    } catch (err) {
      next(err);
    }
  });

  /** Sends a turn result to the browser and saves a finished run to the learner's progress. */
  async function respondWithTurn(req, res, result) {
    const { record, ...publicResult } = result;
    const saved = record ? await learner.write(() => store.recordTutorRun(req.sessionId, record)) : null;
    res.json(record ? { ...publicResult, saved } : publicResult);
  }

  app.post('/api/runs/turn', aiLimiter, async (req, res, next) => {
    try {
      const { token, message } = req.body ?? {};
      if (typeof token !== 'string') return res.status(400).json({ error: 'Missing run token. Start a new run.' });
      if (message !== undefined && typeof message !== 'string') {
        return res.status(400).json({ error: 'Message must be text.' });
      }
      await respondWithTurn(req, res, await tutor.takeTurn({ token, message: message ?? '' }));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/runs/solution', aiLimiter, async (req, res, next) => {
    try {
      const { token } = req.body ?? {};
      if (typeof token !== 'string') return res.status(400).json({ error: 'Missing run token. Start a new run.' });
      await respondWithTurn(req, res, await tutor.takeTurn({ token, showSolution: true }));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/custom/analyse', aiLimiter, async (req, res, next) => {
    try {
      const { question, reference, instructions } = req.body ?? {};
      if (typeof question !== 'string') return res.status(400).json({ error: 'Paste a question as text.' });
      const result = await tutor.analyseCustom({ question, reference, instructions });
      if (!result.ok) return res.status(422).json(result);
      const saved = await learner.write(() =>
        store.saveCustomQuestion(req.sessionId, {
          question: question.trim().slice(0, 8000),
          reference: typeof reference === 'string' ? reference.trim().slice(0, 3000) : '',
          instructions: result.focus,
          array: [...result.problem.array],
          target: result.problem.target,
        }),
      );
      res.json({ ...result, saved });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/', learner.router);

  app.use('/api/', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // HTML is revalidated on every visit so a deploy shows at once; scripts, styles and icons are cached for an hour.
  app.use(
    express.static(publicDir, {
      extensions: ['html'],
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // Errors never expose stack traces, provider or database details to the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof InvalidTokenError) return res.status(400).json({ error: err.message });
    if (err instanceof RunCompleteError) return res.status(409).json({ error: err.message });
    if (err instanceof StoreUnavailableError) return res.status(503).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    logger.error?.(err);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
