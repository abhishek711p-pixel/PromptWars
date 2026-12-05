import { $, scrollTo } from './dom.js';
import { prefs } from './state.js';

/**
 * App shell: collapsible sidebar (desktop), drawer (mobile) and hash routing.
 * Deep links such as #practice work, and the back button moves between views.
 */
export const VIEWS = ['home', 'learn', 'practice', 'challenge', 'custom', 'progress', 'settings'];
const mobile = window.matchMedia('(max-width: 860px)');

export function initShell({ onView }) {
  const app = $('app');
  const sidebarToggle = $('sidebar-toggle');
  const menuBtn = $('menu-btn');
  const scrim = $('scrim');

  function setCollapsed(collapsed) {
    app.dataset.sidebar = collapsed ? 'collapsed' : 'open';
    sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
    sidebarToggle.setAttribute('aria-label', collapsed ? 'Expand navigation' : 'Collapse navigation');
    prefs.set('sidebar-collapsed', collapsed);
  }

  function setDrawer(open, { focus = true } = {}) {
    app.dataset.drawer = open ? 'open' : 'closed';
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    scrim.hidden = !open;
    // Off-screen links must not be reachable with Tab on mobile.
    $('sidebar').inert = mobile.matches && !open;
    if (focus && open) $('sidebar').querySelector('.nav-link')?.focus();
    if (focus && !open && mobile.matches) menuBtn.focus();
  }

  setCollapsed(prefs.get('sidebar-collapsed', false));
  setDrawer(false, { focus: false });
  mobile.addEventListener('change', () => setDrawer(false, { focus: false }));

  sidebarToggle.addEventListener('click', () => {
    if (mobile.matches) setDrawer(false);
    else setCollapsed(app.dataset.sidebar !== 'collapsed');
  });
  menuBtn.addEventListener('click', () => setDrawer(app.dataset.drawer !== 'open'));
  scrim.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.dataset.drawer === 'open') setDrawer(false);
  });

  let current = null;
  function show(name, { focus = true } = {}) {
    const view = VIEWS.includes(name) ? name : 'home';
    for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
    document.querySelectorAll('.nav-link').forEach((a) => {
      if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (mobile.matches) setDrawer(false, { focus: false });
    const changed = view !== current;
    current = view;
    onView(view);
    if (changed && focus) {
      // Move focus to the new view's heading so screen readers announce it.
      const heading = $(`view-${view}`).querySelector('h1');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      scrollTo($('main'));
    }
    document.title = `${$(`view-${view}`).querySelector('h1')?.textContent ?? 'Home'} · Binary Learners`;
  }

  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  return {
    show,
    start: () => show(location.hash.slice(1) || 'home', { focus: false }),
    go: (name) => {
      if (location.hash === `#${name}`) show(name);
      else location.hash = name;
    },
  };
}
