import { $ } from './dom.js';
import { renderArray } from './arrayView.js';
import { renderLevelOptions } from './levels.js';
import { renderSnapshot } from './progress.js';
import { state } from './state.js';

/** Home: start points, level choice and a real progress snapshot. */
export function initHome() {
  // A decorative example of one comparison: low, mid and high on a sorted row.
  renderArray($('hero-array'), [2, 5, 9, 14, 18, 21, 27], { low: 0, high: 6, mid: 3, pointers: true });
}

export function showHome({ onSelectLevel }) {
  renderLevelOptions($('home-levels'), state.difficulty, onSelectLevel);
  renderSnapshot($('home-snapshot'));
}
