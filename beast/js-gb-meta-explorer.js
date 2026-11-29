/* The Golden Beast — Explorateur méta local (idées 431-450, 571-590, 641).
   Module autonome, ES5, aucun réseau : toutes les statistiques affichées sont
   étiquetées « Démo locale — valeurs fictives ». Les seules valeurs réelles
   proviennent du catalogue embarqué (coût, rareté, rôles) et du pont window.App.
   Aucune règle existante n'est modifiée : le module crée son propre lanceur et
   son propre panneau scopé sous .gb-meta-explorer. */
(function () {
  'use strict';

  if (window.__gbMetaExplorerReady) return;

  var DEMO = 'Démo locale — valeurs fictives';
  var doc = document;
  var GB = window.GB || null;
  var DAY = 86400000;

  /* ------------------------------------------------------------------ */
  /* 0. Utilitaires ES5                                                  */
  /* ------------------------------------------------------------------ */
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; }); }
  function qs(sel, ctx) { try { return (ctx || doc).querySelector(sel); } catch (e) { return null; } }
  function qsa(sel, ctx) { try { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); } catch (e) { return []; } }
  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function num(v, fallback) { var n = Number(v); return isFinite(n) ? n : fallback; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function on(node, evt, fn) { if (node && node.addEventListener) node.addEventListener(evt, fn, false); }
  function closest(el, sel) {
    while (el && el.nodeType === 1) {
      if (el.closest) return el.closest(sel);
      var m = el.matches || el.msMatchesSelector;
      if (m && m.call(el, sel)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function call(fn) { try { return typeof fn === 'function' ? fn() : null; } catch (e) { return null; } }
  function jsonGet(key, fallback) {
    try {
      var raw = (GB && GB.get) ? GB.get(key, fallback) : null;
      if (raw !== null && raw !== undefined) return raw;
      var s = localStorage.getItem(key);
      return s === null ? fallback : JSON.parse(s);
    } catch (e) { return fallback; }
  }
  function jsonSet(key, value) {
    try {
      if (GB && GB.set) GB.set(key, value);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }
  function notify(msg) {
    var text = String(msg || '');
    var App = window.App || {};
    if (typeof App.notify === 'function') { App.notify(text); return; }
    if (GB && typeof GB.toast === 'function') { GB.toast(text); return; }
    var el = qs('#toast');
    if (el) { el.textContent = text; el.classList.remove('hidden'); }
  }
  function goTo(screen) {
    var App = window.App || {};
    if (typeof App.go === 'function') App.go(screen);
    else if (typeof App.goTo === 'function') App.goTo(screen);
  }
  function hash(s) {
    var h = 2166136261, str = String(s || '');
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function base(k) {
    if (window.Engine && typeof Engine.baseKey === 'function') return Engine.baseKey(k || '');
    return String(k || '').replace(/_(evo|hero)$/, '');
  }
  function ekey(name) {
    if (window.Engine && typeof Engine.key === 'function') return Engine.key(name || '');
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }
  function rule(k) {
    var E = window.Engine || {};
    return (typeof E.rule === 'function' ? E.rule(base(k)) : null) || { e: 3, r: [], s: [], a: [], w: [] };
  }
  function elixir(k) {
    var E = window.Engine || {};
    var r = rule(k);
    return num((typeof E.elixir === 'function' ? E.elixir(base(k)) : r.e), num(r.e, 3));
  }
  function roles(k) { var r = rule(k); return isArr(r.r) ? r.r.slice() : []; }
  function hasRole(k, role) { return roles(k).indexOf(role) >= 0; }
  function isSpell(k) { return hasRole(k, 'spell'); }
  function isBuilding(k) { return hasRole(k, 'building'); }
  function isWC(k) { return hasRole(k, 'win_condition'); }

  /* ------------------------------------------------------------------ */
  /* 1. Données locales (catalogue, cartes, decks)                       */
  /* ------------------------------------------------------------------ */
  var catMap = null, cardCache = {}, allDecksCache = null;
  var catRarity = { common: 'Commune', rare: 'Rare', epic: 'Épique', legendary: 'Légendaire', champion: 'Champion' };
  var ROLES = {
    win_condition: { label: 'Win condition', ico: '🎯' }, air_defense: { label: 'Anti-air', ico: '🛩️' },
    defense: { label: 'Défense', ico: '🛡️' }, building: { label: 'Bâtiment', ico: '🏰' },
    spell: { label: 'Sort', ico: '✨' }, tank: { label: 'Tank', ico: '🐂' },
    support: { label: 'Soutien', ico: '🏹' }, chip: { label: 'Chip', ico: '💨' },
    cycle: { label: 'Cycle', ico: '🔁' }, splash: { label: 'Zone', ico: '💥' },
    bait: { label: 'Appât', ico: '🪤' }, reset: { label: 'Reset', ico: '⚡' },
    ranged: { label: 'Distance', ico: '🎯' }, swarm: { label: 'Groupe', ico: '🐜' },
    heavy: { label: 'Lourd', ico: '🪨' }
  };
  var ARCHES = [
    { id: 'cycle', label: 'Cycle', guide: 'hog_cycle' },
    { id: 'control', label: 'Contrôle', guide: 'control' },
    { id: 'beatdown', label: 'Beatdown', guide: 'beatdown' },
    { id: 'logbait', label: 'Log Bait', guide: 'logbait' },
    { id: 'bridge_spam', label: 'Bridge Spam', guide: 'bridge_spam' },
    { id: 'siege', label: 'Siege', guide: 'siege' },
    { id: 'graveyard', label: 'Graveyard', guide: 'miner_chip' },
    { id: 'spell_bait', label: 'Spell Bait', guide: 'logbait' }
  ];
  var WC_LIST = [
    { k: 'hog_rider', label: 'Chevaucheur' }, { k: 'battle_ram', label: 'Bélier' },
    { k: 'balloon', label: 'Ballon' }, { k: 'miner', label: 'Mineur' },
    { k: 'giant', label: 'Géant' }, { k: 'goblin_barrel', label: 'Fût à gobelins' },
    { k: 'mortar', label: 'Mortier' }, { k: 'graveyard', label: 'Cimetière' },
    { k: 'x_bow', label: 'Arc-X' }, { k: 'golem', label: 'Golem' }
  ];

  function catalog() { return (window.CR_DATA || {}).catalog || []; }
  function catalogMap() {
    if (catMap) return catMap;
    catMap = {};
    catalog().forEach(function (c) { catMap[ekey(c.name)] = c; });
    return catMap;
  }
  function frName(k) {
    var b = base(k);
    var n = (window.CR_FR || {})[k] || (window.CR_FR || {})[b] || (catalogMap()[b] || {}).name ||
      b.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    if (/_evo$/.test(k)) return n + ' Évolution';
    if (/_hero$/.test(k)) return n + ' Héros';
    return n;
  }
  function icon(k) { return 'assets/cards/' + esc(k) + '.png'; }

  function cardInfo(k) {
    k = String(k || '');
    if (cardCache[k]) return cardCache[k];
    var b = base(k), cat = catalogMap()[b] || {}, r = rule(b);
    var info = {
      key: k, base: b, label: frName(k),
      elixir: num(cat.elixirCost, elixir(b)),
      rarity: cat.rarity || 'inconnue',
      maxLevel: num(cat.maxLevel, 16),
      evo: /_evo$/.test(k), hero: /_hero$/.test(k),
      roles: roles(b), archs: isArr(r.a) ? r.a.slice() : [],
      syn: isArr(r.s) ? r.s.slice() : [], weak: isArr(r.w) ? r.w.slice() : [],
      img: icon(k)
    };
    info.demoUse = (0.4 + (hash(k + '|use') % 860) / 100).toFixed(1);
    info.demoPerf = (43 + (hash(k + '|perf') % 1500) / 100).toFixed(1);
    cardCache[k] = info;
    return info;
  }
  function allCards() {
    var out = [], seen = {}, i, ic;
    var icons = window.CR_ICONS || [];
    for (i = 0; i < icons.length; i++) {
      ic = icons[i];
      if (!ic || !ic.key || seen[ic.key]) continue;
      seen[ic.key] = true;
      out.push(cardInfo(ic.key));
    }
    if (!out.length) {
      catalog().forEach(function (c) {
        var k = ekey(c.name);
        if (!seen[k]) { seen[k] = true; out.push(cardInfo(k)); }
      });
    }
    return out;
  }
  function findCard(k) {
    var b = base(k), list = allCards(), i;
    for (i = 0; i < list.length; i++) if (list[i].base === b) return list[i];
    return cardInfo(b);
  }

  /* Statistiques fictives déterministes : jamais présentées comme officielles. */
  function demoUsage(sig) { return (0.4 + (hash(sig + '|deck-use') % 860) / 100).toFixed(1); }
  function demoWin(sig) { return (45 + (hash(sig + '|deck-win') % 1300) / 100).toFixed(1); }
  function demoIndex(k, salt) { return 1 + (hash(k + '|' + salt) % 5); }
  function speedLabel(avg) { return avg <= 3.3 ? 'Très rapide' : avg <= 3.7 ? 'Rapide' : avg <= 4.2 ? 'Moyen' : 'Lent'; }

  function hasKey(list, k) { return (list || []).indexOf(base(k)) >= 0; }
  function countKeys(list, keys) {
    var n = 0;
    (keys || []).forEach(function (k) { if (hasKey(list, k)) n++; });
    return n;
  }
  function detectArch(bases, spellCount) {
    if (hasKey(bases, 'graveyard')) return 'graveyard';
    if (hasKey(bases, 'goblin_barrel') && countKeys(bases, ['princess', 'goblin_gang', 'skeleton_army']) >= 1) return 'logbait';
    if (hasKey(bases, 'x_bow') || hasKey(bases, 'mortar')) return 'siege';
    if (countKeys(bases, ['battle_ram', 'bandit', 'dark_prince', 'ram_rider', 'royal_hogs']) >= 2) return 'bridge_spam';
    if (spellCount >= 3 && countKeys(bases, ['goblin_barrel', 'suspicious_bush', 'princess', 'skeleton_army']) >= 1) return 'spell_bait';
    var E = window.Engine || {};
    var found = (typeof E.archetypes === 'function' ? E.archetypes(bases, 1) : [])[0] || '';
    var map = {
      cycle: 'cycle', hog_cycle: 'cycle', control: 'control', pekka_control: 'control',
      beatdown: 'beatdown', golem_beatdown: 'beatdown', lava_air: 'beatdown',
      logbait: 'logbait', bait: 'spell_bait', siege: 'siege', bridge_spam: 'bridge_spam',
      miner_chip: 'control', air: 'beatdown', swarm: 'cycle'
    };
    return map[found] || 'control';
  }
  function archLabel(id) {
    for (var i = 0; i < ARCHES.length; i++) if (ARCHES[i].id === id) return ARCHES[i].label;
    return String(id || '—');
  }
  function guideFor(id) {
    var g = window.STRATEGY_GUIDE || {};
    var a = null, i;
    for (i = 0; i < ARCHES.length; i++) if (ARCHES[i].id === id) a = ARCHES[i];
    return g[id] || (a && g[a.guide]) || g.cycle || {};
  }

  function makeDeck(raw, index, source) {
    raw = raw || {};
    var rawCards = isArr(raw.cards) ? raw.cards : [], cards = [], i, rc, k;
    for (i = 0; i < rawCards.length; i++) {
      rc = rawCards[i];
      if (typeof rc === 'string') rc = { key: rc };
      if (!rc) continue;
      k = String(rc.key || rc.name || '');
      if (!k) continue;
      if (rc.variant) k += String(rc.variant);
      cards.push({ key: k, base: base(k), level: num(rc.level, 0), maxLevel: num(rc.maxLevel, 0), evo: /_evo$/.test(k), hero: /_hero$/.test(k) });
    }
    var bases = cards.map(function (c) { return c.base; });
    var sig = (GB && typeof GB.sig === 'function') ? GB.sig(cards) : bases.slice().sort().join('|');
    var spells = bases.filter(isSpell);
    var wcs = bases.filter(isWC);
    var air = bases.filter(function (b) { return hasRole(b, 'air_defense'); });
    var buildings = bases.filter(isBuilding);
    var sum = 0;
    for (i = 0; i < cards.length; i++) sum += elixir(cards[i].key);
    var avg = cards.length ? sum / cards.length : 0;
    var curve = [0, 0, 0, 0, 0, 0];
    cards.forEach(function (c) {
      var e = Math.round(elixir(c.key));
      curve[e >= 6 ? 5 : Math.max(0, e - 1)]++;
    });
    var arcId = raw.arch ? (function () {
      var m = { cycle: 'cycle', hog_cycle: 'cycle', control: 'control', pekka_control: 'control', beatdown: 'beatdown', golem_beatdown: 'beatdown', lava_air: 'beatdown', logbait: 'logbait', bridge_spam: 'bridge_spam', siege: 'siege', miner_chip: 'graveyard', bait: 'spell_bait' };
      return m[raw.arch] || detectArch(bases, spells.length);
    })() : detectArch(bases, spells.length);
    var rarities = {};
    bases.forEach(function (b) { var r = (catalogMap()[b] || {}).rarity; if (r) rarities[r] = (rarities[r] || 0) + 1; });
    var domRarity = '', best = 0;
    Object.keys(rarities).forEach(function (r) { if (rarities[r] > best) { best = rarities[r]; domRarity = r; } });
    var attack = bases.filter(function (b) { return isWC(b) || hasRole(b, 'tank') || hasRole(b, 'support') || hasRole(b, 'chip'); }).length;
    var defense = bases.filter(function (b) { return hasRole(b, 'defense') || isBuilding(b) || hasRole(b, 'air_defense'); }).length;
    var d = {
      index: index, source: source, name: String(raw.name || ('Deck ' + (index + 1))),
      cards: cards, keys: cards.map(function (c) { return c.key; }), bases: bases, sig: sig,
      arch: arcId, avg: avg, curve: curve, rotation: sum,
      evoCount: cards.filter(function (c) { return c.evo; }).length,
      heroCount: cards.filter(function (c) { return c.hero; }).length,
      spellCount: spells.length, buildingCount: buildings.length,
      wcKeys: wcs, airCount: air.length, dominantRarity: domRarity,
      balanced: wcs.length >= 1 && wcs.length <= 2 && spells.length >= 1 && air.length >= 1 && avg <= 4.2 && Math.abs(attack - defense) <= 2,
      demoUse: demoUsage(sig), demoWin: demoWin(sig)
    };
    return d;
  }
  function allDecks() {
    if (allDecksCache) return allDecksCache;
    var out = [], App = window.App || {}, i, j;
    var generated = call(function () { return App.getGeneratedDecks && App.getGeneratedDecks(); });
    if (isArr(generated)) for (i = 0; i < generated.length; i++) out.push(makeDeck(generated[i], out.length, 'généré'));
    var guide = window.STRATEGY_GUIDE || {};
    Object.keys(guide).forEach(function (gk) {
      var decks = isArr(guide[gk].decks) ? guide[gk].decks : [];
      for (j = 0; j < decks.length; j++) {
        out.push(makeDeck({ name: (guide[gk].label || gk) + ' · ' + (j + 1), cards: decks[j], arch: gk }, out.length, 'stratégie'));
      }
    });
    var build = call(function () { return App.getDeckBuild && App.getDeckBuild(); });
    if (isArr(build) && build.length) {
      out.unshift(makeDeck({ name: 'Mon deck en cours', cards: build }, 0, 'builder'));
      for (i = 1; i < out.length; i++) out[i].index = i;
    }
    /* Badge « frais / mis à jour » : uniquement l'horodatage local. */
    var seen = jsonGet('cr_meta_seen', {}) || {}, changed = false;
    out.forEach(function (d) {
      var rec = seen[d.sig];
      if (!rec) { seen[d.sig] = { first: Date.now(), last: Date.now() }; changed = true; d.fresh = 'nouveau'; }
      else {
        d.fresh = (Date.now() - num(rec.first, Date.now()) <= 2 * DAY) ? 'frais' : 'mis_a_jour';
        rec.last = Date.now(); changed = true;
      }
    });
    var keys = Object.keys(seen);
    if (keys.length > 240) {
      var oldSeen = seen;
      keys.sort(function (a, b) { return num(oldSeen[b].last, 0) - num(oldSeen[a].last, 0); });
      seen = {};
      keys.slice(0, 240).forEach(function (k) { seen[k] = oldSeen[k]; });
      changed = true;
    }
    if (changed) jsonSet('cr_meta_seen', seen);
    allDecksCache = out;
    return out;
  }
  function refreshDecks() { allDecksCache = null; if (S.open) { renderDecks(); renderDetail(); } measureLatency(); }

  /* ------------------------------------------------------------------ */
  /* 2. Stockage local propre au module                                  */
  /* ------------------------------------------------------------------ */
  function weekFavs() {
    var v = jsonGet('cr_meta_week_favs', {});
    return (v && typeof v === 'object' && !isArr(v)) ? v : {};
  }
  function toggleWeekFav(d) {
    var v = weekFavs();
    if (v[d.sig]) delete v[d.sig]; else v[d.sig] = { name: d.name, at: Date.now() };
    jsonSet('cr_meta_week_favs', v);
    notify(v[d.sig] ? 'Deck ajouté aux favoris de la semaine (local).' : 'Deck retiré des favoris de la semaine.');
  }
  function tested() { var v = jsonGet('cr_meta_tested', []); return isArr(v) ? v : []; }
  function toggleTested(d) {
    var v = tested(), pos = -1, i;
    for (i = 0; i < v.length; i++) if (v[i].sig === d.sig) { pos = i; break; }
    if (pos >= 0) { v.splice(pos, 1); notify('Deck retiré des decks testés.'); }
    else { v.unshift({ sig: d.sig, name: d.name, at: Date.now() }); notify('Deck marqué comme testé (local).'); }
    jsonSet('cr_meta_tested', v.slice(0, 40));
  }
  function notes() { var v = jsonGet('cr_meta_notes', {}); return (v && typeof v === 'object' && !isArr(v)) ? v : {}; }
  function priorityCards() { var v = jsonGet('cr_meta_priority', []); return isArr(v) ? v : []; }
  function togglePriority(k) {
    var v = priorityCards(), b = base(k), at = v.indexOf(b);
    if (at >= 0) { v.splice(at, 1); notify('Carte retirée des priorités.'); }
    else { v.push(b); notify('Carte marquée prioritaire (local).'); }
    jsonSet('cr_meta_priority', v.slice(0, 60));
  }
  function reactions() { var v = jsonGet('cr_meta_reactions', {}); return (v && typeof v === 'object' && !isArr(v)) ? v : {}; }
  function toggleReaction(sig, emoji) {
    var v = reactions(), list = v[sig] || [];
    var at = list.indexOf(emoji);
    if (at >= 0) list.splice(at, 1); else list.push(emoji);
    if (list.length) v[sig] = list; else delete v[sig];
    jsonSet('cr_meta_reactions', v);
  }
  function shareBox() { var v = jsonGet('cr_meta_share_box', []); return isArr(v) ? v : []; }
  function addToShare(d) {
    var v = shareBox(), App = window.App || {};
    var link = (typeof App.deckLink === 'function') ? call(function () { return App.deckLink(d.cards); }) || '' : '';
    v.unshift({ sig: d.sig, name: d.name, text: d.name + ' — ' + d.keys.map(frName).join(', ') + (link ? ' — ' + link : ''), link: link, at: Date.now() });
    jsonSet('cr_meta_share_box', v.slice(0, 30));
    notify('Ajouté au salon local (aucun envoi réseau).');
  }
  function cardChanges() { var v = jsonGet('cr_meta_changes', {}); return (v && typeof v === 'object' && !isArr(v)) ? v : {}; }
  function addCardChange(k) {
    var v = cardChanges(), b = base(k), arr = v[b] || [];
    arr.unshift({ at: Date.now(), text: 'Ajustement simulé (démo) sur ' + frName(b) + ' : valeur indicative uniquement.' });
    v[b] = arr.slice(0, 12);
    jsonSet('cr_meta_changes', v);
    notify('Ajustement fictif ajouté à l’historique local.');
  }
  function findDeck(index) {
    var list = allDecks(), i;
    for (i = 0; i < list.length; i++) if (list[i].index === Number(index)) return list[i];
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* 3. Mesure de latence locale (641)                                   */
  /* ------------------------------------------------------------------ */
  var latencyMs = 0;
  function measureLatency() {
    var t0 = now(), App = window.App || {};
    var d = call(function () { return App.getGeneratedDecks && App.getGeneratedDecks(); });
    var n = catalog().length;
    var t1 = now();
    latencyMs = Math.max(0, Math.round((t1 - t0) * 100) / 100);
    var node = qs('#gbm-latency');
    if (node) node.textContent = 'Latence locale : ' + latencyMs.toFixed(2) + ' ms · ' + (isArr(d) ? d.length : 0) + ' deck(s), ' + n + ' carte(s)';
    return latencyMs;
  }

  /* ------------------------------------------------------------------ */
  /* 4. Construction du DOM (aucun élément existant n'est touché)        */
  /* ------------------------------------------------------------------ */
  var root = null;
  var S = {
    open: false, tab: 'decks', detail: null,
    f: { wc: '', arch: '', noSpecial: false, optimized: false, rarity: '', building: '', spells: '', q: '', effect: '', elixir: '', spellSize: '', cardRarity: '', role: '' },
    cmpA: '', cmpB: ''
  };

  function buildDOM() {
    if (root && doc.body.contains(root)) return;
    root = doc.createElement('div');
    root.className = 'gb-meta-explorer';
    root.id = 'gb-meta-explorer';
    root.innerHTML =
      '<button type="button" class="gbm-launch" id="gbm-launch" data-gbm-act="open" aria-label="Ouvrir l’explorateur méta local">' +
        '<span aria-hidden="true">📊</span><span>Méta local</span></button>' +
      '<section class="gbm-panel hidden" id="gbm-panel" role="dialog" aria-modal="true" aria-label="Explorateur méta local">' +
        '<header class="gbm-head">' +
          '<div class="gbm-head-title"><b>📊 Explorateur méta</b><span class="gbm-badge demo">' + DEMO + '</span></div>' +
          '<button type="button" class="gbm-x" data-gbm-act="close" aria-label="Fermer l’explorateur">✕</button>' +
        '</header>' +
        '<nav class="gbm-tabs" aria-label="Sections">' +
          '<button type="button" data-gbm-act="tab" data-tab="decks">Decks</button>' +
          '<button type="button" data-gbm-act="tab" data-tab="cards">Cartes</button>' +
          '<button type="button" data-gbm-act="tab" data-tab="tools">Outils</button>' +
        '</nav>' +
        '<div class="gbm-body">' +
          '<div id="gbm-view-decks"></div>' +
          '<div id="gbm-view-cards" class="hidden"></div>' +
          '<div id="gbm-view-tools" class="hidden"></div>' +
        '</div>' +
        '<footer class="gbm-foot">' +
          '<span id="gbm-latency">Latence locale : —</span>' +
          '<button type="button" data-gbm-act="measure">⟳ Mesurer</button>' +
          '<button type="button" data-gbm-act="close">Fermer</button>' +
        '</footer>' +
      '</section>' +
      '<section class="gbm-detail hidden" id="gbm-detail" role="dialog" aria-modal="true" aria-label="Fiche détaillée">' +
        '<header class="gbm-head">' +
          '<div class="gbm-head-title"><b id="gbm-detail-title">Fiche</b><span class="gbm-badge demo">' + DEMO + '</span></div>' +
          '<button type="button" class="gbm-x" data-gbm-act="close-detail" aria-label="Fermer la fiche">✕</button>' +
        '</header>' +
        '<div class="gbm-body" id="gbm-detail-body"></div>' +
        '<footer class="gbm-foot"><button type="button" data-gbm-act="close-detail">Retour</button></footer>' +
      '</section>';
    doc.body.appendChild(root);
    on(root, 'click', handleClick);
    on(root, 'change', handleChange);
    on(root, 'input', handleInput);
    on(doc, 'keydown', function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) { if (escapeHandler()) e.preventDefault(); }
    });
    on(doc, 'gb-decks-refresh', refreshDecks);
  }

  /* ------------------------------------------------------------------ */
  /* 5. Ouverture / fermeture (entrée + sortie garanties)                */
  /* ------------------------------------------------------------------ */
  function openPanel(tab) {
    buildDOM();
    if (tab) S.tab = tab;
    S.open = true;
    qs('#gbm-panel').classList.remove('hidden');
    qs('#gbm-launch').classList.add('hidden');
    syncTabs();
    renderAll();
    measureLatency();
  }
  function closePanel() {
    closeDetail();
    S.open = false;
    var p = qs('#gbm-panel'); if (p) p.classList.add('hidden');
    var b = qs('#gbm-launch'); if (b) b.classList.remove('hidden');
  }
  function closeDetail() {
    S.detail = null;
    var d = qs('#gbm-detail'); if (d) d.classList.add('hidden');
  }
  function escapeHandler() {
    if (!root) return false;
    var det = qs('#gbm-detail');
    if (det && !det.classList.contains('hidden')) { closeDetail(); return true; }
    if (S.open) { closePanel(); return true; }
    return false;
  }
  function syncTabs() {
    qsa('[data-gbm-act="tab"]', root).forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === S.tab);
      b.setAttribute('aria-pressed', b.getAttribute('data-tab') === S.tab ? 'true' : 'false');
    });
    ['decks', 'cards', 'tools'].forEach(function (t) {
      var v = qs('#gbm-view-' + t);
      if (v) v.classList.toggle('hidden', t !== S.tab);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 6. Rendu — decks                                                    */
  /* ------------------------------------------------------------------ */
  function filteredDecks() {
    var list = allDecks().slice(), f = S.f;
    if (f.wc) list = list.filter(function (d) { return hasKey(d.bases, f.wc); });
    if (f.arch) list = list.filter(function (d) { return d.arch === f.arch; });
    if (f.noSpecial) list = list.filter(function (d) { return d.evoCount === 0 && d.heroCount === 0; });
    if (f.optimized) list = list.filter(function (d) { return d.evoCount >= 1 && d.heroCount >= 1; });
    if (f.rarity) list = list.filter(function (d) { return d.dominantRarity === f.rarity; });
    if (f.building === 'with') list = list.filter(function (d) { return d.buildingCount > 0; });
    if (f.building === 'without') list = list.filter(function (d) { return d.buildingCount === 0; });
    if (f.spells === '0') list = list.filter(function (d) { return d.spellCount === 0; });
    if (f.spells === '1') list = list.filter(function (d) { return d.spellCount === 1; });
    if (f.spells === '2') list = list.filter(function (d) { return d.spellCount === 2; });
    if (f.spells === '3+') list = list.filter(function (d) { return d.spellCount >= 3; });
    list.sort(function (a, b) { return num(b.demoUse, 0) - num(a.demoUse, 0) || a.name.localeCompare(b.name, 'fr'); });
    return list;
  }
  function freshBadge(d) {
    if (d.fresh === 'nouveau') return '<span class="gbm-badge ok">🆕 Nouveau (local)</span>';
    if (d.fresh === 'frais') return '<span class="gbm-badge ok">🟢 Frais (local)</span>';
    return '<span class="gbm-badge">✓ Mis à jour (local)</span>';
  }
  function deckRow(d, rank) {
    var wcNames = d.wcKeys.map(frName).join(', ') || '—';
    return '<article class="gbm-card">' +
      '<div class="gbm-line"><span class="gbm-rank">' + rank + '</span><b>' + esc(d.name) + '</b>' +
        freshBadge(d) + (d.balanced ? '<span class="gbm-badge ok">⚖️ Équilibré</span>' : '') + '</div>' +
      '<div class="gbm-line"><span class="gbm-badge">' + esc(archLabel(d.arch)) + '</span>' +
        '<span class="gbm-badge">' + d.avg.toFixed(1) + ' el · ' + esc(speedLabel(d.avg)) + '</span>' +
        '<span class="gbm-badge demo">Usage ' + d.demoUse + ' %</span>' +
        '<span class="gbm-badge demo">Victoire estimée ' + d.demoWin + ' %</span></div>' +
      '<div class="gbm-line small"><span>WC : ' + esc(wcNames) + '</span><span>· ' + d.evoCount + ' évo</span><span>· ' + d.heroCount + ' héros</span><span>· ' + d.spellCount + ' sorts</span><span>· ' + d.buildingCount + ' bâtiment(s)</span></div>' +
      '<div class="gbm-line"><button type="button" data-gbm-act="detail-deck" data-index="' + d.index + '">📋 Détails</button>' +
        '<button type="button" data-gbm-act="surprise-one" data-index="' + d.index + '">🎲 Voir celui-ci</button></div>' +
      '</article>';
  }
  function renderDecks() {
    var box = qs('#gbm-view-decks');
    if (!box) return;
    var list = filteredDecks();
    var wcOpts = '<option value="">Toutes les win conditions</option>' + WC_LIST.map(function (w) {
      return '<option value="' + w.k + '"' + (S.f.wc === w.k ? ' selected' : '') + '>' + esc(w.label) + '</option>';
    }).join('');
    var archOpts = '<option value="">Tous les archétypes</option>' + ARCHES.map(function (a) {
      return '<option value="' + a.id + '"' + (S.f.arch === a.id ? ' selected' : '') + '>' + esc(a.label) + '</option>';
    }).join('');
    var rOpts = '<option value="">Toute rareté dominante</option>' + Object.keys(catRarity).map(function (r) {
      return '<option value="' + r + '"' + (S.f.rarity === r ? ' selected' : '') + '>' + esc(catRarity[r]) + '</option>';
    }).join('');
    box.innerHTML =
      '<div class="gbm-block"><div class="gbm-block-title">📈 Classement des decks populaires <span class="gbm-badge demo">' + DEMO + '</span></div>' +
        '<div class="gbm-filters">' +
          '<label>Carte centrale / WC<select id="gbm-wc-filter">' + wcOpts + '</select></label>' +
          '<label>Archétype<select id="gbm-arch-filter">' + archOpts + '</select></label>' +
          '<label>Rareté dominante<select id="gbm-rarity-filter">' + rOpts + '</select></label>' +
          '<label>Bâtiment<select id="gbm-building-filter">' +
            '<option value="">Tous</option><option value="with"' + (S.f.building === 'with' ? ' selected' : '') + '>Avec bâtiment</option>' +
            '<option value="without"' + (S.f.building === 'without' ? ' selected' : '') + '>Sans bâtiment</option></select></label>' +
          '<label>Nombre de sorts<select id="gbm-spell-filter">' +
            ['', '0', '1', '2', '3+'].map(function (v) { return '<option value="' + v + '"' + (S.f.spells === v ? ' selected' : '') + '>' + (v === '' ? 'Tous' : v === '3+' ? '3 ou plus' : v) + '</option>'; }).join('') +
            '</select></label>' +
          '<label class="gbm-check"><input type="checkbox" id="gbm-no-special"' + (S.f.noSpecial ? ' checked' : '') + '> Sans évolution ni héros</label>' +
          '<label class="gbm-check"><input type="checkbox" id="gbm-optimized"' + (S.f.optimized ? ' checked' : '') + '> Évolution + héros optimisés</label>' +
          '<button type="button" data-gbm-act="surprise">🎲 Deck surprise</button>' +
          '<button type="button" data-gbm-act="reset-deck-filters">Réinitialiser</button>' +
        '</div>' +
        '<p class="gbm-note">' + list.length + ' deck(s) affiché(s). Usage et victoire estimée : ' + DEMO + '.</p>' +
        '<div id="gbm-deck-list">' + (list.length ? list.map(function (d, i) { return deckRow(d, i + 1); }).join('') : '<div class="gbm-empty">Aucun deck ne correspond à ces filtres.</div>') + '</div>' +
      '</div>' +
      '<div class="gbm-block" id="gbm-matchups"></div>' +
      '<div class="gbm-block" id="gbm-role-compare"></div>' +
      '<div class="gbm-block" id="gbm-week-favs"></div>' +
      '<div class="gbm-block" id="gbm-tested"></div>' +
      '<div class="gbm-block" id="gbm-shared-rank"></div>';
    renderMatchups();
    renderRoleCompare();
    renderWeekFavs();
    renderTested();
    renderSharedRank();
  }

  /* 434 — matrice advantages / désavantages (valeurs fictives). */
  function archRep(id) {
    var g = guideFor(id);
    if (isArr(g.decks) && g.decks.length) return g.decks[0].map(base);
    if (isArr(g.example)) return g.example.map(base);
    return [];
  }
  function matchupDelta(a, b) {
    var ra = archRep(a), rb = archRep(b), wins = 0, losses = 0;
    ra.forEach(function (k) {
      (rule(k).w || []).forEach(function (w) { if (rb.indexOf(base(w)) >= 0) wins++; });
    });
    rb.forEach(function (k) {
      (rule(k).w || []).forEach(function (w) { if (ra.indexOf(base(w)) >= 0) losses++; });
    });
    return clamp((wins - losses) * 3 + (hash(a + '>' + b) % 15 - 7), -12, 12);
  }
  function renderMatchups() {
    var box = qs('#gbm-matchups');
    if (!box) return;
    var rows = ARCHES.map(function (a) {
      var cells = ARCHES.filter(function (b) { return b.id !== a.id; }).map(function (b) {
        var delta = matchupDelta(a.id, b.id);
        var cls = delta >= 4 ? 'good' : delta <= -4 ? 'bad' : '';
        return '<span class="gbm-matrix-cell ' + cls + '" title="' + esc(archLabel(a.id) + ' contre ' + archLabel(b.id)) + '">' +
          esc(archLabel(b.id)) + ' <b>' + (delta > 0 ? '+' : '') + delta + '</b></span>';
      }).join('');
      return '<div class="gbm-matrix-row"><b>' + esc(a.label) + '</b>' + cells + '</div>';
    }).join('');
    box.innerHTML = '<div class="gbm-block-title">⚔️ Matrice des matchups <span class="gbm-badge demo">' + DEMO + '</span></div>' +
      '<p class="gbm-note">Écart de victoire indicatif en points entre archétypes. Aucune donnée de partie réelle n’est disponible hors ligne.</p>' +
      '<div class="gbm-matrix">' + rows + '</div>' +
      '<div class="gbm-line small"><span class="gbm-matrix-cell good">+4 et plus : avantage</span><span class="gbm-matrix-cell bad">−4 et moins : désavantage</span><span class="gbm-matrix-cell">entre : équilibre</span></div>';
  }

  /* 576 — comparateur compact des rôles clés. */
  function roleCounts(d) {
    var b = d.bases;
    return {
      wc: b.filter(isWC).length,
      air: b.filter(function (k) { return hasRole(k, 'air_defense'); }).length,
      def: b.filter(function (k) { return hasRole(k, 'defense') || isBuilding(k); }).length,
      spell: b.filter(isSpell).length,
      building: b.filter(isBuilding).length,
      cycle: b.filter(function (k) { return hasRole(k, 'cycle'); }).length
    };
  }
  function roleBars(d, label) {
    var c = roleCounts(d);
    var names = [['wc', '🎯 WC'], ['air', '🛩️ Anti-air'], ['def', '🛡️ Défense'], ['spell', '✨ Sorts'], ['building', '🏰 Bâtiment'], ['cycle', '🔁 Cycle']];
    return '<div class="gbm-role-col"><b>' + esc(label) + '</b>' + names.map(function (n) {
      return '<div class="gbm-role-row"><span>' + n[1] + '</span><span class="gbm-bar"><i style="width:' + Math.min(100, c[n[0]] * 33) + '%"></i></span><b>' + c[n[0]] + '</b></div>';
    }).join('') + '</div>';
  }
  function renderRoleCompare() {
    var box = qs('#gbm-role-compare');
    if (!box) return;
    var list = allDecks(), opts = '<option value="">— Choisir —</option>' + list.map(function (d) {
      return '<option value="' + d.index + '">' + esc(d.name) + '</option>';
    }).join('');
    var a = findDeck(S.cmpA), b = findDeck(S.cmpB);
    box.innerHTML = '<div class="gbm-block-title">🧩 Comparateur rôles clés (version compacte locale)</div>' +
      '<div class="gbm-filters"><label>Deck A<select id="gbm-role-a">' + opts + '</select></label><label>Deck B<select id="gbm-role-b">' + opts + '</select></label></div>' +
      (a || b ? '<div class="gbm-role-grid">' + (a ? roleBars(a, 'Deck A — ' + a.name) : '') + (b ? roleBars(b, 'Deck B — ' + b.name) : '') + '</div>' : '<p class="gbm-note">Choisissez deux decks pour comparer leurs rôles clés.</p>');
    var sa = qs('#gbm-role-a'), sb = qs('#gbm-role-b');
    if (sa) sa.value = S.cmpA || '';
    if (sb) sb.value = S.cmpB || '';
  }

  /* 575 / 584 / 588 — listes locales. */
  function renderWeekFavs() {
    var box = qs('#gbm-week-favs');
    if (!box) return;
    var v = weekFavs(), cutoff = Date.now() - 7 * DAY, keys = [], k;
    for (k in v) if (Object.prototype.hasOwnProperty.call(v, k) && num(v[k].at, 0) >= cutoff) keys.push(k);
    keys.sort(function (a, b) { return num(v[b].at, 0) - num(v[a].at, 0); });
    box.innerHTML = '<div class="gbm-block-title">⭐ Favoris de la semaine</div>' +
      (keys.length ? keys.slice(0, 12).map(function (s) {
        return '<div class="gbm-line small"><b>' + esc(v[s].name) + '</b><span>' + esc(new Date(num(v[s].at)).toLocaleDateString('fr-FR')) + '</span>' +
          '<button type="button" data-gbm-act="detail-sig" data-sig="' + esc(s) + '">Voir</button></div>';
      }).join('') : '<p class="gbm-note">Aucun favori local cette semaine. Ouvrez un deck puis cliquez sur « ⭐ Favori semaine ».</p>');
  }
  function renderTested() {
    var box = qs('#gbm-tested');
    if (!box) return;
    var v = tested();
    box.innerHTML = '<div class="gbm-block-title">🧪 Historique des decks testés</div>' +
      (v.length ? v.slice(0, 12).map(function (h) {
        return '<div class="gbm-line small"><b>' + esc(h.name) + '</b><span>' + esc(new Date(num(h.at)).toLocaleString('fr-FR')) + '</span>' +
          '<button type="button" data-gbm-act="detail-sig" data-sig="' + esc(h.sig) + '">Voir</button></div>';
      }).join('') : '<p class="gbm-note">Aucun deck marqué comme testé sur cet appareil.</p>');
  }
  function renderSharedRank() {
    var box = qs('#gbm-shared-rank');
    if (!box) return;
    var v = shareBox(), react = reactions();
    v = v.map(function (s) { return { s: s, n: (react[s.sig] || []).length }; });
    v.sort(function (a, b) { return b.n - a.n || num(b.s.at, 0) - num(a.s.at, 0); });
    box.innerHTML = '<div class="gbm-block-title">🏆 Classement interne des decks partagés <span class="gbm-badge demo">local</span></div>' +
      (v.length ? v.slice(0, 10).map(function (row, i) {
        return '<div class="gbm-line small"><span class="gbm-rank">' + (i + 1) + '</span><b>' + esc(row.s.name) + '</b><span>' + row.n + ' réaction(s)</span>' +
          '<button type="button" data-gbm-act="detail-sig" data-sig="' + esc(row.s.sig) + '">Voir</button></div>';
      }).join('') : '<p class="gbm-note">Aucun deck partagé dans le salon local pour le moment.</p>');
  }

  /* ------------------------------------------------------------------ */
  /* 7. Rendu — cartes                                                   */
  /* ------------------------------------------------------------------ */
  function effectTags(info) {
    var tags = [], i;
    info.roles.forEach(function (r) { if (ROLES[r]) tags.push(ROLES[r].label); });
    if (info.elixir <= 2) tags.push('cycle', 'bon marché');
    if (isSpell(info.key)) tags.push('sort');
    if (isBuilding(info.key)) tags.push('bâtiment');
    if (hasRole(info.key, 'splash')) tags.push('zone');
    if (hasRole(info.key, 'bait')) tags.push('appât');
    if (/inferno/.test(info.base)) tags.push('inferno', 'anti-tank');
    if (/ice|freeze|snowball/.test(info.base)) tags.push('gel', 'ralentissement');
    if (/heal/.test(info.base)) tags.push('soin');
    if (/golem|giant|pekka|hound|electro_giant/.test(info.base)) tags.push('tank');
    if (/balloon|minion|bat|dragon|phoenix|flying/.test(info.base)) tags.push('air', 'volant');
    if (/barrel|princess|gang|suspicious/.test(info.base)) tags.push('appât', 'log bait');
    if (/graveyard|miner|drill/.test(info.base)) tags.push('chip', 'harcèlement');
    for (i = 0; i < info.syn.length; i++) tags.push('synergie');
    return tags.filter(function (t, idx, arr) { return arr.indexOf(t) === idx; });
  }
  function filteredCards() {
    var list = allCards(), f = S.f, q = String(f.q || '').trim().toLocaleLowerCase('fr');
    var effect = String(f.effect || '').trim().toLocaleLowerCase('fr');
    list = list.filter(function (c) {
      if (f.elixir === '1-2' && c.elixir > 2) return false;
      if (f.elixir === '1-3' && c.elixir > 3) return false;
      if (f.elixir === '4+' && c.elixir < 4) return false;
      if (f.spellSize === 'small' && !(isSpell(c.key) && c.elixir <= 3)) return false;
      if (f.spellSize === 'big' && !(isSpell(c.key) && c.elixir >= 4)) return false;
      if (f.cardRarity && c.rarity !== f.cardRarity) return false;
      if (f.role && c.roles.indexOf(f.role) < 0) return false;
      if (q) {
        var hay = (c.label + ' ' + c.base + ' ' + frName(c.base)).toLocaleLowerCase('fr');
        var words = q.split(/\s+/), ok = true;
        words.forEach(function (w) { if (hay.indexOf(w) < 0) ok = false; });
        if (!ok) return false;
      }
      if (effect) {
        var tags = effectTags(c).join(' ').toLocaleLowerCase('fr');
        if (tags.indexOf(effect) < 0 && (c.syn.join(' ') + ' ' + c.weak.join(' ')).toLocaleLowerCase('fr').indexOf(effect) < 0) return false;
      }
      return true;
    });
    list.sort(function (a, b) { return num(b.demoUse, 0) - num(a.demoUse, 0) || a.label.localeCompare(b.label, 'fr'); });
    return list;
  }
  function cardRow(c) {
    var icons = c.roles.slice(0, 4).map(function (r) {
      var o = ROLES[r] || { ico: '•', label: r };
      return '<span class="gbm-ico" title="' + esc(o.label) + '">' + esc(o.ico) + '</span>';
    }).join('');
    return '<article class="gbm-card">' +
      '<div class="gbm-line"><img class="gbm-thumb" src="' + c.img + '" alt="" onerror="this.style.display=\'none\'">' +
        '<b>' + esc(c.label) + '</b><span class="gbm-badge">' + c.elixir + ' el</span>' +
        '<span class="gbm-badge">' + esc(catRarity[c.rarity] || c.rarity) + '</span>' + icons + '</div>' +
      '<div class="gbm-line small"><span class="gbm-badge demo">Jeu ' + c.demoUse + ' %</span>' +
        '<span class="gbm-badge demo">Perf. ' + c.demoPerf + ' %</span>' +
        '<span class="gbm-badge demo">Polyvalence ' + polyvalence(c) + '/5</span>' +
        (priorityCards().indexOf(c.base) >= 0 ? '<span class="gbm-badge warn">⭐ Prioritaire</span>' : '') + '</div>' +
      '<div class="gbm-line"><button type="button" data-gbm-act="detail-card" data-key="' + esc(c.key) + '">📋 Fiche</button>' +
        '<button type="button" data-gbm-act="compare-set" data-key="' + esc(c.key) + '" data-slot="a">⚖️ Comparer A</button></div>' +
      '</article>';
  }
  function renderCards() {
    var box = qs('#gbm-view-cards');
    if (!box) return;
    var list = filteredCards();
    var all = allCards();
    function options(sel, extra) {
      return '<option value="">' + esc(extra) + '</option>' + sel.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (o.sel ? ' selected' : '') + '>' + esc(o.l) + '</option>';
      }).join('');
    }
    var rarityOpts = options(Object.keys(catRarity).map(function (r) { return { v: r, l: catRarity[r], sel: S.f.cardRarity === r }; }), 'Toute rareté');
    var roleOpts = options(Object.keys(ROLES).map(function (r) { return { v: r, l: ROLES[r].ico + ' ' + ROLES[r].label, sel: S.f.role === r }; }), 'Tous les rôles');
    var cmpOpts = '<option value="">— Choisir —</option>' + all.map(function (c) {
      return '<option value="' + esc(c.key) + '">' + esc(c.label) + '</option>';
    }).join('');
    box.innerHTML =
      '<div class="gbm-block"><div class="gbm-block-title">🃏 Classement des cartes <span class="gbm-badge demo">' + DEMO + '</span></div>' +
        '<div class="gbm-filters">' +
          '<label class="gbm-wide">Recherche (nom)<input id="gbm-card-search" type="search" value="' + esc(S.f.q) + '" placeholder="Nom ou fragment"></label>' +
          '<label class="gbm-wide">Mot-clé d’effet<input id="gbm-effect-search" type="search" value="' + esc(S.f.effect) + '" placeholder="ex. : zone, air, appât, cycle, gel"></label>' +
          '<label>Élixir<select id="gbm-elixir-filter">' + options([
            { v: '1-2', l: '1 à 2 élixir', sel: S.f.elixir === '1-2' }, { v: '1-3', l: '1 à 3 élixir', sel: S.f.elixir === '1-3' },
            { v: '4+', l: '4 élixir et plus', sel: S.f.elixir === '4+' }
          ], 'Tous les coûts') + '</select></label>' +
          '<label>Sorts<select id="gbm-spell-size">' + options([
            { v: 'small', l: 'Petits sorts (1-3 el)', sel: S.f.spellSize === 'small' },
            { v: 'big', l: 'Grands sorts (4+ el)', sel: S.f.spellSize === 'big' }
          ], 'Toutes les cartes') + '</select></label>' +
          '<label>Rareté<select id="gbm-card-rarity">' + rarityOpts + '</select></label>' +
          '<label>Rôle<select id="gbm-role-filter">' + roleOpts + '</select></label>' +
          '<button type="button" data-gbm-act="reset-card-filters">Réinitialiser</button>' +
        '</div>' +
        '<p class="gbm-note" id="gbm-card-count">' + list.length + ' carte(s). Taux de jeu, performance et polyvalence : ' + DEMO + '.</p>' +
        '<div id="gbm-card-list">' + (list.length ? list.map(cardRow).join('') : '<div class="gbm-empty">Aucune carte ne correspond à ces critères.</div>') + '</div>' +
      '</div>' +
      '<div class="gbm-block"><div class="gbm-block-title">📊 Comparateur PV / dégâts / vitesse / portée / cible / coût</div>' +
        '<div class="gbm-filters"><label>Carte A<select id="gbm-cmp-a">' + cmpOpts + '</select></label>' +
          '<label>Carte B<select id="gbm-cmp-b">' + cmpOpts + '</select></label></div>' +
        '<div id="gbm-cmp-view"></div></div>';
    var a = qs('#gbm-cmp-a'), b = qs('#gbm-cmp-b');
    if (a) a.value = S.cmpA || '';
    if (b) b.value = S.cmpB || '';
    renderComparator();
  }
  function targetLabel(info) {
    if (isSpell(info.key)) return 'troupes / tour (heuristique locale)';
    if (isBuilding(info.key)) return 'troupes au sol (heuristique locale)';
    if (hasRole(info.key, 'air_defense')) return 'air et sol (heuristique locale)';
    if (hasRole(info.key, 'air') || /balloon|minion|bat|dragon|phoenix/.test(info.base)) return 'tour / sol (heuristique locale)';
    return 'sol (heuristique locale)';
  }
  function polyvalence(info) {
    var score = 1 + Math.min(2, info.roles.length / 3) + Math.min(1, info.archs.length / 3) +
      Math.min(1, info.syn.length / 4) + (info.elixir <= 3 ? 0.5 : 0);
    return clamp(Math.round(score), 1, 5);
  }
  function compareColumn(info, title) {
    var metrics = [
      { k: 'pv', l: 'PV (indice démo)', v: demoIndex(info.key, 'pv') },
      { k: 'dmg', l: 'Dégâts (indice démo)', v: demoIndex(info.key, 'dmg') },
      { k: 'speed', l: 'Vitesse (indice démo)', v: demoIndex(info.key, 'speed') },
      { k: 'range', l: 'Portée (indice démo)', v: demoIndex(info.key, 'range') }
    ];
    return '<div class="gbm-role-col"><b>' + esc(title) + '</b>' +
      '<div class="gbm-line"><img class="gbm-thumb" src="' + info.img + '" alt="" onerror="this.style.display=\'none\'"><span>' + esc(info.label) + '</span></div>' +
      '<div class="gbm-line small"><span>Coût (catalogue) : <b>' + info.elixir + ' el</b></span><span>Cible : ' + esc(targetLabel(info)) + '</span></div>' +
      metrics.map(function (m) {
        return '<div class="gbm-role-row"><span>' + m.l + '</span><span class="gbm-bar"><i style="width:' + (m.v * 20) + '%"></i></span><b>' + m.v + '/5</b></div>';
      }).join('') + '</div>';
  }
  function renderComparator() {
    var box = qs('#gbm-cmp-view');
    if (!box) return;
    var a = null, b = null;
    if (S.cmpA) a = findCard(S.cmpA);
    if (S.cmpB) b = findCard(S.cmpB);
    box.innerHTML = '<p class="gbm-note">Les indices PV, dégâts, vitesse et portée sont des valeurs fictives (1 à 5) : ' + DEMO +
      '. Le coût et la rareté proviennent du catalogue embarqué.</p>' +
      (a || b ? '<div class="gbm-role-grid">' + (a ? compareColumn(a, 'Carte A') : '') + (b ? compareColumn(b, 'Carte B') : '') + '</div>' : '<div class="gbm-empty">Choisissez deux cartes pour lancer la comparaison.</div>');
  }

  /* ------------------------------------------------------------------ */
  /* 8. Rendu — outils                                                   */
  /* ------------------------------------------------------------------ */
  function renderTools() {
    var box = qs('#gbm-view-tools');
    if (!box) return;
    var share = shareBox();
    box.innerHTML =
      '<div class="gbm-block"><div class="gbm-block-title">⏱️ Suivi de latence des requêtes locales</div>' +
        '<p class="gbm-note">Mesure du temps de lecture du pont de l’application et du catalogue embarqué. Aucun appel réseau.</p>' +
        '<div class="gbm-line"><span id="gbm-latency-tools">Dernière mesure : ' + latencyMs.toFixed(2) + ' ms</span>' +
          '<button type="button" data-gbm-act="measure">⟳ Mesurer à nouveau</button></div></div>' +
      '<div class="gbm-block"><div class="gbm-block-title">🗺️ Aide visuelle — icôles de rôles et coûts</div>' +
        '<div class="gbm-help-grid">' + Object.keys(ROLES).map(function (r) {
          return '<span class="gbm-line small"><span class="gbm-ico">' + ROLES[r].ico + '</span>' + esc(ROLES[r].label) + '</span>';
        }).join('') + '</div>' +
        '<p class="gbm-note">Le badge « x el » indique le coût réel du catalogue. Les pastilles colorées résument les rôles heuristics locales.</p></div>' +
      '<div class="gbm-block"><div class="gbm-block-title">📣 Salon local de partage <span class="gbm-badge">aucun envoi réseau</span></div>' +
        (share.length ? share.slice(0, 12).map(function (s, i) {
          return '<div class="gbm-line small"><b>' + esc(s.name) + '</b><span>' + esc(new Date(num(s.at)).toLocaleString('fr-FR')) + '</span>' +
            '<button type="button" data-gbm-act="copy-share" data-index="' + i + '">📋 Copier</button>' +
            '<button type="button" data-gbm-act="detail-sig" data-sig="' + esc(s.sig) + '">Voir</button></div>';
        }).join('') : '<p class="gbm-note">Aucun deck partagé. Ouvrez une fiche deck puis « Partager au salon local ».</p>') +
        (share.length ? '<div class="gbm-line"><button type="button" data-gbm-act="clear-share">🧹 Vider le salon local</button></div>' : '') +
      '</div>' +
      '<div class="gbm-block"><div class="gbm-block-title">ℹ️ Portée du module</div>' +
        '<p class="gbm-note">Toutes les statistiques de popularité, performance et matchup sont ' + DEMO +
        '. Les données de compte (niveaux) et les liens Clash Royale sont lus via le pont local de l’application ; aucune API externe n’est contactée.</p></div>';
    var l = qs('#gbm-latency-tools');
    if (l) l.textContent = 'Dernière mesure : ' + latencyMs.toFixed(2) + ' ms';
  }

  /* ------------------------------------------------------------------ */
  /* 9. Fiches détaillées                                                */
  /* ------------------------------------------------------------------ */
  function openDeckDetail(index) {
    var d = findDeck(index);
    if (!d) { notify('Ce deck n’est plus disponible.'); return; }
    S.detail = { type: 'deck', index: d.index };
    qs('#gbm-detail').classList.remove('hidden');
    renderDetail();
  }
  function openCardDetail(k) {
    S.detail = { type: 'card', key: k };
    qs('#gbm-detail').classList.remove('hidden');
    renderDetail();
  }
  function openSigDetail(sig) {
    var list = allDecks(), i;
    for (i = 0; i < list.length; i++) if (list[i].sig === sig) { openDeckDetail(list[i].index); return; }
    notify('Deck introuvable dans la liste locale.');
  }
  function section(title, body) { return '<div class="gbm-detail-sec"><b>' + title + '</b>' + body + '</div>'; }

  function deckDetailHTML(d) {
    var g = guideFor(d.arch);
    var curve = d.curve.map(function (n, i) {
      var label = (i === 5 ? '6+' : String(i + 1));
      return '<span><b style="height:' + Math.max(4, n * 12) + 'px"></b><small>' + label + '</small><i>' + n + '</i></span>';
    }).join('');
    var cards = d.cards.map(function (c) {
      return '<div class="gbm-mini-card"><img src="' + icon(c.key) + '" alt="" onerror="this.src=\'' + icon(c.base) + '\';this.onerror=null">' +
        '<span>' + esc(frName(c.key)) + '</span><small>' + elixir(c.key) + ' el</small></div>';
    }).join('');
    var pairs = [];
    var E = window.Engine || {};
    if (typeof E.synergyPairs === 'function') {
      try { pairs = E.synergyPairs(d.bases) || []; } catch (e) { pairs = []; }
    }
    if (!pairs.length) {
      d.bases.forEach(function (a, i) {
        (rule(a).s || []).forEach(function (b) {
          if (d.bases.indexOf(base(b)) > i) pairs.push([a, base(b)]);
        });
      });
    }
    var syn = pairs.slice(0, 6).map(function (p) { return esc(frName(p[0])) + ' + ' + esc(frName(p[1])); }).join(' · ') || 'Aucune paire détectée par les règles locales.';
    /* 571 — fiches synergies 2 et 3 cartes. */
    var triples = [];
    for (var i = 0; i < pairs.length && triples.length < 3; i++) {
      for (var j = 0; j < d.bases.length && triples.length < 3; j++) {
        var extra = d.bases[j];
        if (extra === pairs[i][0] || extra === pairs[i][1]) continue;
        if ((rule(extra).a || []).filter(function (a) { return (rule(pairs[i][0]).a || []).indexOf(a) >= 0; }).length) {
          triples.push(frName(pairs[i][0]) + ' + ' + frName(pairs[i][1]) + ' + ' + frName(extra));
        }
      }
    }
    var link = '';
    var App = window.App || {};
    if (typeof App.deckLink === 'function') link = call(function () { return App.deckLink(d.cards); }) || '';
    /* 580 — guide express. */
    var steps = [];
    if (g.attack) steps = String(g.attack).split(/(?=\d\))/).filter(Boolean);
    if (!steps.length && d.plan) steps = String(d.plan).split(/\.\s+/).filter(Boolean);
    if (!steps.length && g.principle) steps = [g.principle];
    /* 579 — écart de niveau à partir du catalogue / du compte local. */
    var player = (window.CR_DATA || {}).player || {};
    var pcards = isArr(player.cards) ? player.cards : [];
    var gaps = d.cards.map(function (c) {
      var owned = null, n;
      for (n = 0; n < pcards.length; n++) if (ekey(pcards[n].name) === c.base) { owned = pcards[n]; break; }
      var lv = owned ? num(owned.level, 0) : (c.level || 0);
      var max = c.maxLevel || (catalogMap()[c.base] || {}).maxLevel || 0;
      return { name: frName(c.key), lv: lv, max: max, gap: (lv && max) ? max - lv : null };
    });
    var known = gaps.filter(function (x) { return x.gap !== null; });
    var avgGap = known.length ? (known.reduce(function (s, x) { return s + x.gap; }, 0) / known.length) : null;
    var notesMap = notes(), react = reactions()[d.sig] || [], fav = weekFavs()[d.sig];
    var isTested = tested().some(function (h) { return h.sig === d.sig; });
    var EMOJI = ['👍', '🔥', '🧠', '😮'];

    return section('📋 ' + esc(d.name),
      '<div class="gbm-line"><span class="gbm-badge">' + esc(archLabel(d.arch)) + '</span>' + freshBadge(d) +
        (d.balanced ? '<span class="gbm-badge ok">⚖️ Équilibré</span>' : '<span class="gbm-badge warn">Profil déséquilibré</span>') + '</div>' +
      '<div class="gbm-line small"><span class="gbm-badge demo">Usage ' + d.demoUse + ' %</span><span class="gbm-badge demo">Victoire estimée ' + d.demoWin + ' %</span>' +
        '<span>' + DEMO + '</span></div>') +
      section('⚡ Coût et rapidité (437)',
        '<p>Coût moyen exact (1 décimale) : <b>' + d.avg.toFixed(1) + ' élixir</b> — repère : <b>' + esc(speedLabel(d.avg)) + '</b>.</p>' +
        '<div class="gbm-curve">' + curve + '</div><p class="gbm-note">Courbe 1 / 2 / 3 / 4 / 5 / 6+ élixir, calculée sur ' + d.cards.length + ' cartes.</p>') +
      section('🔄 Coût de rotation complet (572)',
        '<p>Somme des 8 cartes : <b>' + d.rotation.toFixed(1) + ' élixir</b> pour un cycle complet.</p>') +
      section('🃏 Cartes du deck', '<div class="gbm-mini-grid">' + cards + '</div>') +
      section('🤝 Synergies 2-3 cartes (571)', '<p><b>Duos :</b> ' + syn + '</p>' +
        (triples.length ? '<p><b>Trios :</b> ' + esc(triples.join(' · ')) + '</p>' : '') + '<p class="gbm-note">Suggestions issues des règles locales, pas de statistiques en direct.</p>') +
      section('🚀 Guide express — comment jouer ce deck (580)',
        '<ol class="gbm-steps">' + steps.slice(0, 6).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
        (g.principle ? '<p class="gbm-note">' + esc(g.principle) + '</p>' : '')) +
      section('📶 Écart de niveau (579)',
        avgGap === null ? '<p class="gbm-note">Niveaux du compte indisponibles hors ligne : seul le maximum du catalogue est connu.</p>' :
          '<p>Écart moyen au niveau maximum : <b>' + avgGap.toFixed(1) + ' niveau(x)</b>.</p>' +
          '<div class="gbm-line small">' + gaps.slice(0, 8).map(function (x) {
            return '<span class="gbm-badge">' + esc(x.name) + ' ' + (x.gap === null ? '—' : x.gap + ' niv.') + '</span>';
          }).join('') + '</div>') +
      section('🧩 Rôles clés (576)', '<div class="gbm-role-grid">' + roleBars(d, 'Rôles du deck') + '</div>') +
      section('🔗 Lien Clash Royale (439)',
        link ? '<div class="gbm-line"><a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">↗ Ouvrir dans Clash Royale</a>' +
          '<button type="button" data-gbm-act="copy-link" data-index="' + d.index + '">📋 Copier le lien</button></div>' :
          '<p class="gbm-note">Lien indisponible : le pont de l’application ne fournit pas de lien pour ce deck.</p>') +
      section('🛠️ Actions locales',
        '<div class="gbm-line">' +
          '<button type="button" data-gbm-act="week-fav" data-index="' + d.index + '">' + (fav ? '★ Retirer des favoris' : '⭐ Favori semaine') + '</button>' +
          '<button type="button" data-gbm-act="tested" data-index="' + d.index + '">' + (isTested ? '✓ Retirer des testés' : '🧪 Marquer testé') + '</button>' +
          '<button type="button" data-gbm-act="clone" data-index="' + d.index + '">🧬 Cloner dans le builder</button>' +
          '<button type="button" data-gbm-act="share" data-index="' + d.index + '">📣 Partager au salon local</button>' +
        '</div>' +
        '<div class="gbm-line"><label class="gbm-wide">📝 Notes personnelles<textarea id="gbm-note-text" rows="3" placeholder="Votre analyse locale…">' + esc(notesMap[d.sig] || '') + '</textarea></label>' +
          '<button type="button" data-gbm-act="save-note" data-index="' + d.index + '">💾 Enregistrer la note</button></div>' +
        '<div class="gbm-line"><span>⚡ Réaction rapide :</span>' + EMOJI.map(function (e) {
          return '<button type="button" class="gbm-emoji' + (react.indexOf(e) >= 0 ? ' on' : '') + '" data-gbm-act="react" data-index="' + d.index + '" data-emoji="' + e + '">' + e + ' ' + (react.indexOf(e) >= 0 ? '✓' : '') + '</button>';
        }).join('') + '</div>');
  }

  function cardDetailHTML(info) {
    var priority = priorityCards().indexOf(info.base) >= 0;
    var shine = [];
    (info.archs.length ? info.archs : ['cycle']).forEach(function (a) {
      shine.push(archLabel(String(a).replace(/^golem_|^hog_|^pekka_|^lava_/, '')));
    });
    shine = shine.filter(function (x, i, arr) { return arr.indexOf(x) === i; });
    var counters = info.weak.map(frName);
    if (!counters.length) {
      counters = info.roles.indexOf('air_defense') >= 0 ? ['balloon', 'lava_hound'] :
        (isSpell(info.key) ? ['princess', 'goblin_barrel'] : ['inferno_tower', 'p_e_k_k_a']);
      counters = counters.map(frName);
    }
    var duos = info.syn.slice(0, 6).map(function (k) {
      var other = findCard(k);
      return esc(info.label) + ' + ' + esc(other.label);
    }).join(' · ') || 'Aucun duo enregistré dans les règles locales.';
    var changes = cardChanges()[info.base] || [];
    var fictive = [
      { at: 'Nov. 2026', text: 'Ajustement fictif (démo) : desempen indicatif réévalué.' },
      { at: 'Sept. 2026', text: 'Ajustement fictif (démo) : place en archétype revue.' },
      { at: 'Juin 2026', text: 'Ajustement fictif (démo) : coût de rotation commenté.' }
    ];
    var tags = effectTags(info);
    return section('🃏 ' + esc(info.label),
      '<div class="gbm-line"><span class="gbm-badge">' + info.elixir + ' el</span>' +
        '<span class="gbm-badge">' + esc(catRarity[info.rarity] || info.rarity) + '</span>' +
        '<span class="gbm-badge demo">Jeu ' + info.demoUse + ' %</span>' +
        '<span class="gbm-badge demo">Perf. ' + info.demoPerf + ' %</span></div>' +
      '<div class="gbm-line">' + info.roles.map(function (r) {
        var o = ROLES[r] || { ico: '•', label: r };
        return '<span class="gbm-ico" title="' + esc(o.label) + '">' + esc(o.ico) + '</span>';
      }).join('') + '<span>Polyvalence : <b>' + polyvalence(info) + '/5</b></span></div>' +
      '<p class="gbm-note">' + DEMO + ' pour les pourcentages et l’indice de polyvalence.</p>') +
      section('🌟 Où cette carte brille (442)',
        '<p>Archétypes favoris (heuristique locale) : <b>' + esc(shine.join(', ')) + '</b>.</p>' +
        '<p>Phase suggérée : <b>' + (info.elixir <= 3 ? 'début de partie / cycle' : info.elixir <= 5 ? 'milieu de partie' : 'fin de partie / gros push') + '</b>.</p>') +
      section('🛡️ Cartes qui la contrent ou la gênent (443)',
        '<div class="gbm-line small">' + counters.slice(0, 6).map(function (c) { return '<span class="gbm-badge">' + esc(c) + '</span>'; }).join('') + '</div>' +
        '<p class="gbm-note">Réponses déduites des faiblesses du catalogue local, pas d’un classement en direct.</p>') +
      section('🤝 Meilleurs duos (444)', '<p>' + duos + '</p>') +
      section('📊 Comparaison (445)', '<div class="gbm-line"><button type="button" data-gbm-act="compare-set" data-key="' + esc(info.key) + '" data-slot="a">⚖️ Comparer en A</button>' +
        '<button type="button" data-gbm-act="compare-set" data-key="' + esc(info.key) + '" data-slot="b">⚖️ Comparer en B</button></div>') +
      section('🔁 Historique d’ajustements — démo (447)',
        fictive.concat(changes).map(function (c) {
          var stamp = String(c.at || '');
          if (isFinite(Date.parse(stamp))) stamp = new Date(stamp).toLocaleDateString('fr-FR');
          return '<div class="gbm-line small"><span>' + esc(stamp) + '</span><span>' + esc(c.text) + '</span></div>';
        }).join('') +
        '<div class="gbm-line"><button type="button" data-gbm-act="add-change" data-key="' + esc(info.key) + '">➕ Ajouter un ajustement fictif</button></div>' +
        '<p class="gbm-note">Historique entièrement fictif : ' + DEMO + '.</p>') +
      section('🔍 Mots-clés d’effet (589)',
        '<div class="gbm-line small">' + tags.map(function (t) { return '<span class="gbm-badge">' + esc(t) + '</span>'; }).join('') + '</div>') +
      section('⭐ Suivi local',
        '<div class="gbm-line"><button type="button" data-gbm-act="priority" data-key="' + esc(info.key) + '">' +
          (priority ? '★ Retirer des priorités' : '⭐ Marquer prioritaire') + '</button></div>');
  }
  function renderDetail() {
    if (!S.detail) return;
    var body = qs('#gbm-detail-body'), title = qs('#gbm-detail-title');
    if (!body) return;
    if (S.detail.type === 'deck') {
      var d = findDeck(S.detail.index);
      if (!d) { closeDetail(); return; }
      title.textContent = 'Deck — ' + d.name;
      body.innerHTML = deckDetailHTML(d);
    } else {
      var info = findCard(S.detail.key);
      title.textContent = 'Carte — ' + info.label;
      body.innerHTML = cardDetailHTML(info);
    }
    body.scrollTop = 0;
  }

  /* ------------------------------------------------------------------ */
  /* 10. Événements                                                      */
  /* ------------------------------------------------------------------ */
  function copyText(text, okMsg) {
    if (!text) { notify('Rien à copier.'); return; }
    function fallback() {
      try {
        var ta = doc.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        doc.body.appendChild(ta); ta.select(); doc.execCommand('copy'); doc.body.removeChild(ta);
        notify(okMsg);
      } catch (e) { notify('Copie impossible sur cet appareil.'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { notify(okMsg); }, fallback);
    } else fallback();
  }
  function surprise() {
    var list = filteredDecks();
    if (!list.length) { notify('Aucun deck disponible pour la surprise.'); return; }
    var pool = list.filter(function (d) { return d.evoCount === 0 && d.heroCount === 0 && d.avg <= 3.6; });
    if (!pool.length) pool = list;
    var d = pool[Math.floor(Math.random() * pool.length)];
    openDeckDetail(d.index);
    notify('Deck surprise sélectionné — ' + DEMO + '.');
  }
  function cloneDeck(d) {
    var App = window.App || {};
    if (typeof App.replaceDeckCard !== 'function') { notify('Le pont de modification du builder est indisponible.'); return; }
    var current = [], build = call(function () { return App.getDeckBuild && App.getDeckBuild(); });
    if (isArr(build)) current = build.slice();
    if (!current.length) { notify('Remplissez d’abord 8 cartes dans le builder, puis clonez le deck.'); goTo('decks'); return; }
    var target = d.keys.slice(0, 8), i;
    if (current.length !== target.length) { notify('Le builder doit contenir 8 cartes pour cloner ce deck.'); return; }
    for (i = 0; i < target.length; i++) {
      if (current[i] === target[i]) continue;
      try { App.replaceDeckCard(current[i], target[i]); } catch (e) {}
    }
    goTo('decks');
    notify('Deck cloné dans le builder via le pont officiel (8 cases).');
  }

  function handleClick(e) {
    var t = e.target && e.target.nodeType === 1 ? closest(e.target, '[data-gbm-act]') : null;
    if (!t || !root.contains(t)) {
      var det = qs('#gbm-detail');
      if (det && e.target === det) closeDetail();
      return;
    }
    var act = t.getAttribute('data-gbm-act');
    var index = t.getAttribute('data-index');
    var key = t.getAttribute('data-key');
    var d = index !== null ? findDeck(index) : null;
    switch (act) {
      case 'open': openPanel(); break;
      case 'close': closePanel(); break;
      case 'close-detail': closeDetail(); break;
      case 'tab': S.tab = t.getAttribute('data-tab'); syncTabs(); renderAll(); break;
      case 'measure': measureLatency(); renderTools(); break;
      case 'detail-deck': openDeckDetail(index); break;
      case 'detail-card': openCardDetail(key); break;
      case 'detail-sig': openSigDetail(t.getAttribute('data-sig')); break;
      case 'surprise': surprise(); break;
      case 'surprise-one': if (d) openDeckDetail(d.index); break;
      case 'reset-deck-filters':
        S.f.wc = ''; S.f.arch = ''; S.f.noSpecial = false; S.f.optimized = false; S.f.rarity = ''; S.f.building = ''; S.f.spells = '';
        renderDecks(); break;
      case 'reset-card-filters':
        S.f.q = ''; S.f.effect = ''; S.f.elixir = ''; S.f.spellSize = ''; S.f.cardRarity = ''; S.f.role = '';
        renderCards(); break;
      case 'week-fav': if (d) { toggleWeekFav(d); renderDetail(); renderWeekFavs(); } break;
      case 'tested': if (d) { toggleTested(d); renderDetail(); renderTested(); } break;
      case 'clone': if (d) cloneDeck(d); break;
      case 'share': if (d) { addToShare(d); renderTools(); renderSharedRank(); } break;
      case 'copy-link': if (d) copyText(call(function () { var A = window.App || {}; return typeof A.deckLink === 'function' ? A.deckLink(d.cards) : ''; }) || '', 'Lien Clash Royale copié.'); break;
      case 'copy-share':
        var sh = shareBox()[Number(index)];
        if (sh) copyText(sh.text || sh.link || '', 'Partage du salon local copié.');
        break;
      case 'clear-share': jsonSet('cr_meta_share_box', []); renderTools(); renderSharedRank(); notify('Salon local vidé.'); break;
      case 'save-note':
        if (d) {
          var all = notes(), val = (qs('#gbm-note-text') || {}).value || '';
          if (String(val).trim()) all[d.sig] = String(val); else delete all[d.sig];
          jsonSet('cr_meta_notes', all); notify('Note personnelle enregistrée sur cet appareil.');
        }
        break;
      case 'react':
        if (d) { toggleReaction(d.sig, t.getAttribute('data-emoji')); renderDetail(); renderSharedRank(); }
        break;
      case 'priority': if (key) { togglePriority(key); renderDetail(); renderCards(); } break;
      case 'add-change': if (key) { addCardChange(key); renderDetail(); } break;
      case 'compare-set':
        var slot = t.getAttribute('data-slot');
        if (slot === 'a') S.cmpA = key || ''; else S.cmpB = key || '';
        S.tab = 'cards'; syncTabs(); renderCards(); renderComparator();
        closeDetail();
        break;
      default: break;
    }
  }
  function handleChange(e) {
    var id = e.target && e.target.id;
    if (!id) return;
    if (id === 'gbm-wc-filter') { S.f.wc = e.target.value; renderDecks(); }
    else if (id === 'gbm-arch-filter') { S.f.arch = e.target.value; renderDecks(); }
    else if (id === 'gbm-rarity-filter') { S.f.rarity = e.target.value; renderDecks(); }
    else if (id === 'gbm-building-filter') { S.f.building = e.target.value; renderDecks(); }
    else if (id === 'gbm-spell-filter') { S.f.spells = e.target.value; renderDecks(); }
    else if (id === 'gbm-no-special') { S.f.noSpecial = !!e.target.checked; renderDecks(); }
    else if (id === 'gbm-optimized') { S.f.optimized = !!e.target.checked; renderDecks(); }
    else if (id === 'gbm-role-a') { S.cmpA = e.target.value; renderRoleCompare(); }
    else if (id === 'gbm-role-b') { S.cmpB = e.target.value; renderRoleCompare(); }
    else if (id === 'gbm-elixir-filter') { S.f.elixir = e.target.value; renderCards(); }
    else if (id === 'gbm-spell-size') { S.f.spellSize = e.target.value; renderCards(); }
    else if (id === 'gbm-card-rarity') { S.f.cardRarity = e.target.value; renderCards(); }
    else if (id === 'gbm-role-filter') { S.f.role = e.target.value; renderCards(); }
    else if (id === 'gbm-cmp-a') { S.cmpA = e.target.value; renderComparator(); }
    else if (id === 'gbm-cmp-b') { S.cmpB = e.target.value; renderComparator(); }
  }
  /* Met à jour uniquement les résultats pour ne pas déplacer le curseur de saisie. */
  function updateCardResults() {
    var list = filteredCards();
    var box = qs('#gbm-card-list'), count = qs('#gbm-card-count');
    if (box) box.innerHTML = list.length ? list.map(cardRow).join('') : '<div class="gbm-empty">Aucune carte ne correspond à ces critères.</div>';
    if (count) count.textContent = list.length + ' carte(s). Taux de jeu, performance et polyvalence : ' + DEMO + '.';
  }
  function handleInput(e) {
    var id = e.target && e.target.id;
    if (id === 'gbm-card-search') { S.f.q = e.target.value; updateCardResults(); }
    else if (id === 'gbm-effect-search') { S.f.effect = e.target.value; updateCardResults(); }
  }
  function renderAll() { renderDecks(); renderCards(); renderTools(); renderDetail(); }

  /* ------------------------------------------------------------------ */
  /* 11. Initialisation                                                  */
  /* ------------------------------------------------------------------ */
  function init() {
    buildDOM();
    /* La touche Échap est aussi enregistrée auprès du socle GB quand il existe. */
    if (GB && typeof GB.onEsc === 'function') GB.onEsc(escapeHandler);
    /* Un module parent peut ajouter un bouton [data-gbm-open] sans toucher ce fichier. */
    on(doc, 'click', function (e) {
      var b = e.target && e.target.nodeType === 1 ? closest(e.target, '[data-gbm-open]') : null;
      if (!b || root.contains(b)) return;
      openPanel(b.getAttribute('data-gbm-open') || undefined);
    });
    measureLatency();
  }
  if (doc.readyState === 'loading') on(doc, 'DOMContentLoaded', init);
  else init();

  /* Pont minimal pour les modules parents : ouverture, onglet, rafraîchissement. */
  window.GBMetaExplorer = {
    open: function (tab) { openPanel(tab); },
    close: closePanel,
    refresh: refreshDecks,
    tab: function (name) { S.tab = name; if (S.open) { syncTabs(); renderAll(); } }
  };

  window.__gbMetaExplorerReady = true;
})();
