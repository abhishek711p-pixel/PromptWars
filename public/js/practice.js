import { $, DIFFICULTY, api, make, setHidden } from './dom.js';
import { newQueue, submit, advance, currentId } from './practiceQueue.js';
import { state } from './state.js';
import { localProgress, storageStatus } from './localProgress.js';

/**
 * Practice for the active difficulty. The browser never sees answers: each
 * response goes to the server, which checks it, records it, and returns
 * feedback based on the learner's recorded results.
 */

const el = {
  level: $('practice-level'),
  stats: $('practice-stats'),
  body: $('question-body'),
  error: $('practice-error'),
};

let loadedFor = null;
let questions = [];
let byId = new Map();
let status = new Map(); // questionId -> { attempts, correct }
let queue = null;
let shownAt = 0;
let filter = 'all';
let search = '';
let onSelectLevel = () => {};

const FILTERS = [
  ['all', 'All'],
  ['not-started', 'Not started'],
  ['in-progress', 'In progress'],
  ['completed', 'Completed'],
];

function stateOf(id) {
  const s = status.get(id);
  if (!s) return 'not-started';
  return s.correct > 0 ? 'completed' : 'in-progress';
}

/** Question bank: level cards, filters, search and rows. Rows open a question in the practice card. */
function renderBank() {
  $('bank-levels').replaceChildren(
    ...Object.entries(DIFFICULTY).map(([id, d]) => {
      const done = [...localProgress.practiceStatus(id).values()].filter((s) => s.correct > 0).length;
      const btn = make('button', { className: 'bank-level', attrs: { type: 'button', 'aria-pressed': String(id === loadedFor) } });
      const head = make('span', { className: 'bank-level-head' });
      head.append(make('strong', { text: d.name }), make('span', { className: 'count', text: `${done}/${d.questions}` }));
      const track = make('span', { className: 'mini-track', attrs: { 'aria-hidden': 'true' } });
      const fill = make('span');
      fill.style.width = `${(done / d.questions) * 100}%`;
      track.append(fill);
      btn.append(head, make('span', { className: 'muted small', text: `${d.questions - done} remaining` }), track);
      btn.addEventListener('click', () => onSelectLevel(id));
      return btn;
    }),
  );
  $('bank-filters').replaceChildren(
    ...FILTERS.map(([id, label]) => {
      const b = make('button', { className: 'chip-btn', text: label, attrs: { type: 'button', 'aria-pressed': String(filter === id) } });
      b.addEventListener('click', () => {
        filter = id;
        renderBank();
      });
      return b;
    }),
  );
  const term = search.trim().toLowerCase();
  const rows = questions.filter(
    (q) => (filter === 'all' || stateOf(q.id) === filter) && (!term || q.question.toLowerCase().includes(term) || q.topic.replace(/_/g, ' ').includes(term)),
  );
  const current = currentId(queue);
  const words = { 'not-started': 'Not started', 'in-progress': 'In progress', completed: 'Completed' };
  $('bank-list').replaceChildren(
    ...(rows.length
      ? rows.map((q) => {
          const st = stateOf(q.id);
          const btn = make('button', { className: 'bank-row', attrs: { type: 'button' } });
          if (q.id === current) btn.setAttribute('aria-current', 'true');
          const title = make('span', { className: 'bank-title' });
          title.append(make('strong', { text: q.question }), make('span', { text: `Question ${q.order} · ${q.topic.replace(/_/g, ' ')} · ${q.type === 'mcq' ? 'Multiple choice' : 'Typed answer'}` }));
          btn.append(make('span', { className: `bank-dot${st === 'completed' ? ' done' : st === 'in-progress' ? ' started' : ''}`, attrs: { 'aria-hidden': 'true' } }), title, make('span', { className: 'bank-status', text: words[st] }));
          btn.addEventListener('click', () => {
            queue = { ...queue, queue: [...queue.queue.slice(0, queue.position), q.id, ...queue.queue.slice(queue.position)] };
            renderQuestion();
            el.body.querySelector('button, input, select')?.focus();
          });
          const li = make('li');
          li.append(btn);
          return li;
        })
      : [make('li', { className: 'bank-empty muted', text: 'No questions match this filter.' })]),
  );
}

function showError(message) {
  el.error.textContent = message;
  setHidden(el.error, !message);
}

function renderStats() {
  const rows = [...status.values()];
  const attempts = rows.reduce((t, r) => t + r.attempts, 0);
  const correct = rows.reduce((t, r) => t + r.correct, 0);
  const mastered = rows.filter((r) => r.correct > 0).length;
  const tiles = [
    ['Questions attempted', `${rows.length} of ${questions.length}`],
    ['Correct answers', correct],
    ['Incorrect attempts', attempts - correct],
    ['Completed', `${mastered} of ${questions.length}`],
  ];
  el.stats.replaceChildren(
    ...tiles.map(([k, v]) => {
      const d = make('div');
      d.append(make('dt', { text: k }), make('dd', { text: String(v) }));
      return d;
    }),
  );
}

function arrayStrip(array) {
  const ol = make('ol', { className: 'array', attrs: { 'aria-label': `Array: ${array.join(', ')}` } });
  array.forEach((v, i) => {
    const li = make('li');
    li.append(make('span', { className: 'cell-value', text: String(v) }), make('span', { className: 'cell-index', text: String(i) }));
    ol.append(li);
  });
  return ol;
}

function hintsBlock(q) {
  const wrap = make('div', { className: 'hints' });
  const list = make('div', { attrs: { 'aria-live': 'polite' } });
  let shown = 0;
  const btn = make('button', { className: 'link-btn', text: 'Show a hint', attrs: { type: 'button' } });
  btn.addEventListener('click', () => {
    list.append(make('p', { className: 'hint-text', text: `Hint ${shown + 1}: ${q.hints[shown]}` }));
    shown += 1;
    if (shown >= q.hints.length) btn.remove();
    else btn.textContent = 'Show another hint';
  });
  if (q.hints?.length) wrap.append(btn);
  wrap.append(list);
  return wrap;
}

function feedbackBlock(result) {
  const box = make('div', { className: `feedback${result.correct ? ' ok' : ''}`, attrs: { role: 'status' } });
  const [first, ...rest] = result.feedback;
  box.append(make('strong', { text: first }));
  const list = make('ul');
  rest.forEach((line) => list.append(make('li', { text: line })));
  box.append(list);
  box.append(make('p', { className: 'answer-line', text: `Answer: ${result.answer}` }));
  box.append(make('p', { text: result.explanation }));
  if (!result.correct) box.append(make('p', { className: 'saved-note', text: 'This question comes back after two others so you can try it again.' }));
  if (!result.savedLocally) box.append(make('p', { className: 'saved-note', text: 'Browser storage is unavailable, so this answer was checked but not saved.' }));

  const actions = make('div', { className: 'actions' });
  const again = make('button', { className: 'btn btn-quiet', text: 'Try again', attrs: { type: 'button' } });
  again.addEventListener('click', () => renderQuestion());
  const next = make('button', { className: 'btn btn-primary', text: 'Next question', attrs: { type: 'button' } });
  next.addEventListener('click', () => {
    queue = advance(queue);
    renderQuestion();
  });
  actions.append(again, next);
  return [box, actions, next];
}

async function sendAnswer(q, response, onDone) {
  showError('');
  try {
    const result = await api(`/api/practice/${q.difficulty}/attempts`, {
      method: 'POST',
      body: { questionId: q.id, response, timeMs: Math.round(performance.now() - shownAt) },
    });
    result.savedLocally = localProgress.recordAttempt({ difficulty: q.difficulty, questionId: q.id, topic: q.topic, correct: result.correct, timeMs: performance.now() - shownAt });
    const s = status.get(q.id) ?? { attempts: 0, correct: 0 };
    status.set(q.id, { attempts: s.attempts + 1, correct: s.correct + (result.correct ? 1 : 0) });
    queue = submit(queue, q.id, result.correct);
    renderStats();
    renderBank();
    onDone(result);
  } catch (err) {
    showError(err.message);
    onDone(null);
  }
}

function renderComplete() {
  renderBank();
  const box = make('div', { className: 'feedback ok' });
  box.append(
    make('strong', { text: `${DIFFICULTY[loadedFor].name} practice complete. ` }),
    document.createTextNode('Every question at this level has been answered correctly at least once.'),
  );
  const actions = make('div', { className: 'actions' });
  const again = make('button', { className: 'btn btn-primary', text: 'Practise this level again', attrs: { type: 'button' } });
  again.addEventListener('click', () => {
    queue = newQueue(questions.map((q) => q.id));
    renderQuestion();
  });
  const progress = make('a', { className: 'btn btn-quiet', text: 'See your progress', attrs: { href: '#progress' } });
  actions.append(again, progress);
  el.body.replaceChildren(box, actions);
}

function renderQuestion() {
  const id = currentId(queue);
  if (!id) {
    renderComplete();
    return;
  }
  const q = byId.get(id);
  shownAt = performance.now();
  renderBank();
  const wrap = make('div');
  const meta = make('div', { className: 'q-meta' });
  meta.append(
    make('span', { className: 'chip chip-blue', text: `Question ${q.order}` }),
    make('span', { className: 'chip', text: q.type === 'mcq' ? 'Multiple choice' : 'Type your answer' }),
  );
  if (queue.review) meta.append(make('span', { className: 'chip', text: 'Review round' }));
  const qText = make('p', { className: 'q-text', text: q.question, attrs: { id: `q-${q.id}` } });
  wrap.append(meta, qText);
  if (Array.isArray(q.array)) wrap.append(arrayStrip(q.array));

  if (q.type === 'mcq') {
    const list = make('ul', { className: 'options', attrs: { 'aria-labelledby': `q-${q.id}` } });
    q.options.forEach((opt) => {
      const btn = make('button', { className: 'option', text: `${opt.id}. ${opt.text}`, attrs: { type: 'button' } });
      btn.addEventListener('click', () => {
        const buttons = list.querySelectorAll('button');
        buttons.forEach((b) => (b.disabled = true));
        sendAnswer(q, opt.id, (result) => {
          if (!result) {
            buttons.forEach((b) => (b.disabled = false));
            return;
          }
          btn.classList.add(result.correct ? 'correct' : 'wrong');
          const [box, actions, next] = feedbackBlock(result);
          wrap.append(box, actions);
          next.focus();
        });
      });
      const li = make('li');
      li.append(btn);
      list.append(li);
    });
    wrap.append(list);
  } else {
    const form = make('form', { className: 'fields', attrs: { novalidate: '' } });
    q.fields.forEach((f) => {
      const field = make('div', { className: 'field' });
      const inputId = `f-${q.id}-${f.key}`;
      const label = make('label', { text: f.kind === 'list' ? `${f.label} (comma separated)` : f.label, attrs: { for: inputId } });
      let input;
      if (f.kind === 'boolean') {
        input = make('select');
        [['', 'Choose'], ['true', 'Yes'], ['false', 'No']].forEach(([v, t]) => {
          const o = make('option', { text: t });
          o.value = v;
          input.append(o);
        });
      } else {
        input = make('input', { attrs: { type: 'text', autocomplete: 'off', inputmode: f.kind === 'number' ? 'numeric' : 'text' } });
      }
      input.id = inputId;
      input.name = f.key;
      field.append(label, input);
      form.append(field);
    });
    const check = make('button', { className: 'btn btn-primary', text: 'Check answer', attrs: { type: 'submit' } });
    form.append(check);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      check.disabled = true;
      const response = Object.fromEntries(q.fields.map((f) => [f.key, form.elements[f.key].value]));
      sendAnswer(q, response, (result) => {
        if (!result) {
          check.disabled = false;
          return;
        }
        form.querySelectorAll('input, select').forEach((i) => (i.disabled = true));
        const [box, actions, next] = feedbackBlock(result);
        wrap.append(box, actions);
        next.focus();
      });
    });
    wrap.append(form);
  }
  wrap.append(hintsBlock(q));
  el.body.replaceChildren(wrap);
}

export async function showPractice() {
  if (loadedFor === state.difficulty && queue) return;
  const difficulty = state.difficulty;
  el.level.textContent = `${DIFFICULTY[difficulty].name} practice`;
  showError('');
  el.body.replaceChildren(make('p', { className: 'muted', text: 'Loading questions…' }));
  try {
    const data = await api(`/api/practice/${difficulty}`);
    if (difficulty !== state.difficulty) return;
    loadedFor = difficulty;
    questions = data.questions;
    byId = new Map(questions.map((q) => [q.id, q]));
    // Progress lives in this browser; the server copy is used only if browser storage is unavailable.
    status = storageStatus.available
      ? localProgress.practiceStatus(difficulty)
      : new Map(data.status.map((s) => [s.questionId, { attempts: s.attempts, correct: s.correct }]));
    queue = newQueue(
      questions.map((q) => q.id),
      new Set([...status].filter(([, s]) => s.correct > 0).map(([id]) => id)),
    );
    if (!storageStatus.available) showError('Browser storage is unavailable, so progress lasts only for this visit. Answers are still checked.');
    renderStats();
    renderQuestion();
  } catch (err) {
    showError(err.message);
    el.body.replaceChildren();
  }
}

export function initPractice(options) {
  onSelectLevel = options.onSelectLevel;
  // Debounced so typing does not rebuild the list on every keystroke.
  let timer;
  $('bank-search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      search = e.target.value;
      renderBank();
    }, 120);
  });
}

export function resetPractice() {
  loadedFor = null;
  queue = null;
}
