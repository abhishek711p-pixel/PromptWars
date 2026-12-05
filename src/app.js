import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTutorService } from './tutorService.js';
import { createProviderFromEnv } from './ai/providers.js';
import { InvalidTokenError } from './engine/stateToken.js';
import { RunCompleteError } from './engine/flow.js';
import { traceBinarySearch } from './concept/binarySearch.js';

import { PRACTICE_PROBLEM } from './concept/conceptCard.js';

// Learn walkthrough: the Concept Card's own worked example. The page locks it
// while an official-problem run is active, so it never reveals that answer early.
const LEARN_EXAMPLE = { array: [...PRACTICE_PROBLEM.array], target: PRACTICE_PROBLEM.target };

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/**
 * Builds the Express application. Kept separate from server.js so tests
 * can exercise the app with a fake provider and without opening a port.
 */
export function createApp({ provider = createProviderFromEnv(), secret, logger, rateLimitMax = 60 } = {}) {
  const app = express();
  const tutor = createTutorService({ provider, secret, logger });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  // The signed run-state token carries the short conversation, so allow a little headroom.
  app.use(express.json({ limit: '64kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: rateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  });
  app.use('/api/', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/problem', (_req, res) => {
    res.json(tutor.problem());
  });

  app.get('/api/learn', (_req, res) => {
    const trace = traceBinarySearch(LEARN_EXAMPLE.array, LEARN_EXAMPLE.target);
    res.json({ ...LEARN_EXAMPLE, steps: trace.steps, index: trace.index });
  });

  app.post('/api/runs', (req, res) => {
    const problemId = typeof req.body?.problemId === 'string' ? req.body.problemId : undefined;
    res.status(201).json(tutor.startRun({ problemId }));
  });

  app.post('/api/runs/turn', async (req, res, next) => {
    try {
      const { token, message } = req.body ?? {};
      if (typeof token !== 'string') return res.status(400).json({ error: 'Missing run token. Start a new run.' });
      if (message !== undefined && typeof message !== 'string') {
        return res.status(400).json({ error: 'Message must be text.' });
      }
      res.json(await tutor.takeTurn({ token, message: message ?? '' }));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/runs/solution', async (req, res, next) => {
    try {
      const { token } = req.body ?? {};
      if (typeof token !== 'string') return res.status(400).json({ error: 'Missing run token. Start a new run.' });
      res.json(await tutor.takeTurn({ token, showSolution: true }));
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  app.use(express.static(publicDir, { extensions: ['html'] }));

  // Errors never expose stack traces or provider details to the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof InvalidTokenError) return res.status(400).json({ error: err.message });
    if (err instanceof RunCompleteError) return res.status(409).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    (logger ?? console).error?.(err);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
