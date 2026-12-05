import { $, api, setHidden } from './dom.js';
import { renderLevelOptions } from './levels.js';
import { prefs, state } from './state.js';

/** Settings: level, motion and voice preferences, and clearing this session's data. */

export function applyPrefs() {
  document.documentElement.classList.toggle('reduce-motion', prefs.get('reduce-motion', false));
  const voice = prefs.get('voice', true);
  document.querySelector('.narration').hidden = !voice;
}

export function shortStorageText(storage) {
  if (!storage.available) return 'Storage unavailable';
  return storage.persistent ? 'Progress saved' : 'Progress kept until restart';
}

export function storageText(storage) {
  if (!storage.available) return 'Progress storage is unavailable right now. Learning works, but new progress is not saved.';
  if (!storage.persistent) return 'Development mode: progress is kept in server memory and is lost when the server restarts.';
  return 'Progress is saved in the database and linked to this browser.';
}

export function initSettings({ onCleared }) {
  const motion = $('pref-motion');
  const voice = $('pref-voice');
  motion.checked = prefs.get('reduce-motion', false);
  voice.checked = prefs.get('voice', true);
  motion.addEventListener('change', () => {
    prefs.set('reduce-motion', motion.checked);
    applyPrefs();
  });
  voice.addEventListener('change', () => {
    prefs.set('voice', voice.checked);
    applyPrefs();
  });

  const clear = $('clear-data');
  const cancel = $('clear-cancel');
  const status = $('clear-status');
  let confirming = false;
  const reset = () => {
    confirming = false;
    clear.textContent = 'Clear my progress';
    clear.classList.remove('confirming');
    setHidden(cancel, true);
  };
  cancel.addEventListener('click', () => {
    reset();
    clear.focus();
  });
  clear.addEventListener('click', async () => {
    if (!confirming) {
      confirming = true;
      clear.textContent = 'Yes, clear everything';
      clear.classList.add('confirming');
      setHidden(cancel, false);
      status.textContent = 'This deletes your lessons, answers, tutor runs and custom questions for this session. It cannot be undone.';
      return;
    }
    clear.disabled = true;
    try {
      await api('/api/session/data', { method: 'DELETE' });
      status.textContent = 'Your progress has been cleared.';
      onCleared();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      clear.disabled = false;
      reset();
    }
  });
}

export function showSettings({ onSelectLevel }) {
  renderLevelOptions($('settings-levels'), state.difficulty, onSelectLevel);
  $('storage-detail').textContent = storageText(state.storage);
}
