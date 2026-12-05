import { $, api, make, scrollTo, setHidden } from './dom.js';
import { renderArray } from './arrayView.js';

/**
 * Custom Question: the learner pastes their own Binary Search question. The
 * server validates the array and target in code, the AI writes the teaching
 * notes, and the question is saved to the learner's session.
 */

const el = {
  form: $('cv-form'),
  question: $('cv-question'),
  reference: $('cv-reference'),
  instructions: $('cv-instructions'),
  count: $('cv-qcount'),
  analyse: $('cv-analyse'),
  clear: $('cv-clear'),
  status: $('cv-status'),
  reject: $('cv-reject'),
  rejectText: $('cv-reject-text'),
  preview: $('cv-preview'),
  recent: $('cv-recent'),
  recentEmpty: $('cv-recent-empty'),
};

const REF_TEXT = {
  agrees: 'Your reference answer agrees with the verified steps.',
  disagrees: 'Your reference answer does not match the verified steps. The tutor follows the verified steps, so work through it carefully.',
  unclear: 'The tutor could not read a final answer from your reference, so it uses the verified steps.',
};

let result = null;

function clearInvalid() {
  el.question.removeAttribute('aria-invalid');
  el.question.setAttribute('aria-describedby', 'cv-qhelp');
}

function renderPreview(r) {
  clearInvalid();
  setHidden(el.reject, true);
  setHidden(el.preview, false);
  $('cv-task').textContent = r.problem.task;
  renderArray($('cv-array'), r.problem.array, { low: r.firstStep.low, high: r.firstStep.high, pointers: true });
  $('cv-target').textContent = String(r.problem.target);
  const note = r.truncated ? ' Your text was long, so only the first 8000 characters were read.' : '';
  $('cv-mode').textContent =
    r.mode === 'ai'
      ? `Read by the AI tutor. The array and target were checked by code.${note}`
      : `The AI tutor is unavailable, so this preview uses built-in teaching notes. The array and target were checked by code.${note}`;
  $('cv-concept').textContent = r.notes.concept;
  $('cv-approach').textContent = r.notes.approach;
  $('cv-first').textContent = `Start with low = ${r.firstStep.low} and high = ${r.firstStep.high}, the first and last indexes. Then repeat these steps yourself:`;
  $('cv-steps').replaceChildren(
    ...[
      'Compute mid = floor((low + high) / 2).',
      `Compare the value at mid with ${r.problem.target}.`,
      'Equal: stop, you found it. Smaller: set low = mid + 1. Larger: set high = mid - 1.',
      'If low becomes greater than high, the target is not in the array.',
      `Count the middle elements you checked. At most ${r.estimate} checks are needed for ${r.problem.array.length} elements.`,
    ].map((t) => make('li', { text: t })),
  );
  $('cv-mistakes').replaceChildren(...r.notes.mistakes.map((t) => make('li', { text: t })));
  const ref = REF_TEXT[r.referenceCheck];
  setHidden($('cv-ref'), !ref);
  $('cv-ref').textContent = ref ?? '';
}

function renderReject(reason) {
  // Tie the message to the question field so screen readers announce it with the field.
  el.question.setAttribute('aria-invalid', 'true');
  el.question.setAttribute('aria-describedby', 'cv-qhelp cv-reject-text');
  setHidden(el.preview, true);
  setHidden(el.reject, false);
  el.rejectText.textContent = reason;
  scrollTo(el.reject, 'nearest');
}

async function loadRecent() {
  try {
    const { items } = await api('/api/custom/recent');
    el.recent.replaceChildren(
      ...items.map((item) => {
        const btn = make('button', { className: 'recent-btn', attrs: { type: 'button' } });
        btn.append(document.createTextNode(`Find ${item.target} in [${item.array.join(', ')}]`), make('span', { text: new Date(item.createdAt).toLocaleString() }));
        btn.addEventListener('click', () => {
          el.question.value = item.question;
          el.reference.value = item.reference;
          el.instructions.value = item.instructions;
          el.count.textContent = String(item.question.length);
          el.question.focus();
        });
        const li = make('li');
        li.append(btn);
        return li;
      }),
    );
    el.recentEmpty.textContent = items.length ? 'Select one to load it into the form.' : 'Questions you analyse during this server session appear here.';
  } catch {
    el.recentEmpty.textContent = 'Recent questions could not be loaded right now.';
  }
}

export function initCustom({ onStart }) {
  el.question.addEventListener('input', () => {
    el.count.textContent = String(el.question.value.length);
  });

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = { question: el.question.value, reference: el.reference.value, instructions: el.instructions.value };
    if (!input.question.trim()) {
      renderReject('Please paste a Binary Search question first.');
      el.question.focus();
      return;
    }
    el.analyse.disabled = true;
    el.status.textContent = 'Reading your question…';
    try {
      result = await api('/api/custom/analyse', { method: 'POST', body: input, timeoutMs: 60_000 });
      renderPreview(result);
      el.status.textContent = result.saved ? 'Done. Check the preview below.' : 'Done. Storage is unavailable, so this question was not saved.';
      scrollTo(el.preview);
      loadRecent();
    } catch (err) {
      result = null;
      el.status.textContent = '';
      renderReject(err.data?.reason || err.message);
    } finally {
      el.analyse.disabled = false;
    }
  });

  el.clear.addEventListener('click', () => {
    el.question.value = '';
    el.reference.value = '';
    el.instructions.value = '';
    el.count.textContent = '0';
    setHidden(el.preview, true);
    setHidden(el.reject, true);
    clearInvalid();
    el.status.textContent = '';
    result = null;
    el.question.focus();
  });

  $('cv-start').addEventListener('click', async () => {
    if (!result) return;
    try {
      await onStart(result);
    } catch (err) {
      renderReject(err.status === 400 ? 'This question has expired. Analyse it again.' : err.message);
    }
  });
}

export function showCustom() {
  loadRecent();
}
