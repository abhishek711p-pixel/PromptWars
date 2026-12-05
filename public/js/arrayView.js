import { make } from './dom.js';

/** Sorted values read as a calm blue to lavender to rose ramp. */
export function hueFor(index, length) {
  return Math.round(215 + (110 * index) / Math.max(1, length - 1)) % 360;
}

/**
 * Renders an array strip. `pointers` adds low, mid and high chips under the
 * cells; `highlightTarget` outlines cells equal to the target.
 */
export function renderArray(container, array, { low = null, high = null, mid = null, found = false, pointers = false, label } = {}) {
  container.replaceChildren(
    ...array.map((value, index) => {
      const item = make('li');
      if (low !== null && high !== null && (index < low || index > high)) item.classList.add('out');
      if (index === mid) item.classList.add(found ? 'found' : 'mid');
      const cell = make('span', { className: 'cell-value', text: String(value) });
      cell.style.setProperty('--hue', String(hueFor(index, array.length)));
      item.append(cell, make('span', { className: 'cell-index', text: String(index) }));
      if (pointers) {
        const tags = make('span', { className: 'cell-tags' });
        if (index === low) tags.append(make('span', { className: 'tag-chip tag-low', text: 'low' }));
        if (index === mid && !found) tags.append(make('span', { className: 'tag-chip tag-mid', text: 'mid' }));
        if (index === high) tags.append(make('span', { className: 'tag-chip tag-high', text: 'high' }));
        item.append(tags);
      }
      item.setAttribute('aria-label', `index ${index}, value ${value}`);
      return item;
    }),
  );
  if (label) container.setAttribute('aria-label', label);
}
