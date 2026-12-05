import { $, api, make, scrollTo, setHidden } from './dom.js';
import { renderArray } from './arrayView.js';
import { localProgress } from './localProgress.js';

/**
 * Tutor Challenge. The browser holds only the signed run token and renders
 * what the server returns: every limit (turns, hints, clarification) and
 * every label is decided by the server's state machine.
 */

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
  resultSaved: $('result-saved'),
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
  banner: $('cv-banner'),
};

const welcomeTemplate = [...el.log.children].map((n) => n.cloneNode(true));

let official = null;
let checklist = [];
let problem = null;
let custom = null; // { customToken, problem } when running a learner's own question
let token = null;
let busy = false;
let started = false;

const ACTION_TAGS = {
  hint: (t) => `Hint ${t.hintLevel}`,
  clarify: () => 'Question',
  redirect: () => 'Back on track',
  encourage: () => 'Try again',
  summary: () => 'Summary',
  reveal_solution: () => 'Solution',
};

function showError(message) {
  el.error.textContent = message;
  setHidden(el.error, !message);
}

function renderProblem() {
  renderArray(el.array, problem.array, { label: `Sorted array ${problem.array.join(', ')}, indexes start at 0` });
  el.target.textContent = String(problem.target);
  const items = checklist.map((item, i) =>
    i === 3 && problem.id !== 'official' ? 'The final index of the target, or why the search ends without finding it.' : item,
  );
  el.checklist.replaceChildren(...items.map((item) => make('li', { text: item })));
  setHidden(el.banner, !custom);
}

function renderState(s) {
  el.turnsUsed.textContent = String(s.turnsUsed);
  el.turnsMax.textContent = String(s.maxTurns);
  el.hintsUsed.textContent = String(s.hintsGiven);
  el.hintsMax.textContent = String(s.maxHints);
  const ended = s.status !== 'active';
  const left = s.maxTurns - s.turnsUsed;
  el.statusNote.textContent = ended
    ? 'This run is over. Start a new run to try again.'
    : `${left} ${left === 1 ? 'turn' : 'turns'} left. Every message counts as one.${s.clarificationUsed ? ' A clarifying question was used, so only one hint is available.' : ''}`;
  el.answer.disabled = ended;
  setHidden(el.composer, ended);
  el.send.disabled = ended || busy;
  setHidden(el.showSolution, ended);
  setHidden(el.newRun, !ended);
}

function addMessage(role, text, { tag, notice } = {}) {
  const article = make('article', { className: `msg msg-${role}` });
  const who = make('p', { className: 'msg-who', text: role === 'tutor' ? 'Tutor' : 'You' });
  if (tag) who.append(make('span', { className: 'tag', text: tag }));
  article.append(who, make('p', { className: 'msg-text', text }));
  if (notice) article.append(make('p', { className: 'notice', text: notice }));
  el.log.append(article);
  scrollTo(article, 'nearest');
}

const DECISION_TEXT = {
  found: (s, target) => `${s.value} equals ${target}. Found.`,
  'go-right': (s, target) => `${target} is greater. Set low = ${s.nextLow}.`,
  'go-left': (s, target) => `${target} is smaller. Set high = ${s.nextHigh}.`,
};

let stepper = { frames: [], index: 0, array: [] };

function showFrame() {
  const f = stepper.frames[stepper.index];
  renderArray(el.stepperArray, stepper.array, { low: f.low, high: f.high, mid: f.mid, found: f.found, pointers: true });
  el.stepperText.textContent = f.text;
  el.stepCount.textContent = `Step ${stepper.index + 1} of ${stepper.frames.length}`;
  el.stepPrev.disabled = stepper.index === 0;
  el.stepNext.disabled = stepper.index === stepper.frames.length - 1;
}

function renderSolution(solution) {
  const { steps, target, array, index } = solution;
  el.solutionRows.replaceChildren(
    ...steps.map((s) => {
      const row = make('tr');
      [s.iteration, s.low, s.high, s.mid, s.value].forEach((v) => row.append(make('td', { className: 'num', text: String(v) })));
      row.append(make('td', { text: DECISION_TEXT[s.decision](s, target) }));
      return row;
    }),
  );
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
      ? { low: last.low, high: last.high, mid: index, found: true, text: `Done: ${target} is at index ${index}, after inspecting ${steps.length} middle element${steps.length === 1 ? '' : 's'}.` }
      : { low: last.nextLow, high: last.nextHigh, mid: null, text: `Now low (${last.nextLow}) is greater than high (${last.nextHigh}), so the search range is empty: ${target} is not in the array (return -1).` },
  );
  stepper = { frames, index: 0, array };
  showFrame();
  el.solutionFinal.textContent =
    index >= 0 ? `Target ${target} found at index ${index}. Middle elements inspected: ${solution.inspected}.` : `Target ${target} is not in the array.`;
  setHidden(el.solution, false);
}

function renderSummary(summary, saved) {
  const cls = { 'Demonstrated Understanding': 'label-demonstrated', Developing: 'label-developing', 'Getting Started': 'label-getting-started' }[summary.label];
  el.resultLabel.className = `label-badge ${cls ?? ''}`;
  el.resultLabel.textContent = summary.label;
  el.resultReason.textContent = summary.reason || '';
  el.resultNext.textContent = summary.nextStep || '';
  el.resultSaved.textContent = saved ? 'Saved to your progress in this browser.' : 'Browser storage is unavailable, so this run was not saved.';
  setHidden(el.result, false);
}

function setBusy(value) {
  busy = value;
  setHidden(el.thinking, !value);
  el.send.disabled = value;
  el.showSolution.disabled = value;
  el.log.setAttribute('aria-busy', String(value));
}

async function startRun() {
  showError('');
  problem = custom ? custom.problem : official;
  const data = await api('/api/runs', { method: 'POST', body: custom ? { problemId: 'custom', customToken: custom.customToken } : { problemId: 'official' } });
  token = data.token;
  el.log.replaceChildren(...welcomeTemplate.map((n) => n.cloneNode(true)));
  $('welcome-text').textContent = `Take your time and write out how Binary Search would look for ${problem.target} in the array shown. Use the checklist as your guide. I will not give you the answer straight away, but I will help you get there.`;
  renderProblem();
  setHidden(el.result, true);
  setHidden(el.solution, true);
  el.answer.value = '';
  el.charCount.textContent = '0';
  renderState(data.state);
  started = true;
}

async function send(path, body, learnerText) {
  if (busy) return;
  showError('');
  setBusy(true);
  try {
    const data = await api(path, { method: 'POST', body: { token, ...body }, timeoutMs: 60_000 });
    token = data.token;
    if (learnerText !== null) addMessage('learner', learnerText);
    const t = data.turn;
    addMessage('tutor', t.message, { tag: ACTION_TAGS[t.action]?.(t), notice: t.notice });
    if (data.solution) renderSolution(data.solution);
    if (data.summary) {
      const saved = localProgress.recordRun({ problemId: custom ? 'custom' : 'official', label: data.summary.label, hintsUsed: data.state.hintsGiven, turnsUsed: data.state.turnsUsed });
      renderSummary(data.summary, saved);
      scrollTo(el.result);
    }
    renderState(data.state);
    if (data.state.status !== 'active') el.newRun.focus({ preventScroll: true });
  } catch (err) {
    showError(err.status === 409 || err.status === 400 ? err.message : 'The tutor could not respond. Please try again.');
  } finally {
    setBusy(false);
  }
}

export function initTutor(info) {
  official = info.problems.find((p) => p.id === info.defaultProblemId);
  checklist = info.responseShouldInclude;
  problem = official;
  renderProblem();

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
  el.showSolution.addEventListener('click', () => send('/api/runs/solution', {}, 'Show solution'));
  el.newRun.addEventListener('click', () => startRun().then(() => el.answer.focus()).catch((err) => showError(err.message)));
  el.stepPrev.addEventListener('click', () => {
    stepper.index = Math.max(0, stepper.index - 1);
    showFrame();
  });
  el.stepNext.addEventListener('click', () => {
    stepper.index = Math.min(stepper.frames.length - 1, stepper.index + 1);
    showFrame();
  });
  $('cv-exit').addEventListener('click', () => {
    custom = null;
    startRun().catch((err) => showError(err.message));
  });
}

/** Starts a run the first time the view opens, so visiting other pages costs no tutor calls. */
export async function showTutor() {
  if (started) return;
  try {
    await startRun();
  } catch (err) {
    showError(err.message);
  }
}

/** Starts a run on a learner's own question (from Custom Question). */
export async function startCustomRun(result) {
  custom = { customToken: result.customToken, problem: { ...result.problem } };
  await startRun();
}
