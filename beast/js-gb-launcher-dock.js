/* The Golden Beast — dock structuré des lanceurs (règle 138).
   Regroupe les lanceurs dispersés dans un cadre unique, sans modifier leur logique. */
(function () {
  'use strict';
  if (window.__gbLauncherDockReady) return;

  var TARGETS = [
    { sel: '#gma-launcher', ico: '👤', label: 'Membre' },
    { sel: '#gbm-launch', ico: '📊', label: 'Méta local' },
    { sel: '#gbfin-launch', ico: '🩺', label: 'Finitions' },
    { sel: '#gbwae-launcher', ico: '⚔', label: 'Arènes' },
    { sel: '#gpc-toggle', ico: '🛡️', label: 'Profil & clan' },
    { sel: '.gb-gs-launch', ico: '🎴', label: 'Générateur' }
  ];

  var dock = null, openPill = null, added = {}, timer = null;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ensureDOM() {
    if (dock) return;
    dock = document.createElement('aside');
    dock.id = 'gb-launcher-dock';
    dock.className = 'gb-dock hidden';
    dock.setAttribute('aria-label', 'Dock des ateliers locaux');
    dock.innerHTML =
      '<div class="gb-dock-head"><b>🧰 Ateliers locaux</b>' +
      '<button type="button" id="gb-dock-close" aria-label="Fermer le dock des ateliers">✕</button></div>' +
      '<div class="gb-dock-grid" id="gb-dock-grid"></div>';
    document.body.appendChild(dock);

    openPill = document.createElement('button');
    openPill.type = 'button';
    openPill.id = 'gb-dock-open';
    openPill.className = 'gb-dock-open hidden';
    openPill.textContent = '🧰 Ateliers';
    openPill.setAttribute('aria-label', 'Ouvrir le dock des ateliers locaux');
    document.body.appendChild(openPill);

    dock.querySelector('#gb-dock-close').addEventListener('click', closeDock);
    openPill.addEventListener('click', openDock);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dock && !dock.classList.contains('hidden')) closeDock();
    });
  }

  function addProxy(i, target) {
    if (added[i] || !dock) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gb-dock-proxy';
    btn.setAttribute('data-dock-target', String(i));
    btn.innerHTML = '<span class="gb-dock-ico" aria-hidden="true">' + esc(TARGETS[i].ico) + '</span>' +
      '<span class="gb-dock-lbl">' + esc(TARGETS[i].label) + '</span>';
    btn.addEventListener('click', function () {
      try { target.click(); } catch (e) {}
    });
    var grid = dock.querySelector('#gb-dock-grid');
    if (grid) grid.appendChild(btn);
    added[i] = true;
  }

  function syncTargets() {
    ensureDOM();
    var found = 0;
    for (var i = 0; i < TARGETS.length; i++) {
      var t = document.querySelector(TARGETS[i].sel);
      if (t) { addProxy(i, t); found++; }
    }
    if (found > 0 && !document.body.classList.contains('gb-dock-ready')) {
      document.body.classList.add('gb-dock-ready');
      openDock();
    }
  }

  function openDock() {
    if (!dock || !openPill) return;
    dock.classList.remove('hidden');
    openPill.classList.add('hidden');
  }
  function closeDock() {
    if (!dock || !openPill) return;
    dock.classList.add('hidden');
    openPill.classList.remove('hidden');
  }

  function init() {
    syncTargets();
    if (!timer) timer = setInterval(syncTargets, 700);
    window.__gbLauncherDockReady = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
