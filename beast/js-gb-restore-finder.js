/* The Golden Beast — restauration locale du finder Tournois, Sélection cartes et outils dédiés (règle 142).
   Données explicitement marquées comme démonstration locale : aucune statistique officielle inventée. */
(function () {
  'use strict';
  if (window.__gbRestoreFinderReady) return;

  function el(sel, ctx) { try { return (ctx || document).querySelector(sel); } catch (e) { return null; } }
  function all(sel, ctx) { try { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); } catch (e) { return []; } }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function notify(msg) {
    var A = window.App;
    if (A && typeof A.notify === 'function') A.notify(msg);
  }
  function iconMap() {
    var m = {}, ic = window.CR_ICONS || {};
    Object.keys(ic).forEach(function (k) {
      var v = ic[k] || {};
      if (v.key) m[v.key] = v;
      if (v.name) m[v.name] = v;
    });
    return m;
  }
  function catalog() { return (window.CR_DATA && window.CR_DATA.catalog) || []; }
  function cardByName(name) {
    var list = catalog(), i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].name === name) return list[i];
    return null;
  }
  function cardByKey(key) {
    var list = catalog(), v = iconMap()[key] || {}, i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].name === v.name) return list[i];
    return null;
  }
  function deckLink(keys) {
    var ids = keys.map(function (k) { var c = cardByKey(k); return c ? c.id : ''; }).filter(Boolean);
    return 'https://link.clashroyale.com/deck/fr?deck=' + ids.join(';');
  }
  function avgElixir(keys) {
    var s = 0, n = 0;
    keys.forEach(function (k) { var c = cardByKey(k); if (c) { s += Number(c.elixirCost || 0); n++; } });
    return n ? (s / n).toFixed(1) : '—';
  }
  function deckCard(title, arch, keys, note, index) {
    return '<article class="gb-rf-card">' +
      '<div class="gb-rf-head"><b>' + esc(title) + '</b><span class="gb-rf-pill">' + esc(arch) + '</span><span class="gb-rf-pill">⚗ ' + avgElixir(keys) + '</span></div>' +
      '<div class="gb-rf-cards">' + keys.map(function (k) {
        var info = iconMap()[k] || {};
        var src = 'assets/cards/' + (info.key || k) + '.png';
        return '<img src="' + esc(src) + '" alt="' + esc(info.key || k) + '" loading="lazy">';
      }).join('') + '</div>' +
      '<div class="gb-rf-meta"><small>' + esc(note) + '</small><span><button type="button" data-gb-copy="' + index + '">Copier</button> ' +
      '<a class="gb-rf-pill" href="' + esc(deckLink(keys)) + '" target="_blank" rel="noopener">Ouvrir</a></span></div></article>';
  }

  var DEMO = [
    { title: 'Cycle rapide — démonstration locale', arch: 'Cycle', keys: ['archers', 'knight', 'ice_spirit', 'skeletons', 'hog_rider', 'musketeer', 'fireball', 'the_log'], note: 'Deck de démonstration locale — valeurs non officielles.' },
    { title: 'Contrôle — démonstration locale', arch: 'Contrôle', keys: ['valkyrie', 'musketeer', 'inferno_tower', 'zap', 'hog_rider', 'ice_golem', 'poison', 'skeletons'], note: 'Deck de démonstration locale — valeurs non officielles.' },
    { title: 'Beatdown — démonstration locale', arch: 'Beatdown', keys: ['giant', 'musketeer', 'baby_dragon', 'elixir_collector', 'zap', 'the_log', 'mega_minion', 'knight'], note: 'Deck de démonstration locale — valeurs non officielles.' },
    { title: 'Siège — démonstration locale', arch: 'Siège', keys: ['mortar', 'knight', 'archers', 'ice_spirit', 'fireball', 'the_log', 'skeletons', 'musketeer'], note: 'Deck de démonstration locale — valeurs non officielles.' }
  ];

  function renderFinder() {
    var list = el('#finder-list');
    if (!list) return;
    list.innerHTML = '<section class="gb-restore-finder" aria-label="Méta locale — démonstration">' +
      '<header><b>EXPLORATION MÉTA LOCALE</b><small>Démonstration locale — aucun taux de victoire officiel.</small></header>' +
      '<div class="gb-rf-grid">' + DEMO.map(function (d, i) { return deckCard(d.title, d.arch, d.keys, d.note, i); }).join('') + '</div></section>';
  }

  function filteredCards(cost, type) {
    var map = iconMap(), out = [];
    catalog().forEach(function (c) {
      if (!c) return;
      var v = map[c.name] || {}, costN = Number(c.elixirCost || 0);
      if (cost && costN !== cost) return;
      if (type === 'evo' && !v.evo) return;
      if (type === 'hero' && !v.hero) return;
      if (type === 'spell' && !/spell|sort/i.test(c.type || c.archetype || '')) return;
      out.push({ key: v.key || String(c.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_'), info: c, icon: v });
    });
    return out.slice(0, 36);
  }
  function renderSelection(cost, type) {
    var grid = el('#gb-rs-grid');
    if (!grid) return;
    grid.innerHTML = filteredCards(cost, type).map(function (x) {
      var src = 'assets/cards/' + x.key + '.png';
      return '<article class="gb-rs-card"><img src="' + esc(src) + '" alt="' + esc(x.info.name) + '" loading="lazy">' +
        '<b>' + esc(x.info.name) + '</b><span>⚗ ' + Number(x.info.elixirCost || 0) + (x.icon && x.icon.evo ? ' · Évo' : '') + (x.icon && x.icon.hero ? ' · Héros' : '') + '</span>' +
        '<button type="button" data-gb-add="' + esc(x.key) + '">Ajouter</button></article>';
    }).join('') || '<p>Aucune carte pour ce filtre.</p>';
  }
  function ensureSelection() {
    var sec = el('.screen[data-screen="decks"]');
    if (!sec || el('#gb-restore-selection')) return;
    var box = document.createElement('section');
    box.id = 'gb-restore-selection';
    box.className = 'gb-restore-select';
    box.innerHTML = '<header><b>SÉLECTION CARTES</b><small>Catalogue local filtrable — ajout au deck en un clic.</small></header>' +
      '<div class="gb-rs-filters" id="gb-rs-filters">' +
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-cost="' + n + '">' + (n ? n : 'Tous') + '</button>'; }).join('') +
      '<button type="button" data-type="evo">Évolution</button><button type="button" data-type="hero">Héros</button><button type="button" data-type="spell">Sorts</button></div>' +
      '<div class="gb-rs-grid" id="gb-rs-grid"></div>';
    sec.appendChild(box);
    renderSelection(0, '');
  }
  function ensureCollision() {
    var panel = el('#dev-panel');
    if (!panel || el('#gb-restore-collision')) return;
    var box = document.createElement('section');
    box.id = 'gb-restore-collision';
    box.className = 'gb-dev-collision';
    box.innerHTML = '<header><b>CONTRÔLE VISUEL</b><small>Détecteur de collisions — réservé au mode développeur.</small></header>' +
      '<button type="button" id="gb-run-collision">⊞ Vérifier les chevauchements</button>';
    panel.appendChild(box);
  }
  function ensureFinder() {
    document.body.classList.add('finder-restored');
    var tab = el('#finder-tabs button[data-view="finder"]');
    var panel = el('#finder-panel');
    if (tab) { tab.classList.remove('hidden'); tab.setAttribute('aria-hidden', 'false'); }
    if (panel && panel.classList.contains('hidden')) panel.classList.remove('hidden');
  }
  function boot() {
    document.body.classList.add('finder-restored');
    var rs = el('#rs-pro');
    if (rs) {
      rs.setAttribute('role', 'button');
      rs.setAttribute('tabindex', '0');
      rs.title = 'Accueil The Golden Beast';
      rs.addEventListener('click', function () { if (window.App && App.go) App.go('home'); });
    }
    var refresh = el('#btn-finder-refresh');
    if (refresh && !refresh.__gbBound) {
      refresh.__gbBound = true;
      refresh.addEventListener('click', function () { renderFinder(); notify('Méta locale actualisée (démonstration locale).'); });
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var copy = t.getAttribute('data-gb-copy');
      if (copy !== null) {
        var d = DEMO[Number(copy)];
        if (d) {
          var link = deckLink(d.keys);
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).catch(function () {});
          notify('Lien du deck copié : ' + d.title);
        }
      }
      var add = t.getAttribute('data-gb-add');
      if (add) {
        var tile = el('#card-picker [data-key="' + add + '"]');
        if (tile) tile.click();
        else notify('Carte disponible dans le catalogue local : ' + add);
      }
      var cost = t.getAttribute('data-cost');
      var type = t.getAttribute('data-type');
      if (cost !== null || type) {
        all('#gb-rs-filters button').forEach(function (b) { b.classList.remove('active'); });
        t.classList.add('active');
        renderSelection(cost ? Number(cost) : 0, type || '');
      }
      if (t.id === 'gb-run-collision') {
        var orig = el('.gb-builder-adv [data-act="toggle-collisions"]');
        if (orig) orig.click(); else notify('Contrôle de collision indisponible sur cette vue.');
      }
    });
    ensureFinder();
    renderFinder();
    ensureSelection();
    ensureCollision();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    ensureFinder();
    ensureSelection();
    ensureCollision();
    if (!el('#finder-list') || !el('#gb-rs-grid')) {
      if (tries > 20) clearInterval(timer);
    }
  }, 700);
  window.GBRestoreFinder = { refresh: function () { renderFinder(); renderSelection(0, ''); } };
  window.__gbRestoreFinderReady = true;
})();
