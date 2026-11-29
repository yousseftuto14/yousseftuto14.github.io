/* The Golden Beast — Guerre, arènes et événements (idées 471-500 + 643).
   Module autonome, ES5, 100 % local : aucune donnée officielle n'est inventée,
   aucun appel réseau n'est effectué. Les minuteurs de démonstration sont calculés
   uniquement à partir de Date.now() de cet appareil et sont signalés comme tels.
   Toutes les clés localStorage créées ici sont préfixées cr_wae_. */
(function () {
  'use strict';

  if (window.__gbWarArenaEventsReady) return;

  var doc = document;
  var GB = window.GB || null;
  var PREFIX = 'cr_wae_';
  var K = {
    members: 'members',
    races: 'races',
    arenas: 'arenas',
    arenaHistory: 'arena_history',
    events: 'events',
    eventHistory: 'event_history',
    settings: 'settings',
    validation: 'validation_log',
    intent: 'deck_intent',
    seeded: 'seeded'
  };

  /* ---------- Utilitaires ES5 ---------- */
  function $(sel, root) { try { return (root || doc).querySelector(sel); } catch (e) { return null; } }
  function $$(sel, root) { try { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); } catch (e) { return []; } }
  function esc(v) {
    var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return map[c]; });
  }
  function on(el, ev, fn) { if (el && el.addEventListener) el.addEventListener(ev, fn, false); }
  function closest(el, sel, root) {
    while (el && el.nodeType === 1) {
      if (el.closest) {
        var found = el.closest(sel);
        return (found && (!root || root === found || root.contains(found))) ? found : null;
      }
      var m = el.matches || el.msMatchesSelector;
      if (m && m.call(el, sel)) return el;
      if (root && el === root) return null;
      el = el.parentNode;
    }
    return null;
  }
  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    if (max > 0 && s.length > max) s = s.slice(0, max);
    return s;
  }
  function cleanKey(v) { return cleanText(v, 40).replace(/[^a-z0-9_+.-]/gi, '').toLowerCase(); }
  function num(v, fallback, min, max) {
    var n = Number(v);
    if (!isFinite(n)) n = fallback;
    n = Math.round(n);
    return Math.max(min, Math.min(max, n));
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function lsGet(name, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX + name);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function lsSet(name, value) {
    try { localStorage.setItem(PREFIX + name, JSON.stringify(value)); } catch (e) {}
  }
  function loadArr(name) {
    var v = lsGet(name, []);
    return isArr(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : [];
  }
  function loadObj(name, fallback) {
    var v = lsGet(name, fallback);
    return (v && typeof v === 'object' && !isArr(v)) ? v : fallback;
  }
  function findById(arr, id) {
    for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === String(id)) return arr[i];
    return null;
  }
  function dateLabel(ts) {
    var n = num(ts, 0, 0, 9007199254740991);
    if (!n) return '—';
    try { return new Date(n).toLocaleString('fr-FR'); } catch (e) {}
    try { return new Date(n).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; } catch (e2) { return '—'; }
  }
  function formatDuration(ms) {
    if (!isFinite(ms) || ms <= 0) return 'Terminé';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    return (d ? d + ' j ' : '') + (h ? h + ' h ' : '') + (m ? m + ' min ' : '') + s + ' s';
  }
  function pill(text, good) {
    return '<span class="gbwae-pill' + (good ? ' good' : '') + '">' + esc(text) + '</span>';
  }
  function cardName(key) {
    var fr = window.CR_FR || {};
    var k = String(key || '');
    var base = k.replace(/_(evo|hero)$/, '');
    return fr[k] || fr[base] || k;
  }
  function guideDeck(key) {
    var g = (window.STRATEGY_GUIDE || {})[key];
    if (!g || !isArr(g.example)) return [];
    return g.example.slice(0, 8).map(function (k) { return String(k); });
  }
  function guideLabel(key) {
    var g = (window.STRATEGY_GUIDE || {})[key];
    return (g && g.label) ? String(g.label) : String(key || 'deck');
  }

  /* ---------- Normalisation des données (idée 643) ---------- */
  function keysList(v) {
    var arr = isArr(v) ? v : String(v || '').split(',');
    var out = [], seen = {};
    for (var i = 0; i < arr.length; i++) {
      var k = cleanKey(arr[i]);
      if (k && !seen[k]) { seen[k] = true; out.push(k); }
      if (out.length >= 12) break;
    }
    return out;
  }
  function normMember(m) {
    var decks = isArr(m.decks) ? m.decks.slice(0, 12).map(function (d) {
      return { name: cleanText(d && d.name, 40), count: num(d && d.count, 1, 0, 9999) };
    }).filter(function (d) { return d.name; }) : [];
    return {
      id: String(m.id || uid()), nick: cleanText(m.nick, 40),
      active: m.active !== false, points: num(m.points, 0, 0, 100000000),
      parts: num(m.parts, 0, 0, 9999), lastSeen: num(m.lastSeen, 0, 0, 9007199254740991),
      decks: decks
    };
  }
  function normRace(r) {
    return {
      id: String(r.id || uid()), name: cleanText(r.name, 60) || 'Course locale',
      at: num(r.at, Date.now(), 0, 9007199254740991),
      points: num(r.points, 0, 0, 100000000), members: num(r.members, 0, 0, 9999)
    };
  }
  function normArena(a) {
    return {
      id: String(a.id || uid()), name: cleanText(a.name, 50) || 'Arène locale',
      number: num(a.number, 0, 0, 999), threshold: num(a.threshold, 0, 0, 1000000000),
      demote: num(a.demote, 0, 0, 1000000000), theme: cleanText(a.theme, 60),
      cards: keysList(a.cards), decks: keysList(a.decks),
      tip: cleanText(a.tip, 200), reward: cleanText(a.reward, 140)
    };
  }
  function normHistory(h) {
    return {
      id: String(h.id || uid()), label: cleanText(h.label, 80),
      at: num(h.at, Date.now(), 0, 9007199254740991)
    };
  }
  function normEvent(e) {
    var now = Date.now();
    var startAt = num(e.startAt, now, 0, 9007199254740991);
    var endsAt = num(e.endsAt, startAt + 3600000, 0, 9007199254740991);
    if (endsAt <= startAt) endsAt = startAt + 3600000;
    return {
      id: String(e.id || uid()), name: cleanText(e.name, 60) || 'Événement local',
      type: cleanText(e.type, 30) || 'défi', rule: cleanText(e.rule, 200),
      adaptation: cleanText(e.adaptation, 200), decks: keysList(e.decks),
      target: num(e.target, 10, 1, 9999), progress: num(e.progress, 0, 0, 9999),
      startAt: startAt, endsAt: endsAt,
      reward: cleanText(e.reward, 140), reminded: !!e.reminded, createdAt: num(e.createdAt, now, 0, 9007199254740991)
    };
  }
  function normLog(l) {
    return {
      id: String(l.id || uid()), at: num(l.at, Date.now(), 0, 9007199254740991),
      label: cleanText(l.label, 80), before: cleanText(l.before, 80), after: cleanText(l.after, 80)
    };
  }

  /* ---------- État local ---------- */
  var DEFAULTS = {
    tab: 'war', warFilter: 'all', arenaQuery: '', eventType: 'all',
    target: 10000, daily: 0, days: 3, simPoints: 0, currentArena: '', best: ''
  };
  var S = {
    members: loadArr(K.members).map(normMember).filter(function (m) { return m.nick; }),
    races: loadArr(K.races).map(normRace),
    arenas: loadArr(K.arenas).map(normArena),
    arenaHistory: loadArr(K.arenaHistory).map(normHistory),
    events: loadArr(K.events).map(normEvent),
    eventHistory: loadArr(K.eventHistory).map(normHistory),
    settings: loadObj(K.settings, {}),
    validation: loadArr(K.validation).map(normLog),
    intent: loadObj(K.intent, null),
    seeded: lsGet(K.seeded, false) === true
  };
  Object.keys(DEFAULTS).forEach(function (k) {
    if (S.settings[k] === undefined || S.settings[k] === null) S.settings[k] = DEFAULTS[k];
  });
  S.settings.warFilter = ['all', 'active', 'inactive'].indexOf(S.settings.warFilter) >= 0 ? S.settings.warFilter : 'all';
  S.settings.tab = ['war', 'arena', 'event', 'input'].indexOf(S.settings.tab) >= 0 ? S.settings.tab : 'war';

  function saveAll() {
    lsSet(K.members, S.members);
    lsSet(K.races, S.races);
    lsSet(K.arenas, S.arenas);
    lsSet(K.arenaHistory, S.arenaHistory);
    lsSet(K.events, S.events);
    lsSet(K.eventHistory, S.eventHistory);
    lsSet(K.settings, S.settings);
    lsSet(K.validation, S.validation.slice(0, 30));
    lsSet(K.intent, S.intent);
    lsSet(K.seeded, S.seeded);
  }

  /* ---------- Démonstration locale (dates relatives à Date.now()) ---------- */
  function seedDemo() {
    var now = Date.now();
    var hour = 3600000;
    S.members = [
      { id: uid(), nick: 'Membre démo 1', active: true, points: 3120, parts: 4, lastSeen: now - hour, decks: [{ name: 'cycle', count: 3 }] },
      { id: uid(), nick: 'Membre démo 2', active: true, points: 2480, parts: 3, lastSeen: now - 2 * hour, decks: [{ name: 'control', count: 2 }] },
      { id: uid(), nick: 'Membre démo 3', active: true, points: 1740, parts: 2, lastSeen: now - 6 * hour, decks: [{ name: 'beatdown', count: 2 }] },
      { id: uid(), nick: 'Membre démo 4', active: false, points: 960, parts: 1, lastSeen: now - 3 * 86400000, decks: [{ name: 'cycle', count: 1 }] }
    ].map(normMember);
    S.races = [{ id: uid(), name: 'Course démo passée', at: now - 7 * 86400000, points: 45800, members: 4 }].map(normRace);
    S.arenas = [
      { id: 'ga1', name: 'Arène démo A', number: 1, threshold: 3000, demote: 1500, theme: 'Exemple local · équilibre', cards: ['knight', 'archers'], decks: ['cycle', 'control'], tip: 'Conseil local saisi : défendre avant de relancer.', reward: 'Récompense fictive saisie localement' },
      { id: 'ga2', name: 'Arène démo B', number: 2, threshold: 6000, demote: 3000, theme: 'Exemple local · pression', cards: ['hog_rider', 'cannon'], decks: ['hog_cycle', 'bridge_spam'], tip: 'Conseil local saisi : surveiller le pont.', reward: 'Récompense fictive saisie localement' },
      { id: 'ga3', name: 'Ligue démo C', number: 3, threshold: 10000, demote: 6000, theme: 'Exemple local · contrôle', cards: ['pekka', 'executioner'], decks: ['control', 'siege'], tip: 'Conseil local saisi : garder un sort de zone.', reward: 'Récompense fictive saisie localement' }
    ].map(normArena);
    S.arenaHistory = [];
    S.events = [
      { id: 'ge1', name: 'Événement démo · Défi court', type: 'défi', rule: 'Règle d’exemple : élixir réduit (local).', adaptation: '', decks: ['cycle', 'control'], target: 10, progress: 4, startAt: now - 2 * hour, endsAt: now + 2 * hour, reward: 'Récompense fictive à vérifier', reminded: false, createdAt: now - 3 * hour },
      { id: 'ge2', name: 'Événement démo · Tournoi local', type: 'tournoi', rule: 'Règle d’exemple : trois couronnes (local).', adaptation: '', decks: ['beatdown', 'bridge_spam'], target: 20, progress: 7, startAt: now + hour, endsAt: now + 26 * hour, reward: 'Récompense fictive à vérifier', reminded: false, createdAt: now - hour },
      { id: 'ge3', name: 'Événement démo · Rotation', type: 'rotation', rule: 'Règle d’exemple : rotation locale.', adaptation: '', decks: ['logbait', 'miner_chip'], target: 12, progress: 0, startAt: now + 24 * hour, endsAt: now + 72 * hour, reward: 'Récompense fictive à vérifier', reminded: false, createdAt: now }
    ].map(normEvent);
    S.eventHistory = [];
    S.settings.currentArena = 'ga1';
    S.settings.best = '';
    S.settings.simPoints = 3200;
    S.seeded = true;
    saveAll();
  }
  if (!S.seeded && !S.members.length && !S.events.length) seedDemo();
  saveAll();

  /* ---------- Interface ---------- */
  var root = null, panel = null, backdrop = null, modal = null, launcher = null;
  var toastEl = null, toastTimer = null;
  var firedEnds = {};

  function toast(msg) {
    var text = String(msg || '');
    if (toastEl) {
      toastEl.textContent = text;
      toastEl.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.add('hidden'); }, 2800);
    }
    if (GB && typeof GB.toast === 'function' && !toastEl) GB.toast(text);
  }
  function logValidation(label, before, after) {
    S.validation.unshift(normLog({ at: Date.now(), label: label, before: before || '', after: after || '' }));
    S.validation = S.validation.slice(0, 30);
    lsSet(K.validation, S.validation);
    paintValidation();
  }
  function buildDom() {
    if ($('#gbWarArenaEventsRoot')) {
      root = $('#gbWarArenaEventsRoot');
      panel = $('#gbwae-panel', root);
      backdrop = $('#gbwae-backdrop', root);
      modal = $('#gbwae-modal', root);
      launcher = $('#gbwae-launcher', root);
      toastEl = $('#gbwae-toast', root);
      return;
    }
    var wrap = doc.createElement('div');
    wrap.id = 'gbWarArenaEventsRoot';
    wrap.className = 'gb-war-arena-events';
    wrap.innerHTML = [
      '<button id="gbwae-launcher" class="gbwae-launcher" type="button" data-gbwae-act="toggle" aria-controls="gbwae-panel" aria-expanded="false" title="Guerre, arènes et événements — simulation locale">⚔</button>',
      '<div id="gbwae-backdrop" class="gbwae-backdrop hidden" data-gbwae-act="close-panel"></div>',
      '<section id="gbwae-panel" class="gbwae-panel hidden" role="dialog" aria-modal="false" aria-label="Guerre, arènes et événements — simulation locale">',
      '<header class="gbwae-head"><b>⚔ Guerre, arènes &amp; événements</b><button type="button" class="gbwae-x" data-gbwae-act="close-panel" aria-label="Fermer le panneau">✕</button></header>',
      '<div class="gbwae-demo-badge">Simulation locale · données saisies ou démonstration · aucune donnée officielle · aucun appel réseau</div>',
      '<div class="gbwae-tabs" role="tablist">',
      '<button type="button" data-gbwae-tab="war" role="tab">Guerre de clan</button>',
      '<button type="button" data-gbwae-tab="arena" role="tab">Arènes &amp; ligues</button>',
      '<button type="button" data-gbwae-tab="event" role="tab">Événements</button>',
      '<button type="button" data-gbwae-tab="input" role="tab">Saisies</button>',
      '</div>',
      '<div class="gbwae-body">',

      '<div class="gbwae-view" data-gbwae-view="war">',
      '<section class="gbwae-card"><h3>471 · Tableau de bord course/guerre du clan</h3>',
      '<p class="gbwae-hint">Avancement, points et classement calculés à partir des saisies locales uniquement.</p>',
      '<div id="gbwae-war-summary"></div>',
      '<div class="gbwae-row">',
      '<label class="gbwae-field">Objectif local (points)<input id="gbwae-target" type="number" min="0" max="1000000000" step="1"></label>',
      '<label class="gbwae-field">Points/jour simulés<input id="gbwae-daily" type="number" min="0" max="1000000" step="1"></label>',
      '<label class="gbwae-field">Jours simulés<input id="gbwae-days" type="number" min="0" max="365" step="1"></label>',
      '</div>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="war-sim-run">473 · Simuler la fin de course</button><button type="button" data-gbwae-act="war-report">480 · Exporter le rapport local</button></div>',
      '<div id="gbwae-sim" class="gbwae-box"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>472 · Suivi des participations individuelles</h3>',
      '<div class="gbwae-row"><label class="gbwae-field">Nouveau membre (local)<input id="gbwae-new-nick" type="text" maxlength="40" placeholder="Pseudo saisi localement"></label><button type="button" data-gbwae-act="war-add-member">Ajouter</button></div>',
      '<div class="gbwae-row"><label class="gbwae-field">479 · Filtrer les membres<select id="gbwae-war-filter"><option value="all">Tous</option><option value="active">Actifs</option><option value="inactive">Inactifs</option></select></label></div>',
      '<div id="gbwae-war-list"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>474 · Répartition des decks de guerre</h3>',
      '<div class="gbwae-row"><label class="gbwae-field">Membre<select id="gbwae-deck-member"></select></label><label class="gbwae-field">Deck saisi<input id="gbwae-deck-name" type="text" maxlength="40" placeholder="cycle, contrôle…"></label><button type="button" data-gbwae-act="war-deck-add">Ajouter</button></div>',
      '<div id="gbwae-war-decks"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>475 · Rappel amical des retardataires</h3>',
      '<p class="gbwae-hint">Le texte est préparé localement : rien n’est envoyé.</p>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="war-reminder">Préparer un rappel</button><button type="button" data-gbwae-act="war-copy-reminder">Copier le texte</button></div>',
      '<textarea id="gbwae-war-reminder-text" rows="3" readonly placeholder="Aucun rappel préparé."></textarea>',
      '</section>',
      '<section class="gbwae-card"><h3>476 · Historique des courses passées</h3>',
      '<div class="gbwae-row"><label class="gbwae-field">Nom de la course<input id="gbwae-race-name" type="text" maxlength="60"></label><label class="gbwae-field">Points<input id="gbwae-race-points" type="number" min="0" max="1000000000"></label><button type="button" data-gbwae-act="war-race-add">Enregistrer</button></div>',
      '<div id="gbwae-history"></div>',
      '</section>',
      '</div>',

      '<div class="gbwae-view hidden" data-gbwae-view="arena">',
      '<section class="gbwae-card"><h3>481 · Catalogue local des arènes et ligues</h3>',
      '<p class="gbwae-hint">Seuils, numéros, thèmes et cartes ci-dessous sont des exemples saisis localement : ce ne sont pas des valeurs officielles.</p>',
      '<div class="gbwae-row">',
      '<label class="gbwae-field">Nom<input id="gbwae-arena-name" type="text" maxlength="50" placeholder="Nom local"></label>',
      '<label class="gbwae-field">Numéro<input id="gbwae-arena-number" type="number" min="0" max="999"></label>',
      '<label class="gbwae-field">Seuil local<input id="gbwae-arena-threshold" type="number" min="0" max="1000000000"></label>',
      '</div>',
      '<div class="gbwae-row">',
      '<label class="gbwae-field">Thème<input id="gbwae-arena-theme" type="text" maxlength="60"></label>',
      '<label class="gbwae-field">Cartes (clés séparées par des virgules)<input id="gbwae-arena-cards" type="text" maxlength="160" placeholder="knight, archers"></label>',
      '<label class="gbwae-field">Decks suggérés (clés)<input id="gbwae-arena-decks" type="text" maxlength="160" placeholder="cycle, control"></label>',
      '</div>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="arena-add">Ajouter au catalogue local</button></div>',
      '<label class="gbwae-field">489 · Filtrer par nom ou numéro<input id="gbwae-arena-query" type="search" maxlength="60"></label>',
      '<div id="gbwae-arena-list"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>482 · Arène actuelle · 483 · distance au prochain palier</h3>',
      '<div id="gbwae-arena-current"></div>',
      '<div class="gbwae-row"><label class="gbwae-field">487 · Points simulés<input id="gbwae-arena-sim-points" type="number" min="0" max="1000000000"></label><button type="button" data-gbwae-act="arena-sim">Simuler montée / descente</button></div>',
      '<div id="gbwae-arena-sim" class="gbwae-box"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>488 · Historique des passages d’arène</h3>',
      '<div id="gbwae-arena-history"></div>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="arena-clear-history">Effacer cet historique local</button></div>',
      '</section>',
      '</div>',

      '<div class="gbwae-view hidden" data-gbwae-view="event">',
      '<section class="gbwae-card"><h3>491 · Événements actifs et programmés avec minuteur</h3>',
      '<p class="gbwae-hint">Les dates de démonstration sont calculées à partir de Date.now() sur cet appareil : simulation locale, jamais une annonce officielle.</p>',
      '<div class="gbwae-row">',
      '<label class="gbwae-field">Nom<input id="gbwae-event-name" type="text" maxlength="60" placeholder="Nom saisi localement"></label>',
      '<label class="gbwae-field">Type<input id="gbwae-event-type" type="text" maxlength="30" placeholder="défi, tournoi…"></label>',
      '<label class="gbwae-field">Durée simulée (heures)<input id="gbwae-event-hours" type="number" min="1" max="720" value="24"></label>',
      '</div>',
      '<div class="gbwae-row">',
      '<label class="gbwae-field">492 · Règle spéciale saisie<input id="gbwae-event-rule" type="text" maxlength="200"></label>',
      '<label class="gbwae-field">499 · Récompense à vérifier<input id="gbwae-event-reward" type="text" maxlength="140"></label>',
      '</div>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="event-add">Ajouter l’événement local</button></div>',
      '<label class="gbwae-field">497 · Filtrer par type<select id="gbwae-event-filter"><option value="all">Tous les types</option></select></label>',
      '<div id="gbwae-event-list"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>496 · Compte à rebours visuel · 500 · prochaine rotation</h3>',
      '<div id="gbwae-next-rotation"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>495 · Historique des défis</h3><div id="gbwae-event-history"></div></section>',
      '<section class="gbwae-card"><h3>499 · Rappel de récompenses</h3>',
      '<p class="gbwae-hint">Rappel local affiché sur cet appareil : aucun message ni notification n’est envoyé.</p>',
      '<textarea id="gbwae-event-reminder-text" rows="3" readonly placeholder="Aucun rappel préparé."></textarea>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="event-copy-reminder">Copier le rappel</button></div>',
      '</section>',
      '</div>',

      '<div class="gbwae-view hidden" data-gbwae-view="input">',
      '<section class="gbwae-card"><h3>643 · Validation et nettoyage des saisies utilisateur</h3>',
      '<p class="gbwae-hint">Nettoyage : espaces réduits, caractères de contrôle retirés, longueur limitée, affichage échappé. Aucune saisie n’est interprétée comme du code.</p>',
      '<label class="gbwae-field">Texte à tester<input id="gbwae-validate-input" type="text" maxlength="200" placeholder="Saisissez un texte"></label>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="validate-run">Valider et nettoyer</button><button type="button" data-gbwae-act="cleanup-run">Nettoyer les enregistrements locaux</button><button type="button" data-gbwae-act="validation-clear">Effacer le journal</button></div>',
      '<div id="gbwae-validation-report" class="gbwae-box"></div>',
      '<div id="gbwae-validation-log"></div>',
      '</section>',
      '<section class="gbwae-card"><h3>Données conservées sur cet appareil</h3>',
      '<div id="gbwae-storage-info"></div>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="demo-reset">Réinitialiser la démo locale</button></div>',
      '</section>',
      '</div>',

      '</div>',
      '<footer class="gbwae-foot">Local uniquement · aucune donnée officielle · aucun envoi réseau</footer>',
      '</section>',
      '<div id="gbwae-modal" class="gbwae-modal hidden" role="dialog" aria-modal="true" aria-label="Rapport local">',
      '<div class="gbwae-modal-box">',
      '<header class="gbwae-head"><b>Rapport local</b><button type="button" class="gbwae-x" data-gbwae-act="close-modal" aria-label="Fermer le rapport">✕</button></header>',
      '<p class="gbwae-hint">Rapport de simulation locale : aucune donnée officielle, aucun envoi.</p>',
      '<textarea id="gbwae-report-text" rows="12" readonly></textarea>',
      '<div class="gbwae-actions"><button type="button" data-gbwae-act="copy-report">Copier le rapport</button><button type="button" data-gbwae-act="close-modal">Fermer</button></div>',
      '</div>',
      '</div>',
      '<div id="gbwae-toast" class="gbwae-toast hidden" role="status" aria-live="polite"></div>'
    ].join('');
    doc.body.appendChild(wrap);
    root = wrap;
    panel = $('#gbwae-panel', root);
    backdrop = $('#gbwae-backdrop', root);
    modal = $('#gbwae-modal', root);
    launcher = $('#gbwae-launcher', root);
    toastEl = $('#gbwae-toast', root);
  }

  function openPanel() {
    if (!panel) return;
    panel.classList.remove('hidden');
    if (backdrop) backdrop.classList.remove('hidden');
    if (launcher) launcher.setAttribute('aria-expanded', 'true');
    paintAll();
  }
  function closePanel() {
    if (!panel || panel.classList.contains('hidden')) return false;
    panel.classList.add('hidden');
    if (backdrop) backdrop.classList.add('hidden');
    if (launcher) launcher.setAttribute('aria-expanded', 'false');
    return true;
  }
  function openModal(text) {
    if (!modal) return;
    var ta = $('#gbwae-report-text', root);
    if (ta) ta.value = String(text || '');
    modal.classList.remove('hidden');
  }
  function closeModal() {
    if (!modal || modal.classList.contains('hidden')) return false;
    modal.classList.add('hidden');
    return true;
  }
  function closeTop() { return closeModal() || closePanel(); }
  function setTab(name) {
    if (['war', 'arena', 'event', 'input'].indexOf(name) < 0) name = 'war';
    S.settings.tab = name;
    lsSet(K.settings, S.settings);
    $$('[data-gbwae-tab]', root).forEach(function (b) {
      var onOff = b.getAttribute('data-gbwae-tab') === name;
      b.classList.toggle('active', onOff);
      b.setAttribute('aria-selected', onOff ? 'true' : 'false');
    });
    $$('[data-gbwae-view]', root).forEach(function (v) {
      v.classList.toggle('hidden', v.getAttribute('data-gbwae-view') !== name);
    });
    paintAll();
  }

  /* ---------- 471-480 : guerre de clan ---------- */
  function topMember() {
    var best = null;
    S.members.forEach(function (m) { if (!best || m.points > best.points) best = m; });
    return best;
  }
  function totalPoints() {
    var n = 0;
    S.members.forEach(function (m) { n += m.points; });
    return n;
  }
  function paintWar() {
    var box = $('#gbwae-war-summary', root);
    if (!box) return;
    var total = totalPoints();
    var avg = S.members.length ? total / S.members.length : 0;
    var target = num(S.settings.target, 10000, 0, 1000000000);
    var pct = target ? clamp(Math.round(total / target * 100), 0, 100) : 0;
    var top = topMember();
    var best = findById(S.members, S.settings.best) || top;
    box.innerHTML = '<div class="gbwae-kpis">' +
      '<span>Membres <b>' + S.members.length + '</b></span>' +
      '<span>Points <b>' + total + '</b></span>' +
      '<span>477 · Moyenne/membre <b>' + avg.toFixed(1) + '</b></span>' +
      '<span>Actifs <b>' + S.members.filter(function (m) { return m.active; }).length + '</b></span>' +
      '</div>' +
      '<div class="gbwae-progress"><div class="gbwae-progress-fill" style="width:' + pct + '%"></div></div>' +
      '<p class="gbwae-hint">Avancement local : ' + total + ' / ' + target + ' points (' + pct + ' %). Objectif saisi sur cet appareil.</p>' +
      '<div class="gbwae-badge">🏆 478 · Meilleur contributeur (local) : <b>' +
      (best ? esc(best.nick) + ' — ' + best.points + ' points' : 'aucun membre saisi') + '</b></div>' +
      (best ? '<div class="gbwae-actions"><button type="button" data-gbwae-act="war-set-best" data-id="' + esc(best.id) + '">Épingler ce badge</button></div>' : '');
    $('#gbwae-target').value = String(target);
    $('#gbwae-daily').value = String(num(S.settings.daily, 0, 0, 1000000));
    $('#gbwae-days').value = String(num(S.settings.days, 3, 0, 365));
    $('#gbwae-war-filter').value = S.settings.warFilter;

    var rows = S.members.filter(function (m) {
      return S.settings.warFilter === 'all' ||
        (S.settings.warFilter === 'active' && m.active) ||
        (S.settings.warFilter === 'inactive' && !m.active);
    }).sort(function (a, b) { return b.points - a.points; });
    var list = $('#gbwae-war-list', root);
    list.innerHTML = rows.length ? rows.map(function (m, i) {
      return '<div class="gbwae-row"><div class="gbwae-row-main"><b>#' + (i + 1) + ' ' + esc(m.nick) + '</b> ' +
        pill(m.active ? 'actif' : 'inactif', m.active) +
        '<small>' + m.points + ' points · ' + m.parts + ' participations · dernière : ' + esc(dateLabel(m.lastSeen)) + '</small></div>' +
        '<div class="gbwae-row-actions"><button type="button" data-gbwae-act="war-part" data-id="' + esc(m.id) + '">+ participation</button>' +
        '<button type="button" data-gbwae-act="war-toggle-active" data-id="' + esc(m.id) + '">' + (m.active ? 'Marquer inactif' : 'Marquer actif') + '</button>' +
        '<button type="button" data-gbwae-act="war-del" data-id="' + esc(m.id) + '">Retirer</button></div></div>';
    }).join('') : '<p class="gbwae-empty">Aucun membre pour ce filtre local.</p>';

    var sel = $('#gbwae-deck-member', root);
    if (sel) {
      sel.innerHTML = S.members.map(function (m) {
        return '<option value="' + esc(m.id) + '">' + esc(m.nick) + '</option>';
      }).join('') || '<option value="">Aucun membre</option>';
    }
    var counts = {}, max = 0;
    S.members.forEach(function (m) {
      m.decks.forEach(function (d) { counts[d.name] = (counts[d.name] || 0) + d.count; });
    });
    Object.keys(counts).forEach(function (k) { if (counts[k] > max) max = counts[k]; });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    $('#gbwae-war-decks', root).innerHTML = names.length ? names.map(function (n) {
      var w = max ? Math.round(counts[n] / max * 100) : 0;
      return '<div class="gbwae-mini"><span>' + esc(n) + ' — ' + counts[n] + '</span><span class="gbwae-progress"><span class="gbwae-progress-fill" style="width:' + w + '%"></span></span></div>';
    }).join('') : '<p class="gbwae-empty">Aucun deck saisi localement.</p>';

    var races = $('#gbwae-history', root);
    races.innerHTML = S.races.length ? S.races.slice().sort(function (a, b) { return b.at - a.at; }).map(function (r) {
      return '<div class="gbwae-row"><div class="gbwae-row-main"><b>' + esc(r.name) + '</b><small>' + esc(dateLabel(r.at)) + ' · ' + r.points + ' points · ' + r.members + ' membres</small></div>' +
        '<button type="button" data-gbwae-act="war-race-del" data-id="' + esc(r.id) + '">Retirer</button></div>';
    }).join('') : '<p class="gbwae-empty">Aucune course passée enregistrée localement.</p>';
    paintSim();
  }
  function paintSim() {
    var box = $('#gbwae-sim', root);
    if (!box) return;
    var daily = num(S.settings.daily, 0, 0, 1000000);
    var days = num(S.settings.days, 3, 0, 365);
    var target = num(S.settings.target, 10000, 0, 1000000000);
    var projected = totalPoints() + daily * days;
    var rows = S.members.slice().sort(function (a, b) { return b.points - a.points; }).map(function (m) {
      var p = m.points + daily * days;
      return '<div class="gbwae-row"><span>' + esc(m.nick) + '</span><span>' + m.points + ' → <b>' + p + '</b> pt(s)</span></div>';
    }).join('');
    box.innerHTML = '<p class="gbwae-hint">473 · Projection locale (non officielle) : ' + daily + ' pt(s)/jour × ' + days + ' jour(s).' +
      ' Total projeté : <b>' + projected + '</b> / ' + target + ' points.</p>' + (rows || '<p class="gbwae-empty">Ajoutez des membres pour simuler.</p>');
  }
  function buildReport() {
    var lines = [
      'Rapport local — The Golden Beast',
      'Simulation locale : aucune donnée officielle, aucun appel réseau.',
      'Généré le : ' + dateLabel(Date.now())
    ];
    lines.push('', '471-477 · Guerre de clan', 'Membres : ' + S.members.length,
      'Points cumulés : ' + totalPoints(),
      'Moyenne par membre : ' + (S.members.length ? (totalPoints() / S.members.length).toFixed(1) : '0'));
    S.members.slice().sort(function (a, b) { return b.points - a.points; }).forEach(function (m, i) {
      lines.push((i + 1) + '. ' + m.nick + ' — ' + m.points + ' points, ' + m.parts + ' participations' + (m.active ? '' : ' (inactif)'));
    });
    lines.push('', '474 · Decks de guerre');
    var counts = {};
    S.members.forEach(function (m) { m.decks.forEach(function (d) { counts[d.name] = (counts[d.name] || 0) + d.count; }); });
    Object.keys(counts).forEach(function (k) { lines.push(k + ' : ' + counts[k]); });
    lines.push('', '476 · Courses passées');
    S.races.forEach(function (r) { lines.push(r.name + ' — ' + r.points + ' points, ' + dateLabel(r.at)); });
    lines.push('', '481-490 · Catalogue local des arènes');
    S.arenas.forEach(function (a) {
      lines.push(a.number + '. ' + a.name + ' — seuil local ' + a.threshold + ', thème : ' + (a.theme || '—'));
      lines.push('   Cartes : ' + (a.cards.join(', ') || '—') + ' | Decks : ' + (a.decks.join(', ') || '—'));
    });
    lines.push('', '491-500 · Événements locaux');
    S.events.forEach(function (e) {
      lines.push(e.name + ' [' + e.type + '] — fin ' + dateLabel(e.endsAt) + ', défi ' + e.progress + '/' + e.target);
    });
    return lines.join('\n');
  }

  /* ---------- 481-490 : arènes et ligues ---------- */
  function sortedArenas() {
    return S.arenas.slice().sort(function (a, b) { return a.number - b.number; });
  }
  function nextArena(cur) {
    var list = sortedArenas();
    if (!cur) return list[0] || null;
    for (var i = 0; i < list.length; i++) if (list[i].number > cur.number) return list[i];
    return null;
  }
  function arenaReco(a) {
    return a.decks.map(function (k) {
      var cards = guideDeck(k);
      return '<div class="gbwae-mini"><b>' + esc(guideLabel(k)) + '</b><small>' +
        esc(cards.length ? cards.map(cardName).join(' · ') : 'aucun exemple local disponible') + '</small></div>';
    }).join('');
  }
  function paintArenas() {
    var box = $('#gbwae-arena-list', root);
    if (!box) return;
    var q = cleanText(S.settings.arenaQuery, 60).toLowerCase();
    var list = sortedArenas().filter(function (a) {
      return !q || a.name.toLowerCase().indexOf(q) >= 0 || String(a.number).indexOf(q) >= 0;
    });
    $('#gbwae-arena-query').value = cleanText(S.settings.arenaQuery, 60);
    box.innerHTML = list.length ? list.map(function (a) {
      var current = String(a.id) === String(S.settings.currentArena);
      /* Champs éditables : chaque valeur est nettoyée puis échappée à l'affichage. */
      return '<article class="gbwae-item' + (current ? ' is-current' : '') + '">' +
        '<div class="gbwae-item-head"><b>' + esc(a.name) + '</b>' + (current ? pill('482 · actuelle (locale)', true) : '') + '</div>' +
        '<div class="gbwae-kv">N° ' + a.number + ' · seuil local ' + a.threshold + ' · descente locale ' + a.demote + ' · thème : ' + esc(a.theme || '—') + '</div>' +
        '<div class="gbwae-row">' +
        '<label class="gbwae-field">Nom<input data-gbwae-field="name" data-id="' + esc(a.id) + '" type="text" maxlength="50" value="' + esc(a.name) + '"></label>' +
        '<label class="gbwae-field">Numéro<input data-gbwae-field="number" data-id="' + esc(a.id) + '" type="number" min="0" max="999" value="' + a.number + '"></label>' +
        '<label class="gbwae-field">Seuil local<input data-gbwae-field="threshold" data-id="' + esc(a.id) + '" type="number" min="0" max="1000000000" value="' + a.threshold + '"></label>' +
        '<label class="gbwae-field">Seuil de descente<input data-gbwae-field="demote" data-id="' + esc(a.id) + '" type="number" min="0" max="1000000000" value="' + a.demote + '"></label>' +
        '</div>' +
        '<div class="gbwae-row">' +
        '<label class="gbwae-field">Thème<input data-gbwae-field="theme" data-id="' + esc(a.id) + '" type="text" maxlength="60" value="' + esc(a.theme) + '"></label>' +
        '<label class="gbwae-field">484 · Cartes débloquées (clés)<input data-gbwae-field="cards" data-id="' + esc(a.id) + '" type="text" maxlength="160" value="' + esc(a.cards.join(', ')) + '"></label>' +
        '<label class="gbwae-field">485 · Decks suggérés (clés)<input data-gbwae-field="decks" data-id="' + esc(a.id) + '" type="text" maxlength="160" value="' + esc(a.decks.join(', ')) + '"></label>' +
        '</div>' +
        '<p class="gbwae-hint">484 · Cartes pertinentes (traduction locale si disponible) : ' +
        esc(a.cards.length ? a.cards.map(cardName).join(' · ') : 'aucune carte saisie') + '</p>' +
        '<div class="gbwae-box">' + (a.decks.length ? arenaReco(a) : '<p class="gbwae-empty">Aucun deck suggéré saisi.</p>') + '</div>' +
        '<div class="gbwae-row">' +
        '<label class="gbwae-field">490 · Conseil clé<input data-gbwae-field="tip" data-id="' + esc(a.id) + '" type="text" maxlength="200" value="' + esc(a.tip) + '"></label>' +
        '<label class="gbwae-field">486 · Récompense saisie<input data-gbwae-field="reward" data-id="' + esc(a.id) + '" type="text" maxlength="140" value="' + esc(a.reward) + '"></label>' +
        '</div>' +
        '<div class="gbwae-actions"><button type="button" data-gbwae-act="arena-set-current" data-id="' + esc(a.id) + '">Définir comme actuelle</button>' +
        '<button type="button" data-gbwae-act="arena-prepare" data-id="' + esc(a.id) + '">Préparer un deck suggéré</button>' +
        '<button type="button" data-gbwae-act="arena-del" data-id="' + esc(a.id) + '">Retirer</button></div>' +
        '</article>';
    }).join('') : '<p class="gbwae-empty">Aucune arène ne correspond au filtre local (489).</p>';
    var cur = findById(S.arenas, S.settings.currentArena);
    var nxt = nextArena(cur);
    var gap = (cur && nxt) ? Math.max(0, nxt.threshold - cur.threshold) : 0;
    $('#gbwae-arena-current', root).innerHTML = cur ?
      '<p><b>482 · Arène actuelle (choisie localement) :</b> ' + esc(cur.name) + ' — seuil local ' + cur.threshold + '.</p>' +
      '<p><b>483 · Distance au prochain palier :</b> ' + (nxt ? esc(nxt.name) + ' — ' + gap + ' point(s) d’écart saisis' : 'aucun palier supérieur saisi') + '.</p>' +
      '<p><b>486 · Récompense de palier saisie :</b> ' + esc(cur.reward || 'non renseignée') + '.</p>' :
      '<p class="gbwae-empty">Aucune arène actuelle définie localement (482).</p>';
    $('#gbwae-arena-sim-points').value = String(num(S.settings.simPoints, 0, 0, 1000000000));
    paintArenaSim();
    $('#gbwae-arena-history', root).innerHTML = S.arenaHistory.length ?
      S.arenaHistory.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 20).map(function (h) {
        return '<div class="gbwae-row"><span>' + esc(dateLabel(h.at)) + '</span><span>' + esc(h.label) + '</span></div>';
      }).join('') : '<p class="gbwae-empty">Aucun passage enregistré localement.</p>';
  }
  function paintArenaSim() {
    var box = $('#gbwae-arena-sim', root);
    if (!box) return;
    var points = num(S.settings.simPoints, 0, 0, 1000000000);
    var cur = findById(S.arenas, S.settings.currentArena);
    if (!cur) { box.innerHTML = '<p class="gbwae-empty">Définissez d’abord une arène actuelle locale.</p>'; return; }
    var nxt = nextArena(cur);
    var verdict = points >= cur.threshold ? 'montée simulée' : (points < cur.demote ? 'descente simulée' : 'maintien simulé');
    box.innerHTML = '<p class="gbwae-hint">487 · Avec <b>' + points + '</b> point(s) simulés : <b>' + verdict + '</b>.</p>' +
      '<p class="gbwae-hint">Comparaison locale : seuil de montée ' + cur.threshold + ', seuil de descente ' + cur.demote +
      (nxt ? ', prochain palier saisi ' + nxt.threshold : '') + '. Aucune règle officielle n’est affirmée.</p>';
  }

  /* ---------- 491-500 : événements ---------- */
  function autoAdapt(rule) {
    var r = cleanText(rule, 200).toLowerCase();
    if (/élixir|elixir|coût/.test(r)) return 'Conseil local (mots-clés) : privilégier un deck peu coûteux, par exemple le cycle rapide du guide intégré.';
    if (/couronne|tour|dégât/.test(r)) return 'Conseil local (mots-clés) : privilégier une défense active, par exemple le contrôle du guide intégré.';
    if (/temps|rapide|vitesse/.test(r)) return 'Conseil local (mots-clés) : privilégier un cycle rapide, par exemple Hog Cycle du guide intégré.';
    return 'Conseil local (mots-clés) : conserver un deck équilibré issu du guide intégré (cycle ou contrôle).';
  }
  function eventStatus(e) {
    var now = Date.now();
    if (now >= e.endsAt) return { cls: 'done', label: 'terminé (local)' };
    if (now < e.startAt) return { cls: 'soon', label: 'programmé (local)' };
    return { cls: 'live', label: 'actif (simulation)' };
  }
  function paintEvents() {
    var box = $('#gbwae-event-list', root);
    if (!box) return;
    var types = [], seen = {};
    S.events.forEach(function (e) { if (!seen[e.type]) { seen[e.type] = true; types.push(e.type); } });
    var filter = $('#gbwae-event-filter', root);
    filter.innerHTML = '<option value="all">Tous les types</option>' + types.map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(t) + '</option>';
    }).join('');
    filter.value = types.indexOf(S.settings.eventType) >= 0 ? S.settings.eventType : 'all';
    var list = S.events.filter(function (e) {
      return S.settings.eventType === 'all' || e.type === S.settings.eventType;
    }).sort(function (a, b) { return a.endsAt - b.endsAt; });
    box.innerHTML = list.length ? list.map(function (e) {
      var st = eventStatus(e);
      var adapt = e.adaptation || autoAdapt(e.rule);
      var reco = e.decks.map(function (k) {
        var cards = guideDeck(k);
        return '<div class="gbwae-mini"><b>' + esc(guideLabel(k)) + '</b><small>' +
          esc(cards.length ? cards.map(cardName).join(' · ') : 'aucun exemple local disponible') + '</small></div>';
      }).join('');
      var prog = Math.round(clamp(e.progress / e.target * 100, 0, 100));
      return '<article class="gbwae-item" data-event="' + esc(e.id) + '">' +
        '<div class="gbwae-item-head"><b>' + esc(e.name) + '</b><span class="gbwae-pill ' + st.cls + '">' + esc(st.label) + '</span></div>' +
        '<div class="gbwae-kv">' + esc(e.type) + ' · début ' + esc(dateLabel(e.startAt)) + ' · fin ' + esc(dateLabel(e.endsAt)) + '</div>' +
        '<p class="gbwae-hint">491/496 · Minuteur local (Date.now()) : <b data-gbwae-countdown data-ends="' + e.endsAt + '" data-start="' + e.startAt + '"></b></p>' +
        '<div class="gbwae-progress"><div class="gbwae-progress-fill" data-gbwae-bar data-start="' + e.startAt + '" data-ends="' + e.endsAt + '"></div></div>' +
        '<div class="gbwae-row">' +
        '<label class="gbwae-field">492 · Règle spéciale<input data-gbwae-field="rule" data-id="' + esc(e.id) + '" type="text" maxlength="200" value="' + esc(e.rule) + '"></label>' +
        '<label class="gbwae-field">492 · Adaptation deck<input data-gbwae-field="adaptation" data-id="' + esc(e.id) + '" type="text" maxlength="200" placeholder="' + esc(adapt) + '" value="' + esc(e.adaptation) + '"></label>' +
        '</div>' +
        '<p class="gbwae-hint">' + esc(adapt) + ' — conseil automatique local, non officiel.</p>' +
        '<div class="gbwae-box" data-label="493"><b>493 · Decks suggérés (exemples du guide local)</b>' + (reco || '<p class="gbwae-empty">Aucun deck suggéré saisi.</p>') + '</div>' +
        '<div class="gbwae-mini"><span>494 · Progression défi : <b>' + e.progress + ' / ' + e.target + '</b> (' + prog + ' %)</span>' +
        '<span class="gbwae-progress"><span class="gbwae-progress-fill" style="width:' + prog + '%"></span></span></div>' +
        '<div class="gbwae-row">' +
        '<label class="gbwae-field">Objectif<input data-gbwae-field="target" data-id="' + esc(e.id) + '" type="number" min="1" max="9999" value="' + e.target + '"></label>' +
        '<label class="gbwae-field">499 · Récompense à vérifier<input data-gbwae-field="reward" data-id="' + esc(e.id) + '" type="text" maxlength="140" value="' + esc(e.reward) + '"></label>' +
        '</div>' +
        '<div class="gbwae-actions"><button type="button" data-gbwae-act="event-progress-plus" data-id="' + esc(e.id) + '">+1 progression</button>' +
        '<button type="button" data-gbwae-act="event-progress-reset" data-id="' + esc(e.id) + '">Réinitialiser</button>' +
        '<button type="button" data-gbwae-act="event-prepare" data-id="' + esc(e.id) + '">498 · Préparer mon deck</button>' +
        '<button type="button" data-gbwae-act="event-remind" data-id="' + esc(e.id) + '">499 · Rappel local</button>' +
        '<button type="button" data-gbwae-act="event-archive" data-id="' + esc(e.id) + '">495 · Archiver</button>' +
        '<button type="button" data-gbwae-act="event-del" data-id="' + esc(e.id) + '">Retirer</button></div>' +
        '</article>';
    }).join('') : '<p class="gbwae-empty">Aucun événement local pour ce filtre (497).</p>';

    var now = Date.now();
    var upcoming = S.events.filter(function (e) { return e.endsAt > now; }).sort(function (a, b) { return a.endsAt - b.endsAt; })[0];
    $('#gbwae-next-rotation', root).innerHTML = upcoming ?
      '<p><b>500 · Prochaine rotation locale :</b> ' + esc(upcoming.name) + ' — fin ' + esc(dateLabel(upcoming.endsAt)) +
      ' · <b data-gbwae-countdown data-ends="' + upcoming.endsAt + '" data-start="' + now + '"></b></p>' +
      '<p class="gbwae-hint">Calculée uniquement à partir de l’horloge de cet appareil : aucune annonce officielle.</p>' :
      '<p class="gbwae-empty">Aucune rotation à venir dans les saisies locales.</p>';

    $('#gbwae-event-history', root).innerHTML = S.eventHistory.length ?
      S.eventHistory.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 20).map(function (h) {
        return '<div class="gbwae-row"><span>' + esc(dateLabel(h.at)) + '</span><span>' + esc(h.label) + '</span></div>';
      }).join('') : '<p class="gbwae-empty">Aucun défi archivé localement.</p>';
    tick();
  }

  /* ---------- 643 : validation et nettoyage ---------- */
  function countRecords() {
    return S.members.length + S.races.length + S.arenas.length + S.arenaHistory.length +
      S.events.length + S.eventHistory.length + S.validation.length;
  }
  function paintValidation() {
    var rep = $('#gbwae-validation-report', root);
    if (rep) {
      rep.innerHTML = '<p class="gbwae-hint">Journal local : ' + S.validation.length + ' entrée(s), ' + countRecords() + ' enregistrement(s) au total.</p>';
    }
    var log = $('#gbwae-validation-log', root);
    if (log) {
      log.innerHTML = S.validation.length ? S.validation.slice(0, 12).map(function (l) {
        return '<div class="gbwae-row"><span>' + esc(dateLabel(l.at)) + '</span><span><b>' + esc(l.label) + '</b>' +
          (l.before ? ' · avant : ' + esc(l.before) : '') + (l.after ? ' · après : ' + esc(l.after) : '') + '</span></div>';
      }).join('') : '<p class="gbwae-empty">Aucune validation enregistrée sur cet appareil.</p>';
    }
    var info = $('#gbwae-storage-info', root);
    if (info) {
      var keys = [], bytes = 0;
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) {
            keys.push(k);
            bytes += (localStorage.getItem(k) || '').length;
          }
        }
      } catch (e) {}
      info.innerHTML = '<p class="gbwae-hint">' + keys.length + ' clé(s) locale(s) ' + esc(PREFIX) + ' · environ ' + bytes + ' caractère(s).</p>' +
        '<p class="gbwae-hint">' + esc(keys.sort().join(' · ') || 'aucune clé') + '</p>';
    }
  }
  function cleanupRecords() {
    var before = countRecords();
    function unique(arr) {
      var seen = {}, out = [];
      arr.forEach(function (x) {
        var k = String(x.id || x.name || x.label || '');
        if (k && !seen[k]) { seen[k] = true; out.push(x); }
      });
      return out;
    }
    S.members = unique(S.members.map(normMember).filter(function (m) { return m.nick; }));
    S.races = unique(S.races.map(normRace));
    S.arenas = unique(S.arenas.map(normArena));
    S.arenaHistory = unique(S.arenaHistory.map(normHistory));
    S.events = unique(S.events.map(normEvent));
    S.eventHistory = unique(S.eventHistory.map(normHistory));
    S.validation = S.validation.map(normLog).slice(0, 30);
    S.settings.arenaQuery = cleanText(S.settings.arenaQuery, 60);
    S.settings.eventType = cleanText(S.settings.eventType, 30);
    saveAll();
    var after = countRecords();
    logValidation('nettoyage local 643', String(before), String(after));
    toast('Nettoyage local terminé : ' + Math.max(0, before - after) + ' enregistrement(s) retiré(s).');
    paintAll();
  }

  /* ---------- Délégation vers l'atelier de decks existant ---------- */
  function delegateToAtelier(cards, label) {
    S.intent = { label: cleanText(label, 80), cards: cards.slice(0, 8), at: Date.now() };
    lsSet(K.intent, S.intent);
    closePanel();
    var App = window.App;
    if (App && typeof App.go === 'function') {
      try { App.go('decks'); } catch (e) {}
    }
    var attempt = 0;
    var tryOpen = function () {
      var atelier = $('.gb-builder-adv [data-act="open-build"]');
      if (atelier && typeof atelier.click === 'function') {
        try { atelier.click(); } catch (e) {}
        toast('Deck suggéré préparé localement : finalisez-le dans l’atelier existing.');
        return;
      }
      if (attempt < 6) { attempt++; setTimeout(tryOpen, 180); }
      else toast('Atelier indisponible : ouvrez l’onglet Decks et saisissez les cartes suggérées localement.');
    };
    setTimeout(tryOpen, 80);
  }

  /* ---------- Actions ---------- */
  function handleClick(e) {
    var t = closest(e.target, '[data-gbwae-act]', root);
    if (!t) return;
    var act = t.getAttribute('data-gbwae-act');
    var id = t.getAttribute('data-id') || '';
    var member, arena, event;
    if (act === 'toggle') { if (panel && panel.classList.contains('hidden')) openPanel(); else closePanel(); return; }
    if (act === 'close-panel') { closePanel(); return; }
    if (act === 'close-modal') { closeModal(); return; }
    if (act === 'copy-report') { copyText($('#gbwae-report-text', root).value, 'Rapport local copié.'); return; }

    if (act === 'war-add-member') {
      var raw = $('#gbwae-new-nick').value;
      var nick = cleanText(raw, 40);
      if (!nick) { toast('Saisissez un pseudo local valide.'); return; }
      var exists = S.members.some(function (m) { return m.nick.toLowerCase() === nick.toLowerCase(); });
      if (exists) { toast('Ce membre est déjà saisi localement.'); return; }
      S.members.push(normMember({ id: uid(), nick: nick, active: true, points: 0, parts: 0, lastSeen: Date.now() }));
      $('#gbwae-new-nick').value = '';
      saveAll(); logValidation('membre ajouté', raw, nick); paintWar(); toast('Membre ajouté localement.');
      return;
    }
    if (act === 'war-part' || act === 'war-toggle-active' || act === 'war-del' || act === 'war-set-best') {
      member = findById(S.members, id);
      if (!member) return;
      if (act === 'war-part') { member.parts = clamp(member.parts + 1, 0, 9999); member.lastSeen = Date.now(); toast('Participation notée localement.'); }
      if (act === 'war-toggle-active') member.active = !member.active;
      if (act === 'war-del') S.members = S.members.filter(function (m) { return m.id !== member.id; });
      if (act === 'war-set-best') { S.settings.best = member.id; toast('Badge local épinglé.'); }
      saveAll(); paintWar(); return;
    }
    if (act === 'war-deck-add') {
      member = findById(S.members, $('#gbwae-deck-member').value);
      var deckRaw = $('#gbwae-deck-name').value;
      var deck = cleanText(deckRaw, 40);
      if (!member || !deck) { toast('Sélectionnez un membre et saisissez un deck.'); return; }
      var found = member.decks.filter(function (d) { return d.name.toLowerCase() === deck.toLowerCase(); })[0];
      if (found) found.count = clamp(found.count + 1, 0, 9999);
      else member.decks.push({ name: deck, count: 1 });
      $('#gbwae-deck-name').value = '';
      saveAll(); logValidation('deck de guerre saisi', deckRaw, deck); paintWar(); return;
    }
    if (act === 'war-reminder') {
      var late = S.members.filter(function (m) { return !m.active || m.parts === 0; });
      var ta = $('#gbwae-war-reminder-text', root);
      ta.value = late.length ?
        'Rappel amical local (non envoyé) : ' + late.map(function (m) { return m.nick; }).join(', ') +
        ' — pensez à participer à la prochaine course. Aucune donnée officielle.' :
        'Aucun retardataire saisi localement.';
      toast('Rappel local préparé.'); return;
    }
    if (act === 'war-copy-reminder') { copyText($('#gbwae-war-reminder-text', root).value, 'Rappel local copié.'); return; }
    if (act === 'war-race-add') {
      var nameRaw = $('#gbwae-race-name').value;
      var name = cleanText(nameRaw, 60) || 'Course locale';
      var pts = num($('#gbwae-race-points').value, 0, 0, 1000000000);
      S.races.push(normRace({ id: uid(), name: name, points: pts, members: S.members.length, at: Date.now() }));
      $('#gbwae-race-name').value = ''; $('#gbwae-race-points').value = '';
      saveAll(); logValidation('course archivée', nameRaw, name); paintWar(); return;
    }
    if (act === 'war-race-del') {
      S.races = S.races.filter(function (r) { return r.id !== id; });
      saveAll(); paintWar(); return;
    }
    if (act === 'war-sim-run') {
      S.settings.daily = num($('#gbwae-daily').value, 0, 0, 1000000);
      S.settings.days = num($('#gbwae-days').value, 3, 0, 365);
      S.settings.target = num($('#gbwae-target').value, 10000, 0, 1000000000);
      saveAll(); paintWar(); toast('Projection locale recalculée.'); return;
    }
    if (act === 'war-report') { openModal(buildReport()); return; }

    if (act === 'arena-add') {
      var aRaw = $('#gbwae-arena-name').value;
      arena = normArena({
        id: uid(), name: aRaw, number: $('#gbwae-arena-number').value,
        threshold: $('#gbwae-arena-threshold').value, demote: 0,
        theme: $('#gbwae-arena-theme').value, cards: $('#gbwae-arena-cards').value,
        decks: $('#gbwae-arena-decks').value
      });
      S.arenas.push(arena);
      ['gbwae-arena-name', 'gbwae-arena-number', 'gbwae-arena-threshold', 'gbwae-arena-theme', 'gbwae-arena-cards', 'gbwae-arena-decks'].forEach(function (i) { $('#' + i).value = ''; });
      saveAll(); logValidation('arène ajoutée', aRaw, arena.name); paintArenas(); toast('Arène locale ajoutée.'); return;
    }
    if (act === 'arena-set-current') {
      arena = findById(S.arenas, id);
      if (!arena) return;
      var old = findById(S.arenas, S.settings.currentArena);
      if (old && old.id !== arena.id) {
        S.arenaHistory.push(normHistory({ id: uid(), label: old.name + ' → ' + arena.name, at: Date.now() }));
      }
      S.settings.currentArena = arena.id;
      saveAll(); paintArenas(); toast('Arène actuelle définie localement.'); return;
    }
    if (act === 'arena-del') {
      S.arenas = S.arenas.filter(function (a) { return a.id !== id; });
      if (S.settings.currentArena === id) S.settings.currentArena = '';
      saveAll(); paintArenas(); return;
    }
    if (act === 'arena-sim') {
      S.settings.simPoints = num($('#gbwae-arena-sim-points').value, 0, 0, 1000000000);
      saveAll(); paintArenaSim(); return;
    }
    if (act === 'arena-clear-history') { S.arenaHistory = []; saveAll(); paintArenas(); return; }
    if (act === 'arena-prepare') {
      arena = findById(S.arenas, id);
      if (!arena) return;
      var cards = [];
      arena.decks.forEach(function (k) { guideDeck(k).forEach(function (c) { if (cards.indexOf(c) < 0) cards.push(c); }); });
      delegateToAtelier(cards, 'Deck suggéré — ' + arena.name);
      return;
    }

    if (act === 'event-add') {
      var eRaw = $('#gbwae-event-name').value;
      var hours = num($('#gbwae-event-hours').value, 24, 1, 720);
      var now = Date.now();
      event = normEvent({
        id: uid(), name: eRaw, type: $('#gbwae-event-type').value,
        rule: $('#gbwae-event-rule').value, reward: $('#gbwae-event-reward').value,
        decks: ['cycle', 'control'], target: 10, progress: 0,
        startAt: now, endsAt: now + hours * 3600000, createdAt: now
      });
      S.events.push(event);
      ['gbwae-event-name', 'gbwae-event-type', 'gbwae-event-rule', 'gbwae-event-reward'].forEach(function (i) { $('#' + i).value = ''; });
      saveAll(); logValidation('événement ajouté', eRaw, event.name); paintEvents(); toast('Événement local ajouté (minuteur simulé).'); return;
    }
    if (act === 'event-progress-plus' || act === 'event-progress-reset' || act === 'event-archive' ||
        act === 'event-del' || act === 'event-remind' || act === 'event-prepare') {
      event = findById(S.events, id);
      if (!event) return;
      if (act === 'event-progress-plus') event.progress = clamp(event.progress + 1, 0, 9999);
      if (act === 'event-progress-reset') event.progress = 0;
      if (act === 'event-archive') {
        S.eventHistory.push(normHistory({ id: uid(), label: event.name + ' [' + event.type + '] — archivé localement', at: Date.now() }));
        S.events = S.events.filter(function (x) { return x.id !== event.id; });
        toast('Défi archivé localement (495).');
      }
      if (act === 'event-del') S.events = S.events.filter(function (x) { return x.id !== event.id; });
      if (act === 'event-remind') {
        event.reminded = true;
        $('#gbwae-event-reminder-text', root).value =
          'Rappel local (non envoyé) : ' + event.name + ' — récompense à vérifier : ' +
          (event.reward || 'non renseignée') + '. Aucune donnée officielle.';
        toast('Rappel local préparé (499).');
      }
      if (act === 'event-prepare') {
        var cards = [];
        event.decks.forEach(function (k) { guideDeck(k).forEach(function (c) { if (cards.indexOf(c) < 0) cards.push(c); }); });
        delegateToAtelier(cards, 'Deck événement — ' + event.name);
        return;
      }
      saveAll(); paintEvents(); return;
    }
    if (act === 'event-copy-reminder') { copyText($('#gbwae-event-reminder-text', root).value, 'Rappel local copié.'); return; }

    if (act === 'validate-run') {
      var raw = $('#gbwae-validate-input').value;
      var clean = cleanText(raw, 200);
      var box = $('#gbwae-validation-report', root);
      box.innerHTML = '<p><b>643 · Saisie nettoyée :</b> ' + esc(clean || '—') + '</p>' +
        '<p class="gbwae-hint">Longueur : ' + clean.length + ' / 200 · nombre interprété : ' +
        esc(String(num(clean, 0, -1000000000, 1000000000))) + ' · affichage échappé (aucun HTML exécuté).</p>';
      logValidation('validation manuelle 643', raw.slice(0, 40), clean.slice(0, 40));
      return;
    }
    if (act === 'cleanup-run') { cleanupRecords(); return; }
    if (act === 'validation-clear') { S.validation = []; lsSet(K.validation, S.validation); paintValidation(); toast('Journal local effacé.'); return; }
    if (act === 'demo-reset') {
      if (!window.confirm('Réinitialiser toutes les saisies locales et recréer la démo ?')) return;
      Object.keys(K).forEach(function (k) { try { localStorage.removeItem(PREFIX + K[k]); } catch (err) {} });
      S.members = []; S.races = []; S.arenas = []; S.arenaHistory = [];
      S.events = []; S.eventHistory = []; S.validation = []; S.intent = null;
      S.settings = {};
      Object.keys(DEFAULTS).forEach(function (k) { S.settings[k] = DEFAULTS[k]; });
      firedEnds = {};
      seedDemo(); paintAll(); toast('Démo locale recréée avec des dates relatives à maintenant.'); return;
    }
  }

  function handleChange(e) {
    var t = e.target;
    if (!t || t.nodeType !== 1) return;
    var field = t.getAttribute('data-gbwae-field') || '';
    var id = t.getAttribute('data-id') || '';
    if (field) {
      var raw = t.value;
      var obj = null;
      if (field === 'name' || field === 'number' || field === 'threshold' || field === 'demote' ||
          field === 'theme' || field === 'cards' || field === 'decks' || field === 'tip' || field === 'reward') obj = findById(S.arenas, id);
      if (field === 'rule' || field === 'adaptation' || field === 'target') obj = findById(S.events, id);
      if (!obj) return;
      var before = String(obj[field] == null ? '' : obj[field]);
      if (field === 'number' || field === 'threshold' || field === 'demote' || field === 'target') {
        obj[field] = num(raw, 0, 0, field === 'target' ? 9999 : 1000000000);
      } else if (field === 'cards' || field === 'decks') {
        obj[field] = keysList(raw);
      } else {
        obj[field] = cleanText(raw, field === 'name' ? 60 : 200);
      }
      if (field === 'target') obj.target = Math.max(1, obj.target);
      saveAll();
      logValidation('champ local mis à jour (' + field + ')', before.slice(0, 40), String(obj[field]).slice(0, 40));
      paintAll();
      return;
    }
    if (t.id === 'gbwae-war-filter') { S.settings.warFilter = t.value; saveAll(); paintWar(); return; }
    if (t.id === 'gbwae-event-filter') { S.settings.eventType = cleanText(t.value, 30); saveAll(); paintEvents(); return; }
    if (t.id === 'gbwae-target') { S.settings.target = num(t.value, 10000, 0, 1000000000); saveAll(); paintWar(); return; }
    if (t.id === 'gbwae-daily') { S.settings.daily = num(t.value, 0, 0, 1000000); saveAll(); paintSim(); return; }
    if (t.id === 'gbwae-days') { S.settings.days = num(t.value, 3, 0, 365); saveAll(); paintSim(); return; }
    if (t.id === 'gbwae-arena-sim-points') { S.settings.simPoints = num(t.value, 0, 0, 1000000000); saveAll(); paintArenaSim(); return; }
  }
  function handleInput(e) {
    var t = e.target;
    if (!t || t.nodeType !== 1) return;
    if (t.id === 'gbwae-arena-query') {
      S.settings.arenaQuery = cleanText(t.value, 60);
      saveAll(); paintArenas(); return;
    }
    if (t.id === 'gbwae-validate-input') {
      var clean = cleanText(t.value, 200);
      var rep = $('#gbwae-validation-report', root);
      if (rep) rep.innerHTML = '<p class="gbwae-hint">Aperçu local nettoyé (643) : ' + esc(clean || '—') + '</p>';
    }
  }
  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || 'Texte local copié.'); };
    var fail = function () {
      var ta = doc.createElement('textarea');
      ta.value = String(text || '');
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      try { ta.select(); if (doc.execCommand) doc.execCommand('copy'); done(); }
      catch (e) { toast('Copie indisponible sur cet appareil.'); }
      doc.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(String(text || '')).then(done, fail); return; } catch (e) {}
    }
    fail();
  }

  /* ---------- Minuteurs (496) ---------- */
  function tick() {
    if (!root) return;
    var now = Date.now();
    $$('[data-gbwae-countdown]', root).forEach(function (el) {
      var ends = num(el.getAttribute('data-ends'), 0, 0, 9007199254740991);
      el.textContent = formatDuration(ends - now);
    });
    $$('[data-gbwae-bar]', root).forEach(function (el) {
      var start = num(el.getAttribute('data-start'), 0, 0, 9007199254740991);
      var ends = num(el.getAttribute('data-ends'), start, 0, 9007199254740991);
      var span = Math.max(1, ends - start);
      el.style.width = clamp(Math.round((now - start) / span * 100), 0, 100) + '%';
    });
    if (panel && !panel.classList.contains('hidden') && !doc.hidden) {
      S.events.forEach(function (e) {
        if (e.endsAt > now || firedEnds[e.id]) return;
        firedEnds[e.id] = true;
        toast('Événement local terminé : vérifiez vos récompenses (rappel local, 499).');
      });
    }
  }
  S.events.forEach(function (e) { if (e.endsAt <= Date.now()) firedEnds[e.id] = true; });

  /* ---------- Démarrage ---------- */
  function paintAll() {
    if (!root) return;
    paintWar(); paintArenas(); paintEvents(); paintValidation();
    $$('[data-gbwae-tab]', root).forEach(function (b) {
      var onOff = b.getAttribute('data-gbwae-tab') === S.settings.tab;
      b.classList.toggle('active', onOff);
      b.setAttribute('aria-selected', onOff ? 'true' : 'false');
    });
    $$('[data-gbwae-view]', root).forEach(function (v) {
      v.classList.toggle('hidden', v.getAttribute('data-gbwae-view') !== S.settings.tab);
    });
  }
  function start() {
    buildDom();
    on(root, 'click', handleClick);
    on(root, 'change', handleChange);
    on(root, 'input', handleInput);
    on(doc, 'keydown', function (e) {
      if ((e.key === 'Escape' || e.keyCode === 27) && closeTop()) e.preventDefault();
    });
    if (GB && typeof GB.onEsc === 'function') GB.onEsc(function () { return closeTop(); });
    paintAll();
    tick();
    setInterval(tick, 1000);
  }
  if (doc.readyState === 'loading') on(doc, 'DOMContentLoaded', function () { setTimeout(start, 0); });
  else setTimeout(start, 0);

  window.GBWarArenaEvents = {
    open: openPanel,
    close: closePanel,
    report: buildReport,
    keys: Object.keys(K).map(function (k) { return PREFIX + K[k]; })
  };
  window.__gbWarArenaEventsReady = true;
})();
