import express from 'express';
import { DIFFICULTIES, LESSONS, isDifficulty, isStage } from '../content/lessons.js';
import { answerText, checkAnswer, getQuestion, publicQuestion, questionsFor, sanitiseResponse } from '../content/practiceBank.js';
import { practiceFeedback } from '../progress/feedback.js';
import { buildProgress } from '../progress/progressSummary.js';

/** Thrown when a read needs the store and the store is down. Mapped to 503. */
export class StoreUnavailableError extends Error {
  constructor() {
    super('Progress storage is unavailable right now. Learning still works, but progress cannot be loaded.');
    this.name = 'StoreUnavailableError';
  }
}

const MAX_TIME_MS = 3_600_000;

/**
 * Routes for anonymous learner data: session preferences, lessons, practice
 * and progress. The session id always comes from the verified cookie
 * (req.sessionId), never from the client payload.
 */
export function createLearnerRoutes({ store, logger = console }) {
  const router = express.Router();

  async function read(fn) {
    try {
      return await fn();
    } catch (err) {
      logger.error?.(`Store read failed: ${err.message}`);
      throw new StoreUnavailableError();
    }
  }

  /** Writes never break the learning flow: they report whether they were saved. */
  async function write(fn) {
    try {
      await fn();
      return true;
    } catch (err) {
      logger.error?.(`Store write failed: ${err.message}`);
      return false;
    }
  }

  const storage = (available = true) => ({ kind: store.kind, persistent: store.persistent && available, available });

  const difficultyParam = (req, res) => {
    const { difficulty } = req.params;
    if (!isDifficulty(difficulty)) {
      res.status(400).json({ error: `Difficulty must be one of: ${DIFFICULTIES.join(', ')}.` });
      return null;
    }
    return difficulty;
  };

  router.get('/session', async (req, res) => {
    let profile = null;
    let available = true;
    try {
      profile = await store.getProfile(req.sessionId);
    } catch (err) {
      logger.error?.(`Store read failed: ${err.message}`);
      available = false;
    }
    res.json({ difficulty: profile?.difficulty ?? 'easy', returning: Boolean(profile), storage: storage(available) });
  });

  router.put('/session/difficulty', async (req, res) => {
    const difficulty = req.body?.difficulty;
    if (!isDifficulty(difficulty)) return res.status(400).json({ error: `Difficulty must be one of: ${DIFFICULTIES.join(', ')}.` });
    const saved = await write(() => store.setDifficulty(req.sessionId, difficulty));
    res.json({ difficulty, saved });
  });

  router.delete('/session/data', async (req, res, next) => {
    try {
      await read(() => store.deleteLearnerData(req.sessionId));
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/lessons/:difficulty', async (req, res) => {
    const difficulty = difficultyParam(req, res);
    if (!difficulty) return;
    let completed = [];
    let available = true;
    try {
      completed = await store.completedStages(req.sessionId, difficulty);
    } catch (err) {
      logger.error?.(`Store read failed: ${err.message}`);
      available = false;
    }
    res.set('Cache-Control', 'private, no-cache');
    res.json({ lesson: LESSONS[difficulty], completed, storage: storage(available) });
  });

  router.post('/lessons/:difficulty/stages/:stageId', async (req, res) => {
    const difficulty = difficultyParam(req, res);
    if (!difficulty) return;
    const { stageId } = req.params;
    if (!isStage(difficulty, stageId)) return res.status(400).json({ error: 'Unknown lesson stage.' });
    const saved = await write(() => store.completeStage(req.sessionId, difficulty, stageId));
    res.json({ stageId, saved });
  });

  router.get('/practice/:difficulty', async (req, res) => {
    const difficulty = difficultyParam(req, res);
    if (!difficulty) return;
    let summary = [];
    let available = true;
    try {
      summary = await store.practiceSummary(req.sessionId, difficulty);
    } catch (err) {
      logger.error?.(`Store read failed: ${err.message}`);
      available = false;
    }
    res.json({ difficulty, questions: questionsFor(difficulty).map(publicQuestion), status: summary, storage: storage(available) });
  });

  router.post('/practice/:difficulty/attempts', async (req, res) => {
    const difficulty = difficultyParam(req, res);
    if (!difficulty) return;
    const q = getQuestion(req.body?.questionId);
    if (!q || q.difficulty !== difficulty) return res.status(400).json({ error: 'That question is not part of this difficulty.' });
    const response = sanitiseResponse(q, req.body?.response);
    if (response === null) return res.status(400).json({ error: 'The answer is not in the expected format.' });
    const timeMs = Number.isInteger(req.body?.timeMs) ? Math.min(Math.max(req.body.timeMs, 0), MAX_TIME_MS) : 0;

    // The server decides correctness. The client never sends a verdict.
    const correct = checkAnswer(q, response);
    let earlier = [];
    try {
      earlier = await store.recentAttempts(req.sessionId, difficulty, 9);
    } catch (err) {
      logger.error?.(`Store read failed: ${err.message}`);
    }
    const { lines } = practiceFeedback(q, correct, earlier);
    const saved = await write(() =>
      store.recordAttempt(req.sessionId, { difficulty, questionId: q.id, topic: q.topic, misconception: q.misconceptionTag ?? null, correct, timeMs }),
    );
    res.json({ questionId: q.id, correct, answer: answerText(q), explanation: q.explanation, feedback: lines, saved });
  });

  router.get('/progress', async (req, res, next) => {
    try {
      const tz = Number(req.query.tz);
      const tzOffsetMinutes = Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0;
      const data = await read(() => store.loadLearnerData(req.sessionId));
      res.json({ ...buildProgress(data, { tzOffsetMinutes }), storage: storage(true) });
    } catch (err) {
      next(err);
    }
  });

  /**
   * Stateless progress summary for progress kept in the browser. The client
   * sends its own records; every record is validated and anything unknown is
   * dropped. Nothing is stored, and nothing here affects assessment.
   */
  router.post('/progress/summary', (req, res) => {
    const body = req.body ?? {};
    const list = (v, max) => (Array.isArray(v) ? v.slice(-max) : []);
    const iso = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
    const labels = ['Demonstrated Understanding', 'Developing', 'Getting Started'];
    const lessons = list(body.lessons, 200).filter((l) => l && isDifficulty(l.difficulty) && isStage(l.difficulty, l.stageId) && iso(l.at));
    const attempts = list(body.attempts, 2000)
      .map((a) => ({ a, q: getQuestion(a?.questionId) }))
      .filter(({ a, q }) => q && a.difficulty === q.difficulty && typeof a.correct === 'boolean' && iso(a.at))
      .map(({ a, q }) => ({ difficulty: q.difficulty, questionId: q.id, topic: q.topic, correct: a.correct, timeMs: 0, at: a.at }));
    const runs = list(body.runs, 500)
      .filter((r) => r && typeof r.problemId === 'string' && r.problemId.length <= 40 && labels.includes(r.label) && Number.isInteger(r.hintsUsed) && iso(r.at))
      .map((r) => ({ problemId: r.problemId, label: r.label, hintsUsed: Math.max(0, Math.min(2, r.hintsUsed)), turnsUsed: Number(r.turnsUsed) || 0, misconception: null, at: r.at }));
    const tz = Number(req.query.tz);
    res.json({ ...buildProgress({ lessons, attempts, runs }, { tzOffsetMinutes: Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0 }), source: 'browser' });
  });

  router.get('/custom/recent', async (req, res, next) => {
    try {
      res.json({ items: await read(() => store.listCustomQuestions(req.sessionId, 5)) });
    } catch (err) {
      next(err);
    }
  });

  return { router, write };
}
