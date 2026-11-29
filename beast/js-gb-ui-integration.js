/* The Golden Beast — intégration des ateliers dans les vues dédiées (règle 141).
   Les lanceurs flottants sont masqués ; les outils sont accessibles depuis leur vue réelle.
   Aucun réglage ni géométrie protégée n'est modifié. */
(function () {
  'use strict';
  if (window.__gbUIIntegrationReady) return;

  var TOOLS = {
    analyze: [
      { sel: '#gbm-launch', ico: '📊', label: 'Méta local' },
      { sel: '#gbwae-launcher', ico: '⚔', label: 'Arènes & événements' }
    ],
    decks: [
      { sel: '.gb-builder-adv [data-act="open-build"]', ico: '🛠️', label: 'Constructeur' },
      { sel: '.gb-builder-adv [data-act="open-select"]', ico: '🃏', label: 'Sélection cartes' },
      { sel: '.gb-gs-launch', ico: '🎴', label: 'Générateur social' }
    ],
    arena: [
      { sel: '#gbwae-launcher', ico: '⚔', label: 'Guerre & arènes' },
      { sel: '#gbm-launch', ico: '📊', label: 'Méta locale' }
    ],
    online: [
      { sel: '#gma-launcher', ico: '👤', label: 'Espace membre' },
      { sel: '#gpc-toggle', ico: '🛡️', label: 'Profil & clan' }
    ],
    dev: [
      { sel: '#gbfin-launch', ico: '🩺', label: 'Finitions & qualité' },
      { sel: '#btn-dev-feed', ico: '📡', label: 'Flux local en direct' }
    ]
  };

  function el(sel, ctx) { try { return (ctx || document).querySelector(sel); } catch (e) { return null; } }
  function makeBar(title, note, items) {
    var bar = document.createElement('section');
    bar.className = 'gb-view-tools';
    bar.setAttribute('aria-label', title);
    var head = document.createElement('div');
    head.className = 'gb-view-tools-head';
    var b = document.createElement('b');
    b.textContent = title;
    var small = document.createElement('small');
    small.textContent = note;
    head.appendChild(b); head.appendChild(small);
    var grid = document.createElement('div');
    grid.className = 'gb-view-tools-grid';
    items.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gb-view-tool';
      btn.setAttribute('data-gb-tool', item.sel);
      btn.title = item.label;
      var ico = document.createElement('span');
      ico.className = 'gb-vt-ico'; ico.setAttribute('aria-hidden', 'true'); ico.textContent = item.ico;
      var lbl = document.createElement('span');
      lbl.className = 'gb-vt-label'; lbl.textContent = item.label;
      btn.appendChild(ico); btn.appendChild(lbl);
      grid.appendChild(btn);
    });
    bar.appendChild(head); bar.appendChild(grid);
    return bar;
  }

  function ensureScreen(screen) {
    var sec = el('.screen[data-screen="' + screen + '"]');
    if (!sec || el('.gb-view-tools', sec)) return;
    var titles = {
      analyze: 'EXPLORATION MÉTA LOCALE',
      decks: 'ATELIERS DECKS',
      arena: 'GUERRE, ARÈNES & ÉVÉNEMENTS',
      online: 'AMIS, MEMBRES & CLients'
    };
    sec.appendChild(makeBar(titles[screen], 'Outils intégrés à cette vue — aucun bouton flottant.', TOOLS[screen]));
  }

  function ensureDev() {
    var panel = el('#dev-panel');
    if (!panel || el('#gb-dev-integrated')) return;
    var box = document.createElement('section');
    box.id = 'gb-dev-integrated';
    box.className = 'gb-dev-integrated';
    var title = document.createElement('div');
    title.className = 'section-title';
    title.textContent = 'OUTILS TECHNIQUES INTÉGRÉS';
    box.appendChild(title);
    box.appendChild(makeBar('DIAGNOSTIC & CONTRÔLES', 'Réservé au mode développeur.', TOOLS.dev));
    panel.appendChild(box);
  }

  function activate() {
    document.body.classList.add('gb-ui-integrated');
    Object.keys(TOOLS).forEach(function (k) { if (k !== 'dev') ensureScreen(k); });
    ensureDev();
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document && !(t.getAttribute && t.getAttribute('data-gb-tool'))) t = t.parentNode;
    if (!t || !t.getAttribute) return;
    var sel = t.getAttribute('data-gb-tool');
    if (!sel) return;
    var target = el(sel);
    if (target && typeof target.click === 'function') target.click();
  }, false);

  function boot() {
    activate();
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      activate();
      if (tries >= 20) clearInterval(timer);
    }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.GBUIIntegration = { refresh: activate };
  window.__gbUIIntegrationReady = true;
})();
