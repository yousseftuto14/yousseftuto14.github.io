/* The Golden Beast — module « Générateur social » (idées 501-510, 586-588, 644-646).
   Couche 100 % locale, ES5, autonome : aucune requête réseau, aucune modification
   des modules existants (génération illimitée, comparateur, notes, favoris,
   copie de lien). Les fonctions déjà fournies par window.App / window.GB sont
   réutilisées (pont en lecture seule + favoris existants).

   Périmètre :
     501 variations intelligentes (3-5, 1-2 cartes modifiées)
     502 compteur d'archétype + réponse à un style adverse
     503 decks à thème (élixir bas / arène / attaque rapide / contrôle)
     504 courbe élixir (léger / équilibré / lourd)
     505 compteurs de rôles
     506 équilibrage automatique avec propositions
     507 comparaison compacte de deux decks locaux
     508 sauvegarde 1 clic vers les favoris / collection existants
     509 + 586 partage dans le salon LOCAL uniquement
     510 réinitialisation propre en 1 clic
     587 réactions rapides, 588 classement interne des partages
     644 verrou idempotent, 645 journal d'actions, 646 export diagnostic

   Toutes les clés localStorage créées ici sont préfixées cr_gs_ .
   Le panneau n'est affiché que sur l'écran Decks et ne modifie aucune géométrie
   existante. */
(function () {
  'use strict';

  if (window.__gbGeneratorSocialReady) return;

  var PREFIX = 'cr_gs_';
  var MAX_SALON = 40;
  var MAX_SHARES = 120;
  var MAX_LOG = 60;
  var LOCK_MS = 700;

  var root = null;
  var catalogCache = null;
  var syncBusy = false;
  var lastActive = null;
  var bodyScroll = 0;

  var locks = {}; /* 644 : verrous idempotents en mémoire */

  var S = {
    deck: [],
    demo: false,
    variants: [],
    variantCount: 4,
    theme: '',
    themed: [],
    foe: 'beatdown',
    balance: [],
    balanceDone: false,
    cmpA: '',
    cmpB: '',
    friend: '',
    open: false,
    log: []
  };

  var EMOJIS = ['👍', '❤️', '🔥', '👀'];

  var FOES = [
    { id: 'beatdown', label: 'Beatdown / lourd', need: ['air_defense', 'building', 'defense'],
      tip: 'Gardez une défense aérienne et un bâtiment pour ralentir la poussée, puis punissez le coût élevé.' },
    { id: 'cycle', label: 'Cycle rapide', need: ['cheap', 'defense', 'spell'],
      tip: 'Cyclisez bon marché (1-2 élixir) et ne gaspillez pas vos sorts sur des petites cartes.' },
    { id: 'control', label: 'Contrôle', need: ['win_condition', 'chip', 'spell'],
      tip: 'Multipliez les petites pressions : un seul gros tank se fait arrêter trop facilement.' },
    { id: 'siege', label: 'Siège', need: ['building', 'win_condition', 'defense'],
      tip: 'Alterner deux lanes et garder une réponse longue portée casse la posture de siège.' },
    { id: 'bridge_spam', label: 'Bridge spam', need: ['defense', 'cheap', 'spell'],
      tip: 'Une défense solide + une cartes à 1-2 élixir empêchent la chaîne de pressions.' },
    { id: 'hog_cycle', label: 'Hog cycle', need: ['building', 'defense', 'cheap'],
      tip: 'Un bâtiment attire le Hog ; cyclez ensuite pour toujours avoir la réponse.' },
    { id: 'lava_air', label: 'Lava / Air', need: ['air_defense', 'spell', 'defense'],
      tip: 'Cumulez anti-air et sorts de zone ; ne laissez jamais le Lava arriver seul au pont.' },
    { id: 'miner_chip', label: 'Miner chip', need: ['cycle', 'defense', 'spell'],
      tip: 'Protégez la tour avec des cartes bon marché et gardez un sort pour le chip final.' },
    { id: 'swarm', label: 'Groupes / swarm', need: ['spell', 'splash', 'defense'],
      tip: 'Un sort de zone (ou une carte à dégâts de zone) vide les groupes avant qu’ils ne touchent.' }
  ];

  var THEMES = [
    { id: 'low', label: 'Élixir bas', target: 2.4 },
    { id: 'arena', label: 'Arène', target: 3.4 },
    { id: 'rush', label: 'Attaque rapide', target: 2.7 },
    { id: 'control', label: 'Contrôle', target: 3.7 }
  ];

  /* ------------------------------------------------------------------ */
  /* Utilitaires ES5                                                      */
  /* ------------------------------------------------------------------ */
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; }); }
  function qs(sel, ctx) { try { return (ctx || document).querySelector(sel); } catch (e) { return null; } }
  function qsa(sel, ctx) { try { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); } catch (e) { return []; } }
  function find(list, fn) { for (var i = 0; i < (list || []).length; i++) { if (fn(list[i])) return list[i]; } return null; }
  function on(node, evt, fn) { if (node && node.addEventListener) node.addEventListener(evt, fn, false); }
  function toggleClass(el, cls, yes) { if (el) { if (yes) el.classList.add(cls); else el.classList.remove(cls); } }
  function closest(el, sel) {
    while (el && el.nodeType === 1) {
      if (el.closest) return el.closest(sel);
      var m = el.matches || el.msMatchesSelector;
      if (m && m.call(el, sel)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function clamp(n, a, b) { n = Number(n); if (!isFinite(n)) n = a; return Math.max(a, Math.min(b, n)); }
  function nowISO() { try { return new Date().toISOString(); } catch (e) { return String(Date.now()); } }
  function shortTime(iso) { return String(iso || '').replace('T', ' ').slice(0, 16); }

  /* localStorage préfixé ------------------------------------------------ */
  function lsGet(name, fallback) {
    try { var raw = localStorage.getItem(PREFIX + name); return raw === null ? fallback : JSON.parse(raw); }
    catch (e) { return fallback; }
  }
  function lsSet(name, value) { try { localStorage.setItem(PREFIX + name, JSON.stringify(value)); } catch (e) {} }
  function lsDel(name) { try { localStorage.removeItem(PREFIX + name); } catch (e) {} }

  /* Ponts vers les modules existants ------------------------------------ */
  function GB() { return window.GB || null; }
  function App() { return window.App || null; }
  function notify(msg) {
    var g = GB(), a = App();
    if (g && typeof g.toast === 'function') { g.toast(msg); return; }
    if (a && typeof a.notify === 'function') { a.notify(msg); return; }
    var el = document.querySelector('#toast');
    if (el) { el.textContent = String(msg || ''); toggleClass(el, 'hidden', false); }
  }
  function dispatchRefresh() {
    try {
      var ev;
      if (typeof window.CustomEvent === 'function') ev = new window.CustomEvent('gb-decks-refresh');
      else { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('gb-decks-refresh', false, false, null); }
      document.dispatchEvent(ev);
    } catch (e) {}
  }

  /* 644 : verrou idempotent —— un clic rapide en doublon est ignoré. */
  function once(id, fn) {
    var t = Date.now();
    if (locks[id] && t - locks[id] < LOCK_MS) {
      logAction('doublon-bloque', id);
      return false;
    }
    locks[id] = t;
    try { return fn(); }
    catch (e) { logAction('erreur', id + ' : ' + (e && e.message ? e.message : 'inconnue')); return false; }
  }

  /* 645 : historique des actions récentes (mémoire + persistance bornée). */
  function logAction(type, detail) {
    var entry = { at: nowISO(), type: String(type || ''), detail: String(detail || '') };
    S.log.unshift(entry);
    if (S.log.length > MAX_LOG) S.log.length = MAX_LOG;
    lsSet('log', S.log);
  }
  function loadLog() {
    var saved = lsGet('log', []);
    S.log = (saved && saved.length ? saved : []).slice(0, MAX_LOG);
  }

  /* ------------------------------------------------------------------ */
  /* Données cartes (sources existantes, lecture seule)                   */
  /* ------------------------------------------------------------------ */
  function E() { return window.Engine || {}; }
  function baseKey(k) {
    if (E().baseKey) return E().baseKey(k || '');
    return String(k || '').replace(/_(evo|hero)$/, '');
  }
  function keyOfName(n) {
    if (E().key) return E().key(n || '');
    return String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }
  function rule(k) { return (E().rule && E().rule(baseKey(k))) || { e: 3, r: [], a: [], s: [], w: [] }; }
  function elixir(k) { var v = rule(k).e; return isFinite(v) ? v : 3; }
  function roles(k) { return (rule(k).r || []).slice(); }
  function hasRole(k, r) { return roles(k).indexOf(r) >= 0; }
  function isSpell(k) { return hasRole(k, 'spell'); }
  function isBuilding(k) { return hasRole(k, 'building'); }
  function isWC(k) { return hasRole(k, 'win_condition'); }
  function archetypes(keys, n) {
    if (E().archetypes) { try { return E().archetypes(keys, n || 3) || []; } catch (e) {} }
    return [];
  }
  function archLabel(a) { return (E().archLabel && E().archLabel(a)) || String(a || '').replace(/_/g, ' '); }
  function synergies(keys) {
    if (E().synergyPairs) { try { return (E().synergyPairs(keys) || []).length; } catch (e) {} }
    return 0;
  }
  function catalog() { return (window.CR_DATA || {}).catalog || []; }
  function playerCards() { return ((window.CR_DATA || {}).player || {}).cards || []; }
  function labelOf(key) {
    var b = baseKey(key);
    var nm = (window.CR_FR || {})[key] || (window.CR_FR || {})[b];
    if (!nm) {
      var hit = find(catalog(), function (c) { return keyOfName(c.name) === b; });
      nm = hit ? hit.name : b.replace(/_/g, ' ');
    }
    if (/_evo$/.test(key)) nm += ' Évolution';
    if (/_hero$/.test(key)) nm += ' Héros';
    return nm;
  }
  function makeInfo(k) {
    k = String(k || '');
    var b = baseKey(k);
    var cat = find(catalog(), function (c) { return keyOfName(c.name) === b; }) || {};
    var owned = find(playerCards(), function (c) { return keyOfName(c.name) === b; }) || {};
    return {
      key: k, base: b, label: labelOf(k), elixir: elixir(k), roles: roles(k),
      owned: owned.level || 0, champion: cat.rarity === 'champion',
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
    if (!out.length) {
      catalog().forEach(function (c) { out.push(makeInfo(keyOfName(c.name))); });
    }
    catalogCache = out;
    return out;
  }

  /* Ponts de lecture du deck / decks générés ---------------------------- */
  function bridgeDeck() {
    var a = App();
    if (a && typeof a.getDeckBuild === 'function') {
      try { return (a.getDeckBuild() || []).slice(0, 8); } catch (e) { return []; }
    }
    return [];
  }
  function bridgeGenerated() {
    var a = App();
    if (a && typeof a.getGeneratedDecks === 'function') {
      try { return a.getGeneratedDecks() || []; } catch (e) { return []; }
    }
    return [];
  }
  function demoDeck() {
    var pool = allCards(), out = [], used = {};
    function take(fn) {
      var c = find(pool, function (x) { return !used[x.base] && canAdd(out, x.key) && fn(x); });
      if (c) { out.push(c.key); used[c.base] = true; }
    }
    take(function (c) { return isWC(c.key) && c.elixir <= 5; });
    take(function (c) { return isSpell(c.key) && c.elixir <= 3; });
    take(function (c) { return isBuilding(c.key) && c.elixir <= 4; });
    take(function (c) { return hasRole(c.key, 'air_defense') && c.elixir <= 4; });
    take(function (c) { return c.elixir <= 2; });
    take(function (c) { return c.elixir <= 2; });
    take(function (c) { return hasRole(c.key, 'defense'); });
    take(function (c) { return c.elixir <= 4; });
    pool.forEach(function (c) {
      if (out.length >= 8) return;
      if (!used[c.base] && canAdd(out, c.key)) { out.push(c.key); used[c.base] = true; }
    });
    return out.slice(0, 8);
  }
  function syncDeck(force) {
    var d = bridgeDeck();
    if (d.length) { S.deck = d.slice(0, 8); S.demo = false; }
    else if (force || !S.deck.length) { S.deck = demoDeck(); S.demo = true; }
  }

  /* ------------------------------------------------------------------ */
  /* Analyse                                                              */
  /* ------------------------------------------------------------------ */
  function canAdd(keys, key) {
    var b = baseKey(key), evo = 0, hero = 0, champ = 0, special = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (baseKey(k) === b) return false;
      if (/_evo$/.test(k)) { evo++; special++; }
      if (/_hero$/.test(k)) { hero++; special++; }
      if (makeInfo(k).champion) champ++;
    }
    if (/_evo$/.test(key)) { evo++; special++; }
    if (/_hero$/.test(key)) { hero++; special++; }
    if (makeInfo(key).champion) champ++;
    return evo <= 2 && hero <= 2 && special <= 3 && champ <= 1;
  }
  function avgElixir(keys) {
    if (!keys || !keys.length) return 0;
    var s = 0;
    for (var i = 0; i < keys.length; i++) s += elixir(keys[i]);
    return s / keys.length;
  }
  function curve(keys) {
    var buckets = [0, 0, 0, 0, 0, 0, 0, 0, 0], max = 0;
    (keys || []).forEach(function (k) {
      var e = clamp(elixir(k), 1, 9) - 1;
      buckets[e]++;
    });
    buckets.forEach(function (n) { if (n > max) max = n; });
    var avg = avgElixir(keys);
    var verdict = !keys.length ? 'vide' : (avg < 2.6 ? 'trop léger' : (avg > 3.7 ? 'trop lourd' : 'équilibré'));
    return { buckets: buckets, max: max, avg: avg, verdict: verdict };
  }
  function roleCounts(keys) {
    var c = { attaque: 0, defense: 0, sorts: 0, batiments: 0, soutien: 0, air: 0, cheap: 0, wc: 0, chip: 0 };
    (keys || []).forEach(function (k) {
      var r = roles(k), hit = false;
      if (r.indexOf('win_condition') >= 0 || r.indexOf('tank') >= 0 || r.indexOf('chip') >= 0 || r.indexOf('bridge') >= 0) { c.attaque++; hit = true; }
      if (r.indexOf('air_defense') >= 0) { c.air++; c.defense++; hit = true; }
      if (r.indexOf('defense') >= 0) { c.defense++; hit = true; }
      if (r.indexOf('spell') >= 0) { c.sorts++; hit = true; }
      if (r.indexOf('building') >= 0) { c.batiments++; hit = true; }
      if (r.indexOf('support') >= 0 || r.indexOf('cycle') >= 0) { c.soutien++; hit = true; }
      if (!hit) c.soutien++;
      if (elixir(k) <= 2) c.cheap++;
      if (isWC(k)) c.wc++;
      if (r.indexOf('chip') >= 0) c.chip++;
    });
    return c;
  }
  function archCounts(keys) {
    var tally = {}, out = [], id;
    (keys || []).forEach(function (k) {
      (rule(k).a || []).forEach(function (a) { tally[a] = (tally[a] || 0) + 1; });
    });
    for (id in tally) {
      if (Object.prototype.hasOwnProperty.call(tally, id)) out.push({ id: id, label: archLabel(id), count: tally[id] });
    }
    if (!out.length) {
      return archetypes(keys, 4).map(function (a) { return { id: a, label: archLabel(a), count: 1 }; });
    }
    out.sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label, 'fr'); });
    return out.slice(0, 5);
  }
  function signature(keys) {
    if (GB() && typeof GB().sig === 'function') return GB().sig((keys || []).map(function (k) { return { key: k }; }));
    return (keys || []).map(baseKey).sort().join('|');
  }
  function deckName(keys) {
    var arch = archCounts(keys);
    return (arch.length ? arch[0].label : 'Deck local') + ' · ' + keys.length + ' cartes';
  }

  /* ------------------------------------------------------------------ */
  /* 501 · Variations intelligentes                                      */
  /* ------------------------------------------------------------------ */
  function pickReplacement(removed, keys, seed) {
    var rs = roles(removed), ec = elixir(removed), scored = [];
    allCards().forEach(function (c) {
      if (keys.indexOf(c.key) >= 0 || baseKey(c.key) === baseKey(removed)) return;
      if (!canAdd(keys, c.key)) return;
      var shared = c.roles.filter(function (r) { return rs.indexOf(r) >= 0; }).length;
      var diff = Math.abs(c.elixir - ec);
      var score = shared * 12 - diff * 7 + (c.owned ? 2 : 0);
      if (shared === 0 && diff > 2) return;
      scored.push({ key: c.key, score: score });
    });
    if (!scored.length) return '';
    scored.sort(function (a, b) { return b.score - a.score; });
    var pick = scored[Math.abs(seed) % Math.min(scored.length, 6)];
    return pick ? pick.key : '';
  }
  function buildVariants() {
    var base = S.deck.slice(), seen = {}, out = [];
    var n = clamp(S.variantCount, 3, 5);
    for (var i = 0; i < n; i++) {
      var keys = base.slice(), changes = [], changesN = (i % 2 === 0 ? 1 : 2);
      for (var c = 0; c < changesN; c++) {
        var start = (i * 3 + c * 2) % keys.length, chosen = -1;
        for (var step = 0; step < keys.length; step++) {
          var at = (start + step) % keys.length;
          if (keys[at] && !isWC(keys[at]) && !/_evo$/.test(keys[at]) && !/_hero$/.test(keys[at])) { chosen = at; break; }
        }
        if (chosen < 0) continue;
        var from = keys[chosen], to = pickReplacement(from, keys, i * 7 + c * 3 + 1);
        if (!to) continue;
        keys[chosen] = to;
        changes.push({ from: from, to: to });
      }
      if (!changes.length) continue;
      var sig = signature(keys);
      if (seen[sig]) continue;
      seen[sig] = true;
      out.push({ keys: keys, changes: changes, avg: avgElixir(keys), sig: sig });
    }
    S.variants = out;
    logAction('variations', out.length + ' variante(s) générée(s)');
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* 503 · Decks à thème                                                  */
  /* ------------------------------------------------------------------ */
  function themeScore(theme, c) {
    var e = c.elixir, s = 0;
    if (theme === 'low') s = -Math.abs(e - 2) * 9 + (e <= 3 ? 6 : 0);
    else if (theme === 'arena') s = (isBuilding(c.key) ? 14 : 0) + (hasRole(c.key, 'defense') ? 11 : 0) + (isSpell(c.key) ? 7 : 0) - Math.abs(e - 3.4) * 4;
    else if (theme === 'rush') s = (isWC(c.key) ? 13 : 0) + (e <= 3 ? 9 : 0) + (hasRole(c.key, 'cycle') || hasRole(c.key, 'support') ? 4 : 0) - Math.abs(e - 2.7) * 5;
    else s = (isSpell(c.key) ? 11 : 0) + (hasRole(c.key, 'defense') ? 9 : 0) + (isBuilding(c.key) ? 6 : 0) + (e >= 4 ? 3 : 0) - Math.abs(e - 3.7) * 4;
    if (c.owned) s += 2;
    return s;
  }
  function buildThemed(theme) {
    var t = find(THEMES, function (x) { return x.id === theme; });
    if (!t) return [];
    var pool = allCards().slice().map(function (c) { return { c: c, s: themeScore(theme, c) }; });
    pool.sort(function (a, b) { return b.s - a.s; });
    var out = [], used = {};
    pool.forEach(function (x) {
      if (out.length >= 8) return;
      if (!used[x.c.base] && canAdd(out, x.c.key)) { out.push(x.c.key); used[x.c.base] = true; }
    });
    function ensure(fn) {
      if (out.some(fn)) return;
      var rep = find(pool, function (x) { return fn(x.c.key) && !used[x.c.base] && canAdd(out, x.c.key); });
      if (rep && out.length) {
        var victim = 0, low = 1e9;
        for (var i = 0; i < out.length; i++) {
          var v = pool.indexOf(find(pool, function (x) { return x.c.key === out[i]; }));
          if (v < 0) v = i;
          if (v < low) { low = v; victim = i; }
        }
        delete used[baseKey(out[victim])];
        out[victim] = rep.c.key;
        used[rep.c.base] = true;
      }
    }
    ensure(isWC);
    ensure(isSpell);
    ensure(function (k) { return hasRole(k, 'defense') || isBuilding(k); });
    S.themed = out.slice(0, 8);
    logAction('theme', t.label + ' → ' + S.themed.length + ' cartes');
    return S.themed;
  }

  /* ------------------------------------------------------------------ */
  /* 506 · Équilibrage automatique (propositions)                         */
  /* ------------------------------------------------------------------ */
  function findSwap(keys, wanted) {
    var avg = avgElixir(keys), best = null, bestScore = -1e9;
    allCards().forEach(function (c) {
      if (keys.indexOf(c.key) >= 0 || !canAdd(keys, c.key)) return;
      var s = 0;
      if (wanted === 'attaque') s = (isWC(c.key) ? 20 : 0) + (hasRole(c.key, 'tank') || hasRole(c.key, 'chip') ? 12 : 0);
      else if (wanted === 'defense') s = (hasRole(c.key, 'air_defense') ? 16 : 0) + (hasRole(c.key, 'defense') ? 12 : 0);
      else if (wanted === 'sorts') s = isSpell(c.key) ? 22 : 0;
      else if (wanted === 'batiments') s = isBuilding(c.key) ? 22 : 0;
      else if (wanted === 'soutien') s = (hasRole(c.key, 'support') || hasRole(c.key, 'cycle')) ? 18 : 0;
      else if (wanted === 'leger') s = c.elixir <= 2 ? 18 : 0;
      else if (wanted === 'lourd') s = c.elixir >= 5 ? 16 : 0;
      if (!s) return;
      s -= Math.abs(c.elixir - avg) * 4 + (c.owned ? 0 : 2);
      if (s > bestScore) { bestScore = s; best = c; }
    });
    return best ? best.key : '';
  }
  function analyzeBalance() {
    var keys = S.deck.slice(), rc = roleCounts(keys), cv = curve(keys), props = [];
    var checks = [
      ['attaque', rc.attaque === 0, 'attaque', 'Aucune win condition / menace claire.'],
      ['defense', rc.defense === 0, 'defense', 'Aucune carte défensive (sol ou air).'],
      ['sorts', rc.sorts === 0, 'sorts', 'Aucun sort pour finir ou dégager.'],
      ['batiments', rc.batiments === 0, 'batiments', 'Aucun bâtiment pour attirer les poussées.'],
      ['soutien', rc.soutien === 0, 'soutien', 'Aucun soutien pour accompagner la win condition.']
    ];
    checks.forEach(function (ch) {
      if (!ch[1]) return;
      var to = findSwap(keys, ch[2]);
      if (!to) return;
      var victim = -1, low = 99;
      for (var i = 0; i < keys.length; i++) {
        var e = elixir(keys[i]);
        if (e < low && !isWC(keys[i])) { low = e; victim = i; }
      }
      if (victim < 0) victim = 0;
      props.push({ from: keys[victim], to: to, reason: ch[3], role: ch[0] });
    });
    if (cv.verdict === 'trop lourd') {
      var toL = findSwap(keys, 'leger');
      if (toL) {
        var hi = 0;
        keys.forEach(function (k, i) { if (elixir(k) > elixir(keys[hi])) hi = i; });
        props.push({ from: keys[hi], to: toL, reason: 'Courbe trop lourd (' + cv.avg.toFixed(2) + ' el) : alléger une carte.', role: 'leger' });
      }
    } else if (cv.verdict === 'trop léger') {
      var toH = findSwap(keys, 'lourd');
      if (toH) {
        var lo = 0;
        keys.forEach(function (k, i) { if (elixir(k) < elixir(keys[lo])) lo = i; });
        props.push({ from: keys[lo], to: toH, reason: 'Courbe trop léger (' + cv.avg.toFixed(2) + ' el) : renforcer une carte.', role: 'lourd' });
      }
    }
    S.balance = props;
    S.balanceDone = true;
    logAction('equilibrage', props.length + ' proposition(s)');
    return props;
  }

  /* ------------------------------------------------------------------ */
  /* 502 · Réponse à un style adverse                                     */
  /* ------------------------------------------------------------------ */
  function foePanel() {
    var foe = find(FOES, function (f) { return f.id === S.foe; }) || FOES[0];
    var rc = roleCounts(S.deck), i, parts = [];
    for (i = 0; i < foe.need.length; i++) {
      var need = foe.need[i], n = 0, ok = false;
      if (need === 'air_defense') { n = rc.air; ok = n > 0; }
      else if (need === 'building') { n = rc.batiments; ok = n > 0; }
      else if (need === 'defense') { n = rc.defense; ok = n > 0; }
      else if (need === 'cheap') { n = rc.cheap; ok = n >= 2; }
      else if (need === 'spell') { n = rc.sorts; ok = n > 0; }
      else if (need === 'win_condition') { n = rc.wc; ok = n > 0; }
      else if (need === 'chip') { n = rc.chip; ok = n > 0; }
      else if (need === 'cycle') { n = rc.soutien; ok = n > 0; }
      else if (need === 'splash') { n = rc.sorts; ok = n > 0; }
      parts.push({ label: need.replace(/_/g, ' '), n: n, ok: ok });
    }
    return { foe: foe, parts: parts };
  }

  /* ------------------------------------------------------------------ */
  /* 507 · Sources de comparaison                                         */
  /* ------------------------------------------------------------------ */
  function deckSources() {
    var out = [{ id: 'work', name: 'Deck de travail', keys: S.deck.slice() }];
    bridgeGenerated().forEach(function (d, i) {
      var keys = (d.cards || []).map(function (c) { return c.key; }).filter(Boolean).slice(0, 8);
      if (keys.length) out.push({ id: 'gen:' + i, name: d.name || ('Deck généré ' + (i + 1)), keys: keys });
    });
    S.variants.forEach(function (v, i) { out.push({ id: 'var:' + i, name: 'Variante ' + (i + 1), keys: v.keys.slice() }); });
    if (S.themed.length) out.push({ id: 'theme', name: 'Deck à thème', keys: S.themed.slice() });
    salon().forEach(function (m) {
      if (m.cards && m.cards.length) out.push({ id: 'salon:' + m.id, name: 'Salon · ' + (m.nick || 'Ami'), keys: m.cards.slice(0, 8) });
    });
    return out;
  }
  function sourceKeys(id) {
    var hit = find(deckSources(), function (s) { return s.id === id; });
    return hit ? hit.keys.slice() : [];
  }

  /* ------------------------------------------------------------------ */
  /* 508 · Favoris / collection existants                                 */
  /* ------------------------------------------------------------------ */
  function saveQuick() {
    var keys = S.deck.slice();
    if (!keys.length) { notify('Aucune carte à sauvegarder.'); return; }
    var sig = signature(keys), g = GB();
    if (g && typeof g.get === 'function' && typeof g.set === 'function') {
      var fav = g.get('cr_deck_favorites', []) || [];
      if (fav.indexOf(sig) < 0) {
        fav.push(sig);
        g.set('cr_deck_favorites', fav.slice(-80));
      }
      var hist = g.get('cr_deck_history', []) || [];
      if (!find(hist, function (h) { return h && h.sig === sig; })) {
        hist.unshift({ sig: sig, name: deckName(keys), cards: keys.slice(), at: nowISO() });
        g.set('cr_deck_history', hist.slice(0, 60));
      }
      dispatchRefresh();
    } else {
      var localFav = lsGet('favorites', []);
      if (localFav.indexOf(sig) < 0) { localFav.push(sig); lsSet('favorites', localFav.slice(-80)); }
    }
    logAction('sauvegarde', sig.slice(0, 40));
    notify('Deck ajouté aux favoris / collection existants.');
  }

  /* ------------------------------------------------------------------ */
  /* 509 / 586 · Salon LOCAL, 587 réactions, 588 classement               */
  /* ------------------------------------------------------------------ */
  function salon() {
    var list = lsGet('salon', []);
    return (list && list.length ? list : []).slice(0, MAX_SALON);
  }
  function shares() {
    var list = lsGet('shares', []);
    return (list && list.length ? list : []).slice(0, MAX_SHARES);
  }
  function myNick() {
    try { return localStorage.getItem('cr_nick') || ''; } catch (e) { return ''; }
  }
  function onlineFriends() {
    var names = [];
    qsa('#online-members .member').forEach(function (row) {
      var dot = qs('.presence.online', row);
      if (!dot) return;
      var b = qs('b', row);
      var n = b ? String(b.textContent || '').replace(/\s+/g, ' ').trim() : '';
      n = n.replace(/ADMIN|● En maintenance|MUTE/g, '').replace(/\s+/g, ' ').trim();
      if (n && names.indexOf(n) < 0) names.push(n);
    });
    if (!names.length) {
      qsa('#presence-names .presence-chip').forEach(function (chip) {
        var t = String(chip.textContent || '').trim();
        if (!t || t.indexOf('Aucun') === 0 || t.charAt(0) === '+') return;
        if (names.indexOf(t) < 0) names.push(t);
      });
    }
    return names;
  }
  function shareDeck() {
    once('share', function () {
      var keys = S.deck.slice();
      if (!keys.length) { notify('Le deck est vide.'); return; }
      var id = 'm' + Date.now() + Math.floor(Math.random() * 1000);
      var nick = myNick() || 'Local';
      var friend = S.friend && S.friend !== 'all' ? S.friend : '';
      var msg = {
        id: id, at: nowISO(), nick: nick, to: friend,
        sig: signature(keys), name: deckName(keys), cards: keys.slice(),
        reactions: {}, kind: 'deck'
      };
      var list = salon();
      list.unshift(msg);
      lsSet('salon', list.slice(0, MAX_SALON));
      var sh = shares();
      sh.unshift({ id: id, at: msg.at, sig: msg.sig, name: msg.name, cards: keys.slice(), by: nick, to: friend });
      lsSet('shares', sh.slice(0, MAX_SHARES));
      logAction('partage', (friend ? '@' + friend + ' · ' : '') + msg.sig.slice(0, 30));
      notify(friend ? 'Deck partagé dans le salon local pour ' + friend + '.' : 'Deck partagé dans le salon local.');
      renderAll();
      return true;
    });
  }
  function react(id, emoji) {
    once('react:' + id + ':' + emoji, function () {
      var list = salon(), mine = lsGet('reactions', {}) || {}, key = id + ':' + emoji;
      var msg = find(list, function (m) { return m && m.id === id; });
      if (!msg) return false;
      msg.reactions = msg.reactions || {};
      if (mine[key]) { msg.reactions[emoji] = Math.max(0, (msg.reactions[emoji] || 1) - 1); delete mine[key]; }
      else { msg.reactions[emoji] = (msg.reactions[emoji] || 0) + 1; mine[key] = true; }
      lsSet('reactions', mine);
      lsSet('salon', list.slice(0, MAX_SALON));
      logAction('reaction', emoji + ' · ' + String(msg.sig || '').slice(0, 20));
      renderAll();
      return true;
    });
  }
  function ranking() {
    var map = {};
    shares().forEach(function (s) {
      var k = s.sig || signature(s.cards);
      if (!map[k]) map[k] = { sig: k, name: s.name || 'Deck', count: 0, at: s.at };
      map[k].count++;
    });
    var out = [];
    for (var k in map) { if (Object.prototype.hasOwnProperty.call(map, k)) out.push(map[k]); }
    out.sort(function (a, b) { return b.count - a.count || String(b.at).localeCompare(a.at); });
    return out.slice(0, 6);
  }

  /* ------------------------------------------------------------------ */
  /* 510 · Réinitialisation propre                                        */
  /* ------------------------------------------------------------------ */
  function resetGenerator() {
    once('reset', function () {
      S.variants = [];
      S.theme = '';
      S.themed = [];
      S.balance = [];
      S.balanceDone = false;
      S.cmpA = '';
      S.cmpB = '';
      S.friend = '';
      syncDeck(true);
      logAction('reset', 'générateur réinitialisé (' + S.deck.length + ' cartes)');
      notify('Générateur réinitialisé — salon, favoris et diagnostic conservés.');
      renderAll();
      return true;
    });
  }

  /* ------------------------------------------------------------------ */
  /* 646 · Export diagnostic                                              */
  /* ------------------------------------------------------------------ */
  function download(name, content, type) {
    try {
      var blob = new Blob([content], { type: type + ';charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    } catch (e) {
      try { window.prompt('Copiez le diagnostic :', content); } catch (err) {}
    }
  }
  function diagnostic() {
    var cv = curve(S.deck), rc = roleCounts(S.deck);
    return {
      exporteLe: nowISO(), module: 'gb-generator-social', version: 1,
      source: S.demo ? 'demo-locale' : 'window.App',
      pontApp: !!App(), pontGB: !!GB(),
      deck: S.deck.map(function (k) { return { key: k, label: labelOf(k), elixir: elixir(k) }; }),
      courbe: cv, roles: rc, archetypes: archCounts(S.deck),
      variantes: S.variants.length, theme: S.theme || 'aucun',
      salonMessages: salon().length, partages: shares().length,
      classement: ranking(), journal: S.log, verrous: Object.keys(locks).length,
      stockage: 'clés préfixées ' + PREFIX
    };
  }
  function exportDiag(asText) {
    once('export', function () {
      var d = diagnostic(), stamp = Date.now();
      if (asText) {
        var lines = [
          'The Golden Beast — diagnostic du générateur social (local)',
          'Exporté le : ' + d.exporteLe,
          'Source : ' + d.source + ' · App:' + (d.pontApp ? 'oui' : 'non') + ' · GB:' + (d.pontGB ? 'oui' : 'non'),
          'Deck (' + d.deck.length + ') : ' + d.deck.map(function (c) { return c.label + ' (' + c.elixir + ')'; }).join(', '),
          'Courbe : ' + d.courbe.verdict + ' · moyenne ' + d.courbe.avg.toFixed(2),
          'Rôles : attaque ' + d.roles.attaque + ', défense ' + d.roles.defense + ', sorts ' + d.roles.sorts + ', bâtiments ' + d.roles.batiments + ', soutien ' + d.roles.soutien,
          'Variantes : ' + d.variantes + ' · thème : ' + d.theme,
          'Salon : ' + d.salonMessages + ' message(s) · partages : ' + d.partages,
          'Classement : ' + d.classement.map(function (r) { return r.name + ' ×' + r.count; }).join(' | '),
          'Journal récent :'
        ];
        d.journal.slice(0, 20).forEach(function (e) { lines.push('  ' + shortTime(e.at) + ' · ' + e.type + ' · ' + e.detail); });
        download('cr-gs-diagnostic-' + stamp + '.txt', lines.join('\n'), 'text/plain');
      } else {
        download('cr-gs-diagnostic-' + stamp + '.json', JSON.stringify(d, null, 2), 'application/json');
      }
      logAction('export', asText ? 'texte' : 'json');
      notify('Diagnostic exporté (local).');
      return true;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Rendu                                                                */
  /* ------------------------------------------------------------------ */
  function stat(label, value) { return '<span class="gb-gs-stat"><small>' + esc(label) + '</small><b>' + esc(value) + '</b></span>'; }
  function title(txt) { return '<div class="gb-gs-title">' + esc(txt) + '</div>'; }
  function bar(label, n, max, ok) {
    var pct = max > 0 ? Math.round(n / max * 100) : 0;
    return '<div class="gb-gs-bar"><span>' + esc(label) + '</span><i><em style="width:' + pct + '%"></em></i><b>' + n + '</b>' +
      (ok === undefined ? '' : '<u class="' + (ok ? 'ok' : 'ko') + '">' + (ok ? '✓' : '!') + '</u>') + '</div>';
  }
  function cardChips(keys) {
    if (!keys || !keys.length) return '<span class="gb-gs-empty">Aucune carte</span>';
    return keys.map(function (k) {
      return '<span class="gb-gs-chip" title="' + esc(labelOf(k)) + '">' + esc(labelOf(k)) + '<small>' + elixir(k) + '</small></span>';
    }).join('');
  }

  function renderWork() {
    var cv = curve(S.deck), rc = roleCounts(S.deck);
    var html = title('Deck de travail · ' + (S.demo ? 'démo locale' : 'window.App'));
    html += '<div class="gb-gs-cap"><b>' + S.deck.length + ' / 8 cartes</b><span>Moy. ' + cv.avg.toFixed(2) + ' el · ' + esc(cv.verdict) + '</span></div>';
    html += '<div class="gb-gs-chips">' + cardChips(S.deck) + '</div>';
    html += '<div class="gb-gs-toolrow">' +
      '<button type="button" data-act="sync">🔄 Relire</button>' +
      '<button type="button" data-act="reset">🧹 Réinitialiser</button>' +
      '<button type="button" data-act="favorite">⭐ Sauvegarder (1 clic)</button>' +
      '<button type="button" data-act="share">💬 Partager (salon local)</button>' +
      '</div>';
    html += '<div class="gb-gs-stats">' + stat('Attaque', rc.attaque) + stat('Défense', rc.defense) + stat('Sorts', rc.sorts) + stat('Bâtiments', rc.batiments) + stat('Soutien', rc.soutien) + '</div>';
    return html;
  }

  function renderVariants() {
    var html = title('501 · Variations intelligentes');
    html += '<div class="gb-gs-inline"><label>Nombre : <select data-ctl="variant-count">' +
      [3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (S.variantCount === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') +
      '</select></label><button type="button" data-act="variants">🎲 Générer</button></div>';
    if (!S.variants.length) return html + '<p class="gb-gs-empty">Générez 3 à 5 variantes modifiant 1 ou 2 cartes.</p>';
    html += '<div class="gb-gs-list">';
    S.variants.forEach(function (v, i) {
      html += '<div class="gb-gs-item"><b>V' + (i + 1) + ' · ' + v.avg.toFixed(2) + ' el</b>' +
        '<small>' + v.changes.map(function (ch) { return esc(labelOf(ch.from)) + ' → ' + esc(labelOf(ch.to)); }).join(' · ') + '</small>' +
        '<button type="button" data-act="variant-load" data-i="' + i + '">Charger</button></div>';
    });
    return html + '</div>';
  }

  function renderArchetypes() {
    var ac = archCounts(S.deck), fp = foePanel();
    var html = title('502 · Archétypes & réponse adverse');
    var maxArch = 1;
    ac.forEach(function (a) { if (a.count > maxArch) maxArch = a.count; });
    html += ac.length ? ac.map(function (a) { return bar(a.label, a.count, maxArch, true); }).join('')
      : '<p class="gb-gs-empty">Aucun archétype détecté pour ce deck.</p>';
    html += '<div class="gb-gs-inline"><label>Style adverse : <select data-ctl="foe">' +
      FOES.map(function (f) { return '<option value="' + f.id + '"' + (S.foe === f.id ? ' selected' : '') + '>' + esc(f.label) + '</option>'; }).join('') +
      '</select></label></div>';
    html += '<div class="gb-gs-advice"><b>Contre ' + esc(fp.foe.label) + '</b>' +
      fp.parts.map(function (p) { return '<span class="' + (p.ok ? 'ok' : 'ko') + '">' + (p.ok ? '✓' : '!') + ' ' + esc(p.label) + ' · ' + p.n + '</span>'; }).join('') +
      '<p>' + esc(fp.foe.tip) + '</p></div>';
    return html;
  }

  function renderThemes() {
    var html = title('503 · Mode deck à thème');
    html += '<div class="gb-gs-toolrow">' + THEMES.map(function (t) {
      return '<button type="button"' + (S.theme === t.id ? ' class="on"' : '') + ' data-act="theme" data-v="' + t.id + '">' + esc(t.label) + '</button>';
    }).join('') + '</div>';
    if (!S.themed.length) return html + '<p class="gb-gs-empty">Choisissez un thème pour proposer un deck local.</p>';
    var cv = curve(S.themed);
    html += '<div class="gb-gs-proposal"><b>' + esc((find(THEMES, function (t) { return t.id === S.theme; }) || {}).label || 'Thème') + '</b>' +
      '<small>' + S.themed.length + ' cartes · moy. ' + cv.avg.toFixed(2) + ' · ' + esc(cv.verdict) + ' · ' + synergies(S.themed) + ' synergie(s)</small>' +
      '<div class="gb-gs-chips">' + cardChips(S.themed) + '</div>' +
      '<button type="button" data-act="theme-load">Charger ce deck</button></div>';
    return html;
  }

  function renderCurve() {
    var cv = curve(S.deck);
    var cls = cv.verdict === 'équilibré' ? 'ok' : 'ko';
    var html = title('504 · Courbe élixir');
    html += '<div class="gb-gs-verdict ' + cls + '">' + esc(cv.verdict === 'vide' ? 'Deck vide' : ('Courbe ' + cv.verdict)) + ' · moyenne ' + cv.avg.toFixed(2) + '</div>';
    html += '<div class="gb-gs-curve">' + cv.buckets.map(function (n, i) {
      return bar((i + 1) + (i === 8 ? '+' : '') + ' el', n, cv.max, null);
    }).join('') + '</div>';
    return html;
  }

  function renderRoles() {
    var rc = roleCounts(S.deck), keys = ['attaque', 'defense', 'sorts', 'batiments', 'soutien'];
    var labels = { attaque: 'Attaque', defense: 'Défense', sorts: 'Sorts', batiments: 'Bâtiments', soutien: 'Soutien' };
    var max = 1;
    keys.forEach(function (k) { if (rc[k] > max) max = rc[k]; });
    return title('505 · Compteurs de rôles') + keys.map(function (k) {
      return bar(labels[k], rc[k], max, rc[k] > 0);
    }).join('');
  }

  function renderBalance() {
    var html = title('506 · Équilibrage automatique');
    html += '<div class="gb-gs-toolrow"><button type="button" data-act="balance">⚖️ Analyser / proposer</button></div>';
    if (!S.balanceDone) return html + '<p class="gb-gs-empty">Lancez l’analyse pour obtenir un ajustement si un rôle manque.</p>';
    if (!S.balance.length) return html + '<p class="gb-gs-ok">✓ Rôles et courbe déjà équilibrés.</p>';
    html += '<div class="gb-gs-list">' + S.balance.map(function (p, i) {
      return '<div class="gb-gs-item"><small>' + esc(p.reason) + '</small>' +
        '<b>' + esc(labelOf(p.from)) + ' → ' + esc(labelOf(p.to)) + '</b>' +
        '<button type="button" data-act="balance-apply" data-i="' + i + '">Appliquer</button></div>';
    }).join('') + '</div>';
    return html;
  }

  function renderCompare() {
    var sources = deckSources();
    function opts(sel) {
      return '<select data-ctl="cmp-' + sel + '"><option value="">— aucun —</option>' + sources.map(function (s) {
        return '<option value="' + esc(s.id) + '"' + (S['cmp' + sel.toUpperCase()] === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('') + '</select>';
    }
    var html = title('507 · Comparaison rapide (locale)');
    html += '<div class="gb-gs-compare-head"><label>A ' + opts('a') + '</label><label>B ' + opts('b') + '</label></div>';
    var ka = sourceKeys(S.cmpA), kb = sourceKeys(S.cmpB);
    if (!ka.length && !kb.length) return html + '<p class="gb-gs-empty">Choisissez deux decks à comparer.</p>';
    function col(keys, name) {
      if (!keys.length) return '<div class="gb-gs-col"><b>' + esc(name) + '</b><small>Aucun deck</small></div>';
      var cv = curve(keys), rc = roleCounts(keys);
      return '<div class="gb-gs-col"><b>' + esc(name) + '</b>' +
        '<small>' + keys.length + ' cartes · ' + cv.avg.toFixed(2) + ' el · ' + esc(cv.verdict) + '</small>' +
        '<small>A ' + rc.attaque + ' · D ' + rc.defense + ' · S ' + rc.sorts + ' · B ' + rc.batiments + '</small>' +
        '<div class="gb-gs-chips">' + cardChips(keys) + '</div></div>';
    }
    html += '<div class="gb-gs-compare">' + col(ka, 'Deck A') + col(kb, 'Deck B') + '</div>';
    var onlyA = ka.filter(function (k) { return kb.indexOf(k) < 0; });
    var onlyB = kb.filter(function (k) { return ka.indexOf(k) < 0; });
    html += '<div class="gb-gs-diff"><b>Δ A</b> ' + (onlyA.length ? esc(onlyA.map(labelOf).join(', ')) : '—') +
      '<br><b>Δ B</b> ' + (onlyB.length ? esc(onlyB.map(labelOf).join(', ')) : '—') + '</div>';
    return html;
  }

  function renderSalon() {
    var friends = onlineFriends(), msgs = salon(), rank = ranking(), sh = shares();
    var html = title('586-588 · Salon local, réactions & classement');
    html += '<div class="gb-gs-inline"><label>Ami en ligne : <select data-ctl="friend">' +
      '<option value="all"' + (!S.friend || S.friend === 'all' ? ' selected' : '') + '>Tout le salon</option>' +
      friends.map(function (n) { return '<option value="' + esc(n) + '"' + (S.friend === n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
      '</select></label><button type="button" data-act="share">📤 Partager ici</button></div>';
    html += '<p class="gb-gs-note">Salon 100 % local (aucun message n’est envoyé sur le réseau).</p>';
    if (!msgs.length) html += '<p class="gb-gs-empty">Aucun deck partagé dans le salon local.</p>';
    else html += '<div class="gb-gs-list">' + msgs.slice(0, 8).map(function (m) {
      var mine = lsGet('reactions', {}) || {};
      return '<div class="gb-gs-item"><b>' + esc(m.nick || 'Local') + (m.to ? ' → @' + esc(m.to) : '') + '</b>' +
        '<small>' + shortTime(m.at) + ' · ' + esc(m.name || 'Deck') + '</small>' +
        '<div class="gb-gs-chips">' + cardChips(m.cards || []) + '</div>' +
        '<div class="gb-gs-reactions">' + EMOJIS.map(function (em) {
          var n = (m.reactions && m.reactions[em]) || 0;
          return '<button type="button"' + (mine[m.id + ':' + em] ? ' class="on"' : '') + ' data-act="react" data-id="' + esc(m.id) + '" data-em="' + esc(em) + '">' + em + ' ' + n + '</button>';
        }).join('') + '</div></div>';
    }).join('') + '</div>';
    html += title('Classement interne des decks partagés') + '<div class="gb-gs-cap"><b>' + sh.length + ' partage(s)</b><span>sur cet appareil</span></div>';
    html += rank.length ? '<div class="gb-gs-list">' + rank.map(function (r, i) {
      return '<div class="gb-gs-item"><b>#' + (i + 1) + ' · ' + esc(r.name) + '</b><span class="gb-gs-count">×' + r.count + '</span></div>';
    }).join('') + '</div>' : '<p class="gb-gs-empty">Partagez un deck pour alimenter le classement.</p>';
    return html;
  }

  function renderDiag() {
    var d = diagnostic();
    var html = title('645-646 · Diagnostic local');
    html += '<div class="gb-gs-cap"><b>' + S.log.length + ' action(s)</b><span>' + Object.keys(locks).length + ' verrou(s) connu(s)</span></div>';
    html += '<div class="gb-gs-toolrow"><button type="button" data-act="export-json">📄 Export JSON</button><button type="button" data-act="export-txt">📝 Export texte</button></div>';
    html += S.log.length ? '<div class="gb-gs-list">' + S.log.slice(0, 12).map(function (e) {
      return '<div class="gb-gs-item"><small>' + shortTime(e.at) + '</small><b>' + esc(e.type) + '</b><span>' + esc(e.detail) + '</span></div>';
    }).join('') + '</div>' : '<p class="gb-gs-empty">Aucune action récente.</p>';
    html += '<p class="gb-gs-note">Source : ' + esc(d.source) + ' · clés ' + PREFIX + '· export sans réseau.</p>';
    return html;
  }

  function renderAll() {
    if (!root) return;
    var body = qs(root, '[data-slot="body"]');
    if (body) bodyScroll = body.scrollTop;
    var host = qs(root, '[data-slot="content"]');
    if (!host) return;
    host.innerHTML = renderWork() + renderVariants() + renderArchetypes() + renderThemes() +
      renderCurve() + renderRoles() + renderBalance() + renderCompare() + renderSalon() + renderDiag();
    body = qs(root, '[data-slot="body"]');
    if (body) body.scrollTop = bodyScroll;
  }

  /* ------------------------------------------------------------------ */
  /* Événements                                                           */
  /* ------------------------------------------------------------------ */
  function handleClick(e) {
    var t = closest(e.target, '[data-act]');
    if (!t || !root || !root.contains(t)) return;
    var act = t.getAttribute('data-act');
    var i = parseInt(t.getAttribute('data-i'), 10);
    var v = t.getAttribute('data-v') || '';
    if (act === 'toggle') { S.open = !S.open; togglePanel(); return; }
    if (act === 'close') { S.open = false; togglePanel(); return; }
    if (act === 'sync') { syncDeck(true); logAction('sync', S.deck.length + ' cartes'); notify('Deck relu depuis l’application.'); renderAll(); return; }
    if (act === 'reset') { resetGenerator(); return; }
    if (act === 'favorite') { once('favorite', saveQuick); return; }
    if (act === 'share') { shareDeck(); return; }
    if (act === 'variants') { once('variants', function () { buildVariants(); renderAll(); notify(S.variants.length + ' variante(s) prête(s).'); }); return; }
    if (act === 'variant-load' && !isNaN(i) && S.variants[i]) {
      S.deck = S.variants[i].keys.slice(); S.demo = true;
      logAction('variant-load', 'V' + (i + 1)); notify('Variante ' + (i + 1) + ' chargée dans le générateur.'); renderAll(); return;
    }
    if (act === 'theme') { once('theme:' + v, function () { S.theme = v; buildThemed(v); renderAll(); }); return; }
    if (act === 'theme-load') { if (S.themed.length) { S.deck = S.themed.slice(); S.demo = true; logAction('theme-load', S.theme); notify('Deck à thème chargé.'); renderAll(); } return; }
    if (act === 'balance') { once('balance', function () { analyzeBalance(); renderAll(); }); return; }
    if (act === 'balance-apply' && !isNaN(i) && S.balance[i]) {
      var p = S.balance[i], at = S.deck.indexOf(p.from);
      if (at < 0) { notify('La carte à remplacer n’est plus présente.'); return; }
      S.deck[at] = p.to;
      logAction('balance-apply', labelOf(p.from) + ' → ' + labelOf(p.to));
      S.balance.splice(i, 1);
      notify('Ajustement appliqué au deck de travail.'); renderAll(); return;
    }
    if (act === 'react') { react(t.getAttribute('data-id') || '', t.getAttribute('data-em') || ''); return; }
    if (act === 'export-json') { exportDiag(false); return; }
    if (act === 'export-txt') { exportDiag(true); return; }
  }
  function handleChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var ctl = t.getAttribute('data-ctl');
    if (!ctl) return;
    if (ctl === 'variant-count') { S.variantCount = clamp(parseInt(t.value, 10), 3, 5); }
    else if (ctl === 'foe') { S.foe = t.value || 'beatdown'; renderAll(); }
    else if (ctl === 'friend') { S.friend = t.value || 'all'; }
    else if (ctl === 'cmp-a') { S.cmpA = t.value || ''; renderAll(); }
    else if (ctl === 'cmp-b') { S.cmpB = t.value || ''; renderAll(); }
  }

  function togglePanel() {
    if (!root) return;
    toggleClass(qs(root, '[data-panel]'), 'gb-gs-hidden', !S.open);
    var btn = qs(root, '[data-act="toggle"]');
    if (btn) btn.setAttribute('aria-pressed', S.open ? 'true' : 'false');
    if (S.open) renderAll();
  }

  /* ------------------------------------------------------------------ */
  /* Cycle de vie                                                         */
  /* ------------------------------------------------------------------ */
  function isDecksActive() {
    var sec = document.querySelector('.screen[data-screen="decks"]');
    if (!sec || !sec.classList.contains('active')) return false;
    if (window.getComputedStyle && window.getComputedStyle(sec).display === 'none') return false;
    return true;
  }
  function buildDOM() {
    if (root && (root.isConnected || root.parentNode)) return;
    if (!document.body) return;
    root = document.createElement('div');
    root.className = 'gb-generator-social gb-gs-hidden';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Générateur social local');
    root.innerHTML =
      '<div class="gb-gs-launch" role="group" aria-label="Ouvrir le générateur social">' +
        '<button type="button" class="gb-gs-main" data-act="toggle" aria-pressed="false"><span aria-hidden="true">🎴</span> Générateur social</button>' +
      '</div>' +
      '<section class="gb-gs-panel gb-gs-hidden" data-panel aria-label="Générateur social local">' +
        '<header class="gb-gs-head"><b>🎴 Générateur social</b><button type="button" class="gb-gs-x" data-act="close" aria-label="Fermer">✕</button></header>' +
        '<div class="gb-gs-body" data-slot="body"><div class="gb-gs-content" data-slot="content"></div></div>' +
        '<footer class="gb-gs-foot"><button type="button" data-act="reset">🧹 Réinitialiser</button><button type="button" data-act="close">Fermer</button></footer>' +
      '</section>' +
      '<div class="gb-gs-note" data-slot="note" role="status"></div>';
    document.body.appendChild(root);
    on(root, 'click', handleClick);
    on(root, 'change', handleChange);
    on(document, 'keydown', function (e) {
      if ((e.key === 'Escape' || e.keyCode === 27) && S.open) { S.open = false; togglePanel(); }
    });
  }
  function syncVisibility() {
    if (syncBusy) return;
    syncBusy = true;
    try {
      var active = isDecksActive();
      if (active && !root) buildDOM();
      if (root) {
        var changed = active !== lastActive;
        lastActive = active;
        toggleClass(root, 'gb-gs-hidden', !active);
        if (!active && S.open) { S.open = false; togglePanel(); }
        else if (active && changed) renderAll();
      }
    } catch (e) {}
    syncBusy = false;
  }
  function init() {
    try { loadLog(); syncDeck(true); } catch (e) {}
    buildDOM();
    syncVisibility();
    if (window.MutationObserver) {
      var timer = null;
      new window.MutationObserver(function (records) {
        var changed = false;
        for (var i = 0; i < records.length; i++) {
          if (records[i].target && records[i].target.classList && records[i].target.classList.contains('screen')) { changed = true; break; }
        }
        if (!changed) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(syncVisibility, 0);
      }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }
    setInterval(syncVisibility, 1000);
    on(document, 'gb-decks-refresh', function () { if (S.open) renderAll(); });
    logAction('init', S.demo ? 'mode démo locale' : 'pont window.App actif');
  }
  if (document.readyState === 'loading') on(document, 'DOMContentLoaded', init);
  else init();

  window.__gbGeneratorSocialReady = true;
})();
