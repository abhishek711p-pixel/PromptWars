/**
 * Browser client. Holds only the signed run token and renders what the
 * server returns. All limits are enforced on the server; the UI just
 * reflects them. Every piece of text is inserted with textContent.
 */

import { STORAGE_KEY, emptyStats, recordRun, summarise, nextSuggestion, compareWithPrevious, formatMs } from './analytics.js';
import { buildFrames } from './learn.js';
import { createDrills } from './drillsUi.js';

const $ = (id) => document.getElementById(id);

const el = {
  array: $('problem-array'),
  target: $('problem-target'),
  checklist: $('problem-checklist'),
  turnsUsed: $('turns-used'),
  turnsMax: $('turns-max'),
  hintsUsed: $('hints-used'),
  hintsMax: $('hints-max'),
  statusNote: $('status-note'),
  showSolution: $('show-solution'),
  newRun: $('new-run'),
  log: $('log'),
  thinking: $('thinking'),
  error: $('error'),
  result: $('result'),
  resultLabel: $('result-label'),
  resultReason: $('result-reason'),
  resultNext: $('result-next'),
  solution: $('solution'),
  solutionRows: $('solution-rows'),
  stepperArray: $('stepper-array'),
  stepperText: $('stepper-text'),
  stepPrev: $('step-prev'),
  stepNext: $('step-next'),
  stepCount: $('step-count'),
  solutionFinal: $('solution-final'),
  composer: $('composer'),
  answer: $('answer'),
  send: $('send'),
  charCount: $('char-count'),
  miniProblem: $('mini-problem'),
  levelButtons: $('level-buttons'),
  levelsNote: $('levels-note'),
  welcome: $('welcome-text'),
  learn: $('learn'),
  learnArray: $('learn-array'),
  learnTarget: $('learn-target'),
  learnLeft: $('learn-left'),
  learnCount: $('learn-count'),
  learnCaption: $('learn-caption'),
  learnFrameTitle: $('learn-frame-title'),
  narrPlay: $('narr-play'),
  narrPause: $('narr-pause'),
  narrReplay: $('narr-replay'),
  narrNote: $('narr-note'),
  learnStep: $('learn-step'),
  learnPrev: $('learn-prev'),
  learnNext: $('learn-next'),
  openLearn: $('open-learn'),
  skipLearn: $('skip-learn'),
  decisions: { equal: $('dec-equal'), smaller: $('dec-smaller'), larger: $('dec-larger') },
  stats: $('stats'),
  levelStats: $('level-stats'),
  suggest: $('suggest'),
  suggestReason: $('suggest-reason'),
  suggestBtn: $('suggest-btn'),
  resetProgress: $('reset-progress'),
  resultCompare: $('result-compare'),
  onboarding: $('onboarding'),
  skipOnboarding: $('skip-onboarding'),
  navTutor: $('nav-tutor'),
  navOfficial: $('nav-official'),
  startLearning: $('start-learning'),
  tutorLayout: $('tutor-layout'),
};

const TRACK_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
let track = null;

const drills = createDrills({
  root: $('drills'),
  body: $('drill-body'),
  statsEl: $('drill-stats'),
  trackEl: $('drills-track'),
  tabMcq: $('tab-mcq'),
  tabInput: $('tab-input'),
  onFinish: () => goToTutor(),
});

function goToTutor() {
  el.tutorLayout.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.answer.focus({ preventScroll: true });
}

let token = null;
let problem = null;
let catalogue = [];
let defaultChecklist = [];
let currentId = 'official';
let busy = false;
let runStartedAt = Date.now();
let usedShowSolution = false;

/* ---------- Analytics (browser only) ---------- */

function loadStats() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? emptyStats();
  } catch {
    return emptyStats();
  }
}

function saveStats(stats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    /* storage unavailable: analytics stay in memory for this visit */
  }
}

let stats = loadStats();
const levelName = (id) => catalogue.find((p) => p.id === id)?.label ?? id;

function renderStats() {
  if (!el.stats) return; // the progress card is not part of the current layout
  const sum = summarise(stats);
  const items = [
    ['Runs', sum.total],
    ['Solved', sum.solved],
    ['Accuracy', `${sum.accuracy}%`],
    ['Wrong tries', sum.wrong],
    ['Repeats', sum.repeats],
    ['Avg time', formatMs(sum.avgMs)],
  ];
  el.stats.replaceChildren(
    ...items.map(([k, v]) => {
      const d = make('div');
      d.append(make('dt', { text: k }), make('dd', { text: String(v) }));
      return d;
    }),
  );
  el.levelStats.replaceChildren(
    ...catalogue
      .filter((p) => sum.byLevel[p.id])
      .map((p) => {
        const l = sum.byLevel[p.id];
        const li = make('li');
        li.append(
          make('span', { text: levelName(p.id) }),
          make('span', { text: `${l.solved}/${l.attempts} solved${l.bestMs !== null ? `, best ${formatMs(l.bestMs)}` : ''}` }),
        );
        return li;
      }),
  );
  const next = catalogue.length ? nextSuggestion(stats) : null;
  if (next && sum.total > 0) {
    el.suggestReason.textContent = `${next.isRepeat ? 'Repeat' : 'Next'}: ${levelName(next.problemId)}. ${next.reason}`;
    el.suggestBtn.dataset.level = next.problemId;
    el.suggest.hidden = false;
  } else {
    el.suggest.hidden = true;
  }
}

function recordFinishedRun(state) {
  stats = recordRun(stats, {
    problemId: currentId,
    label: state.label,
    hints: state.hintsGiven,
    turnsUsed: state.turnsUsed,
    usedShowSolution,
    ms: Date.now() - runStartedAt,
  });
  saveStats(stats);
  const compare = compareWithPrevious(stats);
  el.resultCompare.textContent = compare ?? '';
  el.resultCompare.hidden = !compare;
  renderStats();
}

/* ---------- Learn walkthrough ---------- */

function burst() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const host = $('burst');
  const colours = ['#2ad1b2', '#ff6aa0', '#f6b31f', '#3ee08a', '#5a3ee0'];
  host.replaceChildren(
    ...Array.from({ length: 18 }, (_, i) => {
      const piece = document.createElement('i');
      const angle = (i / 18) * Math.PI * 2;
      piece.style.setProperty('--dx', `${Math.cos(angle) * (90 + (i % 3) * 30)}px`);
      piece.style.setProperty('--dy', `${Math.sin(angle) * (70 + (i % 4) * 20)}px`);
      piece.style.background = colours[i % colours.length];
      return piece;
    }),
  );
}

let learnFrames = [];
let learnIndex = 0;
let learnExample = null;

function renderLearnFrame() {
  const f = learnFrames[learnIndex];
  const n = learnExample.array.length;
  el.learnArray.replaceChildren(
    ...learnExample.array.map((value, index) => {
      const item = make('li');
      if (f.low !== null && (index < f.low || index > f.high)) item.classList.add('out');
      if (index === f.mid) item.classList.add(f.found ? 'found' : 'mid');
      const cell = make('span', { className: 'cell-value', text: String(value) });
      cell.style.setProperty('--hue', String(hueFor(index, n)));
      item.append(cell, make('span', { className: 'cell-index', text: String(index) }));
      const marker = make('span', { className: 'cell-marker' });
      [[index === f.low, 'low'], [index === f.mid && !f.found, 'mid'], [index === f.high, 'high']].forEach(([on, name]) => {
        if (on) {
          marker.classList.add(`has-${name}`);
          marker.append(make('span', { className: `tagchip tag-${name}`, text: name }));
        }
      });
      item.append(marker);
      return item;
    }),
  );
  const bar = $('range-bar');
  if (f.low === null || f.high < f.low) {
    bar.style.width = f.low === null ? '100%' : '0%';
    bar.style.left = '0%';
  } else {
    bar.style.left = `${(f.low / n) * 100}%`;
    bar.style.width = `${((f.high - f.low + 1) / n) * 100}%`;
  }
  if (f.found && !f.final) burst();
  el.learnLeft.textContent = String(f.left);
  el.learnCount.textContent = String(f.count);
  el.learnCaption.textContent = f.caption;
  el.learnFrameTitle.textContent = f.title ?? '';
  for (const [key, node] of Object.entries(el.decisions)) {
    node.classList.toggle('taken', f.decision === key);
    node.classList.toggle('dim', Boolean(f.decision) && f.decision !== key);
  }
  el.learnStep.textContent = `Step ${learnIndex + 1} of ${learnFrames.length}`;
  el.learnPrev.disabled = learnIndex === 0 && !f.final;
  el.learnPrev.textContent = f.final ? 'Try again' : 'Back';
  el.learnNext.textContent = f.final ? 'Try it yourself' : 'Next';
}

let runActive = false;

function openLearn() {
  if (!learnFrames.length) return;
  if (currentId === 'official' && runActive) {
    showError('The walkthrough uses the official problem, so it is locked while you are solving it. Finish this run or choose Easy, Medium or Hard first.');
    return;
  }
  learnIndex = 0;
  el.learn.hidden = false;
  renderLearnFrame();
  el.learn.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- Voice narration (browser speech, never autoplays) ---------- */

const speech = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let narrating = false;

function stopNarration() {
  narrating = false;
  if (speech) speech.cancel();
  el.narrPause.disabled = true;
  el.narrPlay.textContent = 'Play with voice';
}

function speakCurrent() {
  if (!speech || !narrating) return;
  const f = learnFrames[learnIndex];
  const utter = new SpeechSynthesisUtterance(`${f.title ?? ''}. ${f.caption}`);
  utter.rate = 0.95;
  utter.lang = 'en-IN';
  utter.onend = () => {
    if (!narrating) return;
    if (learnFrames[learnIndex].final) {
      stopNarration();
      return;
    }
    learnIndex += 1;
    renderLearnFrame();
    speakCurrent();
  };
  speech.cancel();
  speech.speak(utter);
}

function setupNarration() {
  if (!speech) {
    [el.narrPlay, el.narrPause, el.narrReplay].forEach((b) => {
      b.hidden = true;
    });
    el.narrNote.textContent = 'Voice narration is not available in this browser.';
    return;
  }
  el.narrPlay.addEventListener('click', () => {
    if (narrating && speech.paused) {
      speech.resume();
      el.narrPlay.textContent = 'Playing';
      el.narrPause.disabled = false;
      return;
    }
    narrating = true;
    el.narrPlay.textContent = 'Playing';
    el.narrPause.disabled = false;
    speakCurrent();
  });
  el.narrPause.addEventListener('click', () => {
    if (!narrating) return;
    speech.pause();
    el.narrPlay.textContent = 'Resume';
    el.narrPause.disabled = true;
  });
  el.narrReplay.addEventListener('click', () => {
    stopNarration();
    learnIndex = 0;
    renderLearnFrame();
    narrating = true;
    el.narrPlay.textContent = 'Playing';
    el.narrPause.disabled = false;
    speakCurrent();
  });
}

function closeLearn() {
  stopNarration();
  el.learn.hidden = true;
  learnCompleted = true;
  if (lastState) renderJourney(lastState);
  try {
    localStorage.setItem('bst-learn-seen', '1');
  } catch {
    /* ignore */
  }
  el.answer.focus();
}
const initialLog = el.log.innerHTML;

const ACTION_TAGS = {
  hint: (t) => `Hint ${t.hintLevel}`,
  clarify: () => 'Question',
  redirect: () => 'Back on track',
  encourage: () => 'Try again',
  summary: () => 'Summary',
  reveal_solution: () => 'Solution',
};

/** Sorted arrays read as a smooth blue to amber gradient. */
function hueFor(index, length) {
  // 212 (blue) through violet and pink to 30 (amber), wrapping past 360.
  return Math.round(212 + (178 * index) / Math.max(1, length - 1)) % 360;
}

function make(tag, { className, text } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function api(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

function renderArray(container, array, { target, low, high, mid, markers = false } = {}) {
  container.replaceChildren();
  array.forEach((value, index) => {
    const item = make('li');
    if (value === target) item.classList.add('is-target');
    if (low !== undefined && (index < low || index > high)) item.classList.add('out');
    if (index === mid) item.classList.add('mid');
    const cell = make('span', { className: 'cell-value', text: String(value) });
    cell.style.setProperty('--hue', String(hueFor(index, array.length)));
    item.append(cell);
    item.append(make('span', { className: 'cell-index', text: String(index) }));
    if (markers) {
      const tags = [index === low && 'L', index === mid && 'M', index === high && 'H'].filter(Boolean).join(' ');
      item.append(make('span', { className: 'cell-marker', text: tags }));
    }
    item.setAttribute('aria-label', `index ${index}, value ${value}`);
    container.append(item);
  });
}

function renderProblem() {
  renderArray(el.array, problem.array, { target: problem.target });
  el.target.textContent = String(problem.target);
  const checklist = defaultChecklist.map((item, i) =>
    i === 3 && problem.id !== 'official' ? 'The final index of the target, or why the search ends without finding it.' : item,
  );
  el.checklist.replaceChildren(...checklist.map((item) => make('li', { text: item })));
  el.miniProblem.textContent = `Find ${problem.target} in [${problem.array.join(', ')}]`;
  el.welcome.textContent = `Take your time and write out how Binary Search would look for ${problem.target} in the array shown. Use the checklist as your guide. I will not give you the answer straight away, but I will help you get there.`;
  el.levelsNote.textContent =
    problem.id === 'official'
      ? 'You are on the official Concept Card problem. Pick Easy, Medium or Hard to practise another level.'
      : `${problem.label}: ${problem.level}. Switching level starts a new run.`;
}

function renderLevels() {
  el.levelButtons.replaceChildren(
    ...catalogue.filter((p) => p.id !== 'official').map((p) => {
      const btn = make('button', { className: 'level-btn', text: p.id === 'official' ? 'Official' : p.label });
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(p.id === currentId));
      btn.addEventListener('click', () => selectLevel(p.id));
      return btn;
    }),
  );
}

async function selectLevel(id, { force = false } = {}) {
  if (busy || (id === currentId && !force)) return;
  currentId = id;
  problem = catalogue.find((p) => p.id === id);
  renderLevels();
  renderProblem();
  try {
    await startRun();
    el.answer.focus();
  } catch {
    showError('Could not start a new run. Please refresh the page.');
  }
}

let learnCompleted = false;

function renderJourney(state) {
  const done = state.status !== 'active';
  const started = state.turnsUsed > 0;
  const set = (id, cls) => {
    const li = $(id);
    li.classList.remove('done', 'current');
    if (cls) li.classList.add(cls);
  };
  set('j-learn', learnCompleted ? 'done' : !started && !done ? 'current' : null);
  set('j-practice', done ? 'done' : started || learnCompleted ? 'current' : null);
  set('j-result', done ? 'current' : null);
}

let lastState = null;

function renderState(state) {
  lastState = state;
  renderJourney(state);
  el.turnsUsed.textContent = String(state.turnsUsed);
  el.turnsMax.textContent = String(state.maxTurns);
  el.hintsUsed.textContent = String(state.hintsGiven);
  el.hintsMax.textContent = String(state.maxHints);

  const ended = state.status !== 'active';
  const left = state.maxTurns - state.turnsUsed;
  el.statusNote.textContent = ended
    ? 'This run is over. Start a new run to try again.'
    : `${left} ${left === 1 ? 'turn' : 'turns'} left. Every message counts as one.${state.clarificationUsed ? ' A clarifying question was used, so only one hint is available.' : ''}`;

  el.answer.disabled = ended;
  el.composer.hidden = ended;
  el.send.disabled = ended || busy;
  el.showSolution.hidden = ended;
  el.newRun.hidden = !ended;
}

function addMessage(role, text, { tag, notice } = {}) {
  const article = make('article', { className: `msg msg-${role}` });
  const who = make('p', { className: 'msg-who', text: role === 'tutor' ? 'Tutor' : 'You' });
  if (tag) who.append(make('span', { className: 'tag', text: tag }));
  article.append(who, make('p', { className: 'msg-text', text }));
  if (notice) article.append(make('p', { className: 'notice', text: notice }));
  el.log.append(article);
  article.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

const DECISION_TEXT = {
  found: (s, target) => `${s.value} equals ${target}. Found.`,
  'go-right': (s, target) => `${target} is greater. Set low = ${s.nextLow}.`,
  'go-left': (s, target) => `${target} is smaller. Set high = ${s.nextHigh}.`,
};

function renderSolution(solution) {
  el.solutionRows.replaceChildren(
    ...solution.steps.map((s) => {
      const row = make('tr');
      [s.iteration, s.low, s.high, s.mid, s.value].forEach((v) => row.append(make('td', { className: 'num', text: String(v) })));
      row.append(make('td', { text: DECISION_TEXT[s.decision](s, solution.target) }));
      return row;
    }),
  );

  buildStepper(solution);

  el.solutionFinal.textContent = solution.index >= 0
    ? `Target ${solution.target} found at index ${solution.index}. Middle elements inspected: ${solution.inspected}.`
    : `Target ${solution.target} is not in the array.`;
  el.solution.hidden = false;
}

let stepper = { frames: [], index: 0 };

/** One frame per iteration, plus a closing frame explaining why the search stops. */
function buildStepper(solution) {
  const { steps, target, array, index } = solution;
  const frames = steps.map((s) => ({
    low: s.low,
    high: s.high,
    mid: s.mid,
    text: `Iteration ${s.iteration}: low = ${s.low}, high = ${s.high}, so mid = floor((${s.low} + ${s.high}) / 2) = ${s.mid}. array[${s.mid}] = ${s.value}. ${
      s.decision === 'found'
        ? `${s.value} equals ${target}, so the search stops here.`
        : s.decision === 'go-right'
          ? `${target} is greater than ${s.value}, so everything left of mid is discarded: low = ${s.nextLow}.`
          : `${target} is smaller than ${s.value}, so everything right of mid is discarded: high = ${s.nextHigh}.`
    }`,
  }));
  const last = steps.at(-1);
  frames.push(
    index >= 0
      ? { low: last.low, high: last.high, mid: index, text: `Done: ${target} is at index ${index}, after inspecting ${steps.length} middle element${steps.length === 1 ? '' : 's'}.` }
      : { low: last.nextLow, high: last.nextHigh, mid: -1, text: `Now low (${last.nextLow}) is greater than high (${last.nextHigh}), so the search range is empty: ${target} is not in the array (return -1).` },
  );
  stepper = { frames, index: 0, array };
  showFrame();
}

function showFrame() {
  const f = stepper.frames[stepper.index];
  renderArray(el.stepperArray, stepper.array, { low: f.low, high: f.high, mid: f.mid, markers: true });
  el.stepperText.textContent = f.text;
  el.stepCount.textContent = `Step ${stepper.index + 1} of ${stepper.frames.length}`;
  el.stepPrev.disabled = stepper.index === 0;
  el.stepNext.disabled = stepper.index === stepper.frames.length - 1;
}

el.stepPrev.addEventListener('click', () => {
  if (stepper.index > 0) {
    stepper.index -= 1;
    showFrame();
  }
});

el.stepNext.addEventListener('click', () => {
  if (stepper.index < stepper.frames.length - 1) {
    stepper.index += 1;
    showFrame();
  }
});

function renderSummary(summary) {
  const cls = {
    'Demonstrated Understanding': 'label-demonstrated',
    Developing: 'label-developing',
    'Getting Started': 'label-getting-started',
  }[summary.label];
  el.resultLabel.className = `label-badge ${cls || ''}`;
  el.resultLabel.textContent = summary.label;
  el.resultReason.textContent = summary.reason || '';
  el.resultNext.textContent = summary.nextStep || '';
  el.result.hidden = false;
}

function setBusy(value) {
  busy = value;
  el.thinking.hidden = !value;
  el.send.disabled = value;
  el.showSolution.disabled = value;
  el.levelButtons.querySelectorAll('button').forEach((b) => {
    b.disabled = value;
  });
  el.log.setAttribute('aria-busy', String(value));
}

function showError(message) {
  el.error.textContent = message;
  el.error.hidden = !message;
}

async function startRun() {
  showError('');
  runStartedAt = Date.now();
  usedShowSolution = false;
  el.resultCompare.hidden = true;
  const data = await api('/api/runs', { problemId: currentId });
  token = data.token;
  el.log.innerHTML = initialLog;
  el.welcome = $('welcome-text');
  renderProblem();
  el.result.hidden = true;
  el.solution.hidden = true;
  el.answer.value = '';
  el.charCount.textContent = '0';
  renderState(data.state);
  runActive = true;
}

function handleTurn(data, learnerText) {
  token = data.token;
  if (learnerText !== null) addMessage('learner', learnerText);
  const t = data.turn;
  addMessage('tutor', t.message, { tag: ACTION_TAGS[t.action]?.(t), notice: t.notice });
  if (data.solution) renderSolution(data.solution);
  if (data.summary) {
    renderSummary(data.summary);
    recordFinishedRun(data.state);
    el.result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.newRun.focus({ preventScroll: true });
  }
  renderState(data.state);
  runActive = data.state.status === 'active';
}

async function send(path, body, learnerText) {
  if (busy) return;
  showError('');
  setBusy(true);
  try {
    const data = await api(path, { token, ...body });
    handleTurn(data, learnerText);
  } catch (err) {
    showError(err.status === 409 || err.status === 400 ? `${err.message}` : 'The tutor could not respond. Please try again.');
  } finally {
    setBusy(false);
  }
}

el.composer.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = el.answer.value;
  el.answer.value = '';
  el.charCount.textContent = '0';
  send('/api/runs/turn', { message: text }, text.trim() || '(empty message)');
});

el.answer.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    el.composer.requestSubmit();
  }
});

el.answer.addEventListener('input', () => {
  el.charCount.textContent = String(el.answer.value.length);
});

el.showSolution.addEventListener('click', () => {
  usedShowSolution = true;
  send('/api/runs/solution', {}, 'Show solution');
});

el.newRun.addEventListener('click', async () => {
  try {
    await startRun();
    el.answer.focus();
  } catch {
    showError('Could not start a new run. Please refresh the page.');
  }
});

el.learnPrev.addEventListener('click', () => {
  stopNarration();
  if (learnFrames[learnIndex].final) {
    learnIndex = 0;
    renderLearnFrame();
    return;
  }
  if (learnIndex > 0) {
    learnIndex -= 1;
    renderLearnFrame();
  }
});
el.learnNext.addEventListener('click', () => {
  stopNarration();
  if (learnFrames[learnIndex].final) {
    closeLearn();
    if (currentId === 'official') selectLevel('medium', { force: true });
    goToTutor();
    return;
  }
  learnIndex += 1;
  renderLearnFrame();
});
el.openLearn.addEventListener('click', openLearn);
el.navTutor.addEventListener('click', goToTutor);
el.navOfficial.addEventListener('click', () => {
  stopNarration();
  el.learn.hidden = true;
  selectLevel('official', { force: true });
  goToTutor();
});
el.startLearning.addEventListener('click', async () => {
  el.onboarding.hidden = true;
  if (currentId === 'official') await selectLevel('medium', { force: true });
  openLearn();
});
el.skipOnboarding.addEventListener('click', () => {
  el.onboarding.hidden = true;
  stopNarration();
  el.learn.hidden = true;
  $('drills').hidden = true;
  selectLevel('official', { force: true });
  goToTutor();
});
el.skipLearn.addEventListener('click', () => {
  closeLearn();
  goToTutor();
});
el.suggestBtn?.addEventListener('click', () => {
  const id = el.suggestBtn.dataset.level;
  if (id) selectLevel(id, { force: true });
});
el.resetProgress?.addEventListener('click', () => {
  stats = emptyStats();
  saveStats(stats);
  renderStats();
});

(async function init() {
  try {
    const info = await api('/api/problem');
    catalogue = info.problems;
    defaultChecklist = info.responseShouldInclude;
    currentId = info.defaultProblemId;
    problem = catalogue.find((p) => p.id === currentId);
    renderLevels();
    renderProblem();
    renderStats();
    await startRun();
    await drills.load().catch(() => {});
    el.onboarding.hidden = false;
    try {
      learnExample = await api('/api/learn');
      el.learnTarget.textContent = String(learnExample.target);
      learnFrames = buildFrames(learnExample);
      setupNarration();
      let seen = false;
      try {
        seen = localStorage.getItem('bst-learn-seen') === '1';
      } catch {
        /* ignore */
      }
      void seen;
    } catch {
      el.openLearn.hidden = true;
    }
  } catch {
    showError('Could not load the tutor. Please refresh the page.');
  }
})();
