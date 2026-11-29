/* The Golden Beast — module avancé « Constructeur / Sélection cartes » (ideas 161-190,
   223-230, 289-297, 307, 319, 325). Couche autonome et locale, sans réseau,
   sans police externe et sans modification des règles officielles (8 cartes,
   2 évolutions, 2 héros, 3 spéciaux, 1 champion) déjà appliquées dans app.js.
   Le panneau n'est créé que lorsque l'écran Decks est visible. */
(function () {
  'use strict';

  if (window.__gbAdvancedReady) return;

  var root = null;
  var catalogCache = null;
  var S = {
    mode: '',
    slots: [],
    snapshot: [],
    activeSlot: -1,
    pendingSwap: -1,
    preview: false,
    previewKey: '',
    clearConfirm: false,
    undo: null,
    dirty: false,
    note: '',
    localDeck: [],
    perfectMin: 2.9,
    perfectMax: 3.7,
    keyCards: ['', ''],
    antiHeavy: false,
    collisionDebug: false,
    landscape: false,
    variants: { a: null, b: null },
    swapList: [],
    swapIndex: 0,
    filters: { elixir: 0, role: 'all', sort: 'name', ownedOnly: false }
  };

  /* ---------- Utilitaires ES5 ---------- */
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; }); }
  function qs(sel, ctx) {
    try {
      if (sel && sel.nodeType === 1 && typeof ctx === 'string') { var tmp = sel; sel = ctx; ctx = tmp; }
      return (ctx || document).querySelector(sel);
    } catch (e) { return null; }
  }
  function qsa(sel, ctx) {
    try {
      if (sel && sel.nodeType === 1 && typeof ctx === 'string') { var tmp = sel; sel = ctx; ctx = tmp; }
      return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
    } catch (e) { return []; }
  }
  function find(list, fn) { for (var i = 0; i < (list || []).length; i++) { if (fn(list[i])) return list[i]; } return null; }
  function on(node, evt, fn) { if (node && node.addEventListener) node.addEventListener(evt, fn, false); }
  function closest(el, sel) {
    while (el && el.nodeType === 1) {
      if (el.closest) { return el.closest(sel); }
      var m = el.matches || el.msMatchesSelector;
      if (m && m.call(el, sel)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function toggleClass(el, cls, onOff) { if (el) { if (onOff) el.classList.add(cls); else el.classList.remove(cls); } }
  function cloneSlots(slots) {
    return (slots || []).map(function (s) {
      return { key: s.key || '', locked: !!s.locked, pillar: !!s.pillar };
    });
  }
  function slotKeys() {
    var out = [];
    (S.slots || []).forEach(function (s) { if (s && s.key) out.push(s.key); });
    return out;
  }
  function commitLocal() {
    S.dirty = true;
    var App = window.App;
    if (!(App && typeof App.getDeckBuild === 'function')) S.localDeck = slotKeys();
  }

  /* ---------- Pont applicatif (lecture seule + méthodes officielles) ---------- */
  function toast(msg) {
    var App = window.App;
    if (App && typeof App.toast === 'function') { App.toast(msg); return; }
    if (App && typeof App.notify === 'function') { App.notify(msg); return; }
    if (window.GB && typeof window.GB.toast === 'function') { window.GB.toast(msg); return; }
    var el = qs(document, '#toast');
    if (el) { el.textContent = String(msg || ''); toggleClass(el, 'hidden', false); }
  }
  function goTo(screen) {
    var App = window.App;
    if (App && typeof App.goTo === 'function') { App.goTo(screen); return; }
    if (App && typeof App.go === 'function') App.go(screen);
  }
  function deckBuild() {
    var App = window.App;
    if (App && typeof App.getDeckBuild === 'function') {
      try { return (App.getDeckBuild() || []).slice(0, 8); } catch (e) { return []; }
    }
    return (S.localDeck || []).slice(0, 8);
  }
  function generatedDecks() {
    var App = window.App;
    if (App && typeof App.getGeneratedDecks === 'function') {
      try { return App.getGeneratedDecks() || []; } catch (e) { return []; }
    }
    return [];
  }
  function canMutate() {
    var App = window.App;
    if (App && (typeof App.removeDeckCard === 'function' || typeof App.replaceDeckCard === 'function' || typeof App.addDeckCard === 'function')) return true;
    return !!qs(document, '#card-picker');
  }
  function pickerAdd(key) {
    if (!key) return false;
    var App = window.App;
    if (App && typeof App.addDeckCard === 'function') {
      try { if (App.addDeckCard(key) !== false) return true; } catch (e) {}
    }
    var buildBtn = qs(document, '.seg-btn[data-pick="build"]');
    if (buildBtn && typeof buildBtn.click === 'function') buildBtn.click();
    var picker = qs(document, '#card-picker');
    if (!picker) return false;
    var cards = qsa('.pick-card', picker);
    var target = find(cards, function (c) { return c.getAttribute('data-k') === key; });
    if (!target || typeof target.click !== 'function') return false;
    target.click();
    var after = deckBuild();
    if (after.length && after.indexOf(key) >= 0) return true;
    return true; /* le clic a été confié au gestionnaire officiel ; il applique les caps. */
  }
  function emitRefresh() {
    try {
      var ev;
      if (typeof window.CustomEvent === 'function') ev = new window.CustomEvent('gb-decks-refresh');
      else { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('gb-decks-refresh', false, false, null); }
      document.dispatchEvent(ev);
    } catch (e) {}
  }
  function applyComposition(keys) {
    var target = (keys || []).slice(0, 8);
    if (!canMutate()) { commitLocal(); toast('Aperçu local : le pont de l’application est indisponible.'); return false; }
    var App = window.App, i, current = deckBuild();
    if (App && typeof App.removeDeckCard === 'function') {
      for (i = current.length - 1; i >= 0; i--) {
        if (target.indexOf(current[i]) < 0) {
          try { App.removeDeckCard(current[i]); } catch (e) {}
        }
      }
      current = deckBuild();
      for (i = 0; i < target.length; i++) {
        if (current.indexOf(target[i]) < 0) pickerAdd(target[i]);
      }
    } else if (App && typeof App.replaceDeckCard === 'function') {
      current = deckBuild();
      var extras = current.filter(function (k) { return target.indexOf(k) < 0; });
      var missing = target.filter(function (k) { return current.indexOf(k) < 0; });
      for (i = 0; i < missing.length && i < extras.length; i++) {
        try { App.replaceDeckCard(extras[i], missing[i]); } catch (e) {}
      }
      for (; i < missing.length; i++) pickerAdd(missing[i]);
    } else {
      for (i = 0; i < target.length; i++) pickerAdd(target[i]);
    }
    emitRefresh();
    return true;
  }

  /* ---------- Données cartes (sources existantes uniquement) ---------- */
  function E() { return window.Engine || {}; }
  function base(k) {
    if (E().baseKey) return E().baseKey(k || '');
    return String(k || '').replace(/_(evo|hero)$/, '');
  }
  function keyOfName(n) {
    if (E().key) return E().key(n || '');
    return String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }
  function rule(k) { return (E().rule && E().rule(base(k))) || { e: 3, r: [], s: [], a: [], w: [] }; }
  function elixir(k) { return (E().elixir && E().elixir(base(k))) || rule(k).e || 3; }
  function roles(k) { return (rule(k).r || []).slice(); }
  function hasRole(k, r) { return roles(k).indexOf(r) >= 0; }
  function catalog() { return (window.CR_DATA || {}).catalog || []; }
  function playerCards() { return ((window.CR_DATA || {}).player || {}).cards || []; }
  function isChampion(k) {
    var b = base(k);
    return !!find(catalog(), function (c) { return keyOfName(c.name) === b && c.rarity === 'champion'; });
  }
  function makeInfo(k) {
    k = String(k || '');
    var b = base(k);
    var form = /_evo$/.test(k) ? 'Évolution' : (/_hero$/.test(k) ? 'Héros' : 'Normal');
    var cat = find(catalog(), function (c) { return keyOfName(c.name) === b; }) || {};
    var owned = find(playerCards(), function (c) { return keyOfName(c.name) === b; }) || {};
    var nm = (window.CR_FR || {})[k] || (window.CR_FR || {})[b] || cat.name || b.replace(/_/g, ' ');
    var type = (E().isSpell && E().isSpell(b)) ? 'spell' : ((E().isBuilding && E().isBuilding(b)) ? 'building' : 'troop');
    return {
      key: k, base: b, form: form, type: type, champion: isChampion(k),
      label: nm + (form === 'Normal' ? '' : ' ' + form),
      elixir: elixir(k), level: owned.level || 0, roles: roles(k),
      img: 'assets/cards/' + k + '.png'
    };
  }
  function allCards() {
    if (catalogCache) return catalogCache;
    var out = [];
    (window.CR_ICONS || []).forEach(function (ic) {
      if (!ic || !ic.key) return;
      out.push(makeInfo(ic.key));
      if (ic.evo) out.push(makeInfo(ic.key + '_evo'));
      if (ic.hero) out.push(makeInfo(ic.key + '_hero'));
    });
    catalogCache = out;
    return out;
  }
  function syncSlotsFromApp(force) {
    var keys = deckBuild();
    if (!keys.length && !force && S.slots.length) return;
    var old = S.slots || [];
    S.slots = [];
    for (var i = 0; i < 8; i++) {
      var k = keys[i] || '';
      var prev = find(old, function (s) { return s.key === k; });
      S.slots.push({ key: k, locked: prev ? !!prev.locked : false, pillar: prev ? !!prev.pillar : false });
    }
    commitLocal();
    S.dirty = false;
  }

  /* ---------- Analyse ---------- */
  function zoneFor(k) {
    if (!k) return 'cycle';
    if (/_evo$/.test(k) || /_hero$/.test(k)) return 'special';
    var r = roles(k);
    if (r.indexOf('spell') >= 0) return 'spells';
    if (r.indexOf('win_condition') >= 0 || r.indexOf('tank') >= 0 || r.indexOf('chip') >= 0) return 'principal';
    if (r.indexOf('support') >= 0 || r.indexOf('air_defense') >= 0 || r.indexOf('defense') >= 0 || r.indexOf('building') >= 0) return 'support';
    return 'cycle';
  }
  var ZONES = [
    { id: 'principal', label: 'Principal' },
    { id: 'special', label: 'Évolution / Héros' },
    { id: 'support', label: 'Soutien' },
    { id: 'spells', label: 'Sorts' },
    { id: 'cycle', label: 'Cycle' }
  ];
  function avgElixir(keys) {
    if (!keys.length) return 0;
    var s = 0;
    keys.forEach(function (k) { s += elixir(k); });
    return s / keys.length;
  }
  function counters(keys) {
    var c = { troupes: 0, sorts: 0, batiments: 0, evo: 0, heros: 0, champion: 0 };
    keys.forEach(function (k) {
      if (/_evo$/.test(k)) c.evo++;
      else if (/_hero$/.test(k)) c.heros++;
      if (isChampion(k)) c.champion++;
      var t = makeInfo(k).type;
      if (t === 'spell') c.sorts++;
      else if (t === 'building') c.batiments++;
      else c.troupes++;
    });
    return c;
  }
  function synergyCount(keys) {
    if (!E().synergyPairs) return 0;
    try { return E().synergyPairs(keys).length; } catch (e) { return 0; }
  }
  function defenseGaps(keys) {
    return {
      air: keys.some(function (k) { return hasRole(k, 'air_defense'); }),
      ground: keys.some(function (k) { return hasRole(k, 'defense') || hasRole(k, 'building') || hasRole(k, 'tank'); }),
      small: keys.some(function (k) { return hasRole(k, 'spell') && elixir(k) <= 3; })
    };
  }
  function versatility(keys) {
    if (!keys.length) return { attack: 0, defense: 0 };
    var a = 0, d = 0;
    keys.forEach(function (k) {
      var r = roles(k);
      if (r.indexOf('win_condition') >= 0 || r.indexOf('tank') >= 0 || r.indexOf('chip') >= 0 || r.indexOf('support') >= 0) a++;
      if (r.indexOf('defense') >= 0 || r.indexOf('building') >= 0 || r.indexOf('air_defense') >= 0 || r.indexOf('spell') >= 0) d++;
    });
    return { attack: Math.round(a / keys.length * 100), defense: Math.round(d / keys.length * 100) };
  }
  function duplicates(keys) {
    var seen = {}, dup = [];
    keys.forEach(function (k) { if (seen[k]) dup.push(k); seen[k] = true; });
    var bases = {}, dupBase = [];
    keys.forEach(function (k) {
      var b = base(k);
      if (bases[b] && dup.indexOf(k) < 0) dupBase.push(k);
      bases[b] = true;
    });
    return dup.concat(dupBase).filter(function (k, i, arr) { return arr.indexOf(k) === i; });
  }
  function compatibility(k) {
    var deck = slotKeys().filter(function (x) { return x !== k; });
    if (!deck.length) return 0;
    var mine = makeInfo(k), score = 0;
    deck.forEach(function (d) {
      var other = makeInfo(d), shared = 0;
      mine.roles.forEach(function (r) { if (other.roles.indexOf(r) >= 0) shared++; });
      score += shared * 12;
      if (E().synergyPairs) {
        try { score += E().synergyPairs([k, d]).length * 22; } catch (e) {}
      }
      if (base(d) === mine.base) score -= 35;
    });
    score = Math.round(score / deck.length * 2.2);
    return Math.max(0, Math.min(100, score));
  }
  function replaceCandidates(key) {
    var target = key || slotKeys()[S.activeSlot] || S.previewKey;
    if (!target) return [];
    var rs = roles(target), ec = elixir(target), inDeck = slotKeys(), out = [];
    allCards().forEach(function (c) {
      if (c.key === target || inDeck.indexOf(c.key) >= 0) return;
      var shared = c.roles.filter(function (r) { return rs.indexOf(r) >= 0; }).length;
      var diff = Math.abs(c.elixir - ec);
      if (!shared && diff > 1) return;
      out.push({ key: c.key, label: c.label, elixir: c.elixir, shared: shared, diff: diff, level: c.level });
    });
    out.sort(function (a, b) { return b.shared - a.shared || a.diff - b.diff || a.label.localeCompare(b.label, 'fr'); });
    return out.slice(0, 12);
  }
  function filteredCatalog() {
    var out = [];
    allCards().forEach(function (c) {
      if (S.filters.elixir && !(S.filters.elixir === 9 ? c.elixir >= 9 : c.elixir === S.filters.elixir)) return;
      var r = S.filters.role;
      if (r === 'evo' && c.form !== 'Évolution') return;
      if (r === 'hero' && c.form !== 'Héros') return;
      if (r === 'champion' && !c.champion) return;
      if (r === 'troop' && c.type !== 'troop') return;
      if (r === 'spell' && c.type !== 'spell') return;
      if (r === 'building' && c.type !== 'building') return;
      if (S.filters.ownedOnly && !(c.level > 0)) return;
      out.push(c);
    });
    var sort = S.filters.sort;
    out.sort(function (a, b) {
      if (sort === 'elixir-asc') return a.elixir - b.elixir || a.label.localeCompare(b.label, 'fr');
      if (sort === 'elixir-desc') return b.elixir - a.elixir || a.label.localeCompare(b.label, 'fr');
      if (sort === 'level-desc') return b.level - a.level || a.label.localeCompare(b.label, 'fr');
      return a.label.localeCompare(b.label, 'fr');
    });
    return out;
  }
  function buildSwapList() {
    var out = [], i;
    generatedDecks().forEach(function (d) {
      if (d && d.cards) out.push({ name: d.name || 'Deck généré', keys: d.cards.map(function (c) { return c.key; }) });
    });
    try {
      var hist = window.GB && window.GB.get ? window.GB.get('cr_deck_history', []) : [];
      (hist || []).forEach(function (h) { if (h && h.cards) out.push({ name: 'Historique · ' + (h.name || 'Deck'), keys: h.cards.slice(0, 8) }); });
      var favs = window.GB && window.GB.get ? window.GB.get('cr_deck_favorites', []) : [];
      (favs || []).forEach(function (s, n) {
        var hit = find(hist || [], function (h) { return h.sig === s; });
        if (hit && hit.cards) out.push({ name: 'Favori · ' + (hit.name || ('Deck ' + (n + 1))), keys: hit.cards.slice(0, 8) });
      });
    } catch (e) {}
    for (i = 0; i < out.length; i++) out[i].keys = out[i].keys.filter(Boolean).slice(0, 8);
    S.swapList = out;
    if (S.swapIndex >= out.length) S.swapIndex = 0;
  }
  function guideSteps() {
    var keys = slotKeys();
    var cheap = keys.filter(function (k) { return elixir(k) <= 2; }).length;
    var avg = avgElixir(keys);
    var gaps = defenseGaps(keys);
    return [
      { label: '1 · Choisir une win condition', done: keys.some(function (k) { return hasRole(k, 'win_condition'); }),
        suggest: find(allCards(), function (c) { return c.type === 'troop' && hasRole(c.key, 'win_condition') && keys.indexOf(c.key) < 0; }) },
      { label: '2 · Couvrir l’anti-air', done: gaps.air,
        suggest: find(allCards(), function (c) { return hasRole(c.key, 'air_defense') && keys.indexOf(c.key) < 0; }) },
      { label: '3 · Ajouter un sort léger', done: gaps.small,
        suggest: find(allCards(), function (c) { return c.type === 'spell' && c.elixir <= 3 && keys.indexOf(c.key) < 0; }) },
      { label: '4 · Défendre au sol', done: gaps.ground,
        suggest: find(allCards(), function (c) { return (hasRole(c.key, 'defense') || hasRole(c.key, 'building')) && keys.indexOf(c.key) < 0; }) },
      { label: '5 · Deux cartes à 1-2 élixir', done: cheap >= 2,
        suggest: find(allCards(), function (c) { return c.elixir <= 2 && keys.indexOf(c.key) < 0; }) },
      { label: '6 · Ajuster la moyenne cible', done: !!keys.length && avg >= S.perfectMin && avg <= S.perfectMax, suggest: null }
    ];
  }

  /* ---------- Rendu du constructeur ---------- */
  function slotChip(s, i) {
    var info = s.key ? makeInfo(s.key) : null;
    var zone = s.key ? zoneFor(s.key) : 'cycle';
    var zoneName = find(ZONES, function (z) { return z.id === zone; }).label;
    var cls = 'gb-adv-slot' + (s.key ? '' : ' gb-adv-empty') +
      (S.activeSlot === i ? ' gb-adv-active' : '') +
      (S.pendingSwap === i ? ' gb-adv-swap' : '') +
      (s.locked ? ' gb-adv-locked' : '') + (s.pillar ? ' gb-adv-pillar' : '');
    return '<div class="' + cls + '" data-act="slot-click" data-i="' + i + '" role="button" tabindex="0" ' +
      'title="' + esc(info ? info.label + ' · ' + zoneName : 'Case libre — cliquez pour la cibler') + '">' +
      (info ? '<img src="' + esc(info.img) + '" alt="" onerror="this.style.display=\'none\'">' : '<span class="gb-adv-plus">+</span>') +
      '<span class="gb-adv-slot-cost">' + (info ? info.elixir : '—') + '</span>' +
      '<span class="gb-adv-slot-name">' + esc(info ? info.label : 'Libre') + '</span>' +
      '<span class="gb-adv-slot-zone">' + esc(zoneName) + '</span>' +
      (s.pillar ? '<span class="gb-adv-pillar-mark" title="Carte pilier">★</span>' : '') +
      '<span class="gb-adv-slot-tools">' +
        '<button type="button" data-act="slot-lock" data-i="' + i + '" aria-label="Verrouiller cette case" title="Verrouiller">' + (s.locked ? '🔒' : '🔓') + '</button>' +
        '<button type="button" data-act="slot-pillar" data-i="' + i + '" aria-label="Marquer comme pilier" title="Marquer pilier">★</button>' +
        '<button type="button" data-act="slot-remove" data-i="' + i + '" aria-label="Retirer cette carte" title="Retirer">✕</button>' +
      '</span>' +
      '</div>';
  }
  function zoneSection(z, slots) {
    var mine = [];
    slots.forEach(function (s, i) { if (zoneFor(s.key) === z.id) mine.push(slotChip(s, i)); });
    return '<div class="gb-adv-zone"><div class="gb-adv-zone-head"><b>' + esc(z.label) + '</b><span>' + mine.length + ' case(s)</span></div>' +
      '<div class="gb-adv-zone-grid">' + (mine.length ? mine.join('') : '<div class="gb-adv-zone-empty">Aucune carte ici</div>') + '</div></div>';
  }
  function statRow(label, value) { return '<span class="gb-adv-stat"><small>' + esc(label) + '</small><b>' + esc(value) + '</b></span>'; }
  function renderBuild() {
    var host = qs(root, '[data-slot="build-content"]');
    if (!host) return;
    var keys = slotKeys(), count = keys.length, avg = avgElixir(keys);
    var gaps = defenseGaps(keys), vers = versatility(keys), ct = counters(keys);
    var syn = synergyCount(keys), dup = duplicates(keys);
    var steps = guideSteps();
    var inRange = !!count && avg >= S.perfectMin && avg <= S.perfectMax;
    var warns = [];
    if (!inRange && count) warns.push('La moyenne (' + avg.toFixed(2) + ') sort de la plage cible ' + S.perfectMin.toFixed(1) + '–' + S.perfectMax.toFixed(1) + '.');
    if (!gaps.air) warns.push('Peu de réponses anti-air.');
    if (!gaps.small) warns.push('Aucun sort léger (1-3 élixir).');
    if (!keys.some(function (k) { return hasRole(k, 'win_condition'); })) warns.push('Pas encore de win condition.');

    var html = '';
    html += '<div class="gb-adv-categories">';
    html += '<section class="gb-adv-category" data-cat="composition"><h4>🧱 Composition &amp; Rôles</h4>';
    html += '<div class="gb-adv-cap"><b>' + count + ' / 8 cartes</b><span>' + (8 - count) + ' place(s) restante(s)</span></div>';
    html += '<div class="gb-adv-toolrow">' +
      '<button type="button" data-act="skeleton">🦴 Squelette (1 sort + 1 défense)</button>' +
      '<button type="button" data-act="reload">🔄 Relire le deck</button>' +
      '<button type="button" data-act="toggle-orientation">' + (S.landscape ? '▯ Aperçu portrait' : '▭ Aperçu paysage') + '</button>' +
      '<button type="button" data-act="preview-toggle">' + (S.preview ? '✏️ Quitter l’aperçu' : '👁️ Aperçu propre') + '</button>' +
      '</div>';
    if (warns.length) html += '<div class="gb-adv-warn"><b>Conseil doux</b> — ' + esc(warns.join(' ')) + '</div>';

    html += '<div class="section-title gb-adv-title">ZONES DU DECK</div>';
    ZONES.forEach(function (z) { html += zoneSection(z, S.slots); });
    html += '</section>';

    html += '<section class="gb-adv-category" data-cat="balance"><h4>⚖️ Compteurs &amp; Équilibre</h4>';
    html += '<div class="section-title gb-adv-title">ÉQUILIBRE</div>';
    html += '<div class="gb-adv-stats">' +
      statRow('Moyenne', avg ? avg.toFixed(2) : '—') +
      statRow('Cible', S.perfectMin.toFixed(1) + '–' + S.perfectMax.toFixed(1)) +
      statRow('Synergies', String(syn)) +
      statRow('Attaque', vers.attack + ' %') +
      statRow('Défense', vers.defense + ' %') +
      '</div>';
    html += '<div class="gb-adv-range"><label>Moyenne parfaite : de ' +
      '<input type="number" step="0.1" min="1" max="8" data-ctl="perfect-min" value="' + esc(S.perfectMin) + '"> à ' +
      '<input type="number" step="0.1" min="1" max="8" data-ctl="perfect-max" value="' + esc(S.perfectMax) + '"> élixir</label></div>';
    html += '<div class="gb-adv-pairs"><label>Cartes clés (paire) : ' +
      '<select data-ctl="key-a"><option value="">— aucune —</option>' + keyOptions(keys, S.keyCards[0]) + '</select>' +
      '<select data-ctl="key-b"><option value="">— aucune —</option>' + keyOptions(keys, S.keyCards[1]) + '</select></label>' +
      '<span>' + pairStatus() + '</span></div>';
    html += '<div class="gb-adv-gaps">' +
      '<span class="' + (gaps.air ? 'ok' : 'ko') + '">' + (gaps.air ? '✓' : '!') + ' Anti-air</span>' +
      '<span class="' + (gaps.ground ? 'ok' : 'ko') + '">' + (gaps.ground ? '✓' : '!') + ' Anti-sol</span>' +
      '<span class="' + (gaps.small ? 'ok' : 'ko') + '">' + (gaps.small ? '✓' : '!') + ' Sort léger</span>' +
      '</div>';
    html += '<div class="gb-adv-toggle"><label><input type="checkbox" data-ctl="anti-heavy"' + (S.antiHeavy ? ' checked' : '') + '> Mode anti-lourd (repérer les cartes 6+ élixir)</label></div>';
    if (S.antiHeavy) {
      var heavy = keys.filter(function (k) { return elixir(k) >= 6; });
      html += '<div class="gb-adv-heavy">' + (heavy.length ? 'Cartes lourdes : ' + esc(heavy.map(makeInfo).map(function (c) { return c.label + ' (' + c.elixir + ')'; }).join(', ')) : 'Aucune carte à 6+ élixir.') + '</div>';
    }

    html += '<div class="section-title gb-adv-title">GUIDE PAS À PAS</div><div class="gb-adv-guide">';
    steps.forEach(function (st, n) {
      html += '<div class="gb-adv-step' + (st.done ? ' done' : '') + '"><span>' + (st.done ? '✓' : String(n + 1)) + '</span>' +
        '<b>' + esc(st.label) + '</b>' +
        (st.suggest ? '<button type="button" data-act="guide-see" data-key="' + esc(st.suggest.key) + '">Voir</button>' : '') + '</div>';
    });
    html += '</div>';

    html += '<div class="section-title gb-adv-title">REMPLACEMENTS PAR RÔLE</div>';
    var cands = replaceCandidates();
    html += cands.length ? '<div class="gb-adv-cands">' + cands.map(function (c) {
      return '<button type="button" data-act="cand-place" data-key="' + esc(c.key) + '">' +
        '<img src="' + esc(makeInfo(c.key).img) + '" alt="" onerror="this.style.display=\'none\'">' +
        '<span>' + esc(c.label) + '</span><small>' + c.elixir + ' el</small></button>';
    }).join('') + '</div>' : '<p class="gb-adv-empty">Ciblez une case occupée pour voir des remplacements.</p>';

    html += '<div class="section-title gb-adv-title">COMPTEURS & DOUBLONS</div>';
    html += '<div class="gb-adv-counters">' +
      statRow('Troupes', String(ct.troupes)) + statRow('Sorts', String(ct.sorts)) +
      statRow('Bâtiments', String(ct.batiments)) + statRow('Évos', String(ct.evo)) +
      statRow('Héros', String(ct.heros)) + statRow('Champions', String(ct.champion)) + '</div>';
    html += '<div class="gb-adv-dup">' + (dup.length ? '⚠ Doublon(s) : ' + esc(dup.map(function (k) { return makeInfo(k).label; }).join(', ')) : '✓ Aucun doublon détecté.') + '</div>';

    html += '</section>';
    html += '<section class="gb-adv-category" data-cat="variantes"><h4>🔁 Variantes &amp; Échange</h4>';
    html += '<div class="section-title gb-adv-title">COMPARER DEUX VARIANTES</div>';
    html += '<div class="gb-adv-toolrow"><button type="button" data-act="variant-a">📌 Enregistrer A</button><button type="button" data-act="variant-b">📌 Enregistrer B</button></div>';
    html += '<div class="gb-adv-compare">' + variantCol(S.variants.a, 'Variante A') + variantCol(S.variants.b, 'Variante B') + '</div>';

    buildSwapList();
    html += '<div class="section-title gb-adv-title">ÉCHANGER AVEC UN DECK</div>';
    html += '<div class="gb-adv-swap"><select data-ctl="swap-source" aria-label="Choisir un deck de l’historique ou des favoris">' +
      (S.swapList.length ? S.swapList.map(function (d, i) {
        return '<option value="' + i + '"' + (S.swapIndex === i ? ' selected' : '') + '>' + esc(d.name) + '</option>';
      }).join('') : '<option value="">Aucun deck disponible</option>') + '</select>' +
      '<button type="button" data-act="swap-apply" ' + (S.swapList.length ? '' : 'disabled') + '>⇄ Échanger avec le deck actif</button></div>';

    if (S.clearConfirm) {
      html += '<div class="gb-adv-confirm"><b>Vider les 8 cases ?</b>' +
        '<button type="button" data-act="clear-confirm">Confirmer</button>' +
        '<button type="button" data-act="clear-cancel">Garder</button></div>';
    }
    if (S.undo) html += '<div class="gb-adv-undo"><button type="button" data-act="undo">↶ Annuler le vidage</button></div>';
    html += '</section></div>';

    host.innerHTML = html;
    toggleClass(qs(root, '[data-mode="build"]'), 'gb-adv-preview', !!S.preview);
    renderNote();
  }
  function keyOptions(keys, selected) {
    return keys.map(function (k) {
      return '<option value="' + esc(k) + '"' + (selected === k ? ' selected' : '') + '>' + esc(makeInfo(k).label) + '</option>';
    }).join('');
  }
  function pairStatus() {
    var a = S.keyCards[0], b = S.keyCards[1];
    if (!a || !b) return 'Choisissez deux cartes clés.';
    if (a === b) return 'Choisissez deux cartes différentes.';
    var syn = E().synergyPairs ? E().synergyPairs([a, b]).length : 0;
    var shared = makeInfo(a).roles.filter(function (r) { return makeInfo(b).roles.indexOf(r) >= 0; }).length;
    return syn ? '⭐ Paire synergique détectée (' + syn + ').' : (shared ? 'Rôles complémentaires (' + shared + ').' : 'Paire sans lien direct.');
  }
  function variantCol(v, title) {
    if (!v) return '<div class="gb-adv-var"><b>' + esc(title) + '</b><small>Non enregistrée</small></div>';
    var avg = avgElixir(v), ct = counters(v);
    return '<div class="gb-adv-var"><b>' + esc(title) + '</b>' +
      '<small>' + v.length + ' cartes · ' + avg.toFixed(2) + ' el · ' + synergyCount(v) + ' synergie(s)</small>' +
      '<div class="gb-adv-var-names">' + v.map(function (k) { return esc(makeInfo(k).label); }).join(' · ') + '</div>' +
      '<small>Évos ' + ct.evo + ' · Héros ' + ct.heros + ' · Sorts ' + ct.sorts + '</small>' +
      '<button type="button" data-act="variant-load" data-v="' + (title.indexOf('A') >= 0 ? 'a' : 'b') + '">Charger</button></div>';
  }

  /* ---------- Rendu de la sélection de cartes ---------- */
  function catalogItem(c) {
    var inDeck = deckBuild().indexOf(c.key) >= 0 || slotKeys().indexOf(c.key) >= 0;
    return '<button type="button" class="gb-adv-cat-card' + (inDeck ? ' gb-adv-in-deck' : '') + (S.previewKey === c.key ? ' gb-adv-previewed' : '') +
      '" data-act="cat-pick" data-key="' + esc(c.key) + '" title="' + esc(c.label) + '">' +
      '<img src="' + esc(c.img) + '" alt="" onerror="this.style.display=\'none\'">' +
      '<span class="gb-adv-cat-name">' + esc(c.label) + '</span>' +
      '<span class="gb-adv-cat-meta">' + c.elixir + ' el · niv ' + (c.level || '—') + '</span>' +
      (inDeck ? '<span class="gb-adv-cat-badge">Déjà dans le deck</span>' : '') +
      '</button>';
  }
  function previewHTML() {
    var c = find(allCards(), function (x) { return x.key === S.previewKey; });
    if (!c) return '<p class="gb-adv-empty">Touchez une carte pour afficher sa fiche et sa compatibilité.</p>';
    var comp = compatibility(c.key);
    return '<div class="gb-adv-preview-card"><img src="' + esc(c.img) + '" alt="" onerror="this.style.display=\'none\'">' +
      '<div class="gb-adv-preview-info"><b>' + esc(c.label) + '</b>' +
      '<span>' + c.elixir + ' élixir · niveau ' + (c.level || '—') + ' · ' + esc(makeInfo(c.key).type === 'spell' ? 'Sort' : (makeInfo(c.key).type === 'building' ? 'Bâtiment' : 'Troupe')) + '</span>' +
      '<span>Rôles : ' + esc(c.roles.join(', ') || '—') + '</span>' +
      '<span>Compatibilité : ' + comp + ' %</span>' +
      '<span class="gb-adv-compat"><i style="width:' + comp + '%"></i></span>' +
      '</div></div>';
  }
  function renderSelect() {
    var host = qs(root, '[data-slot="select-content"]');
    if (!host) return;
    var out = filteredCatalog();
    var html = '';
    html += '<div class="gb-adv-filters">' +
      '<div class="gb-adv-filter-line"><b>Élixir</b><div class="gb-adv-chips">' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
        var v = n === 9 ? 9 : n;
        return '<button type="button" class="' + (S.filters.elixir === v ? 'on' : '') + '" data-act="filter-elixir" data-v="' + v + '">' + n + (n === 9 ? '+' : '') + '</button>';
      }).join('') + '</div></div>' +
      '<div class="gb-adv-filter-line"><b>Rôle</b><div class="gb-adv-chips">' +
      [['all', 'Toutes'], ['troop', 'Troupes'], ['spell', 'Sorts'], ['building', 'Bâtiments'], ['evo', 'Évo'], ['hero', 'Héros'], ['champion', 'Champion']].map(function (r) {
        return '<button type="button" class="' + (S.filters.role === r[0] ? 'on' : '') + '" data-act="filter-role" data-v="' + r[0] + '">' + r[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="gb-adv-sortrow"><label for="gb-adv-sort">Trier</label>' +
      '<select id="gb-adv-sort" data-ctl="sel-sort">' +
      [['name', 'Nom (A-Z)'], ['elixir-asc', 'Élixir croissant'], ['elixir-desc', 'Élixir décroissant'], ['level-desc', 'Niveau possédé']].map(function (o) {
        return '<option value="' + o[0] + '"' + (S.filters.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select>' +
      '<label class="gb-adv-check"><input type="checkbox" data-ctl="sel-owned"' + (S.filters.ownedOnly ? ' checked' : '') + '> Mes cartes</label>' +
      '<button type="button" data-act="reset-filters">Effacer tous les filtres</button></div>' +
      '</div>';
    html += '<div class="gb-adv-preview">' + previewHTML() + '</div>';
    html += '<div class="gb-adv-cat-count">' + out.length + ' carte(s) affichée(s) · case ciblée : ' +
      (S.activeSlot >= 0 ? (S.activeSlot + 1) + (S.slots[S.activeSlot] && S.slots[S.activeSlot].key ? ' (occupée)' : ' (libre)') : 'aucune') + '</div>';
    html += '<div class="gb-adv-catalog">' + (out.length ? out.map(catalogItem).join('') : '<p class="gb-adv-empty">Aucune carte ne correspond à ces filtres.</p>') + '</div>';
    host.innerHTML = html;
    renderNote();
  }

  function renderNote() {
    var host = qs(root, '[data-slot="note"]');
    if (!host) return;
    var txt = S.note || '';
    if (!canMutate()) txt = 'Mode aperçu local : le pont de l’application n’est pas disponible. Les modifications restent dans ce panneau et ne sont pas appliquées au deck officiel.';
    host.textContent = txt;
    toggleClass(host, 'gb-adv-hidden', !txt);
  }
  function renderAll() {
    if (!root) return;
    if (S.mode === 'build') renderBuild();
    else if (S.mode === 'select') renderSelect();
    syncLaunch();
    setTimeout(runCollisionDetector, 0);
  }
  function syncLaunch() {
    var b = qs(root, '[data-act="open-build"]');
    var s = qs(root, '[data-act="open-select"]');
    if (b) b.setAttribute('aria-pressed', S.mode === 'build' ? 'true' : 'false');
    if (s) s.setAttribute('aria-pressed', S.mode === 'select' ? 'true' : 'false');
    var d = qs(root, '[data-act="toggle-collisions"]');
    if (d) d.setAttribute('aria-pressed', S.collisionDebug ? 'true' : 'false');
  }

  /* ---------- Modes ---------- */
  function openMode(mode) {
    if (mode === 'build') {
      if (!S.dirty) { syncSlotsFromApp(true); S.snapshot = cloneSlots(S.slots); }
      else if (!S.snapshot.length) { S.snapshot = cloneSlots(S.slots); }
      S.activeSlot = -1; S.pendingSwap = -1; S.preview = false; S.clearConfirm = false;
    } else {
      var free = -1;
      for (var i = 0; i < S.slots.length; i++) { if (!S.slots[i].key) { free = i; break; } }
      S.activeSlot = free >= 0 ? free : 0;
    }
    S.mode = mode;
    toggleClass(qs(root, '[data-mode="build"]'), 'gb-adv-hidden', mode !== 'build');
    toggleClass(qs(root, '[data-mode="select"]'), 'gb-adv-hidden', mode !== 'select');
    toggleClass(root, 'gb-adv-landscape', !!S.landscape);
    renderAll();
  }
  function closeMode() {
    S.mode = '';
    S.clearConfirm = false;
    var a = qs(root, '[data-mode="build"]'), b = qs(root, '[data-mode="select"]');
    toggleClass(a, 'gb-adv-hidden', true);
    toggleClass(b, 'gb-adv-hidden', true);
    syncLaunch();
  }
  function placeKey(key) {
    if (!key) return;
    var i = S.activeSlot >= 0 ? S.activeSlot : 0;
    if (!S.slots[i]) return;
    if (S.slots[i].locked) { toast('Cette case est verrouillée.'); return; }
    S.slots[i].key = key;
    commitLocal();
    var next = -1;
    for (var n = 0; n < 8; n++) { if (!S.slots[n].key) { next = n; break; } }
    S.activeSlot = next >= 0 ? next : i;
    S.pendingSwap = -1;
    S.previewKey = key;
    renderAll();
    toast('Carte placée en case ' + (i + 1) + ' — « Conserver » pour appliquer au deck.');
  }

  /* ---------- Détecteur de collisions (développeur, local) ---------- */
  function toggleCollisions() {
    S.collisionDebug = !S.collisionDebug;
    toggleClass(root, 'gb-adv-collisions', S.collisionDebug);
    syncLaunch();
    setTimeout(runCollisionDetector, 0);
    toast(S.collisionDebug ? 'Détecteur de collisions activé.' : 'Détecteur de collisions désactivé.');
  }
  function runCollisionDetector() {
    if (!root || !S.collisionDebug) return;
    var nodes = qsa('button, select, input, [data-act="slot-click"]', root).slice(0, 80);
    nodes.forEach(function (n) { n.classList.remove('gb-adv-collide'); });
    for (var i = 0; i < nodes.length; i++) {
      for (var j = i + 1; j < nodes.length; j++) {
        var a = nodes[i], b = nodes[j];
        if (a.contains && (a.contains(b) || b.contains(a))) continue;
        var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        if (!ra.width || !rb.width) continue;
        if (ra.left < rb.right && rb.left < ra.right && ra.top < rb.bottom && rb.top < ra.bottom) {
          a.classList.add('gb-adv-collide'); b.classList.add('gb-adv-collide');
          a.setAttribute('title', 'Chevauchement détecté'); b.setAttribute('title', 'Chevauchement détecté');
        }
      }
    }
  }

  /* ---------- Copie du deck complet ---------- */
  function copyDeck() {
    var keys = slotKeys();
    if (!keys.length) { toast('Le deck est vide.'); return; }
    var evos = keys.filter(function (k) { return /_evo$/.test(k); }).map(function (k) { return makeInfo(k).label; });
    var heroes = keys.filter(function (k) { return /_hero$/.test(k); }).map(function (k) { return makeInfo(k).label; });
    var text = 'Deck complet — ' + keys.length + ' cartes\n' +
      keys.map(function (k) { var c = makeInfo(k); return '• ' + c.label + ' (' + c.elixir + ' el)'; }).join('\n') +
      '\nMoyenne : ' + avgElixir(keys).toFixed(2) + ' élixir' +
      '\nÉvolutions : ' + (evos.length ? evos.join(', ') : 'aucune') +
      '\nHéros : ' + (heroes.length ? heroes.join(', ') : 'aucun');
    var done = function () { toast('Deck complet copié.'); };
    if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text).then(done, fallback); return; } catch (e) {}
    }
    fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      try { ta.select(); if (document.execCommand) document.execCommand('copy'); done(); }
      catch (e) { toast('Copie indisponible sur cet appareil.'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- Événements ---------- */
  function handleClick(e) {
    var t = closest(e.target, '[data-act]');
    if (!t || !root || !root.contains(t)) return;
    var act = t.getAttribute('data-act');
    var i = parseInt(t.getAttribute('data-i'), 10);
    var key = t.getAttribute('data-key') || '';
    if (act === 'open-build') { openMode('build'); return; }
    if (act === 'open-select') { openMode('select'); return; }
    if (act === 'close-build' || act === 'close-select') { closeMode(); return; }
    if (act === 'toggle-collisions') { toggleCollisions(); return; }
    if (act === 'slot-click') {
      if (isNaN(i) || !S.slots[i]) return;
      if (S.pendingSwap >= 0 && S.pendingSwap !== i && S.slots[S.pendingSwap].key && S.slots[i].key &&
          !S.slots[S.pendingSwap].locked && !S.slots[i].locked) {
        var tmp = S.slots[S.pendingSwap].key;
        S.slots[S.pendingSwap].key = S.slots[i].key;
        S.slots[i].key = tmp;
        S.pendingSwap = -1; S.activeSlot = i;
        commitLocal(); renderAll(); toast('Deux cases échangées.');
        return;
      }
      if (S.slots[i].key) {
        S.pendingSwap = i; S.activeSlot = i;
        renderAll();
        toast('Case ' + (i + 1) + ' ciblée — cliquez une autre case occupée pour échanger.');
      } else {
        S.activeSlot = i; S.pendingSwap = -1;
        renderAll();
        toast('Case ' + (i + 1) + ' ciblée pour la prochaine carte.');
      }
      return;
    }
    if (act === 'slot-lock') {
      if (isNaN(i) || !S.slots[i]) return;
      S.slots[i].locked = !S.slots[i].locked;
      renderAll(); return;
    }
    if (act === 'slot-pillar') {
      if (isNaN(i) || !S.slots[i]) return;
      S.slots[i].pillar = !S.slots[i].pillar;
      renderAll(); return;
    }
    if (act === 'slot-remove') {
      if (isNaN(i) || !S.slots[i]) return;
      if (S.slots[i].locked) { toast('Case verrouillée : déverrouillez-la d’abord.'); return; }
      S.slots[i].key = ''; S.slots[i].pillar = false;
      commitLocal(); S.pendingSwap = -1; S.activeSlot = i; renderAll(); return;
    }
    if (act === 'skeleton') {
      var spell = find(allCards(), function (c) { return c.type === 'spell' && c.elixir <= 3; });
      var def = find(allCards(), function (c) { return hasRole(c.key, 'defense') || hasRole(c.key, 'air_defense'); });
      var placed = 0;
      [spell, def].forEach(function (c) {
        if (!c) return;
        for (var n = 0; n < 8; n++) {
          if (!S.slots[n].key) { S.slots[n].key = c.key; placed++; break; }
        }
      });
      commitLocal(); renderAll();
      toast(placed ? 'Squelette amorcé : 1 sort et 1 défense. Complétez les autres cases à la main.' : 'Aucune case libre pour le squelette.');
      return;
    }
    if (act === 'reload') { syncSlotsFromApp(true); S.snapshot = cloneSlots(S.slots); renderAll(); toast('Deck relu depuis l’application.'); return; }
    if (act === 'toggle-orientation') {
      S.landscape = !S.landscape;
      toggleClass(root, 'gb-adv-landscape', S.landscape);
      renderAll();
      toast(S.landscape ? 'Aperçu paysage activé.' : 'Aperçu portrait activé.');
      return;
    }
    if (act === 'preview-toggle') {
      if (S.mode !== 'build') { openMode('build'); }
      S.preview = !S.preview; renderAll(); return;
    }
    if (act === 'copy-deck') { copyDeck(); return; }
    if (act === 'clear-ask') { S.clearConfirm = true; renderBuild(); return; }
    if (act === 'clear-cancel') { S.clearConfirm = false; renderBuild(); return; }
    if (act === 'clear-confirm') {
      S.undo = cloneSlots(S.slots);
      S.slots.forEach(function (s) { s.key = ''; s.pillar = false; });
      S.clearConfirm = false; S.activeSlot = 0; S.pendingSwap = -1;
      commitLocal(); renderBuild(); return;
    }
    if (act === 'undo') {
      if (!S.undo) return;
      S.slots = cloneSlots(S.undo); S.undo = null;
      commitLocal(); renderBuild(); toast('Vidage annulé.'); return;
    }
    if (act === 'keep') {
      applyComposition(slotKeys());
      S.dirty = false;
      closeMode(); toast('Changements conservés dans le deck.'); return;
    }
    if (act === 'cancel') {
      S.slots = cloneSlots(S.snapshot);
      S.dirty = false;
      if (!(window.App && typeof window.App.getDeckBuild === 'function')) S.localDeck = slotKeys();
      closeMode(); toast('Modifications annulées.'); return;
    }
    if (act === 'guide-see') {
      S.previewKey = key; renderAll();
      toast('Fiche : ' + (find(allCards(), function (c) { return c.key === key; }) || makeInfo(key)).label);
      return;
    }
    if (act === 'cand-place') { placeKey(key); return; }
    if (act === 'variant-a') { S.variants.a = slotKeys().slice(); renderBuild(); toast('Variante A enregistrée.'); return; }
    if (act === 'variant-b') { S.variants.b = slotKeys().slice(); renderBuild(); toast('Variante B enregistrée.'); return; }
    if (act === 'variant-load') {
      var v = t.getAttribute('data-v') === 'a' ? S.variants.a : S.variants.b;
      if (!v) return;
      S.slots.forEach(function (s, n) { s.key = v[n] || ''; });
      commitLocal(); renderBuild(); return;
    }
    if (act === 'swap-apply') {
      var d = S.swapList[S.swapIndex];
      if (!d || !d.keys.length) { toast('Aucun deck à échanger.'); return; }
      S.variants.b = slotKeys().slice();
      S.slots.forEach(function (s, n) { s.key = d.keys[n] || ''; });
      commitLocal(); renderAll(); toast('Deck échangé avec « ' + d.name + ' » — « Conserver » pour appliquer.'); return;
    }
    if (act === 'filter-elixir') { S.filters.elixir = parseInt(t.getAttribute('data-v'), 10) || 0; renderSelect(); return; }
    if (act === 'filter-role') { S.filters.role = t.getAttribute('data-v') || 'all'; renderSelect(); return; }
    if (act === 'reset-filters') {
      S.filters = { elixir: 0, role: 'all', sort: 'name', ownedOnly: false };
      renderSelect(); toast('Filtres effacés.'); return;
    }
    if (act === 'cat-pick') {
      S.previewKey = key;
      if (S.mode === 'select' && canMutate()) {
        var added = pickerAdd(key);
        var after = deckBuild();
        var hasGetter = !!(window.App && typeof window.App.getDeckBuild === 'function');
        var ok = added && (hasGetter ? after.indexOf(key) >= 0 : true);
        if (ok && S.activeSlot >= 0 && S.slots[S.activeSlot] && !S.slots[S.activeSlot].locked) {
          var targetSlot = S.activeSlot;
          S.slots[targetSlot].key = key;
          commitLocal();
          for (var n = 0; n < 8; n++) { if (!S.slots[n].key) { S.activeSlot = n; break; } }
          toast('Carte ajoutée en case ' + (targetSlot + 1) + ' via l’application.');
        } else {
          toast('Carte sélectionnée — ajout refusé par une limite officielle ou case verrouillée.');
        }
      } else {
        placeKey(key);
      }
      renderAll();
      return;
    }
  }
  function handleChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var ctl = t.getAttribute('data-ctl');
    if (!ctl) return;
    if (ctl === 'perfect-min') { S.perfectMin = parseFloat(t.value) || 0; renderBuild(); }
    else if (ctl === 'perfect-max') { S.perfectMax = parseFloat(t.value) || 0; renderBuild(); }
    else if (ctl === 'key-a') { S.keyCards[0] = t.value || ''; renderBuild(); }
    else if (ctl === 'key-b') { S.keyCards[1] = t.value || ''; renderBuild(); }
    else if (ctl === 'anti-heavy') { S.antiHeavy = !!t.checked; renderBuild(); }
    else if (ctl === 'swap-source') { S.swapIndex = parseInt(t.value, 10) || 0; }
    else if (ctl === 'sel-sort') { S.filters.sort = t.value || 'name'; renderSelect(); }
    else if (ctl === 'sel-owned') { S.filters.ownedOnly = !!t.checked; renderSelect(); }
  }

  /* ---------- cycle de vie ---------- */
  function isDecksActive() {
    var sec = document.querySelector('.screen[data-screen="decks"]');
    if (!sec || !sec.classList.contains('active')) return false;
    if (window.getComputedStyle && window.getComputedStyle(sec).display === 'none') return false;
    return true;
  }
  function buildDOM() {
    if (root && root.isConnected) return;
    var host = document.body;
    if (!host) return;
    root = document.createElement('div');
    root.className = 'gb-builder-adv gb-adv-hidden';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Outils avancés de construction de deck');
    root.innerHTML =
      '<div class="gb-adv-launch" role="group" aria-label="Ouvrir un outil avancé">' +
        '<button type="button" class="gb-adv-mode-btn" data-act="open-build" aria-pressed="false"><span class="gb-adv-ico" aria-hidden="true">🛠️</span><span class="gb-adv-lbl">Constructeur</span></button>' +
        '<button type="button" class="gb-adv-mode-btn" data-act="open-select" aria-pressed="false"><span class="gb-adv-ico" aria-hidden="true">🃏</span><span class="gb-adv-lbl">Sélection cartes</span></button>' +
        '<button type="button" class="gb-adv-mode-btn gb-adv-dev" data-act="toggle-collisions" aria-pressed="false" title="Détecteur de collisions (développeur)"><span class="gb-adv-ico" aria-hidden="true">⊞</span><span class="gb-adv-lbl">Collision</span></button>' +
      '</div>' +
      '<section class="gb-adv-panel gb-adv-hidden" data-mode="build" aria-label="Constructeur avancé">' +
        '<header class="gb-adv-head"><b>🛠️ Constructeur</b><button type="button" class="gb-adv-x" data-act="close-build" aria-label="Fermer le constructeur">✕</button></header>' +
        '<div class="gb-adv-body" data-slot="build-content"></div>' +
        '<footer class="gb-adv-actions">' +
          '<button type="button" data-act="preview-toggle">👁️ Aperçu propre</button>' +
          '<button type="button" data-act="copy-deck">📋 Copier le deck complet</button>' +
          '<button type="button" data-act="clear-ask">🧹 Vider</button>' +
          '<button type="button" class="gb-adv-primary" data-act="keep">✅ Conserver</button>' +
          '<button type="button" data-act="cancel">↩️ Annuler</button>' +
        '</footer>' +
      '</section>' +
      '<section class="gb-adv-panel gb-adv-hidden" data-mode="select" aria-label="Sélection de cartes avancée">' +
        '<header class="gb-adv-head"><b>🃏 Sélection cartes</b><button type="button" class="gb-adv-x" data-act="close-select" aria-label="Fermer la sélection">✕</button></header>' +
        '<div class="gb-adv-body" data-slot="select-content"></div>' +
        '<footer class="gb-adv-actions"><button type="button" data-act="reset-filters">Effacer tous les filtres</button>' +
          '<button type="button" class="gb-adv-primary" data-act="close-select">Fermer</button></footer>' +
      '</section>' +
      '<div class="gb-adv-note gb-adv-hidden" data-slot="note" role="status"></div>';
    host.appendChild(root);
    on(root, 'click', handleClick);
    on(root, 'change', handleChange);
    on(document, 'keydown', function (e) {
      if ((e.key === 'Escape' || e.keyCode === 27) && S.mode) { closeMode(); }
    });
  }
  var syncBusy = false, lastActive = null;
  function syncVisibility() {
    if (syncBusy) return;
    syncBusy = true;
    try {
      var active = isDecksActive();
      if (active && (!root || !root.isConnected)) buildDOM();
      if (root) {
        var changed = active !== lastActive;
        lastActive = active;
        toggleClass(root, 'gb-adv-hidden', !active);
        if (document.body) document.body.classList.toggle('gb-builder-adv-on', active);
        if (active && changed) renderAll();
        else if (!active && S.mode) closeMode();
      }
    } catch (e) {}
    syncBusy = false;
  }
  function init() {
    try { syncSlotsFromApp(true); S.snapshot = cloneSlots(S.slots); } catch (e) {}
    buildDOM();
    syncVisibility();
    if (window.MutationObserver) {
      var visTimer = null;
      new window.MutationObserver(function (records) {
        var screenChanged = false;
        for (var i = 0; i < records.length; i++) {
          var el = records[i].target;
          if (el && el.classList && el.classList.contains('screen')) { screenChanged = true; break; }
        }
        if (!screenChanged) return;
        if (visTimer) clearTimeout(visTimer);
        visTimer = setTimeout(syncVisibility, 0);
      }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }
    setInterval(syncVisibility, 900);
    on(document, 'gb-decks-refresh', function () { if (S.mode) renderAll(); });
  }
  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', init);
  else init();

  window.__gbAdvancedReady = true;
})();
