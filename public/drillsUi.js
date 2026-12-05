import { newSession, submit, advance, currentId, sessionStats, inputFields, checkAnswer } from './drills.js';
import { formatMs } from './analytics.js';

/**
 * Renders the MCQ and input drills for one level. MCQs come first, then the
 * input questions. Every answer offers "Try again" or "Next question", and a
 * wrong answer comes back a few questions later.
 */
const SAVE_KEY = 'midpoint-path-v1';

export function createDrills({ root, body, statsEl, trackEl, tabMcq, tabInput, onFinish, onUpdate = () => {} }) {
  let bank = [];
  let byId = {};
  let session = null;
  let shownAt = Date.now();
  let hintsShown = 0;

  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  async function load() {
    const res = await fetch('/questions.json');
    const data = await res.json();
    bank = data.questions;
    byId = Object.fromEntries(bank.map((q) => [q.id, q]));
  }

  function setTab(isMcq) {
    tabMcq.setAttribute('aria-selected', String(isMcq));
    tabInput.setAttribute('aria-selected', String(!isMcq));
  }

  function renderStats() {
    const s = sessionStats(session);
    statsEl.textContent = `Solved ${s.done} of ${s.total}  ·  Wrong answers ${s.wrong}  ·  Repeated ${s.repeats}  ·  Average time ${formatMs(s.avgMs)}`;
  }

  function arrayStrip(array) {
    const ol = make('ol', 'array drill-array');
    ol.setAttribute('aria-label', `Array: ${array.join(', ')}`);
    array.forEach((v, i) => {
      const li = make('li');
      li.append(make('span', 'cell-value', String(v)), make('span', 'cell-index', String(i)));
      ol.append(li);
    });
    return ol;
  }

  function feedback(q, correct) {
    const box = make('div', `feedback${correct ? ' ok' : ''}`);
    box.append(make('strong', '', correct ? 'Correct. ' : 'Not quite. '), document.createTextNode(q.explanation));
    if (!correct) box.append(make('p', 'hint-text', 'This question will come back in a few questions so you can try it again.'));
    const actions = make('div', 'drill-actions');
    const again = make('button', 'btn btn-quiet', 'Try again');
    again.type = 'button';
    again.addEventListener('click', () => renderQuestion());
    const next = make('button', 'btn btn-primary', 'Next question');
    next.type = 'button';
    next.addEventListener('click', () => {
      session = advance(session);
      save();
      renderQuestion();
    });
    actions.append(again, next);
    return [box, actions];
  }

  function hintButton(q, container) {
    const btn = make('button', 'link-btn', 'Show a hint');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      if (hintsShown < q.hints.length) {
        container.append(make('p', 'hint-text', `Hint ${hintsShown + 1}: ${q.hints[hintsShown]}`));
        hintsShown += 1;
      }
      if (hintsShown >= q.hints.length) btn.remove();
    });
    return btn;
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(session));
    } catch {
      /* storage blocked: progress lasts for this visit only */
    }
  }

  function record(q, correct) {
    session = submit(session, q.id, correct, Date.now() - shownAt);
    save();
    renderStats();
    onUpdate();
  }

  function renderQuestion() {
    const id = currentId(session);
    body.replaceChildren();
    hintsShown = 0;
    shownAt = Date.now();
    if (!id) {
      const done = make('div', 'feedback ok');
      done.append(make('strong', '', 'Path complete. '), document.createTextNode('Every question is mastered. Check your progress or try the tutor challenge.'));
      const go = make('button', 'btn btn-primary', 'See your progress');
      go.type = 'button';
      go.addEventListener('click', onFinish);
      const actions = make('div', 'drill-actions');
      actions.append(go);
      body.append(done, actions);
      return;
    }
    const q = byId[id];
    setTab(q.type === 'mcq');
    const wrap = make('div');
    wrap.append(make('p', 'drill-q', q.question));
    if (Array.isArray(q.array)) wrap.append(arrayStrip(q.array));
    const hints = make('div');

    if (q.type === 'mcq') {
      const list = make('ul', 'options');
      q.options.forEach((opt) => {
        const li = make('li');
        const btn = make('button', 'option', `${opt.id}. ${opt.text}`);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          const correct = checkAnswer(q, opt.id);
          record(q, correct);
          list.querySelectorAll('button').forEach((b) => {
            b.disabled = true;
          });
          btn.classList.add(correct ? 'correct' : 'wrong');
          wrap.append(...feedback(q, correct));
        });
        li.append(btn);
        list.append(li);
      });
      wrap.append(list);
    } else {
      const form = make('form', 'fields');
      const fields = inputFields(q);
      fields.forEach((f) => {
        const field = make('div', 'field');
        const inputId = `f-${q.id}-${f.key}`;
        const label = make('label', '', f.kind === 'list' ? `${f.key} (comma separated)` : f.key === 'value' ? 'Your answer' : f.key);
        label.htmlFor = inputId;
        let input;
        if (f.kind === 'boolean') {
          input = make('select');
          [['', 'Choose'], ['true', 'Yes'], ['false', 'No']].forEach(([v, t]) => {
            const o = make('option', '', t);
            o.value = v;
            input.append(o);
          });
        } else {
          input = make('input');
          input.type = f.kind === 'number' ? 'number' : 'text';
          input.autocomplete = 'off';
        }
        input.id = inputId;
        input.name = f.key;
        field.append(label, input);
        form.append(field);
      });
      const check = make('button', 'btn btn-primary', 'Check answer');
      check.type = 'submit';
      form.append(check);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const response = Object.fromEntries(fields.map((f) => [f.key, form.elements[f.key].value]));
        const correct = checkAnswer(q, response);
        record(q, correct);
        check.disabled = true;
        wrap.append(...feedback(q, correct));
      });
      wrap.append(form);
    }
    wrap.append(hintButton(q, hints), hints);
    body.append(wrap);
  }

  function jumpTo(isMcq) {
    if (!session) return;
    const idx = session.queue.findIndex((id, i) => i >= 0 && (byId[id].type === 'mcq') === isMcq && !session.results[id]?.solved);
    if (idx >= 0) {
      session = { ...session, position: idx };
      renderQuestion();
    }
  }

  tabMcq.addEventListener('click', () => jumpTo(true));
  tabInput.addEventListener('click', () => jumpTo(false));

  return {
    load,
    start(track, trackName) {
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(SAVE_KEY));
      } catch {
        saved = null;
      }
      session = saved && saved.track === track ? saved : newSession(bank, track);
      trackEl.textContent = `· ${trackName}`;
      root.hidden = false;
      renderStats();
      renderQuestion();
    },
    getSession: () => session,
    getBank: () => byId,
    reset(track, trackName) {
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch {
        /* ignore */
      }
      session = newSession(bank, track);
      trackEl.textContent = trackName ? `· ${trackName}` : '';
      renderStats();
      renderQuestion();
      onUpdate();
    },
    show() {
      root.hidden = false;
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  };
}
