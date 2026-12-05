import { $, formatDate, make } from './dom.js';

/**
 * Lightweight, dependency-free SVG charts. Every chart has a text summary,
 * keyboard-focusable marks with tooltips, and a table view, so no value is
 * available by colour or hover alone.
 */

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};

const tooltip = () => $('chart-tooltip');

function showTip(lines, x, y) {
  const tip = tooltip();
  tip.replaceChildren(make('strong', { text: lines[0] }), ...lines.slice(1).map((l) => make('div', { text: l })));
  tip.hidden = false;
  const pad = 12;
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - width - pad, Math.max(pad, x + pad))}px`;
  tip.style.top = `${Math.max(pad, y - height - pad)}px`;
}

const hideTip = () => {
  tooltip().hidden = true;
};

function roundedTop(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function tableView(caption, headers, rows) {
  const details = make('details', { className: 'table-view' });
  details.append(make('summary', { text: 'Show as table' }));
  const wrap = make('div', { className: 'table-scroll' });
  const table = make('table');
  table.append(make('caption', { className: 'visually-hidden', text: caption }));
  const head = make('tr');
  headers.forEach((h) => head.append(make('th', { text: h, attrs: { scope: 'col' } })));
  const thead = make('thead');
  thead.append(head);
  const tbody = make('tbody');
  rows.forEach((r) => {
    const tr = make('tr');
    r.forEach((c) => tr.append(make('td', { text: String(c) })));
    tbody.append(tr);
  });
  table.append(thead, tbody);
  wrap.append(table);
  details.append(wrap);
  return details;
}

/**
 * Stacked columns per day (for example correct over incorrect).
 * @param {HTMLElement} container
 * @param {{ days: Array<Record<string, any>>, series: Array<{ key: string, label: string, color: string }>, title: string }} spec
 */
export function stackedColumns(container, { days, series, title }) {
  const width = Math.max(300, container.clientWidth || 600);
  const height = 220;
  const m = { top: 12, right: 8, bottom: 30, left: 30 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const totals = days.map((d) => series.reduce((t, s) => t + d[s.key], 0));
  const maxY = Math.max(4, ...totals);
  const step = Math.max(1, Math.ceil(maxY / 4));
  const top = step * Math.ceil(maxY / step);
  const y = (v) => m.top + plotH - (v / top) * plotH;
  const band = plotW / days.length;
  const barW = Math.min(28, band * 0.62);

  const sum = series.map((s) => `${days.reduce((t, d) => t + d[s.key], 0)} ${s.label.toLowerCase()}`).join(', ');
  const svg = svgEl('svg', { class: 'chart-svg', viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': `${title}: ${sum}.` });

  for (let v = 0; v <= top; v += step) {
    svg.append(svgEl('line', { class: 'grid-line', x1: m.left, x2: width - m.right, y1: y(v), y2: y(v) }));
    const t = svgEl('text', { x: m.left - 6, y: y(v) + 4, 'text-anchor': 'end' });
    t.textContent = String(v);
    svg.append(t);
  }

  const labelEvery = width < 480 ? 4 : 2;
  days.forEach((d, i) => {
    const x = m.left + i * band + (band - barW) / 2;
    let base = 0;
    const g = svgEl('g');
    series.forEach((s, si) => {
      const v = d[s.key];
      if (!v) return;
      const isTop = series.slice(si + 1).every((later) => !d[later.key]);
      const y0 = y(base + v);
      const h = y(base) - y0 - (base > 0 ? 2 : 0); // 2px surface gap between segments
      g.append(svgEl('path', { d: isTop ? roundedTop(x, y0, barW, Math.max(h, 1), 4) : `M${x},${y0}h${barW}v${Math.max(h, 1)}h${-barW}Z`, fill: s.color, class: 'bar' }));
      base += v;
    });
    const lines = [formatDate(d.date), ...series.map((s) => `${d[s.key]} ${s.label.toLowerCase()}`)];
    const hit = svgEl('rect', { x: m.left + i * band, y: m.top, width: band, height: plotH, fill: 'transparent', tabindex: 0, class: 'bar', 'aria-label': lines.join(', ') });
    hit.addEventListener('pointermove', (e) => showTip(lines, e.clientX, e.clientY));
    hit.addEventListener('pointerleave', hideTip);
    hit.addEventListener('focus', () => {
      const r = hit.getBoundingClientRect();
      showTip(lines, r.left + r.width / 2, r.top + 20);
    });
    hit.addEventListener('blur', hideTip);
    g.append(hit);
    svg.append(g);
    if (i % labelEvery === labelEvery - 1 || i === days.length - 1) {
      const t = svgEl('text', { x: m.left + i * band + band / 2, y: height - 10, 'text-anchor': 'middle' });
      t.textContent = formatDate(d.date);
      svg.append(t);
    }
  });

  const legend = make('div', { className: 'legend' });
  series.forEach((s) => {
    const item = make('span');
    const sw = make('span', { className: 'swatch' });
    sw.style.background = s.color;
    item.append(sw, document.createTextNode(s.label));
    legend.append(item);
  });

  container.replaceChildren(
    legend,
    svg,
    tableView(title, ['Date', ...series.map((s) => s.label)], days.filter((d, i) => totals[i] > 0).map((d) => [formatDate(d.date), ...series.map((s) => d[s.key])])),
  );
}

/**
 * Horizontal percentage bars (one series, so no legend: each row is labelled).
 * @param {Array<{ label: string, value: number, valueText: string, sub?: string }>} items
 */
export function percentBars(container, items, { title }) {
  const list = make('ul', { className: 'hbar-list', attrs: { 'aria-label': title } });
  items.forEach((it) => {
    const li = make('li');
    const head = make('div', { className: 'hbar-head' });
    head.append(make('span', { text: it.label }), make('strong', { text: it.valueText }));
    const track = make('div', {
      className: 'hbar-track',
      attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(it.value), 'aria-label': `${it.label}: ${it.valueText}` },
    });
    const fill = make('span', { className: 'hbar-fill' });
    fill.style.width = `${Math.max(0, Math.min(100, it.value))}%`;
    track.append(fill);
    li.append(head, track);
    if (it.sub) li.append(make('p', { className: 'hbar-sub', text: it.sub }));
    list.append(li);
  });
  container.replaceChildren(list);
}

/** A completion ring with its percentage as text. */
export function ring(percent, label) {
  const r = 40;
  const c = 2 * Math.PI * r;
  const wrap = make('div', { className: 'ring', attrs: { role: 'img', 'aria-label': label } });
  const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
  svg.append(svgEl('circle', { class: 'ring-track', cx: 50, cy: 50, r }));
  svg.append(svgEl('circle', { class: 'ring-fill', cx: 50, cy: 50, r, 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - percent / 100) }));
  wrap.append(svg, make('span', { className: 'ring-label', text: `${percent}%`, attrs: { 'aria-hidden': 'true' } }));
  return wrap;
}
