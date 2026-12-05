import { $, DIFFICULTY, api, icon, make, setHidden } from './dom.js';
import { renderArray } from './arrayView.js';
import { state } from './state.js';
import { localProgress } from './localProgress.js';

/**
 * Learn: a stage-by-stage lesson for the active difficulty. Frames come from
 * the server, built from the same trace as the reference solution. Finishing
 * the last frame of a stage records it on the server; reopening the lesson
 * resumes at the first unfinished stage.
 */

const el = {
  level: $('learn-level'),
  title: $('learn-title'),
  summary: $('learn-summary'),
  stages: $('stage-list'),
  stageProgress: $('stage-progress'),
  error: $('learn-error'),
  frameTitle: $('frame-title'),
  array: $('learn-array'),
  rangeBar: $('range-bar'),
  srState: $('learn-state'),
  target: $('learn-target'),
  left: $('learn-left'),
  count: $('learn-count'),
  caption: $('learn-caption'),
  prev: $('learn-prev'),
  next: $('learn-next'),
  step: $('learn-step'),
  done: $('lesson-done'),
  play: $('narr-play'),
  pause: $('narr-pause'),
  narrNote: $('narr-note'),
  decisions: { equal: $('dec-equal'), smaller: $('dec-smaller'), larger: $('dec-larger') },
};

let lesson = null;
let loadedFor = null;
let completed = new Set();
let stageIndex = 0;
let frameIndex = 0;

const stage = () => lesson.stages[stageIndex];
const frame = () => stage().frames[frameIndex];

function renderStages() {
  el.stages.replaceChildren(
    ...lesson.stages.map((s, i) => {
      const done = completed.has(s.id);
      const btn = make('button', { className: `stage-btn${done ? ' done' : ''}`, attrs: { type: 'button' } });
      if (i === stageIndex) btn.setAttribute('aria-current', 'step');
      const num = make('span', { className: 'stage-num', attrs: { 'aria-hidden': 'true' } });
      if (done) num.append(icon('check'));
      else num.textContent = String(i + 1);
      btn.append(
        num,
        make('span', { className: 'visually-hidden', text: `Stage ${i + 1}: ` }),
        make('span', { className: 'stage-title', text: s.title }),
      );
      if (done) btn.append(make('span', { className: 'visually-hidden', text: ', completed' }));
      btn.addEventListener('click', () => {
        stopNarration();
        stageIndex = i;
        frameIndex = 0;
        render();
      });
      const li = make('li');
      li.append(btn);
      return li;
    }),
  );
  el.stageProgress.textContent = `${completed.size} of ${lesson.stages.length} stages completed`;
}

function render() {
  const f = frame();
  const n = f.array.length;
  renderStages();
  el.frameTitle.textContent = f.title;
  renderArray(el.array, f.array, { low: f.low, high: f.high, mid: f.mid, found: f.found, pointers: true });

  if (f.low === null) {
    el.rangeBar.style.left = '0%';
    el.rangeBar.style.width = '100%';
  } else if (f.high < f.low) {
    el.rangeBar.style.width = '0%';
  } else {
    el.rangeBar.style.left = `${(f.low / n) * 100}%`;
    el.rangeBar.style.width = `${((f.high - f.low + 1) / n) * 100}%`;
  }

  el.target.textContent = String(f.target);
  el.left.textContent = String(f.left);
  el.count.textContent = String(f.count);
  el.caption.textContent = f.caption;
  for (const [key, node] of Object.entries(el.decisions)) {
    node.classList.toggle('taken', f.decision === key);
    node.classList.toggle('dim', Boolean(f.decision) && f.decision !== key);
  }
  const parts = [f.low !== null ? `low ${f.low}` : null, f.mid !== null ? `mid ${f.mid}, value ${f.array[f.mid]}` : null, f.high !== null ? `high ${f.high}` : null].filter(Boolean);
  el.srState.textContent = `${f.title}. ${parts.join(', ')}`;

  const total = stage().frames.length;
  el.step.textContent = `Stage ${stageIndex + 1}, step ${frameIndex + 1} of ${total}`;
  el.prev.disabled = stageIndex === 0 && frameIndex === 0;
  const lastFrame = frameIndex === total - 1;
  const lastStage = stageIndex === lesson.stages.length - 1;
  el.next.textContent = lastFrame ? (lastStage ? 'Finish lesson' : 'Next stage') : 'Next';
  setHidden(el.done, !(lastStage && lastFrame && completed.has(stage().id)));
}

async function completeStage(id) {
  if (completed.has(id)) return;
  completed.add(id);
  if (!localProgress.completeStage(lesson.difficulty, id)) showError('This stage could not be saved in this browser. The lesson still works.');
  try {
    await api(`/api/lessons/${lesson.difficulty}/stages/${id}`, { method: 'POST' });
  } catch {
    /* the browser copy is the record; the server copy is optional */
  }
}

function showError(message) {
  el.error.textContent = message;
  setHidden(el.error, !message);
}

async function goNext() {
  const total = stage().frames.length;
  if (frameIndex < total - 1) {
    frameIndex += 1;
  } else {
    await completeStage(stage().id);
    if (stageIndex < lesson.stages.length - 1) {
      stageIndex += 1;
      frameIndex = 0;
    }
  }
  render();
  if (el.done.hidden === false) el.done.querySelector('a')?.focus();
}

function goPrev() {
  if (frameIndex > 0) frameIndex -= 1;
  else if (stageIndex > 0) {
    stageIndex -= 1;
    frameIndex = stage().frames.length - 1;
  }
  render();
}

/* Voice narration: browser speech only, never autoplays. */
const speech = 'speechSynthesis' in window ? window.speechSynthesis : null;
let narrating = false;

function stopNarration() {
  narrating = false;
  speech?.cancel();
  el.pause.disabled = true;
  el.play.textContent = 'Play with voice';
}

function speakCurrent() {
  if (!speech || !narrating) return;
  const f = frame();
  const utter = new SpeechSynthesisUtterance(`${f.title}. ${f.caption}`);
  utter.rate = 0.95;
  utter.lang = 'en-IN';
  utter.onend = async () => {
    if (!narrating) return;
    const atEnd = stageIndex === lesson.stages.length - 1 && frameIndex === stage().frames.length - 1;
    await goNext();
    if (atEnd) stopNarration();
    else speakCurrent();
  };
  speech.cancel();
  speech.speak(utter);
}

function setupNarration() {
  if (!speech) {
    el.play.hidden = true;
    el.pause.hidden = true;
    el.narrNote.textContent = 'Voice narration is not available in this browser.';
    return;
  }
  el.play.addEventListener('click', () => {
    if (narrating && speech.paused) {
      speech.resume();
    } else {
      narrating = true;
      speakCurrent();
    }
    el.play.textContent = 'Playing';
    el.pause.disabled = false;
  });
  el.pause.addEventListener('click', () => {
    if (!narrating) return;
    speech.pause();
    el.play.textContent = 'Resume';
    el.pause.disabled = true;
  });
}

export function initLearn() {
  setupNarration();
  el.next.addEventListener('click', () => {
    stopNarration();
    goNext();
  });
  el.prev.addEventListener('click', () => {
    stopNarration();
    goPrev();
  });
  // Arrow keys step through frames when focus is not in a form field.
  $('view-learn').addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select') || !lesson) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      el.next.click();
    } else if (e.key === 'ArrowLeft' && !el.prev.disabled) {
      e.preventDefault();
      el.prev.click();
    }
  });
}

/** Loads the lesson for the active difficulty (once per difficulty) and resumes it. */
export async function showLearn() {
  if (loadedFor === state.difficulty && lesson) {
    render();
    return;
  }
  stopNarration();
  showError('');
  const difficulty = state.difficulty;
  el.level.textContent = `${DIFFICULTY[difficulty].name} lesson`;
  try {
    const data = await api(`/api/lessons/${difficulty}`);
    if (difficulty !== state.difficulty) return;
    lesson = data.lesson;
    loadedFor = difficulty;
    completed = new Set([...data.completed, ...localProgress.completedStages(difficulty)]);
    const firstOpen = lesson.stages.findIndex((s) => !completed.has(s.id));
    stageIndex = firstOpen === -1 ? lesson.stages.length - 1 : firstOpen;
    frameIndex = 0;
    el.title.textContent = lesson.title;
    el.summary.textContent = lesson.summary;
    render();
  } catch (err) {
    showError(err.message);
  }
}

export function leaveLearn() {
  stopNarration();
}

export function resetLearn() {
  loadedFor = null;
}

