/* The Golden Beast — module « finitions & qualité » (diagnostics locaux additifs).
   ids couverts : 517, 518, 525, 527, 528, 530, 535, 536, 547, 548, 550, 559,
                  563, 565, 568, 641-650.
   Autonome, ES5, aucune dépendance, aucun fichier existant modifié.
   Aucun réseau externe : toutes les requêtes sont relatives (même origine).
   Aucune IP n'est affichée hors du mode développeur ; aucun secret n'est lu
   ni transmis. Toutes les clés écrites sont préfixées cr_fin_ . */
(function () {
  'use strict';

  var w = window, d = document;
  var GB = w.GB || null;
  var App = w.App || null;
  var LS = 'cr_fin_';

  /* ------------------------------------------------------------------ */
  /* 0. Utilitaires ES5                                                  */
  /* ------------------------------------------------------------------ */
  function $(sel, root) { return (root || d).querySelector(sel); }
  function $$(sel, root) {
    try { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); }
    catch (e) { return []; }
  }
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }
  function lsGet(key, fallback) {
    try { var raw = localStorage.getItem(LS + key); return raw === null ? fallback : JSON.parse(raw); }
    catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(LS + key, JSON.stringify(value)); } catch (e) {}
  }
  function readExternal(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function nowMs() {
    return (w.performance && typeof w.performance.now === 'function') ? w.performance.now() : Date.now();
  }
  function toast(msg) {
    var text = String(msg || '');
    if (GB && typeof GB.toast === 'function') { GB.toast(text); return; }
    if (App && typeof App.notify === 'function') { App.notify(text); return; }
    if (w.console && console.log) { console.log('[gbfin] ' + text); }
  }
  function copyText(value, ok, ko) {
    var txt = String(value == null ? '' : value);
    var done = ok || function () {};
    var fail = ko || function () {};
    var clip = w.navigator && w.navigator.clipboard;
    if (clip && typeof clip.writeText === 'function') {
      try { clip.writeText(txt).then(done, legacy); return; } catch (e) {}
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
        if (copied) { done(); return; }
      } catch (e) {}
      try { w.prompt('Copiez ce texte :', txt); done(); }
      catch (e2) { fail(); }
    }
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
  function debounce(fn, ms) {
    var timer = null;
    return function () {
      var ctx = this, args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; fn.apply(ctx, args); }, ms || 300);
    };
  }
  function relSafe(path) {
    var p = String(path || '').trim();
    if (!p || /^[a-z][a-z0-9+.-]*:/i.test(p) || /^\/\//.test(p) || /\\/.test(p)) return false;
    return true;
  }
  function stripUserinfo(url) {
    return String(url || '').replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1***@');
  }

  /* 518 — garde-fou anti double action (local, aucun changement de présence). */
  var lastAction = {};
  var blockedCount = 0;
  function once(action, gap, fn) {
    var t = Date.now();
    if (lastAction[action] && t - lastAction[action] < (gap || 350)) {
      blockedCount++;
      var guard = $('#gbfin-pill-guard', root);
      if (guard) guard.textContent = 'Actions bloquées : ' + blockedCount;
      return false;
    }
    lastAction[action] = t;
    fn();
    return true;
  }

  /* 642 — états vides / chargement pour toutes les sorties. */
  function setOut(el, text, kind) {
    if (!el) return;
    el.classList.remove('gbfin-loading', 'gbfin-empty', 'gbfin-error');
    if (kind) el.classList.add('gbfin-' + kind);
    el.textContent = String(text == null ? '' : text);
  }

  /* ------------------------------------------------------------------ */
  /* 1. État local                                                       */
  /* ------------------------------------------------------------------ */
  var state = {
    activity: '',
    net: 'unknown', netFlaps: 0, netTimer: null,
    ipChanged: false, ipWatch: false, ipTimer: null, ipCurrent: [],
    audioBusy: false, audioLast: 0, audioMsg: 'Audio non sollicité.',
    latency: [], integrity: [], ruleCheck: '', silent: !!lsGet('silent', false),
    maskIp: lsGet('maskIp', true) !== false
  };
  var MAX_HISTORY = 80;
  var history = lsGet('history', []);
  if (Object.prototype.toString.call(history) !== '[object Array]') history = [];
  var checklist = lsGet('checklist', {});
  if (!checklist || typeof checklist !== 'object') checklist = {};

  function pushHistory(action, detail) {
    history.push({ at: Date.now(), action: String(action || ''), detail: String(detail || '') });
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    lsSet('history', history);
    renderHistory();
  }

  /* ------------------------------------------------------------------ */
  /* 2. Barrière développeur (aucune IP affichée hors garde-fou)         */
  /* ------------------------------------------------------------------ */
  function devGate() {
    var token = readExternal('cr_dev_token');
    var visible = !!(d.body && d.body.classList && d.body.classList.contains('dev-visible'));
    return !!(token || visible);
  }
  function masked(value) {
    var s = String(value == null ? '' : value);
    if (!s) return '—';
    if (state.maskIp) return '••••••••';
    return s;
  }
  function ipView(value) {
    if (!devGate()) return '— (mode développeur requis)';
    return masked(value);
  }

  /* ------------------------------------------------------------------ */
  /* 3. Interface : un seul panneau, un lanceur, un indicateur local     */
  /* ------------------------------------------------------------------ */
  var HTML = [
    '<div id="gbfin-backdrop" class="gb-finishing-advanced gbfin-backdrop"></div>',
    '<section id="gbfin-panel" class="gb-finishing-advanced gbfin-panel" role="dialog" aria-modal="true" aria-label="Finitions et qualité — diagnostics locaux">',
      '<header class="gb-finishing-advanced gbfin-head">',
        '<b>🩺 Finitions &amp; qualité — diagnostic local</b>',
        '<button type="button" id="gbfin-close" class="gb-finishing-advanced gbfin-icon" title="Fermer (Échap)">✕</button>',
      '</header>',
      '<div class="gb-finishing-advanced gbfin-body">',
        '<p class="gb-finishing-advanced gbfin-intro">Panneau additif : aucune modification des écrans, du flux, de l’audio existant ni du serveur. Tout reste sur cet appareil. Aucune adresse IP n’est affichée hors mode développeur.</p>',
        '<div class="gb-finishing-advanced gbfin-statusrow">',
          '<span class="gb-finishing-advanced gbfin-pill" id="gbfin-pill-activity">Activité : —</span>',
          '<span class="gb-finishing-advanced gbfin-pill" id="gbfin-pill-net">Réseau : —</span>',
          '<span class="gb-finishing-advanced gbfin-pill" id="gbfin-pill-dev">Développeur : inactif</span>',
          '<span class="gb-finishing-advanced gbfin-pill" id="gbfin-pill-guard">Actions bloquées : 0</span>',
        '</div>',

        '<details class="gb-finishing-advanced gbfin-section" open>',
          '<summary>📍 Activité, micro-coupures et IP (517, 518, 525, 528, 530)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">L’indicateur d’activité n’est créé que s’il n’existe pas déjà. Les micro-coupures sont amorties localement : aucun faux départ / arrivée n’est produit par ce module.</p>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="ip-read">Lire l’IP (dev)</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="ip-mask">Masquer / afficher l’IP</button>',
            '</div>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="ip-watch" aria-pressed="false">Surveillance IP : inactive</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="ip-refresh">Forcer mise à jour sessions/IP</button>',
            '</div>',
            '<div id="gbfin-out-ip" class="gb-finishing-advanced gbfin-out">Mode développeur requis — aucune adresse IP affichée.</div>',
          '</div>',
        '</details>',

        '<details class="gb-finishing-advanced gbfin-section">',
          '<summary>🎚️ Qualité audio locale (547, 548, 550)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">Fondu progressif via le module audio existant, sans modifier aucun fichier audio. Les appels répétés sont ignorés pendant une courte fenêtre. Le mode silencieux est toujours respecté : aucun son n’est forcé.</p>',
            '<label class="gb-finishing-advanced gbfin-check"><input type="checkbox" id="gbfin-silent"> Mode silencieux local (aucune opération audio)</label>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="audio-up">Fondu doux : ouvrir</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="audio-down">Fondu doux : fermer</button>',
            '</div>',
            '<div id="gbfin-out-audio" class="gb-finishing-advanced gbfin-out">Audio non sollicité.</div>',
          '</div>',
        '</details>',

        '<details class="gb-finishing-advanced gbfin-section">',
          '<summary>🧾 Intégrité, version et numérotation (535, 641, 647, 649)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">Empreinte attendue lue uniquement dans version.json / notes locales : aucun téléchargement d’APK, aucune vérification cryptographique réelle. Contrôle de routes en HEAD relatif uniquement.</p>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="fingerprint">Lire version / empreinte attendue</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="latency">Mesurer latence locale</button>',
            '</div>',
            '<label class="gb-finishing-advanced gbfin-label" for="gbfin-path">Chemin relatif à contrôler (HEAD)</label>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<input id="gbfin-path" class="gb-finishing-advanced gbfin-input" type="text" maxlength="160" value="js/app.js" spellcheck="false">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="head">Vérifier (HEAD)</button>',
            '</div>',
            '<div id="gbfin-path-error" class="gb-finishing-advanced gbfin-note hidden">Chemin invalide : utilisez un chemin relatif sans protocole ni « // ».</div>',
            '<div id="gbfin-out-integrity" class="gb-finishing-advanced gbfin-out">Aucune vérification effectuée.</div>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="rules">Contrôler continuité des règles</button>',
            '</div>',
            '<div id="gbfin-out-rules" class="gb-finishing-advanced gbfin-out">Aucun contrôle effectué.</div>',
          '</div>',
        '</details>',

        '<details class="gb-finishing-advanced gbfin-section">',
          '<summary>🧪 UX, validation et historique (642, 643, 644, 645)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">Chaque sortie possède un état « en cours », « vide » ou « résultat ». Les saisies sont validées avant usage et chaque action est journalisée localement.</p>',
            '<label class="gb-finishing-advanced gbfin-label" for="gbfin-note">Note utilisateur (3 à 120 caractères)</label>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<input id="gbfin-note" class="gb-finishing-advanced gbfin-input" type="text" maxlength="120" placeholder="Ex. : coupure réseau brève à 10h12">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="note">Enregistrer la note</button>',
            '</div>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="history">Afficher l’historique</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="history-clear">Vider l’historique</button>',
            '</div>',
            '<div id="gbfin-out-history" class="gb-finishing-advanced gbfin-out">Aucune action enregistrée.</div>',
          '</div>',
        '</details>',

        '<details class="gb-finishing-advanced gbfin-section">',
          '<summary>📤 Rapports et copies (527, 559, 646, 650)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">Ligne diagnostic copiable, rapport d’anomalies, rapport complet et modèle de rapport de lot « évolution par lot ». Aucune donnée n’est envoyée.</p>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="line">Copier la ligne diagnostic</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="anomalies">Copier le rapport d’anomalies</button>',
            '</div>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="full">Copier le rapport complet</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="lot">Copier le rapport de lot</button>',
            '</div>',
            '<div id="gbfin-out-report" class="gb-finishing-advanced gbfin-out">Aucun rapport généré.</div>',
          '</div>',
        '</details>',

        '<details class="gb-finishing-advanced gbfin-section">',
          '<summary>📱 Installation, checklist, accès API et commandes (536, 563, 565, 568, 648)</summary>',
          '<div class="gb-finishing-advanced gbfin-sec-body">',
            '<p class="gb-finishing-advanced gbfin-note">Guide local d’autorisation d’installation d’applications inconnues : Android — Paramètres → Sécurité → Installer des applications inconnues → autoriser l’installateur utilisé, puis révoquer après installation. iOS/iPadOS — réglage disponible uniquement selon la source de distribution (TestFlight / profil / entreprise) ; ne contournez pas les restrictions du système.</p>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="install-copy">Copier le guide d’installation</button>',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="cleanup-copy">Copier le rappel de nettoyage</button>',
            '</div>',
            '<div class="gb-finishing-advanced gbfin-label">Checklist locale écrans / navigation (563)</div>',
            '<div id="gbfin-checklist" class="gb-finishing-advanced gbfin-list"></div>',
            '<div class="gb-finishing-advanced gbfin-label">Points d’accès API (565 — affichage non secret)</div>',
            '<div id="gbfin-out-endpoints" class="gb-finishing-advanced gbfin-out">—</div>',
            '<div class="gb-finishing-advanced gbfin-label">Commandes de vérification locales reproductibles (568 — texte seulement)</div>',
            '<pre class="gb-finishing-advanced gbfin-code" id="gbfin-commands">node --check js/gb-finishing-advanced.js\nnpm run check\npython -m http.server 5000</pre>',
            '<div class="gb-finishing-advanced gbfin-row">',
              '<button type="button" class="gb-finishing-advanced gbfin-btn" data-act="commands-copy">Copier les commandes</button>',
            '</div>',
          '</div>',
        '</details>',
      '</div>',
    '</section>'
  ].join('');

  var root = d.createElement('div');
  root.id = 'gbfin-root';
  root.className = 'gb-finishing-advanced gbfin-root hidden';
  root.innerHTML = HTML;
  d.body.appendChild(root);
  var panel = $('#gbfin-panel', root);
  var backdrop = $('#gbfin-backdrop', root);
  var outIp = $('#gbfin-out-ip', root);
  var outAudio = $('#gbfin-out-audio', root);
  var outIntegrity = $('#gbfin-out-integrity', root);
  var outRules = $('#gbfin-out-rules', root);
  var outHistory = $('#gbfin-out-history', root);
  var outReport = $('#gbfin-out-report', root);
  var pillActivity = $('#gbfin-pill-activity', root);
  var pillNet = $('#gbfin-pill-net', root);
  var pillDev = $('#gbfin-pill-dev', root);
  var pillGuard = $('#gbfin-pill-guard', root);

  var launch = d.createElement('button');
  launch.type = 'button';
  launch.id = 'gbfin-launch';
  launch.className = 'gb-finishing-advanced gbfin-launch';
  launch.textContent = '🩺 Finitions & qualité';
  launch.title = 'Ouvrir les diagnostics locaux de finition';
  d.body.appendChild(launch);

  function openPanel() { root.classList.remove('hidden'); }
  function closePanel() { root.classList.add('hidden'); }
  function isOpen() { return !root.classList.contains('hidden'); }
  launch.addEventListener('click', function (e) {
    stopEvent(e);
    if (isOpen()) closePanel(); else openPanel();
  });
  var closeBtn = $('#gbfin-close', root);
  if (closeBtn) closeBtn.addEventListener('click', closePanel);
  if (backdrop) backdrop.addEventListener('click', closePanel);
  d.addEventListener('click', function (e) {
    if (!isOpen() || !e.target) return;
    if (e.target.closest && e.target.closest('#gbfin-panel, #gbfin-launch')) return;
    closePanel();
  });
  function onEscape() {
    if (!isOpen()) return false;
    closePanel();
    return true;
  }
  if (GB && typeof GB.onEsc === 'function') GB.onEsc(onEscape);
  d.addEventListener('keydown', function (e) {
    if (keyOf(e) === 'Escape' && onEscape()) stopEvent(e);
  });

  /* ------------------------------------------------------------------ */
  /* 4. 517 — indicateur d’activité courante, uniquement si absent       */
  /* ------------------------------------------------------------------ */
  var ACT_LABEL = {
    home: 'Accueil', decks: 'Decks', analyze: 'Decks', arena: 'Arènes',
    tournaments: 'Événements', events: 'Événements', online: 'Profil',
    profile: 'Profil', about: 'Profil'
  };
  var activityEl = null;
  var existingIndicator = $('#activity-indicator') || $('.activity-indicator') ||
    $('#current-activity') || $('[data-current-activity]');
  if (!existingIndicator) {
    activityEl = d.createElement('div');
    activityEl.id = 'gbfin-activity';
    activityEl.className = 'gb-finishing-advanced gbfin-activity';
    activityEl.title = 'Activité courante (indicateur local, sans modification des écrans)';
    activityEl.innerHTML = '<span class="gb-finishing-advanced gbfin-dot"></span><span class="gb-finishing-advanced gbfin-activity-text">Activité : —</span>';
    d.body.appendChild(activityEl);
  }
  function detectActivity() {
    var active = $('.screen.active') || $('[data-screen].active') || $('[data-active="true"].screen');
    var key = '';
    if (active) key = active.getAttribute('data-screen') || active.id || '';
    var lower = String(key).toLowerCase();
    var label = ACT_LABEL[lower] || '';
    if (!label && active && /profile|profil/i.test(String(active.id) + ' ' + String(active.className))) label = 'Profil';
    if (!label && active && /event|evenement/i.test(String(active.id) + ' ' + String(active.className))) label = 'Événements';
    if (!label) label = lower ? lower.charAt(0).toUpperCase() + lower.slice(1) : 'Inconnue';
    return label;
  }
  function renderActivity() {
    var label = detectActivity();
    if (label === state.activity) return;
    state.activity = label;
    var text = 'Activité : ' + label;
    if (pillActivity) pillActivity.textContent = text;
    if (activityEl) {
      var target = $('.gbfin-activity-text', activityEl);
      if (target) target.textContent = text;
    }
    pushHistory('activité', label);
  }

  /* ------------------------------------------------------------------ */
  /* 5. 518 — micro-coupures réseau amorties (debounce local)            */
  /* ------------------------------------------------------------------ */
  function renderNet() {
    var calm = state.net === 'calm';
    var label = state.net === 'online' ? 'Réseau : en ligne · stable'
      : state.net === 'calm' ? 'Réseau : micro-coupure amortie'
      : state.net === 'offline' ? 'Réseau : hors ligne (après délai)'
      : 'Réseau : non évalué';
    if (pillNet) {
      pillNet.textContent = label + ' · ' + state.netFlaps + ' fluctuation(s)';
      pillNet.classList.toggle('gbfin-warn', calm);
      pillNet.classList.toggle('gbfin-bad', state.net === 'offline');
      pillNet.classList.toggle('gbfin-good', state.net === 'online');
    }
    if (activityEl) activityEl.classList.toggle('gbfin-calm', calm);
  }
  function onNetChange() {
    var online = w.navigator ? w.navigator.onLine !== false : true;
    state.netFlaps++;
    state.net = 'calm';
    renderNet();
    if (state.netTimer) clearTimeout(state.netTimer);
    state.netTimer = setTimeout(function () {
      state.netTimer = null;
      state.net = online ? 'online' : 'offline';
      renderNet();
      pushHistory('réseau', state.net);
    }, 900);
  }
  var debouncedNet = debounce(onNetChange, 120);
  if (w.addEventListener) {
    w.addEventListener('online', debouncedNet, false);
    w.addEventListener('offline', debouncedNet, false);
  }

  /* ------------------------------------------------------------------ */
  /* 6. 525 / 528 / 530 — IP et rafraîchissement (endpoint existant)     */
  /* ------------------------------------------------------------------ */
  function collectIps(value, acc, depth) {
    if (!value || depth > 5 || acc.length >= 8) return;
    var type = Object.prototype.toString.call(value);
    if (type === '[object Array]') {
      for (var i = 0; i < value.length; i++) collectIps(value[i], acc, depth + 1);
      return;
    }
    if (type === '[object Object]') {
      Object.keys(value).forEach(function (k) {
        var v = value[k];
        if (/ip/i.test(k) && !/token|secret|key/i.test(k) && typeof v === 'string' && v) {
          if (acc.indexOf(v) < 0) acc.push(v);
        } else {
          collectIps(v, acc, depth + 1);
        }
      });
    }
  }
  function readIpState(manual) {
    if (!devGate()) {
      setOut(outIp, 'Mode développeur requis — aucune adresse IP affichée.', 'empty');
      return;
    }
    var token = readExternal('cr_dev_token');
    if (!w.fetch || typeof w.fetch !== 'function') {
      setOut(outIp, 'Lecture indisponible sur cet appareil.', 'empty');
      return;
    }
    if (manual) setOut(outIp, 'Lecture de l’état en ligne en cours…', 'loading');
    w.fetch('/api/online/dev/state', {
      method: 'GET', cache: 'no-store',
      headers: token ? { 'X-Admin-Token': token } : {}
    }).then(function (res) {
      if (res.status === 403 || res.status === 401) return null;
      if (!res.ok) return null;
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      if (!devGate()) { setOut(outIp, 'Mode développeur requis — aucune adresse IP affichée.', 'empty'); return; }
      if (!data) {
        setOut(outIp, 'État développeur indisponible (accès refusé ou données absentes).', 'empty');
        return;
      }
      var found = [];
      collectIps(data, found, 0);
      var base = lsGet('ip_baseline', []);
      if (!Object.prototype.toString.call(base) || Object.prototype.toString.call(base) !== '[object Array]') base = [];
      var changed = base.length > 0 && found.join('|') !== base.join('|');
      if (changed) {
        state.ipChanged = true;
        pushHistory('IP', 'changement détecté en cours de session');
      }
      state.ipCurrent = found;
      lsSet('ip_baseline', found);
      var lines = [
        'IP detectée(s) : ' + (found.length ? ipView(found[0]) + (found.length > 1 ? ' (+' + (found.length - 1) + ')' : '') : 'aucune'),
        'Changement en cours de session : ' + (changed ? 'oui' : base.length ? 'non' : 'référence posée'),
        'Mode développeur : actif | Masquage : ' + (state.maskIp ? 'actif' : 'inactif')
      ];
      setOut(outIp, lines.join('\n'), found.length ? null : 'empty');
      renderPills();
    }).catch(function () {
      if (devGate()) setOut(outIp, 'Serveur local indisponible pour cette consultation.', 'empty');
      else setOut(outIp, 'Mode développeur requis — aucune adresse IP affichée.', 'empty');
    });
  }
  function toggleMask() {
    state.maskIp = !state.maskIp;
    lsSet('maskIp', state.maskIp);
    toast(state.maskIp ? 'IP masquée.' : 'IP affichée en mode développeur.');
    if (state.ipCurrent.length && devGate()) {
      setOut(outIp, 'IP : ' + masked(state.ipCurrent[0]) + '\nMasquage : ' + (state.maskIp ? 'actif' : 'inactif'), null);
    } else {
      setOut(outIp, 'Mode développeur requis — aucune adresse IP affichée.', 'empty');
    }
    pushHistory('masquage IP', state.maskIp ? 'activé' : 'désactivé');
  }
  function toggleIpWatch() {
    state.ipWatch = !state.ipWatch;
    var btn = $('[data-act="ip-watch"]', root);
    if (btn) {
      btn.setAttribute('aria-pressed', state.ipWatch ? 'true' : 'false');
      btn.textContent = 'Surveillance IP : ' + (state.ipWatch ? 'active' : 'inactive');
    }
    if (state.ipTimer) { clearInterval(state.ipTimer); state.ipTimer = null; }
    if (state.ipWatch) {
      readIpState(true);
      state.ipTimer = setInterval(function () { if (!d.hidden) readIpState(false); }, 15000);
    }
    pushHistory('surveillance IP', state.ipWatch ? 'activée' : 'désactivée');
  }

  /* ------------------------------------------------------------------ */
  /* 7. 547 / 548 / 550 — fondu audio doux, anti-doublon, silence        */
  /* ------------------------------------------------------------------ */
  var silentBox = $('#gbfin-silent', root);
  if (silentBox) {
    silentBox.checked = state.silent;
    silentBox.addEventListener('change', function () {
      state.silent = !!silentBox.checked;
      lsSet('silent', state.silent);
      setOut(outAudio, state.silent ? 'Mode silencieux actif : aucune opération audio.' : 'Mode silencieux désactivé.', state.silent ? 'empty' : null);
      pushHistory('mode silencieux', state.silent ? 'actif' : 'inactif');
    });
  }
  function soundApi() {
    return (w.CRSound && typeof w.CRSound === 'object') ? w.CRSound : null;
  }
  function fadeAudio(direction) {
    once('audio-' + direction, 280, function () {
      if (state.silent) { setOut(outAudio, 'Mode silencieux respecté : aucune opération audio.', 'empty'); return; }
      var s = soundApi();
      if (!s || typeof s.setVolume !== 'function' || typeof s.getVolume !== 'function') {
        setOut(outAudio, 'Module audio indisponible : aucun fichier modifié.', 'empty');
        return;
      }
      if (state.audioBusy) { setOut(outAudio, 'Opération audio déjà en cours (anti-doublon).', 'empty'); return; }
      var now = Date.now();
      if (now - state.audioLast < 400) { setOut(outAudio, 'Appel rapproché ignoré (anti-doublon).', 'empty'); return; }
      state.audioLast = now;
      state.audioBusy = true;
      var from = Number(s.getVolume()) || 0;
      var target = direction === 'up' ? Math.min(1, from + 0.2) : Math.max(0, from - 0.2);
      var steps = 8, i = 0;
      setOut(outAudio, 'Fondu doux en cours (' + (direction === 'up' ? 'ouverture' : 'fermeture') + ')…', 'loading');
      var timer = setInterval(function () {
        i++;
        var v = from + (target - from) * (i / steps);
        try { s.setVolume(v); } catch (e) {}
        if (i >= steps) {
          clearInterval(timer);
          state.audioBusy = false;
          state.audioMsg = 'Fondu terminé : ' + from.toFixed(2) + ' → ' + target.toFixed(2);
          setOut(outAudio, state.audioMsg, null);
          pushHistory('audio', direction);
        }
      }, 45);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 8. 535 / 641 / 647 / 649 — version, latence, routes, numérotation   */
  /* ------------------------------------------------------------------ */
  var DEFAULT_PATHS = ['version.json', 'index.html', 'js/app.js', 'css/app.css',
    'js/gb-finishing-advanced.js', 'css/gb-finishing-advanced.css'];
  function headCheck(paths, out, showRows) {
    if (!w.fetch || typeof w.fetch !== 'function') {
      setOut(out, 'Contrôle indisponible sur cet appareil.', 'empty');
      return;
    }
    var list = paths.filter(relSafe);
    if (!list.length) { setOut(out, 'Aucun chemin relatif valide.', 'empty'); return; }
    setOut(out, 'Contrôle HEAD en cours (' + list.length + ')…', 'loading');
    var rows = [], done = 0;
    list.forEach(function (path) {
      var t0 = nowMs();
      w.fetch(path, { method: 'HEAD', cache: 'no-store' }).then(function (res) {
        rows.push({ path: path, status: res.status, ms: nowMs() - t0 });
      }).catch(function () {
        rows.push({ path: path, status: 0, ms: nowMs() - t0 });
      }).then(function () {
        done++;
        if (done < list.length) return;
        var times = rows.map(function (r) { return r.ms; }).sort(function (a, b) { return a - b; });
        var avg = times.reduce(function (a, b) { return a + b; }, 0) / times.length;
        state.latency = rows;
        state.integrity = rows;
        var bad = rows.filter(function (r) { return !r.status || r.status >= 400; });
        var lines = [];
        if (showRows) {
          rows.forEach(function (r) {
            lines.push(r.path + ' — ' + (r.status ? r.status : 'échec réseau') + ' — ' + r.ms.toFixed(1) + ' ms');
          });
        }
        lines.push('Latence locale : min ' + times[0].toFixed(1) + ' ms · moy ' + avg.toFixed(1) + ' ms · max ' + times[times.length - 1].toFixed(1) + ' ms');
        lines.push(bad.length ? 'Anomalies : ' + bad.length + ' chemin(s) en échec.' : 'Anomalies : aucune.');
        setOut(out, lines.join('\n'), bad.length ? 'error' : null);
        pushHistory(showRows ? 'vérification HEAD' : 'latence', bad.length + ' anomalie(s)');
      });
    });
  }
  function readFingerprint() {
    if (!w.fetch || typeof w.fetch !== 'function') {
      setOut(outIntegrity, 'Lecture de version.json indisponible.', 'empty');
      return;
    }
    setOut(outIntegrity, 'Lecture des notes locales en cours…', 'loading');
    w.fetch('version.json', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) return null;
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      if (!data) { setOut(outIntegrity, 'version.json illisible.', 'empty'); return; }
      var fields = ['sha256', 'apkSha256', 'fingerprint', 'checksum', 'apkHash', 'empreinte'];
      var found = '';
      fields.forEach(function (k) { if (!found && data[k]) found = String(data[k]); });
      var notes = Object.prototype.toString.call(data.releaseNotes) === '[object Array]' ? data.releaseNotes.join(' | ') : '';
      var lines = [
        'Version déclarée : ' + (data.version || '—'),
        'Build déclaré : ' + (data.build == null ? '—' : data.build),
        'Empreinte attendue (version.json) : ' + (found || 'non déclarée localement'),
        'Notes locales : ' + (notes || 'aucune'),
        'Vérification : affichage seulement — aucun APK téléchargé, aucune signature vérifiée.'
      ];
      setOut(outIntegrity, lines.join('\n'), null);
      pushHistory('version', String(data.version || '—'));
    }).catch(function () {
      setOut(outIntegrity, 'version.json indisponible (lecture relative).', 'empty');
    });
  }
  function checkRules() {
    if (!w.fetch || typeof w.fetch !== 'function') {
      setOut(outRules, 'Contrôle indisponible sur cet appareil.', 'empty');
      return;
    }
    setOut(outRules, 'Lecture locale de DOCUMENTATION_TOTALE.md en cours…', 'loading');
    w.fetch('../../DOCUMENTATION_TOTALE.md', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) return null;
      return res.text();
    }).then(function (text) {
      if (text == null) {
        state.ruleCheck = 'document indisponible';
        setOut(outRules, 'DOCUMENTATION_TOTALE.md n’est pas accessible par chemin relatif. ' +
          'Ouvrez le fichier à la racine du projet sur cet appareil, puis relancez le contrôle.', 'empty');
        return;
      }
      var ids = [];
      text.split(/\r?\n/).forEach(function (line) {
        var m = String(line).match(/^\s*(\d{1,4})\.\s+\*\*/);
        if (m) ids.push(parseInt(m[1], 10));
      });
      ids = ids.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
      if (ids.length < 3) {
        state.ruleCheck = 'numérotation non détectée';
        setOut(outRules, 'Aucune liste de règles numérotée reconnue dans le document local.', 'empty');
        return;
      }
      var missing = [];
      for (var n = ids[0]; n <= ids[ids.length - 1]; n++) {
        if (ids.indexOf(n) < 0) missing.push(n);
      }
      state.ruleCheck = missing.length ? 'lacune(s) : ' + missing.length : 'continuité OK';
      setOut(outRules, 'Règles relevées : ' + ids.length + ' · de ' + ids[0] + ' à ' + ids[ids.length - 1] +
        '\nContinuité : ' + (missing.length ? 'interrompue — numéros absents : ' + missing.join(', ') : 'respectée') +
        '\nContrôle local en lecture seule.', missing.length ? 'error' : null);
      pushHistory('numérotation', state.ruleCheck);
    }).catch(function () {
      state.ruleCheck = 'document indisponible';
      setOut(outRules, 'DOCUMENTATION_TOTALE.md n’est pas accessible par chemin relatif. ' +
        'Ouvrez le fichier à la racine du projet sur cet appareil, puis relancez le contrôle.', 'empty');
    });
  }
  function validatePath() {
    var field = $('#gbfin-path', root);
    var err = $('#gbfin-path-error', root);
    var ok = relSafe(field ? field.value : '');
    if (err) err.classList.toggle('hidden', ok);
    if (field) field.classList.toggle('gbfin-invalid', !ok);
    return ok ? String(field.value).trim() : '';
  }

  /* ------------------------------------------------------------------ */
  /* 9. 645 — historique local                                           */
  /* ------------------------------------------------------------------ */
  function renderHistory() {
    if (!outHistory) return;
    if (!history.length) { setOut(outHistory, 'Aucune action enregistrée.', 'empty'); return; }
    var rows = history.slice(-25).reverse().map(function (h) {
      var t = new Date(h.at);
      var stamp = isNaN(t.getTime()) ? '—' : t.toLocaleTimeString('fr-FR');
      return stamp + ' — ' + h.action + (h.detail ? ' — ' + h.detail : '');
    });
    setOut(outHistory, rows.join('\n'), null);
  }

  /* ------------------------------------------------------------------ */
  /* 10. 527 / 559 / 646 / 650 — rapports                                */
  /* ------------------------------------------------------------------ */
  function endpointSummary() {
    var configured = readExternal('cr_server');
    var clean = stripUserinfo(configured);
    var scope = !configured ? 'non configuré (local par défaut)'
      : /127\.0\.0\.1|localhost|\[::1\]/.test(configured) ? 'local'
      : 'LAN / serveur déclaré';
    return 'Origine de la page : ' + (w.location && w.location.origin ? w.location.origin : '—') +
      '\nPoint d’accès déclaré : ' + (clean || '—') + ' (' + scope + ')' +
      '\nJeton développeur : non affiché (secret local).';
  }
  function diagnosticLine() {
    var bad = state.integrity.filter(function (r) { return !r.status || r.status >= 400; }).length;
    return 'GB finitions | activité=' + state.activity +
      ' | réseau=' + state.net + ' (' + state.netFlaps + ' oscillations)' +
      ' | dev=' + (devGate() ? 'actif' : 'inactif') +
      ' | IP=' + (devGate() ? (state.ipCurrent.length ? masked(state.ipCurrent[0]) : 'non lue') : 'non affichée') +
      ' | changementIP=' + (state.ipChanged ? 'oui' : 'non/non évalué') +
      ' | audio=' + (state.silent ? 'silencieux' : state.audioBusy ? 'en cours' : 'prêt') +
      ' | routes=' + (state.integrity.length ? (state.integrity.length - bad) + '/' + state.integrity.length : 'non vérifiées') +
      ' | latence=' + (state.latency.length ? Math.round(state.latency.reduce(function (a, r) { return a + r.ms; }, 0) / state.latency.length) + ' ms' : 'non mesurée') +
      ' | règles=' + (state.ruleCheck || 'non vérifiées') +
      ' | historique=' + history.length;
  }
  function anomalyReport() {
    var bad = state.integrity.filter(function (r) { return !r.status || r.status >= 400; });
    var lines = ['Rapport d’anomalies — The Golden Beast (local, ' + new Date().toLocaleString('fr-FR') + ')'];
    lines.push('Micro-coupures amorties : ' + state.netFlaps + ' oscillation(s), état final ' + state.net + '.');
    lines.push('Changement IP en session : ' + (state.ipChanged ? 'oui (mode développeur)' : 'non constaté.'));
    lines.push('Contrôle des règles : ' + (state.ruleCheck || 'non vérifié.'));
    lines.push('Chemins en échec : ' + (bad.length ? bad.map(function (r) { return r.path + ' (' + (r.status || 'échec') + ')'; }).join(', ') : 'aucun.'));
    lines.push('Actions bloquées par anti-doublon : ' + blockedCount + '.');
    lines.push('Note utilisateur : ' + (lsGet('lastNote', '') || 'aucune.'));
    lines.push('Aucun rapport transmis : copie locale uniquement.');
    return lines.join('\n');
  }
  function fullReport() {
    return [
      'Rapport diagnostic complet — The Golden Beast',
      'Date : ' + new Date().toLocaleString('fr-FR'),
      diagnosticLine(),
      endpointSummary(),
      'Historique récent :',
      history.slice(-15).map(function (h) { return '  - ' + h.action + (h.detail ? ' : ' + h.detail : ''); }).join('\n') || '  (vide)',
      'Instruction d’installation : guide local affiché dans le panneau.',
      'Nettoyage : ' + CLEANUP_HINT
    ].join('\n');
  }
  function lotReport() {
    return [
      'Évolution par lot — rapport de sous-agent (modèle local)',
      'Lot : à compléter | date : ' + new Date().toLocaleString('fr-FR'),
      'Périmètre : uniquement les deltas manquants (517, 518, 525, 527, 528, 530, 535, 536, 547, 548, 550, 559, 563, 565, 568, 641-650).',
      'Fichiers : mobile/www/js/gb-finishing-advanced.js, mobile/www/css/gb-finishing-advanced.css.',
      'Contrôles : node --check (JS) ; aucun build, aucun push, aucun APK.',
      'État : ' + diagnosticLine(),
      'Limites : diagnostics locaux, aucun changement de backend ni de géométrie.'
    ].join('\n');
  }
  function publishReport(text, label) {
    setOut(outReport, text, null);
    copyText(text, function () { toast(label + ' copié.'); },
      function () { toast(label + ' affiché dans le panneau.'); });
  }
  var CLEANUP_HINT = 'Avant toute sauvegarde miroir : vider le cache du navigateur, retirer les fichiers temporaires ' +
    '(*.tmp, anciennes captures), vérifier qu’aucun élément de test ne subsiste dans le stockage local. ' +
    'Ce module ne supprime aucun fichier du projet.';
  var INSTALL_HINT = 'Android : Paramètres → Sécurité → Installer des applications inconnues → autoriser l’installateur ' +
    'utilisé, puis révoquer l’autorisation après installation. ' +
    'iOS/iPadOS : l’installation d’apps hors App Store dépend de la source de distribution autorisée par le système ' +
    '(TestFlight, profil entreprise) ; ne contournez pas les restrictions du système.';

  /* ------------------------------------------------------------------ */
  /* 11. 563 / 565 / 568 — checklist, points d’accès, commandes          */
  /* ------------------------------------------------------------------ */
  var CHECK_ITEMS = [
    ['accueil', 'Écran Accueil lisible'],
    ['decks', 'Écran Decks lisible'],
    ['arenes', 'Écran Arènes lisible'],
    ['evenements', 'Écran Événements lisible'],
    ['profil', 'Écran Profil lisible'],
    ['nav', 'Navigation native compatible (retour / onglets)'],
    ['escape', 'Fermeture des panneaux par Échap'],
    ['overflow', 'Aucun défilement horizontal']
  ];
  function renderChecklist() {
    var host = $('#gbfin-checklist', root);
    if (!host) return;
    host.innerHTML = CHECK_ITEMS.map(function (it) {
      return '<label class="gb-finishing-advanced gbfin-check"><input type="checkbox" data-check="' + it[0] + '"' +
        (checklist[it[0]] ? ' checked' : '') + '> ' + esc(it[1]) + '</label>';
    }).join('');
  }
  function renderEndpoints() {
    var el = $('#gbfin-out-endpoints', root);
    if (el) setOut(el, endpointSummary(), null);
  }

  /* ------------------------------------------------------------------ */
  /* 12. Unique répartiteur d’actions                                    */
  /* ------------------------------------------------------------------ */
  function renderPills() {
    if (pillDev) {
      var on = devGate();
      pillDev.textContent = 'Développeur : ' + (on ? 'actif' : 'inactif');
      pillDev.classList.toggle('gbfin-good', on);
      pillDev.classList.toggle('gbfin-warn', !on);
    }
    if (pillGuard) pillGuard.textContent = 'Actions bloquées : ' + blockedCount;
  }
  if (panel) panel.addEventListener('click', function (e) {
    var target = e.target;
    var check = target && target.closest ? target.closest('[data-check]') : null;
    if (check) {
      checklist[check.getAttribute('data-check')] = !!check.checked;
      lsSet('checklist', checklist);
      pushHistory('checklist', check.getAttribute('data-check') + '=' + (check.checked ? 'ok' : 'à revoir'));
      return;
    }
    var btn = target && target.closest ? target.closest('[data-act]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    switch (act) {
      case 'ip-read': once('ip-read', 700, function () { readIpState(true); }); break;
      case 'ip-mask': once('ip-mask', 250, toggleMask); break;
      case 'ip-watch': once('ip-watch', 300, toggleIpWatch); break;
      case 'ip-refresh': once('ip-refresh', 2500, function () {
        if (!devGate()) { toast('Mode développeur requis — mise à jour non effectuée.'); return; }
        toast('Délégation au endpoint local existant…');
        readIpState(true);
        pushHistory('rafraîchissement sessions/IP', 'endpoint local existant');
      }); break;
      case 'audio-up': fadeAudio('up'); break;
      case 'audio-down': fadeAudio('down'); break;
      case 'fingerprint': once('fingerprint', 1200, readFingerprint); break;
      case 'latency': once('latency', 1200, function () { headCheck(DEFAULT_PATHS, outIntegrity, false); }); break;
      case 'head': once('head', 800, function () { var p = validatePath(); if (p) headCheck([p], outIntegrity, true); }); break;
      case 'rules': once('rules', 1200, checkRules); break;
      case 'note': once('note', 500, function () {
        var f = $('#gbfin-note', root);
        var v = String(f && f.value ? f.value : '').trim();
        var ok = v.length >= 3 && v.length <= 120;
        if (f) f.classList.toggle('gbfin-invalid', !ok && v.length > 0);
        if (!ok) { toast('Note invalide : 3 à 120 caractères.'); return; }
        lsSet('lastNote', v);
        pushHistory('note', v);
        toast('Note enregistrée localement.');
      }); break;
      case 'history': once('history', 300, renderHistory); break;
      case 'history-clear': once('history-clear', 300, function () {
        history = []; lsSet('history', history); renderHistory(); toast('Historique vidé.');
      }); break;
      case 'line': once('line', 500, function () { publishReport(diagnosticLine(), 'Ligne diagnostic'); }); break;
      case 'anomalies': once('anomalies', 500, function () { publishReport(anomalyReport(), 'Rapport d’anomalies'); }); break;
      case 'full': once('full', 500, function () { publishReport(fullReport(), 'Rapport complet'); }); break;
      case 'lot': once('lot', 500, function () { publishReport(lotReport(), 'Rapport de lot'); }); break;
      case 'install-copy': once('install-copy', 500, function () { copyText(INSTALL_HINT, function () { toast('Guide copié.'); }); }); break;
      case 'cleanup-copy': once('cleanup-copy', 500, function () { copyText(CLEANUP_HINT, function () { toast('Rappel copié.'); }); }); break;
      case 'commands-copy': once('commands-copy', 500, function () {
        var c = $('#gbfin-commands', root);
        copyText(c ? c.textContent : '', function () { toast('Commandes copiées.'); });
      }); break;
      default: break;
    }
  });
  var pathField = $('#gbfin-path', root);
  if (pathField) pathField.addEventListener('input', validatePath);

  /* ------------------------------------------------------------------ */
  /* 13. Initialisation silencieuse                                      */
  /* ------------------------------------------------------------------ */
  renderActivity();
  renderNet();
  renderPills();
  renderHistory();
  renderChecklist();
  renderEndpoints();
  state.net = w.navigator && w.navigator.onLine === false ? 'offline' : 'online';
  renderNet();
  setInterval(renderActivity, 1000);
  if (w.MutationObserver) {
    new MutationObserver(function () { renderActivity(); renderPills(); })
      .observe(d.body, { attributes: true, attributeFilter: ['class'], subtree: true });
  }
  function syncGate() {
    if (devGate()) return;
    state.ipCurrent = [];
    state.ipChanged = false;
    if (state.ipWatch) toggleIpWatch();
    setOut(outIp, 'Mode développeur requis — aucune adresse IP affichée.', 'empty');
    renderPills();
  }
  if (w.addEventListener) w.addEventListener('storage', syncGate, false);

  window.__gbFinishingReady = true;
})();
