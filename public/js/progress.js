import { $, DIFFICULTY, api, formatDate, icon, make, setHidden } from './dom.js';
import { percentBars, ring, stackedColumns } from './charts.js';
import { localProgress, storageStatus } from './localProgress.js';

/**
 * Progress dashboard. Every number comes from /api/progress, which builds it
 * from the learner's recorded activity; a new session sees an empty state.
 */

/** The dashboard is built from the progress saved in this browser; the server only summarises it. */
export const fetchProgress = () =>
  api(`/api/progress/summary?tz=${new Date().getTimezoneOffset()}`, { method: 'POST', body: localProgress.snapshot() });

const SERIES = [
  { key: 'correct', label: 'Correct', color: 'var(--series-correct)' },
  { key: 'incorrect', label: 'Incorrect', color: 'var(--series-incorrect)' },
];

let last = null;

function tiles(p) {
  const o = p.overall;
  const items = [
    ['Total completion', `${o.completion}%`],
    ['Lesson stages completed', `${o.lessonDone} of ${o.lessonTotal}`],
    ['Questions attempted', `${o.attempted} of ${o.questionTotal}`],
    ['Practice accuracy', o.attempts ? `${o.accuracy}%` : 'No answers yet'],
    ['Correct / incorrect', `${o.correct} / ${o.incorrect}`],
    ['Tutor runs finished', String(p.tutor.runs)],
  ];
  $('progress-tiles').replaceChildren(
    ...items.map(([k, v]) => {
      const d = make('div');
      d.append(make('dt', { text: k }), make('dd', { text: v }));
      return d;
    }),
  );
}

function listInto(id, emptyId, items, toNode) {
  $(id).replaceChildren(...items.map(toNode));
  setHidden($(emptyId), items.length > 0);
}

function render(p) {
  setHidden($('progress-empty'), !p.empty);
  setHidden($('progress-body'), p.empty);
  if (p.empty) return;
  tiles(p);

  percentBars(
    $('chart-levels'),
    Object.values(p.byDifficulty).map((d) => ({
      label: DIFFICULTY[d.difficulty].name,
      value: d.completion,
      valueText: `${d.completion}%`,
      sub: `Lesson ${d.lessonDone} of ${d.lessonTotal} stages · ${d.mastered} of ${d.questionTotal} questions mastered${d.attempts ? ` · ${d.accuracy}% accuracy` : ''}`,
    })),
    { title: 'Completion by level' },
  );

  stackedColumns($('chart-activity'), { days: p.activity, series: SERIES, title: 'Practice answers per day, last 14 days' });

  const practised = p.skills.filter((s) => s.attempts > 0);
  if (practised.length) {
    percentBars(
      $('chart-skills'),
      practised.map((s) => ({ label: s.name, value: s.accuracy, valueText: `${s.accuracy}%`, sub: `${s.correct} of ${s.attempts} correct` })),
      { title: 'Accuracy by skill' },
    );
  } else {
    $('chart-skills').replaceChildren(make('p', { className: 'muted small', text: 'Answer practice questions to see accuracy by skill.' }));
  }

  listInto('insights', 'insights-empty', p.insights, (i) => {
    const li = make('li', { className: i.tone });
    li.append(make('p', { text: i.text }), make('p', { className: 'evidence', text: i.evidence }));
    return li;
  });

  listInto('stages-done', 'stages-empty', p.stagesCompleted, (s) => {
    const li = make('li');
    const left = make('span');
    left.append(icon('check', 'icon icon-sm'), document.createTextNode(` ${DIFFICULTY[s.difficulty].name}: ${s.title}`));
    li.append(left, make('span', { className: 'muted', text: formatDate(s.date) }));
    return li;
  });

  listInto('runs', 'runs-empty', p.tutor.recent, (r) => {
    const li = make('li');
    li.append(make('span', { text: `${r.problem}: ${r.label}` }), make('span', { className: 'muted', text: `${r.hintsUsed} hints · ${formatDate(r.date)}` }));
    return li;
  });

  listInto('history', 'history-empty', p.history, (h) => {
    const tr = make('tr');
    [formatDate(h.date), h.order ? `#${h.order}` : h.questionId, DIFFICULTY[h.difficulty].name, h.skill].forEach((t) => tr.append(make('td', { text: t })));
    tr.append(make('td', { className: h.correct ? 'result-ok' : 'result-bad', text: h.correct ? 'Correct' : 'Incorrect' }));
    return tr;
  });
}

export async function showProgress() {
  setHidden($('progress-error'), true);
  try {
    last = await fetchProgress();
    render(last);
    const warning = !storageStatus.available
      ? 'Browser storage is unavailable (for example in some private windows), so progress lasts only until you close this tab.'
      : storageStatus.full
        ? 'Browser storage is full, so new progress is not being saved.'
        : storageStatus.recovered
          ? 'Some saved progress in this browser was damaged and has been safely ignored.'
          : '';
    if (warning) {
      $('progress-error').textContent = warning;
      setHidden($('progress-error'), false);
    }
  } catch (err) {
    $('progress-error').textContent = err.message;
    setHidden($('progress-error'), false);
    setHidden($('progress-body'), true);
    setHidden($('progress-empty'), true);
  }
}

// Redraw the activity chart at the new width; nothing else depends on size.
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (last && !last.empty && !$('view-progress').hidden) stackedColumns($('chart-activity'), { days: last.activity, series: SERIES, title: 'Practice answers per day, last 14 days' });
  }, 150);
});

/** Small summary for the Home page. */
export async function renderSnapshot(container) {
  try {
    const p = await fetchProgress();
    const o = p.overall;
    const list = make('ul', { className: 'snapshot-list' });
    const row = (text) => {
      const li = make('li');
      li.append(icon('check', 'icon'), document.createTextNode(text));
      return li;
    };
    if (p.empty) {
      container.replaceChildren(ring(0, 'No progress yet'), make('p', { className: 'muted', text: 'No activity yet. Start the lesson to begin tracking your progress.' }));
      return;
    }
    list.append(
      row(`${o.lessonDone} of ${o.lessonTotal} lesson stages`),
      row(`${o.mastered} of ${o.questionTotal} questions mastered`),
      row(o.attempts ? `${o.accuracy}% practice accuracy` : 'No practice answers yet'),
    );
    container.replaceChildren(ring(o.completion, `Total completion ${o.completion}%`), list);
  } catch {
    container.replaceChildren(make('p', { className: 'muted', text: 'Progress could not be loaded right now.' }));
  }
}
