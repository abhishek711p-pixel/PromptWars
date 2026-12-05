import { $, api, setHidden } from './dom.js';
import { renderLevelOptions } from './levels.js';
import { prefs, state } from './state.js';
import { localProgress, storageStatus } from './localProgress.js';

/** Settings: level, motion and voice preferences, and clearing this session's data. */

export function applyPrefs() {
  document.documentElement.classList.toggle('reduce-motion', prefs.get('reduce-motion', false));
  const voice = prefs.get('voice', true);
  document.querySelector('.narration').hidden = !voice;
}

export function shortStorageText() {
  return storageStatus.available ? 'Progress saved in this browser' : 'Browser storage unavailable';
}

export function storageText() {
  if (!storageStatus.available) return 'Browser storage is unavailable (for example in some private windows), so progress lasts only until you close this tab.';
  return 'No database is used. Your progress is saved only in this browser on this device. It does not sync to other devices, and clearing your browser data erases it.';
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
      localProgress.clear();
      await api('/api/session/data', { method: 'DELETE' }).catch(() => {});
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
  $('storage-detail').textContent = storageText();
}
