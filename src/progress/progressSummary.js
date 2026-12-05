import { DIFFICULTIES, LESSONS, stageIds } from '../content/lessons.js';
import { getQuestion, questionCount } from '../content/practiceBank.js';
import { PLAYBOOK } from '../concept/misconceptionPlaybook.js';
import { SKILLS, skillOf } from './skills.js';

/**
 * Turns raw learner records into the Progress dashboard. Pure and
 * deterministic: every number and every insight is computed from stored
 * activity, and a new session gets an explicit empty state.
 */

const ACTIVITY_DAYS = 14;
const MIN_EVIDENCE = 3;
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

function localDay(iso, tzOffsetMinutes) {
  return new Date(new Date(iso).getTime() - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

function difficultyStats(difficulty, lessons, attempts) {
  const stagesDone = new Set(lessons.filter((l) => l.difficulty === difficulty).map((l) => l.stageId));
  const lessonDone = stageIds(difficulty).filter((id) => stagesDone.has(id)).length;
  const mine = attempts.filter((a) => a.difficulty === difficulty);
  const correct = mine.filter((a) => a.correct).length;
  const attempted = new Set(mine.map((a) => a.questionId)).size;
  const mastered = new Set(mine.filter((a) => a.correct).map((a) => a.questionId)).size;
  const lessonTotal = stageIds(difficulty).length;
  const questionTotal = questionCount(difficulty);
  return {
    difficulty,
    lessonDone,
    lessonTotal,
    questionTotal,
    attempts: mine.length,
    correct,
    incorrect: mine.length - correct,
    attempted,
    mastered,
    accuracy: pct(correct, mine.length),
    completion: pct(lessonDone + mastered, lessonTotal + questionTotal),
  };
}

function activity(attempts, now, tzOffsetMinutes) {
  const today = localDay(now.toISOString(), tzOffsetMinutes);
  const days = [];
  for (let i = ACTIVITY_DAYS - 1; i >= 0; i -= 1) {
    days.push({ date: new Date(Date.parse(`${today}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10), correct: 0, incorrect: 0 });
  }
  const index = new Map(days.map((d, i) => [d.date, i]));
  for (const a of attempts) {
    const i = index.get(localDay(a.at, tzOffsetMinutes));
    if (i !== undefined) days[i][a.correct ? 'correct' : 'incorrect'] += 1;
  }
  return days;
}

function skillStats(attempts) {
  const out = Object.fromEntries(Object.keys(SKILLS).map((k) => [k, { skill: k, name: SKILLS[k].name, attempts: 0, correct: 0 }]));
  for (const a of attempts) {
    const s = out[skillOf(a.topic)];
    s.attempts += 1;
    if (a.correct) s.correct += 1;
  }
  return Object.values(out).map((s) => ({ ...s, accuracy: pct(s.correct, s.attempts) }));
}

/** Accuracy trend between the earlier and later half of the answers. */
function trendInsight(attempts) {
  if (attempts.length < 2 * MIN_EVIDENCE) return null;
  const half = Math.floor(attempts.length / 2);
  const early = pct(attempts.slice(0, half).filter((a) => a.correct).length, half);
  const late = pct(attempts.slice(half).filter((a) => a.correct).length, attempts.length - half);
  if (late >= early + 10) {
    return { tone: 'positive', text: 'Your understanding of Binary Search is improving.', evidence: `Accuracy rose from ${early}% in your earlier answers to ${late}% in your recent ones.` };
  }
  if (late + 10 <= early) {
    return { tone: 'review', text: 'Your recent answers are less accurate than your earlier ones.', evidence: `Accuracy went from ${early}% to ${late}%. The harder questions may need the lesson again.` };
  }
  return null;
}

function skillInsight(s) {
  if (s.attempts < MIN_EVIDENCE) return null;
  if (s.accuracy >= 80) return { tone: 'positive', text: SKILLS[s.skill].strong, evidence: `${s.correct} of ${s.attempts} answers correct.` };
  if (s.accuracy <= 50) return { tone: 'review', text: SKILLS[s.skill].weak, evidence: `${s.attempts - s.correct} of ${s.attempts} answers wrong. ${SKILLS[s.skill].review}` };
  return null;
}

function tutorInsights(runs) {
  const gaps = {};
  for (const r of runs) if (r.misconception && PLAYBOOK[r.misconception]) gaps[r.misconception] = (gaps[r.misconception] ?? 0) + 1;
  const list = Object.entries(gaps)
    .filter(([, n]) => n >= 2)
    .map(([code, n]) => ({ tone: 'review', text: `In the Tutor Challenge: ${PLAYBOOK[code].name.toLowerCase()}.`, evidence: `Seen in ${n} of your runs.` }));
  const demonstrated = runs.filter((r) => r.label === 'Demonstrated Understanding').length;
  if (demonstrated) {
    list.push({ tone: 'positive', text: 'You explained a full search to the tutor without any hints.', evidence: `${demonstrated} ${demonstrated === 1 ? 'run' : 'runs'} labelled Demonstrated Understanding.` });
  }
  return list;
}

/** Only insights with enough recorded evidence are shown. */
function insights({ attempts, runs, skills }) {
  return [trendInsight(attempts), ...skills.map(skillInsight), ...tutorInsights(runs)].filter(Boolean);
}

/**
 * @param {{ profile, lessons, attempts, runs }} data  from the store
 * @param {{ now?: Date, tzOffsetMinutes?: number }} options  tz offset as from Date#getTimezoneOffset
 */
export function buildProgress(data, { now = new Date(), tzOffsetMinutes = 0 } = {}) {
  const lessons = data.lessons ?? [];
  const attempts = [...(data.attempts ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  const runs = [...(data.runs ?? [])].sort((a, b) => a.at.localeCompare(b.at));

  const byDifficulty = Object.fromEntries(DIFFICULTIES.map((d) => [d, difficultyStats(d, lessons, attempts)]));
  const totals = Object.values(byDifficulty).reduce(
    (t, d) => ({
      lessonDone: t.lessonDone + d.lessonDone,
      lessonTotal: t.lessonTotal + d.lessonTotal,
      questionTotal: t.questionTotal + d.questionTotal,
      attempts: t.attempts + d.attempts,
      correct: t.correct + d.correct,
      attempted: t.attempted + d.attempted,
      mastered: t.mastered + d.mastered,
    }),
    { lessonDone: 0, lessonTotal: 0, questionTotal: 0, attempts: 0, correct: 0, attempted: 0, mastered: 0 },
  );
  const skills = skillStats(attempts);
  const stageTitle = (l) => LESSONS[l.difficulty]?.stages.find((s) => s.id === l.stageId)?.title ?? l.stageId;

  return {
    empty: lessons.length === 0 && attempts.length === 0 && runs.length === 0,
    overall: {
      ...totals,
      incorrect: totals.attempts - totals.correct,
      accuracy: pct(totals.correct, totals.attempts),
      completion: pct(totals.lessonDone + totals.mastered, totals.lessonTotal + totals.questionTotal),
    },
    byDifficulty,
    activity: activity(attempts, now, tzOffsetMinutes),
    stagesCompleted: [...lessons]
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((l) => ({ difficulty: l.difficulty, stageId: l.stageId, title: stageTitle(l), date: localDay(l.at, tzOffsetMinutes) })),
    history: attempts
      .slice(-10)
      .reverse()
      .map((a) => ({ questionId: a.questionId, order: getQuestion(a.questionId)?.order ?? null, difficulty: a.difficulty, skill: SKILLS[skillOf(a.topic)].name, correct: a.correct, date: localDay(a.at, tzOffsetMinutes) })),
    skills,
    tutor: {
      runs: runs.length,
      byLabel: ['Demonstrated Understanding', 'Developing', 'Getting Started'].map((label) => ({ label, count: runs.filter((r) => r.label === label).length })),
      recent: runs
        .slice(-5)
        .reverse()
        .map((r) => ({ problem: r.problemId === 'custom' ? 'Custom question' : r.problemId === 'official' ? 'Official problem' : r.problemId, label: r.label, hintsUsed: r.hintsUsed, date: localDay(r.at, tzOffsetMinutes) })),
    },
    insights: insights({ attempts, runs, skills }),
  };
}
