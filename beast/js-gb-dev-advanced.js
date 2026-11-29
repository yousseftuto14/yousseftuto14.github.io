/* The Golden Beast — module développeur avancé (idées 247-276, 310-312, 326, 330).
   Autonome, 100 % local, sans backend et sans modification des surfaces existantes.
   Syntaxe ES5 : aucun import, aucune top-level await, aucune arrow function. */
(function () {
  'use strict';

  var w = window, d = document;
  var GB = w.GB || null;
  var App = w.App || null;
  var state = {
    feedMode: 'all', offscreen: '', contrast: '', utf8: '',
    ipLoaded: false, lastGate: null
  };

  /* ---------- Utilitaires minimaux (aucune dépendance) ---------- */
  function $(sel, root) { return (root || d).querySelector(sel); }
  function $$(sel, root) {
    try { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); }
    catch (e) { return []; }
  }
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; });
  }
  function getLS(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function setLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function delLS(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function token() {
    try { return localStorage.getItem('cr_dev_token') || ''; } catch (e) { return ''; }
  }
  function isOwner() {
    if (App && typeof App.isOwner === 'function') {
      try { return !!App.isOwner(); } catch (e) {}
    }
    return getLS('cr_owner', '') === '1';
  }
  function devGate() {
    var t = token();
    if (!t) return false;
    if (d.body && d.body.classList.contains('dev-visible')) return true;
    return isOwner();
  }
  function toast(msg) {
    if (GB && typeof GB.toast === 'function') { GB.toast(msg); return; }
    var el = $('#toast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.remove('hidden');
    setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }
  function textOf(sel) {
    var el = $(sel);
    return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '—';
  }
  function keyOf(e) {
    if (!e) return '';
    if (e.key) return e.key;
    var k = e.keyCode || e.which || 0;
    return k === 27 ? 'Escape' : '';
  }
  function stopEvent(e) {
    if (!e) return;
    if (e.preventDefault) e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
  }

  /* Copie universelle : presse-papiers moderne, puis zone temporaire, puis invitation. */
  function copyText(value, done, fail) {
    var txt = String(value == null ? '' : value);
    var ok = done || function () {};
    var ko = fail || function () {};
    var clip = w.navigator && w.navigator.clipboard;
    if (clip && typeof clip.writeText === 'function') {
      try {
        clip.writeText(txt).then(ok, function () { legacy(); });
        return;
      } catch (e) { /* repli */ }
    }
    legacy();
    function legacy() {
      try {
        var ta = d.createElement('textarea');
        ta.value = txt;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        d.body.appendChild(ta);
        ta.select();
        var copied = !!(d.execCommand && d.execCommand('copy'));
        d.body.removeChild(ta);
        if (copied) { ok(); return; }
      } catch (e) {}
      try { w.prompt('Copiez ce texte :', txt); ok(); }
      catch (e2) { ko(); }
    }
  }

  /* ---------- Interface : un panneau modale et un lanceur ---------- */
  var FILTER_OPTIONS = [
    ['all', 'Tout afficher'],
    ['gbadv-connexion', 'Connexion / départ'],
    ['gbadv-decks', 'Decks et cartes'],
    ['gbadv-audio', 'Audio'],
    ['gbadv-ui', 'Interface (UI)'],
    ['gbadv-erreurs', 'Erreurs'],
    ['gbadv-verifications', 'Vérifications']
  ];
  function optionsHtml() {
    return FILTER_OPTIONS.map(function (o) {
      return '<option value="' + o[0] + '">' + o[1] + '</option>';
    }).join('');
  }
  var HTML = [
    '<div id="gbadv-backdrop" class="gb-dev-adv gbadv-backdrop" title="Fermer les outils avancés"></div>',
    '<section id="gbadv-panel" class="gb-dev-adv gbadv-panel" role="dialog" aria-modal="true" aria-label="Outils développeur avancés The Golden Beast">',
      '<header class="gb-dev-adv gbadv-head">',
        '<b>🧩 Outils développeur avancés</b>',
        '<span class="gb-dev-adv gbadv-head-actions">',
          '<button type="button" id="gbadv-bell" class="gb-dev-adv gbadv-bell" title="Afficher les notifications locales">🔔 <span id="gbadv-bell-count">0</span></button>',
          '<button type="button" id="gbadv-close" class="gb-dev-adv gbadv-icon" title="Fermer les outils avancés">✕</button>',
        '</span>',
      '</header>',
      '<div class="gb-dev-adv gbadv-body">',
        '<p class="gb-dev-adv gbadv-intro">Outils réservés au développeur. Tout reste sur cet appareil : aucun fichier n’est modifié et aucune donnée n’est envoyée.</p>',

        '<details class="gb-dev-adv gbadv-section" open>',
          '<summary>🎯 Sélection, curseur et grille</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<p class="gb-dev-adv gbadv-note">Style Windows : cliquez-glissez sur la page pour tracer une zone. Échap ou le ✕ du panneau de coordonnées annule ; aucun élément fixe ne bouge.</p>',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" id="gbadv-cursor" data-act="cursor" aria-pressed="false">➕ Curseur précis : inactif</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" id="gbadv-grid" data-act="grid" aria-pressed="false">▦ Grille : inactive</button>',
            '</div>',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="rect-copy">🔗 Copier zone + sélecteurs</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="rect-stop">✕ Arrêter la sélection</button>',
            '</div>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>📡 Filtre du flux local</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<label class="gb-dev-adv gbadv-label" for="gbadv-feed-filter">Catégories du flux</label>',
            '<select id="gbadv-feed-filter" class="gb-dev-adv gbadv-select">' + optionsHtml() + '</select>',
            '<p class="gb-dev-adv gbadv-note">Les lignes sont masquées sans déplacer la boîte ni arrêter le direct.</p>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>🔔 Notifications locales</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<div class="gb-dev-adv gbadv-row">',
              '<input id="gbadv-notif-input" class="gb-dev-adv gbadv-input" type="text" maxlength="180" placeholder="Message de test pour les membres">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="notif-add">Ajouter</button>',
            '</div>',
            '<div class="gb-dev-adv gbadv-row"><button type="button" class="gb-dev-adv gbadv-btn" data-act="notif-clear">Vider la liste</button></div>',
            '<ul id="gbadv-notif-list" class="gb-dev-adv gbadv-list"></ul>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>🧪 Intégrité des fichiers et routes locales</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<button type="button" class="gb-dev-adv gbadv-btn" data-act="integrity">Vérifier les chemins locaux</button>',
            '<div id="gbadv-integrity-out" class="gb-dev-adv gbadv-out">Aucune vérification effectuée.</div>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>☠️ Poison et antidote (données de test)</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<label class="gb-dev-adv gbadv-label" for="gbadv-poison-key">Clé de stockage local de test</label>',
            '<input id="gbadv-poison-key" class="gb-dev-adv gbadv-input" type="text" value="cr_gbadv_test">',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="poison">Déposer un élément de test</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn danger" data-act="poison-remove">Retirer l’élément</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn danger" data-act="poison-reset">Réinitialiser</button>',
            '</div>',
            '<div id="gbadv-poison-out" class="gb-dev-adv gbadv-out">Aucune action sur les données de test.</div>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>🛡️ Console IP développeur</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<p class="gb-dev-adv gbadv-note">Interroge uniquement /api/online/dev/state avec votre jeton. Aucune adresse IP n’est affichée hors du mode développeur.</p>',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="ip-run">Lire l’état en ligne</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="ip-export">Copier l’export</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="ip-clear">Effacer l’affichage</button>',
            '</div>',
            '<div id="gbadv-ip-out" class="gb-dev-adv gbadv-out">Mode développeur requis — aucune adresse IP affichée.</div>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>🔎 Diagnostics d’affichage</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="offscreen">Éléments hors écran</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="contrast">Contraste des badges</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="utf8">UTF-8 et routes</button>',
            '</div>',
            '<div id="gbadv-offscreen-out" class="gb-dev-adv gbadv-out">Aucune analyse effectuée.</div>',
            '<div id="gbadv-contrast-out" class="gb-dev-adv gbadv-out">Aucune analyse effectuée.</div>',
            '<div id="gbadv-utf8-out" class="gb-dev-adv gbadv-out">Aucune analyse effectuée.</div>',
          '</div>',
        '</details>',

        '<details class="gb-dev-adv gbadv-section">',
          '<summary>🧹 Avant sauvegarde et rapport complet</summary>',
          '<div class="gb-dev-adv gbadv-sec-body">',
            '<p class="gb-dev-adv gbadv-note">Avant une sauvegarde miroir : videz le cache du navigateur, retirez les fichiers temporaires (*.tmp, anciennes captures) et vérifiez qu’aucun élément de test ne subsiste. Cet outil ne supprime aucun fichier.</p>',
            '<div class="gb-dev-adv gbadv-row">',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="hint-copy">Copier le rappel</button>',
              '<button type="button" class="gb-dev-adv gbadv-btn" data-act="report-copy">Copier le rapport complet</button>',
            '</div>',
            '<div id="gbadv-report-out" class="gb-dev-adv gbadv-out">Le rapport rassemble les résultats des outils ci-dessus.</div>',
          '</div>',
        '</details>',
      '</div>',
    '</section>'
  ].join('');

  var root = d.createElement('div');
  root.id = 'gbadv-root';
  root.className = 'gb-dev-adv gbadv-root hidden';
  root.innerHTML = HTML;
  d.body.appendChild(root);

  var panel = $('#gbadv-panel', root);
  var backdrop = $('#gbadv-backdrop', root);
  var bell = $('#gbadv-bell', root);

  /* Lanceur : placé dans le panneau développeur existant, sinon en secours. */
  var launch = d.createElement('button');
  launch.type = 'button';
  launch.id = 'gbadv-launch';
  launch.className = 'gb-dev-adv gbadv-launch';
  launch.textContent = '🧩 Outils avancés';
  launch.title = 'Ouvrir les outils développeur avancés';
  var host = $('#dev-panel');
  if (host && host.insertBefore) host.insertBefore(launch, host.firstChild);
  else d.body.appendChild(launch);

  /* ---------- Ouverture / fermeture garanties ---------- */
  function openPanel() {
    if (!devGate()) { toast('Mode développeur requis.'); return; }
    root.classList.remove('hidden');
  }
  function closePanel() { root.classList.add('hidden'); }
  launch.addEventListener('click', function (e) {
    stopEvent(e);
    if (root.classList.contains('hidden')) openPanel(); else closePanel();
  });
  if (panel) {
    var closeBtn = $('#gbadv-close', panel);
    if (closeBtn) closeBtn.addEventListener('click', closePanel);
    panel.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-act]')) return;
    });
  }
  if (backdrop) backdrop.addEventListener('click', closePanel);
  d.addEventListener('click', function (e) {
    if (root.classList.contains('hidden')) return;
    if (!e.target) return;
    if (e.target.closest && e.target.closest('#gbadv-panel, #gbadv-launch')) return;
    closePanel();
  });
  function onEscape() {
    var changed = false;
    if (!root.classList.contains('hidden')) { closePanel(); changed = true; }
    if (d.body.classList.contains('gbadv-crosshair')) { setCursor(false); changed = true; }
    if (d.body.classList.contains('align-grid')) { setGrid(false); changed = true; }
    return changed;
  }
  if (GB && typeof GB.onEsc === 'function') GB.onEsc(onEscape);
  d.addEventListener('keydown', function (e) {
    if (keyOf(e) !== 'Escape') return;
    if (onEscape()) stopEvent(e);
  });

  /* ---------- Synchronisation du mode développeur (verrou IP) ---------- */
  function clearIp() {
    state.ipLoaded = false;
    var out = $('#gbadv-ip-out', root);
    if (out) out.textContent = 'Mode développeur requis — aucune adresse IP affichée.';
  }
  function syncGate() {
    var on = devGate();
    if (on === state.lastGate) { d.body.classList.toggle('gbadv-dev-on', on); return; }
    state.lastGate = on;
    d.body.classList.toggle('gbadv-dev-on', on);
    if (!on) {
      closePanel();
      clearIp();
      setCursor(false);
      setGrid(false);
      cleanupRectHelp();
    }
  }
  syncGate();
  if (w.addEventListener) w.addEventListener('storage', syncGate, false);
  if (w.MutationObserver) {
    new MutationObserver(syncGate).observe(d.body, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------- Curseur précis et grille (réversibles) ---------- */
  function setCursor(on) {
    d.body.classList.toggle('gbadv-crosshair', !!on);
    var b = $('#gbadv-cursor', root);
    if (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? '➕ Curseur précis : actif' : '➕ Curseur précis : inactif';
    }
  }
  function setGrid(on) {
    d.body.classList.toggle('align-grid', !!on);
    var mine = $('#gbadv-grid', root);
    if (mine) {
      mine.setAttribute('aria-pressed', on ? 'true' : 'false');
      mine.textContent = on ? '▦ Grille : active' : '▦ Grille : inactive';
    }
    var existing = $('#dev-align-grid');
    if (existing) existing.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  /* ---------- Aide à la sélection : enrichissement uniquement ---------- */
  var rectObs = null, panelObs = null;
  function cleanupRectHelp() {
    var help = $('#gbadv-rect-help');
    if (help) { if (help.parentNode) help.parentNode.removeChild(help); }
    var btn = $('#gbadv-rect-copy');
    if (btn) { if (btn.parentNode) btn.parentNode.removeChild(btn); }
  }
  function stopRect() {
    cleanupRectHelp();
    var p = $('#rect-panel');
    if (p) p.classList.add('hidden');
    if (!d.body.classList.contains('rect-selecting')) return;
    try {
      var ev;
      if (typeof KeyboardEvent === 'function') ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      else { ev = d.createEvent('Event'); ev.initEvent('keydown', true, true); ev.key = 'Escape'; }
      d.dispatchEvent(ev);
    } catch (e) { d.body.classList.remove('rect-selecting'); }
  }
  function syncRectHelp() {
    var ov = $('#rect-overlay'), help = $('#gbadv-rect-help'), p = $('#rect-panel');
    if (ov && help) help.classList.toggle('gbadv-show', !ov.classList.contains('hidden'));
    if (p && p.classList.contains('hidden') && help) help.classList.remove('gbadv-show');
    ensureRectCopy();
  }
  function ensureRectCopy() {
    var p = $('#rect-panel');
    if (!p || $('#gbadv-rect-copy', p)) return;
    var actions = $('.rect-actions', p) || p;
    var b = d.createElement('button');
    b.type = 'button';
    b.id = 'gbadv-rect-copy';
    b.className = 'gb-dev-adv btn tiny gbadv-mini';
    b.textContent = '🔗 Copier zone + sélecteurs';
    b.title = 'Copie les coordonnées et les sélecteurs d’éléments';
    b.addEventListener('click', copyRectReport);
    actions.appendChild(b);
  }
  function ensureRectHelp() {
    var ov = $('#rect-overlay');
    if (!ov || $('#gbadv-rect-help', ov)) { syncRectHelp(); return; }
    var help = d.createElement('div');
    help.id = 'gbadv-rect-help';
    help.className = 'gb-dev-adv gbadv-rect-help';
    help.innerHTML = '<b>Sélection Windows</b> — cliquez-glissez pour tracer la zone. ' +
      'Échap ou ✕ annule, sans déplacer les éléments. ' +
      '<button type="button" id="gbadv-rect-help-close" class="gb-dev-adv gbadv-mini" title="Fermer l’aide">✕</button>';
    ov.appendChild(help);
    var close = $('#gbadv-rect-help-close', help);
    if (close) {
      ['pointerdown', 'pointerup', 'mousedown', 'mouseup'].forEach(function (type) {
        close.addEventListener(type, function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); });
      });
      close.addEventListener('click', function (ev) { stopEvent(ev); stopRect(); });
    }
    if (w.MutationObserver && !rectObs) {
      rectObs = new MutationObserver(syncRectHelp);
      rectObs.observe(ov, { attributes: true, attributeFilter: ['class'] });
    }
    if (w.MutationObserver && !panelObs) {
      var p = $('#rect-panel');
      if (p) {
        panelObs = new MutationObserver(syncRectHelp);
        panelObs.observe(p, { attributes: true, attributeFilter: ['class'] });
      }
    }
    syncRectHelp();
  }
  function watchRectOverlay() {
    if ($('#rect-overlay')) { ensureRectHelp(); return; }
    if (!w.MutationObserver) return;
    var o = new MutationObserver(function () {
      if ($('#rect-overlay')) { ensureRectHelp(); o.disconnect(); }
    });
    o.observe(d.body, { childList: true });
  }
  watchRectOverlay();

  function rectData() {
    var raw = '';
    try { raw = localStorage.getItem('cr_rect_selection') || ''; } catch (e) {}
    try { return raw ? JSON.parse(raw) : null; } catch (e2) { return null; }
  }
  function rectSummary() {
    var data = rectData();
    if (!data) return 'aucune zone enregistrée';
    var p = data.page || {}, els = data.elements || [];
    return 'x=' + (p.x || 0) + ', y=' + (p.y || 0) + ', ' +
      (p.width || 0) + '×' + (p.height || 0) + ' px, ' + els.length + ' sélecteur(s)';
  }
  function copyRectReport() {
    var data = rectData();
    if (!data) { toast('Aucune sélection enregistrée : tracez d’abord une zone.'); return; }
    var p = data.page || {}, c = data.client || {}, v = data.viewport || {};
    var txt = 'The Golden Beast — zone ciblée\n';
    txt += 'Page : x=' + (p.x || 0) + ', y=' + (p.y || 0) + ', largeur=' + (p.width || 0) + ', hauteur=' + (p.height || 0) + ' px.\n';
    txt += 'Affichage : x=' + (c.x || 0) + ', y=' + (c.y || 0) + ', ' + (c.width || 0) + '×' + (c.height || 0) + ' px.\n';
    txt += 'Fenêtre : ' + (v.width || 0) + '×' + (v.height || 0) + ' px (zoom ' + (v.dpr || 1) + ').\n';
    txt += 'Sélecteurs : ' + ((data.elements || []).join(', ') || 'aucun élément identifié') + '\n';
    txt += 'Capture : ' + String(data.at || '').slice(0, 19).replace('T', ' ');
    copyText(txt, function () { toast('Coordonnées et sélecteurs copiés.'); },
      function () { toast('Copie indisponible : données affichées dans le panneau de coordonnées.'); });
  }

  /* ---------- Filtre du flux : ajoute des catégories sans toucher au direct ---------- */
  var FILTER_TERMS = {
    'gbadv-connexion': ['connexion', 'connect', 'départ', 'depart', 'arrivée', 'arrivee', 'présent', 'present', 'online', 'quitter', 'rejoindre'],
    'gbadv-decks': ['deck', 'carte', 'évolution', 'evolution', 'héros', 'heros', 'sort'],
    'gbadv-audio': ['audio', 'son', 'musique', 'weba', 'micro', 'voix'],
    'gbadv-ui': ['interface', 'ui', 'bouton', 'écran', 'ecran', 'menu', 'bandeau', 'en-tête', 'entete', 'flux'],
    'gbadv-erreurs': ['erreur', 'error', 'fail', 'échec', 'echec', 'exception', 'refus'],
    'gbadv-verifications': ['vérif', 'verif', 'contrôle', 'controle', 'check', 'audit', 'intégrité', 'integrite', 'test']
  };
  function applyFeed(mode) {
    var items = $$('#dev-feed-steps li');
    if (!items.length) return;
    var terms = FILTER_TERMS[mode] || [];
    items.forEach(function (li) {
      if (li.classList.contains('df-empty')) return;
      var hay = String(li.textContent || '').toLocaleLowerCase('fr');
      var show = mode === 'all' || !terms.length ? true : terms.some(function (t) { return hay.indexOf(t) >= 0; });
      li.classList.toggle('hidden', !show);
    });
  }
  function selectFeed(mode, from) {
    state.feedMode = mode || 'all';
    if (from && from.value !== mode) from.value = mode;
    var sel = $('#dev-feed-filter');
    if (sel && sel.value !== mode) sel.value = mode;
    setTimeout(function () { applyFeed(mode); }, 0);
  }
  function myMode(value) { return value === 'all' || !!FILTER_TERMS[value]; }
  var panelFilter = $('#gbadv-feed-filter', root);
  if (panelFilter) panelFilter.addEventListener('change', function () { selectFeed(panelFilter.value, panelFilter); });
  var feedFilter = $('#dev-feed-filter');
  if (feedFilter) {
    FILTER_OPTIONS.forEach(function (o) {
      if (!$('option[value="' + o[0] + '"]', feedFilter)) {
        var opt = d.createElement('option');
        opt.value = o[0];
        opt.textContent = o[1];
        opt.setAttribute('data-gbadv', '1');
        feedFilter.appendChild(opt);
      }
    });
    feedFilter.addEventListener('change', function () {
      if (!myMode(feedFilter.value)) return;
      selectFeed(feedFilter.value, panelFilter);
    });
  }
  if (w.MutationObserver) {
    var steps = $('#dev-feed-steps');
    if (steps) new MutationObserver(function () {
      if (state.feedMode === 'all' || !FILTER_TERMS[state.feedMode]) return;
      setTimeout(function () { applyFeed(state.feedMode); }, 0);
    }).observe(steps, { childList: true });
  }

  /* ---------- Notifications locales avec compteur de cloche ---------- */
  var NOTIF_KEY = 'cr_gbadv_notifs';
  function notifs() {
    var arr = getLS(NOTIF_KEY, []);
    return Array.isArray(arr) ? arr : [];
  }
  function paintBell() {
    var n = notifs().length;
    var count = $('#gbadv-bell-count', root);
    if (count) count.textContent = n > 99 ? '99+' : String(n);
    if (bell) bell.classList.toggle('gbadv-on', n > 0);
  }
  function paintNotifs() {
    var list = $('#gbadv-notif-list', root);
    if (!list) return;
    var arr = notifs();
    if (!arr.length) { list.innerHTML = '<li class="gb-dev-adv gbadv-empty">Aucune notification locale.</li>'; return; }
    list.innerHTML = arr.slice().reverse().map(function (n, i) {
      var idx = arr.length - 1 - i;
      return '<li class="gb-dev-adv gbadv-item"><span>' + esc(String(n.text || '').slice(0, 180)) + '</span>' +
        '<button type="button" class="gb-dev-adv gbadv-mini" data-notif-del="' + idx + '" title="Retirer">✕</button></li>';
    }).join('');
  }
  if (bell) bell.addEventListener('click', function (e) {
    stopEvent(e);
    var list = $('#gbadv-notif-list', root);
    if (list) list.classList.toggle('gbadv-show');
  });
  var notifList = $('#gbadv-notif-list', root);
  if (notifList) notifList.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-notif-del]') : null;
    if (!b) return;
    var arr = notifs();
    var i = Number(b.getAttribute('data-notif-del'));
    if (i < 0 || i >= arr.length) return;
    arr.splice(i, 1);
    setLS(NOTIF_KEY, arr);
    paintBell(); paintNotifs();
    toast('Notification locale retirée.');
  });
  function addNotif() {
    var input = $('#gbadv-notif-input', root);
    var msg = input ? String(input.value || '').trim() : '';
    if (!msg) { toast('Saisissez un message de test.'); return; }
    var arr = notifs();
    arr.push({ at: new Date().toISOString(), text: msg.slice(0, 180) });
    setLS(NOTIF_KEY, arr.slice(-30));
    if (input) input.value = '';
    paintBell(); paintNotifs();
    toast('Notification locale ajoutée.');
  }
  function clearNotifs() {
    if (!w.confirm('Vider toutes les notifications locales de cet appareil ?')) return;
    delLS(NOTIF_KEY);
    paintBell(); paintNotifs();
    toast('Notifications locales vidées.');
  }
  paintBell(); paintNotifs();

  /* ---------- Poison et antidote : nettoyage des éléments de test ---------- */
  function poisonKey() {
    var el = $('#gbadv-poison-key', root);
    return el ? String(el.value || '').trim() || 'cr_gbadv_test' : 'cr_gbadv_test';
  }
  function paintPoison(msg) {
    var out = $('#gbadv-poison-out', root);
    if (!out) return;
    var arr = getLS(poisonKey(), []);
    var count = Array.isArray(arr) ? arr.length : (arr ? 1 : 0);
    out.innerHTML = '<span class="gb-dev-adv gbadv-pill">' + esc(msg || ('Stockage « ' + poisonKey() + ' » : ' + count + ' entrée(s).')) + '</span>';
  }
  function poison() {
    var key = poisonKey();
    var arr = getLS(key, []);
    if (!Array.isArray(arr)) arr = [];
    arr.push({ gb_test: true, at: new Date().toISOString(), note: 'élément de test locales' });
    setLS(key, arr.slice(-50));
    paintPoison('Élément de test déposé dans « ' + key + ' ».');
    toast('Élément de test déposé.');
  }
  function poisonRemove() {
    var key = poisonKey();
    if (!w.confirm('Retirer les éléments de test de « ' + key + ' » sur cet appareil ?')) return;
    var arr = getLS(key, []);
    var kept = Array.isArray(arr) ? arr.filter(function (x) {
      return !(x && x.gb_test === true);
    }) : [];
    if (kept.length) setLS(key, kept); else delLS(key);
    refreshViews();
    paintPoison('Éléments de test retirés ; état propre.');
    toast('Éléments de test retirés.');
  }
  function poisonReset() {
    var key = poisonKey();
    if (!w.confirm('Réinitialiser entièrement « ' + key + ' » sur cet appareil ?')) return;
    delLS(key);
    refreshViews();
    paintPoison('Stockage « ' + key + ' » réinitialisé ; état propre.');
    toast('Stockage de test réinitialisé.');
  }
  function refreshViews() {
    try { if (w.GBArena && typeof w.GBArena.refresh === 'function') w.GBArena.refresh(); } catch (e) {}
    try { d.dispatchEvent(new Event('gb-decks-refresh')); } catch (e) {}
    try { d.dispatchEvent(new Event('cr-feed-update')); } catch (e) {}
  }
  paintPoison('');

  /* ---------- Intégrité : uniquement des chemins locaux ---------- */
  var LOCAL_PATHS = [
    'version.json', 'travail_live.json', 'index.html',
    'js/app.js', 'js/gb-core.js', 'js/gb-dev.js', 'js/gb-dev-advanced.js',
    'js/gb-decks.js', 'js/gb-arena.js', 'js/sounds.js',
    'css/app.css', 'css/admin.css', 'css/gb-dev-advanced.css',
    'audio/golden-beast-ambient.weba', 'assets/cards/poison.png'
  ];
  function localOnly(p) {
    var s = String(p || '');
    if (!s || /^\s/.test(s)) return false;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return false;
    if (/^\/\//.test(s) || /^\\\\/.test(s)) return false;
    if (s.indexOf('..') >= 0) return false;
    return true;
  }
  function headCheck(path) {
    return fetch(path, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      if (r.ok) return true;
      if (r.status === 405 || r.status === 403 || r.status === 501) {
        return fetch(path, { cache: 'no-store', headers: { Range: 'bytes=0-0' } })
          .then(function (r2) { return !!(r2.ok || r2.status === 206); }, function () { return false; });
      }
      return false;
    }, function () { return false; });
  }
  function runIntegrity() {
    if (!devGate()) { toast('Mode développeur requis.'); return; }
    var out = $('#gbadv-integrity-out', root);
    if (!out) return;
    out.textContent = 'Vérification des chemins locaux en cours…';
    var paths = LOCAL_PATHS.filter(localOnly);
    Promise.all(paths.map(headCheck)).then(function (res) {
      var ok = res.filter(Boolean).length;
      var html = '<span class="gb-dev-adv gbadv-pill ' + (ok === paths.length ? 'good' : 'bad') + '">' +
        ok + '/' + paths.length + ' chemins présents</span>';
      html += paths.map(function (p, i) {
        return '<span class="gb-dev-adv gbadv-pill ' + (res[i] ? 'good' : 'bad') + '">' +
          (res[i] ? 'Présent' : 'Absent') + ' · ' + esc(p) + '</span>';
      }).join('');
      out.innerHTML = html;
      toast(ok === paths.length ? 'Tous les chemins locaux sont présents.' : 'Certains chemins locaux manquent.');
    }, function () { out.textContent = 'Vérification indisponible sur cet appareil.'; });
  }

  /* ---------- Console IP : jamais rendue quand le mode dev est éteint ---------- */
  function normalizeState(data) {
    var list = [], dups = [];
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object') {
      list = data.members || data.online || data.players || data.state || [];
      dups = data.duplicates || data.doublons || [];
    }
    return { list: Array.isArray(list) ? list : [], dups: Array.isArray(dups) ? dups : [] };
  }
  function renderIp(data) {
    if (!devGate()) { clearIp(); return; }
    var out = $('#gbadv-ip-out', root);
    if (!out) return;
    var norm = normalizeState(data);
    var rows = norm.list.slice(0, 40).map(function (m) {
      m = m || {};
      var name = m.nick || m.name || m.pseudo || '—';
      var role = m.role || m.devRole || m.grade || '—';
      var ip = m.ip || m.ipPrivate || m.privateIp || '—';
      var pub = m.ipPublic || m.publicIp || '—';
      return '<li class="gb-dev-adv gbadv-item"><b>' + esc(name) + '</b> · ' + esc(role) +
        '<br>IP privée : ' + esc(ip) + ' · IP publique : ' + esc(pub) + '</li>';
    }).join('');
    var dups = norm.dups.slice(0, 20).map(function (x) {
      return '<li class="gb-dev-adv gbadv-item">' + esc(typeof x === 'object' ? JSON.stringify(x) : x) + '</li>';
    }).join('');
    out.innerHTML = '<p class="gb-dev-adv gbadv-note">Nom, rôle, IP et doublons — visibles uniquement en mode développeur.</p>' +
      '<ul class="gb-dev-adv gbadv-list gbadv-show">' + (rows || '<li class="gb-dev-adv gbadv-empty">Aucun membre connecté.</li>') + '</ul>' +
      '<p class="gb-dev-adv gbadv-note">Doublons détectés</p>' +
      '<ul class="gb-dev-adv gbadv-list gbadv-show">' + (dups || '<li class="gb-dev-adv gbadv-empty">Aucun doublon signalé.</li>') + '</ul>';
    state.ipLoaded = true;
  }
  function runIp() {
    if (!devGate()) { toast('Mode développeur requis.'); clearIp(); return; }
    var t = token();
    if (!t) { toast('Jeton développeur absent.'); clearIp(); return; }
    var out = $('#gbadv-ip-out', root);
    if (!out) return;
    out.textContent = 'Interrogation de l’état en ligne en cours…';
    fetch('/api/online/dev/state', {
      method: 'GET', cache: 'no-store', headers: { 'X-Admin-Token': t }
    }).then(function (r) {
      if (r.status === 403) { out.textContent = 'Accès refusé (403) : jeton développeur insuffisant.'; return null; }
      if (!r.ok) { out.textContent = 'État indisponible (code ' + r.status + ').'; return null; }
      return r.json().catch(function () { return null; });
    }).then(function (data) {
      if (!data) return;
      if (!devGate()) { clearIp(); return; }
      setLS('cr_gbadv_ip_state', data);
      renderIp(data);
    }).catch(function () {
      if (devGate()) out.textContent = 'Serveur indisponible pour cette consultation.';
      else clearIp();
    });
  }
  function exportIp() {
    if (!devGate() || !state.ipLoaded) { toast('Aucune donnée développeur à exporter.'); return; }
    var raw = '';
    try { raw = localStorage.getItem('cr_gbadv_ip_state') || ''; } catch (e) {}
    if (!raw) { toast('Export indisponible : relisez l’état en ligne.'); return; }
    copyText(raw, function () { toast('Export développeur copié.'); },
      function () { toast('Copie indisponible sur cet appareil.'); });
  }

  /* ---------- Détecteur d'éléments hors écran ---------- */
  function selOf(el) {
    if (!el || el.nodeType !== 1) return '';
    var s = String(el.tagName || '').toLowerCase();
    if (!s) return '';
    if (el.id) s += '#' + el.id;
    var cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) s += '.' + cls.join('.');
    return s;
  }
  function runOffscreen() {
    if (!devGate()) { toast('Mode développeur requis.'); return; }
    var out = $('#gbadv-offscreen-out', root);
    if (!out) return;
    var all = $$('body *'), found = [];
    for (var i = 0; i < all.length && found.length < 25; i++) {
      var el = all[i];
      if (el.closest && el.closest('.gb-dev-adv, #dev-panel, #dev-feed, #rect-overlay')) continue;
      var st = w.getComputedStyle ? w.getComputedStyle(el) : null;
      if (st && (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0)) continue;
      var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!r || !r.width || !r.height) continue;
      if (r.right < 0 || r.bottom < 0 || r.left > w.innerWidth || r.top > w.innerHeight) {
        found.push(selOf(el) + ' [' + Math.round(r.left) + ',' + Math.round(r.top) + ']');
      }
    }
    state.offscreen = found.length + ' élément(s) hors écran';
    out.innerHTML = '<span class="gb-dev-adv gbadv-pill">' + state.offscreen + '</span>' +
      (found.length ? '<ul class="gb-dev-adv gbadv-list gbadv-show">' + found.map(function (s) {
        return '<li class="gb-dev-adv gbadv-item">' + esc(s) + '</li>';
      }).join('') + '</ul>' : '<p class="gb-dev-adv gbadv-note">Aucun élément visible hors de la fenêtre.</p>');
    toast('Analyse des éléments hors écran terminée.');
  }

  /* ---------- Contraste des badges sur tous les thèmes ---------- */
  function parseColor(c) {
    if (!c) return null;
    var m = String(c).match(/rgba?\(([^)]+)\)/i);
    if (!m) return null;
    var p = m[1].split(',');
    return { r: parseFloat(p[0]) || 0, g: parseFloat(p[1]) || 0, b: parseFloat(p[2]) || 0, a: p.length > 3 ? parseFloat(p[3]) : 1 };
  }
  function luminance(c) {
    function f(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function ratio(a, b) {
    var l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function bgOf(el) {
    var cur = el;
    while (cur && cur.nodeType === 1) {
      var c = w.getComputedStyle ? parseColor(w.getComputedStyle(cur).backgroundColor) : null;
      if (c && c.a > 0.5) return c;
      cur = cur.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }
  function runContrast() {
    if (!devGate()) { toast('Mode développeur requis.'); return; }
    var out = $('#gbadv-contrast-out', root);
    if (!out) return;
    var themes = ['royale-dark', 'light', 'golden'];
    var badges = $$('.pill, .badge, [class*="badge"], .cmd-state, #update-count, .toggle-state, .df-status, .gbadv-pill').slice(0, 12);
    if (!badges.length) { out.textContent = 'Aucun badge détecté sur cette page.'; return; }
    var original = d.body.getAttribute('data-theme');
    var rows = [], bad = 0;
    try {
      themes.forEach(function (theme) {
        d.body.setAttribute('data-theme', theme);
        badges.forEach(function (b) {
          var fg = w.getComputedStyle ? parseColor(w.getComputedStyle(b).color) : null;
          if (!fg) return;
          var r = ratio(fg, bgOf(b));
          var ok = r >= 4.5;
          if (!ok) bad++;
          rows.push({ theme: theme, sel: selOf(b) || 'badge', r: r, ok: ok });
        });
      });
    } finally {
      if (original === null) d.body.removeAttribute('data-theme');
      else d.body.setAttribute('data-theme', original);
    }
    state.contrast = rows.length + ' mesure(s), ' + bad + ' sous le seuil 4,5:1';
    out.innerHTML = '<span class="gb-dev-adv gbadv-pill ' + (bad ? 'bad' : 'good') + '">' + state.contrast + '</span>' +
      '<ul class="gb-dev-adv gbadv-list gbadv-show">' + rows.slice(0, 18).map(function (x) {
        return '<li class="gb-dev-adv gbadv-item">' + esc(x.theme) + ' · ' + esc(x.sel) + ' · ' +
          x.r.toFixed(2) + ':1 · ' + (x.ok ? 'lisible' : 'à corriger') + '</li>';
      }).join('') + '</ul>';
    toast('Contraste des badges analysé sur les trois thèmes.');
  }

  /* ---------- UTF-8 et cohérence des routes (sans requête) ---------- */
  function runUtf8() {
    if (!devGate()) { toast('Mode développeur requis.'); return; }
    var out = $('#gbadv-utf8-out', root);
    if (!out) return;
    var enc = d.characterSet || d.charset || 'inconnu';
    var lang = d.documentElement.getAttribute('lang') || 'non défini';
    var local = 0, external = [];
    $$('script[src], link[href]').forEach(function (n) {
      var u = n.getAttribute('src') || n.getAttribute('href') || '';
      if (/^[a-z][a-z0-9+.-]*:/i.test(u) || /^\/\//.test(u)) external.push(u);
      else local++;
    });
    var routes = ['/', '/mobile/', '/admin/', '/api/version', '/api/online/dev/state', '/download/app.apk'];
    var okRoutes = routes.filter(function (p) { return p.charAt(0) === '/' && p.charAt(1) !== '/'; }).length;
    state.utf8 = 'Encodage ' + enc + ' · langue ' + lang + ' · ' + local + ' ressource(s) locale(s) · ' +
      external.length + ' externe(s) · ' + okRoutes + '/' + routes.length + ' route(s) locales cohérentes';
    out.innerHTML = '<span class="gb-dev-adv gbadv-pill ' + (enc.toUpperCase() === 'UTF-8' && !external.length ? 'good' : 'bad') + '">' +
      esc(state.utf8) + '</span>' + (external.length ? '<ul class="gb-dev-adv gbadv-list gbadv-show">' +
      external.map(function (u) { return '<li class="gb-dev-adv gbadv-item">' + esc(u) + '</li>'; }).join('') + '</ul>' : '');
    toast('Vérification UTF-8 et routes terminée.');
  }

  /* ---------- Rapport complet et rappel de sauvegarde ---------- */
  var BACKUP_HINT = 'Avant la sauvegarde miroir : videz le cache du navigateur, retirez les fichiers temporaires ' +
    '(*.tmp, anciennes captures) et vérifiez qu’aucun élément de test ne subsiste dans le stockage local. ' +
    'La source reste l’unique référence ; aucun fichier n’est modifié par cet outil.';
  function buildReport() {
    var parts = [];
    parts.push('The Golden Beast — rapport développeur avancé');
    parts.push('Date : ' + new Date().toLocaleString('fr-FR'));
    parts.push('Mode développeur : ' + (devGate() ? 'actif' : 'inactif'));
    parts.push('Sélection : ' + rectSummary());
    parts.push('Filtre du flux : ' + state.feedMode);
    parts.push('Fichiers locaux : ' + textOf('#gbadv-integrity-out'));
    parts.push('Hors écran : ' + (state.offscreen || textOf('#gbadv-offscreen-out')));
    parts.push('Contraste : ' + (state.contrast || textOf('#gbadv-contrast-out')));
    parts.push('UTF-8 et routes : ' + (state.utf8 || textOf('#gbadv-utf8-out')));
    parts.push('Notifications locales : ' + notifs().length);
    parts.push('Données de test : ' + textOf('#gbadv-poison-out'));
    if (devGate()) parts.push('Console IP : ' + textOf('#gbadv-ip-out'));
    else parts.push('Console IP : non consultée (mode développeur inactif).');
    parts.push('Rappel sauvegarde : ' + BACKUP_HINT);
    return parts.join('\n');
  }

  /* ---------- Unique répartiteur d'actions ---------- */
  if (panel) panel.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b) return;
    var act = b.getAttribute('data-act');
    switch (act) {
      case 'cursor': setCursor(!d.body.classList.contains('gbadv-crosshair')); break;
      case 'grid': setGrid(!d.body.classList.contains('align-grid')); break;
      case 'rect-copy': copyRectReport(); break;
      case 'rect-stop': stopRect(); break;
      case 'notif-add': addNotif(); break;
      case 'notif-clear': clearNotifs(); break;
      case 'integrity': runIntegrity(); break;
      case 'poison': poison(); break;
      case 'poison-remove': poisonRemove(); break;
      case 'poison-reset': poisonReset(); break;
      case 'ip-run': runIp(); break;
      case 'ip-export': exportIp(); break;
      case 'ip-clear': clearIp(); break;
      case 'offscreen': runOffscreen(); break;
      case 'contrast': runContrast(); break;
      case 'utf8': runUtf8(); break;
      case 'hint-copy': copyText(BACKUP_HINT, function () { toast('Rappel de sauvegarde copié.'); }); break;
      case 'report-copy':
        var report = buildReport();
        var out = $('#gbadv-report-out', root);
        if (out) out.textContent = report;
        copyText(report, function () { toast('Rapport complet copié.'); },
          function () { toast('Rapport affiché dans le panneau.'); });
        break;
      default: break;
    }
  });

  window.__gbDevReady = true;
})();
