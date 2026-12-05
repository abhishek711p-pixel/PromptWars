/**
 * Binary Learners: browser entry point. The server owns all progress and
 * every assessment; this file wires the views together.
 */
import { $, DIFFICULTY, api } from './js/dom.js';
import { setState, state, subscribe } from './js/state.js';
import { initShell } from './js/shell.js';
import { initHome, showHome } from './js/home.js';
import { initLearn, leaveLearn, resetLearn, showLearn } from './js/learn.js';
import { initPractice, resetPractice, showPractice } from './js/practice.js';
import { initTutor, showTutor, startCustomRun } from './js/tutor.js';
import { initCustom, showCustom } from './js/custom.js';
import { showProgress } from './js/progress.js';
import { applyPrefs, initSettings, shortStorageText, showSettings } from './js/settings.js';
import { localProgress } from './js/localProgress.js';

let shell;

async function selectLevel(difficulty) {
  if (difficulty === state.difficulty) return;
  setState({ difficulty });
  localProgress.setDifficulty(difficulty);
  const note = $('level-saved');
  try {
    const res = await api('/api/session/difficulty', { method: 'PUT', body: { difficulty } });
    note.textContent = res.saved ? `${DIFFICULTY[difficulty].name} selected. Your other levels keep their progress.` : 'Level changed for this visit, but it could not be saved.';
  } catch (err) {
    note.textContent = err.message;
  }
}

const onView = (view) => {
  if (view !== 'learn') leaveLearn();
  const views = {
    home: () => showHome({ onSelectLevel: selectLevel }),
    learn: showLearn,
    practice: showPractice,
    challenge: showTutor,
    custom: showCustom,
    progress: showProgress,
    settings: () => showSettings({ onSelectLevel: selectLevel }),
  };
  views[view]?.();
};

subscribe((s, changed) => {
  if (changed.includes('difficulty')) {
    $('sidebar-level').textContent = DIFFICULTY[s.difficulty].name;
    resetLearn();
    resetPractice();
    // Re-render the level pickers in place so the radio state is current.
    const visible = document.querySelector('.view:not([hidden])')?.dataset.viewName;
    if (visible === 'home' || visible === 'settings') onView(visible);
  }
  if (changed.includes('storage')) $('storage-note').textContent = shortStorageText();
});

(async function init() {
  applyPrefs();
  initHome();
  initLearn();
  initPractice({
    onSelectLevel: async (d) => {
      await selectLevel(d);
      showPractice();
    },
  });
  initCustom({
    onStart: async (result) => {
      await startCustomRun(result);
      shell.go('challenge');
    },
  });
  initSettings({
    onCleared: () => {
      setState({ difficulty: 'easy' });
      resetLearn();
      resetPractice();
    },
  });
  shell = initShell({ onView });

  try {
    const [session, info] = await Promise.all([api('/api/session'), api('/api/problem')]);
    // The browser's saved level wins; it survives server restarts.
    const difficulty = localProgress.difficulty() ?? session.difficulty;
    setState({ difficulty, storage: session.storage });
    $('storage-note').textContent = shortStorageText();
    $('sidebar-level').textContent = DIFFICULTY[difficulty].name;
    initTutor(info);
  } catch {
    $('storage-note').textContent = 'Could not reach the server. Please refresh.';
  }
  shell.start();
})();
