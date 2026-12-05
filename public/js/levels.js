import { DIFFICULTY, make } from './dom.js';

/**
 * A radio group of the three levels (WAI-ARIA radiogroup pattern):
 * arrow keys move the choice, only the checked option is in the tab order.
 */
export function renderLevelOptions(container, current, onSelect, meta = {}) {
  const ids = Object.keys(DIFFICULTY);
  const buttons = ids.map((id) => {
    const checked = id === current;
    const btn = make('button', { className: 'level-option', attrs: { role: 'radio', 'aria-checked': String(checked), type: 'button' } });
    btn.tabIndex = checked ? 0 : -1;
    const text = make('span');
    text.append(make('strong', { text: DIFFICULTY[id].name }), make('span', { className: 'muted', text: DIFFICULTY[id].blurb }));
    btn.append(make('span', { className: 'level-dot' }), text);
    if (meta[id]) btn.append(make('span', { className: 'level-meta', text: meta[id] }));
    btn.addEventListener('click', () => onSelect(id));
    btn.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = ids[(ids.indexOf(id) + step + ids.length) % ids.length];
      onSelect(next);
      requestAnimationFrame(() => container.querySelector('[aria-checked="true"]')?.focus());
    });
    return btn;
  });
  container.replaceChildren(...buttons);
}
