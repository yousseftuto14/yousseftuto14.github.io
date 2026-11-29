/* The Golden Beast — règle 145 : Radar de Synergie & Équilibre de Deck.
   ES5, local, sans réseau et sans statistiques officielles inventées.
   Les 4 axes sont calculés depuis Engine.analyzeDeck() et/ou le deck en cours. */
(function () {
  'use strict';

  if (window.__gbDeckRadarReady) return;

  var panel = null;
  var AXES = [
    { id: 'attack', label: 'Attaque / Pression', candidates: ['hog_rider', 'giant', 'miner', 'balloon'] },
    { id: 'ground', label: 'Défense Sol', candidates: ['valkyrie', 'tombstone', 'barbarians', 'knight'] },
    { id: 'air', label: 'Défense Air', candidates: ['musketeer', 'mega_minion', 'inferno_dragon', 'archers'] },
    { id: 'spells', label: 'Sorts / Contrôle', candidates: ['zap', 'fireball', 'poison', 'the_log'] }
  ];

  function arr(v) {
    if (Array.isArray(v)) return v;
    if (typeof v === 'number') return new Array(Math.max(0, v));
    if (v && typeof v === 'object') {
      var out = [], k;
      for (k in v) if (Object.prototype.hasOwnProperty.call(v, k)) out.push(v[k]);
      return out;
    }
    return [];
  }

  function currentDeck() {
    var App = window.App || {}, d = [];
    try { d = App.getDeckBuild ? App.getDeckBuild() : []; } catch (e) { d = []; }
    if (!d || !d.length) {
      try {
        var gs = App.getGeneratedDecks ? App.getGeneratedDecks() : [];
        if (gs && gs.length) d = gs[0].cards || gs[0].deck || gs[0] || [];
      } catch (e) { d = []; }
    }
    return arr(d);
  }

  function analysis(deck) {
    var E = window.Engine;
    if (!E || typeof E.analyzeDeck !== 'function') return {};
    try { return E.analyzeDeck(deck) || {}; } catch (e) { return {}; }
  }

  function values(a) {
    var attack = arr(a.attack).length + arr(a.wcs).length;
    var air = arr(a.air).length;
    var defense = arr(a.defense).length + arr(a.buildings).length;
    var ground = Math.max(0, defense - air);
    var spells = arr(a.spells).length;
    return { attack: attack, ground: ground, air: air, spells: spells };
  }

  function knownName(key) {
    var catalog = (window.CR_DATA && window.CR_DATA.catalog) || [];
    var icons = window.CR_ICONS || {};
    var i, id, item;
    for (id in icons) {
      if (!Object.prototype.hasOwnProperty.call(icons, id)) continue;
      if (icons[id] && icons[id].key === key) {
        for (i = 0; i < catalog.length; i++) {
          if (catalog[i] && String(catalog[i].id) === String(id)) return catalog[i].name || key;
        }
        return key;
      }
    }
    return key;
  }

  function suggestionFor(axis, deck) {
    var i, key, name;
    for (i = 0; i < axis.candidates.length; i++) {
      key = axis.candidates[i];
      if (deck.indexOf(key) < 0) {
        name = knownName(key);
        return name + ' (' + key + ')';
      }
    }
    return 'une carte adaptée du catalogue local';
  }

  function pct(n) { return Math.max(0, Math.min(100, Math.round((Number(n) || 0) / 3 * 100))); }

  function render() {
    if (!panel || !panel.isConnected) return;
    var deck = currentDeck();
    var a = analysis(deck);
    var v = values(a);
    var weakest = AXES[0], i, axis;
    for (i = 0; i < AXES.length; i++) {
      axis = AXES[i];
      if (v[axis.id] < v[weakest.id]) weakest = axis;
    }
    var html = '<h3>📡 Radar de Synergie &amp; Équilibre</h3>' +
      '<p class="gb-radar-note">Calcul local à partir du deck en cours ou du dernier deck généré — aucune statistique officielle.</p>' +
      '<div class="gb-radar-grid">';
    for (i = 0; i < AXES.length; i++) {
      axis = AXES[i];
      html += '<div class="gb-radar-axis"><div class="gb-radar-axis-head"><b>' + axis.label + '</b><span>' + pct(v[axis.id]) + '%</span></div>' +
        '<div class="gb-radar-bar"><i style="width:' + pct(v[axis.id]) + '%"></i></div></div>';
    }
    html += '</div><div class="gb-radar-suggestion"><b>Axe à renforcer :</b> ' + weakest.label + ' — suggestion locale : ' + suggestionFor(weakest, deck) + '.</div>';
    panel.innerHTML = html;
  }

  function ensure() {
    var screen = document.querySelector('.screen[data-screen="decks"]');
    if (!screen) return;
    if (panel && panel.isConnected) return;
    panel = document.createElement('section');
    panel.className = 'gb-deck-radar';
    panel.setAttribute('aria-label', 'Radar de synergie et équilibre du deck');
    var anchor = document.querySelector('#auto-decks');
    if (anchor && anchor.parentNode === screen && anchor.nextSibling) screen.insertBefore(panel, anchor.nextSibling);
    else screen.appendChild(panel);
    render();
  }

  function init() {
    ensure();
    if (window.MutationObserver) {
      new MutationObserver(ensure).observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener('gb-decks-refresh', render);
    setInterval(render, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.GBDeckRadar = { refresh: render };
  window.__gbDeckRadarReady = true;
})();
