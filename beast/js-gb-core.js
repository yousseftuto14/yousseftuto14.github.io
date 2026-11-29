/* The Golden Beast — socle local : préférences, recherche universelle,
   audio et notification de mise à jour. Aucune donnée n'est envoyée. */
(function () {
  'use strict';

  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; });
  }
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }
  function get(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function del(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function text(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function setText(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) {}
  }

  /* Une seule touche Échap pour tous les ajouts locaux (ordre inverse). */
  var escapables = [];
  function onEsc(fn) { escapables.push(fn); }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    for (var i = escapables.length - 1; i >= 0; i--) {
      if (escapables[i]()) { e.preventDefault(); break; }
    }
  });
  function closeIfOpen(selector) {
    var el = $(selector);
    if (el && !el.classList.contains('hidden')) { el.classList.add('hidden'); return true; }
    return false;
  }
  function sig(cards) {
    return (cards || []).map(function (c) {
      var k = c && (c.key || c.name) || '';
      return (window.Engine && Engine.baseKey ? Engine.baseKey(k) : String(k).replace(/_(evo|hero)$/, ''));
    }).sort().join('|');
  }
  function reveal(el) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: document.body.classList.contains('reduce-motion') ? 'auto' : 'smooth', block: 'center' }); } catch (e) {}
    el.classList.add('gb-highlight');
    setTimeout(function () { el.classList.remove('gb-highlight'); }, 2400);
  }

  window.GB = {
    $: $, $$: $$, esc: esc, toast: toast, get: get, set: set, del: del,
    text: text, setText: setText, onEsc: onEsc, closeIfOpen: closeIfOpen,
    reveal: reveal, sig: sig
  };

  /* ---------- Application immédiate des préférences (avant le rendu) ---------- */
  var THEMES = ['royale-dark', 'light', 'golden'];
  var FONTS = ['90', '100', '110'];
  var theme = text('cr_theme', '');
  if (THEMES.indexOf(theme) < 0) { theme = 'golden'; setText('cr_theme', theme); }
  var fontScale = text('cr_font_scale', '100');
  if (FONTS.indexOf(fontScale) < 0) fontScale = '100';
  var contrast = text('cr_contrast', 'normal') === 'high' ? 'high' : 'normal';
  var reduceMotion = text('cr_reduce_motion', 'off') === 'on';

  function applyBodyPrefs() {
    document.body.dataset.theme = theme;
    FONTS.forEach(function (n) { document.body.classList.toggle('font-' + n, fontScale === n); });
    document.body.classList.toggle('contrast-high', contrast === 'high');
    document.body.classList.toggle('reduce-motion', reduceMotion);
  }
  applyBodyPrefs();

  /* ---------- Recherche universelle ---------- */
  function catalog() { return (window.CR_DATA || {}).catalog || []; }
  function frName(key) {
    var base = window.Engine ? Engine.baseKey(key) : String(key || '').replace(/_(evo|hero)$/, '');
    var name = (window.CR_FR || {})[key] || (window.CR_FR || {})[base] ||
      (catalog().find(function (c) { return Engine.key(c.name) === base; }) || {}).name || base;
    if (/_evo$/.test(key)) return name + ' Évolution';
    if (/_hero$/.test(key)) return name + ' Héros';
    return name;
  }
  function goTo(screen, target) {
    if (window.App && typeof App.go === 'function') App.go(screen);
    setTimeout(function () {
      var node = typeof target === 'function' ? target() : (typeof target === 'string' ? $(target) : target);
      reveal(node);
    }, 60);
  }
  function buildIndex() {
    var out = [];
    var icons = window.CR_ICONS || [];
    var champs = {};
    catalog().forEach(function (c) {
      if (c.rarity === 'champion') champs[Engine.key(c.name)] = true;
    });
    icons.forEach(function (c) {
      var k = c.key;
      out.push({ label: frName(k), kind: 'Carte', img: 'assets/cards/' + k + '.png',
        run: function () { goTo('decks', function () { return $('[data-k="' + k + '"]') || $('#card-picker'); }); } });
      if (c.evo) out.push({ label: frName(k + '_evo'), kind: 'Évolution', img: 'assets/cards/' + k + '_evo.png',
        run: function () { goTo('decks', function () { return $('[data-k="' + k + '_evo"]') || $('#card-picker'); }); } });
      if (c.hero) out.push({ label: frName(k + '_hero'), kind: 'Héros', img: 'assets/cards/' + k + '_hero.png',
        run: function () { goTo('decks', function () { return $('[data-k="' + k + '_hero"]') || $('#card-picker'); }); } });
      if (champs[k]) out.push({ label: frName(k) + ' · Champion', kind: 'Champion', img: 'assets/cards/' + k + '.png',
        run: function () { goTo('decks', function () { return $('[data-k="' + k + '"]') || $('#card-picker'); }); } });
    });
    var generated = (window.App && App.getGeneratedDecks && App.getGeneratedDecks()) || [];
    generated.forEach(function (d, i) {
      out.push({ label: d.name || 'Deck ' + (i + 1), kind: 'Deck généré',
        detail: (d.cards || []).map(function (c) { return frName(c.key); }).join(' · '),
        run: function () { goTo('decks', function () { return $$('.deck-card')[i] || $('#decks-results'); }); } });
    });
    Object.keys(window.STRATEGY_GUIDE || {}).forEach(function (key) {
      var g = STRATEGY_GUIDE[key];
      out.push({ label: g.label || key, kind: 'Deck conseillé',
        detail: 'Archétype · ' + (g.label || key),
        run: function () { goTo('decks', '#strategy-guide'); } });
    });
    [
      { label: 'Arènes 1v1 & 2v2', kind: 'Arène', target: '#arena-list' },
      { label: 'AMR League Royal', kind: 'Ligue', target: '.amr-card' },
      { label: 'Simulateur de points', kind: 'Arène', target: '#btn-standings-sim' }
    ].forEach(function (a) {
      out.push({ label: a.label, kind: a.kind, run: function () { goTo('arena', a.target); } });
    });
    $$('#arena-list [data-arena-id], #arena-list button').slice(0, 40).forEach(function (el) {
      var label = (el.textContent || '').trim().slice(0, 60);
      if (label) out.push({ label: label, kind: 'Arène', run: function () { goTo('arena', el); } });
    });
    var tools = [
      { label: 'Préférences d’affichage', kind: 'Outil', open: '#btn-prefs', fallback: '#sp-prefs' },
      { label: 'Sons et musique', kind: 'Outil', open: '#btn-sound' },
      { label: 'Mise à jour', kind: 'Outil', open: '#btn-updates' },
      { label: 'Flux local en direct', kind: 'Outil développeur', open: '#btn-dev-feed-toggle' },
      { label: 'Sélection souris', kind: 'Outil développeur', open: '#dev-select-rect' },
      { label: 'Vérifier les fichiers locaux', kind: 'Outil développeur', open: '#dev-asset-check' },
      { label: 'Grille d’alignement', kind: 'Outil développeur', open: '#dev-align-grid' }
    ];
    tools.forEach(function (t) {
      out.push({ label: t.label, kind: t.kind, run: function () {
        var b = $(t.open) || (t.fallback && $(t.fallback));
        if (!b) return toast('Outil indisponible sur cet appareil.');
        if (b.closest('#dev-panel') && $('#dev-panel').classList.contains('hidden')) {
          toast('Ouvrez d’abord le mode développeur.');
          return;
        }
        b.click();
      } });
    });
    $$('.bottom-nav [data-go]').forEach(function (b) {
      out.push({ label: (b.textContent || '').trim(), kind: 'Écran',
        run: function () { goTo(b.dataset.go, '.screen[data-screen="' + b.dataset.go + '"]'); } });
    });
    return out;
  }
  function renderResults(query) {
    var box = $('#universal-results');
    if (!box) return;
    var q = query.trim().toLocaleLowerCase('fr');
    if (!q) { box.innerHTML = '<div class="ur-empty">Tapez quelques lettres pour chercher partout dans l’application.</div>'; return; }
    var words = q.split(/\s+/);
    var matches = buildIndex().filter(function (item) {
      var hay = (item.label + ' ' + (item.detail || '') + ' ' + item.kind).toLocaleLowerCase('fr');
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    }).slice(0, 40);
    if (!matches.length) { box.innerHTML = '<div class="ur-empty">Aucun résultat pour « ' + esc(query) + ' ».</div>'; return; }
    box.innerHTML = matches.map(function (item, i) {
      return '<button type="button" data-result="' + i + '">' +
        (item.img ? '<img src="' + esc(item.img) + '" alt="" onerror="this.style.display=\'none\'">' : '') +
        '<span>' + esc(item.label) + (item.detail ? '<br><small>' + esc(item.detail.slice(0, 90)) + '</small>' : '') + '</span>' +
        '<span class="ur-kind">' + esc(item.kind) + '</span></button>';
    }).join('');
    box._matches = matches;
  }
  function closeSearch() {
    var box = $('#search-box');
    if (box) box.classList.add('hidden');
    var input = $('#universal-search');
    if (input) input.value = '';
  }
  function openSearch() {
    var box = $('#search-box');
    if (!box) return;
    box.classList.remove('hidden');
    renderResults('');
    var input = $('#universal-search');
    if (input) { input.focus(); input.select(); }
  }

  /* ---------- Audio : icône discrète, muet rapide, aperçus ---------- */
  function syncSoundIcon() {
    var btn = $('#btn-sound');
    if (!btn) return;
    var spOpen = $('#sound-panel') && !$('#sound-panel').classList.contains('hidden');
    var playing = !!(window.CRSound && CRSound.isMusicOn && CRSound.isMusicOn());
    btn.classList.toggle('is-live', spOpen || playing);
    btn.title = playing ? 'Musique en cours — réglages des sons' : 'Réglages des sons et de la musique';
  }
  function syncMuteButton() {
    var b = $('#sp-mute-all');
    if (!b) return;
    var muted = !!(window.CRSound && !CRSound.isMusicOn() && !CRSound.isSfxOn());
    b.setAttribute('aria-pressed', muted ? 'true' : 'false');
    b.textContent = muted ? '🔊 Tout réactiver' : '🔇 Tout couper';
  }

  /* ---------- Mise à jour : badge et changelog lisible ---------- */
  function cleanNote(line) {
    var s = String(line || '').replace(/\[[^\]]*\]/g, '').trim();
    if (/(\/api\/|\bdebug\b|\btoken\b|\binternal\b|\bbuild\b|\bpayload\b)/i.test(s)) return '';
    return s;
  }
  function loadManifest() {
    return fetch('version.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return {}; });
  }
  function refreshUpdateBadge(manifest) {
    var badge = $('#update-count');
    if (!badge) return;
    var version = String((manifest && manifest.version) || '').trim();
    var seen = text('cr_seen_version', '');
    var pending = version && seen && seen !== version ? 1 : 0;
    badge.textContent = pending > 99 ? '99+' : String(pending);
    badge.classList.toggle('hidden', pending === 0);
  }
  function refreshChangelog(manifest) {
    var box = $('#up-changelog');
    if (!box) return;
    var notes = ((manifest && manifest.releaseNotes) || []).map(cleanNote).filter(Boolean);
    box.innerHTML = notes.length
      ? '<b>Ce qui change</b><ul style="margin:6px 0;padding-left:18px">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
      : 'Les détails de cette version seront affichés ici dès qu’ils seront disponibles.';
  }

  /* ---------- Câblage au DOM ---------- */
  function init() {
    /* Préférences */
    function paintPrefs() {
      $$('[data-gb-theme]').forEach(function (b) { b.classList.toggle('active', b.dataset.gbTheme === theme); });
      $$('#gb-font-scale button').forEach(function (b) { b.classList.toggle('active', b.dataset.font === fontScale); });
      var c = $('#gb-contrast'); if (c) { c.setAttribute('aria-pressed', contrast === 'high' ? 'true' : 'false'); c.querySelector('span').textContent = contrast === 'high' ? 'ON' : 'OFF'; }
      var m = $('#gb-motion'); if (m) { m.setAttribute('aria-pressed', reduceMotion ? 'true' : 'false'); m.querySelector('span').textContent = reduceMotion ? 'ON' : 'OFF'; }
    }
    paintPrefs();
    $$('[data-gb-theme]').forEach(function (b) {
      b.addEventListener('click', function () {
        theme = b.dataset.gbTheme;
        setText('cr_theme', theme);
        applyBodyPrefs(); paintPrefs();
        toast('Thème appliqué sur cet appareil.');
      });
    });
    $$('#gb-font-scale button').forEach(function (b) {
      b.addEventListener('click', function () {
        fontScale = b.dataset.font;
        setText('cr_font_scale', fontScale);
        applyBodyPrefs(); paintPrefs();
        toast('Taille du texte : ' + fontScale + ' %.');
      });
    });
    var contrastBtn = $('#gb-contrast');
    if (contrastBtn) contrastBtn.addEventListener('click', function () {
      contrast = contrast === 'high' ? 'normal' : 'high';
      setText('cr_contrast', contrast); applyBodyPrefs(); paintPrefs();
    });
    var motionBtn = $('#gb-motion');
    if (motionBtn) motionBtn.addEventListener('click', function () {
      reduceMotion = !reduceMotion;
      setText('cr_reduce_motion', reduceMotion ? 'on' : 'off'); applyBodyPrefs(); paintPrefs();
    });
    function closePrefs() { return closeIfOpen('#prefs-panel'); }
    onEsc(closePrefs);
    var openPrefs = function () { $('#prefs-panel').classList.remove('hidden'); };
    var p1 = $('#btn-prefs'), p2 = $('#sp-prefs'), pc = $('#prefs-close');
    if (p1) p1.addEventListener('click', openPrefs);
    if (p2) p2.addEventListener('click', openPrefs);
    if (pc) pc.addEventListener('click', closePrefs);
    document.addEventListener('click', function (e) {
      var panel = $('#prefs-panel');
      if (!panel || panel.classList.contains('hidden')) return;
      if (panel.contains(e.target) || (e.target.closest && e.target.closest('#btn-prefs, #sp-prefs'))) return;
      panel.classList.add('hidden');
    });

    /* Recherche */
    var searchBtn = $('#btn-search');
    if (searchBtn) searchBtn.addEventListener('click', function () {
      if ($('#search-box').classList.contains('hidden')) openSearch(); else closeSearch();
    });
    var sc = $('#search-close');
    if (sc) sc.addEventListener('click', closeSearch);
    var input = $('#universal-search');
    if (input) input.addEventListener('input', function () { renderResults(input.value); });
    var results = $('#universal-results');
    if (results) results.addEventListener('click', function (e) {
      var b = e.target.closest('[data-result]');
      if (!b || !results._matches) return;
      var item = results._matches[Number(b.dataset.result)];
      closeSearch();
      if (item && typeof item.run === 'function') item.run();
    });
    document.addEventListener('click', function (e) {
      var box = $('#search-box');
      if (!box || box.classList.contains('hidden')) return;
      if (box.contains(e.target) || (e.target.closest && e.target.closest('#btn-search'))) return;
      closeSearch();
    });
    onEsc(function () { if (closeIfOpen('#search-box')) { var i = $('#universal-search'); if (i) i.value = ''; return true; } return false; });

    /* Audio */
    syncSoundIcon(); syncMuteButton();
    var sp = $('#sound-panel');
    if (sp && window.MutationObserver) {
      new MutationObserver(syncSoundIcon).observe(sp, { attributes: true, attributeFilter: ['class'] });
    }
    ['#btn-sound', '#sp-music', '#sp-clicks', '#sp-mute-all'].forEach(function (sel) {
      var el = $(sel); if (el) el.addEventListener('click', function () { setTimeout(function () { syncSoundIcon(); syncMuteButton(); }, 30); });
    });
    var mute = $('#sp-mute-all');
    if (mute) mute.addEventListener('click', function () {
      if (!window.CRSound) return;
      var muted = !CRSound.isMusicOn() && !CRSound.isSfxOn();
      if (muted) { CRSound.setMusic(true); CRSound.setSfx(true); toast('Son réactivé.'); }
      else { CRSound.setMusic(false); CRSound.setSfx(false); toast('Tout est coupé.'); }
    });
    $$('[data-preview]').forEach(function (b) {
      b.addEventListener('click', function () {
        var fn = window.CRSound && CRSound[b.dataset.preview];
        if (typeof fn === 'function') fn();
        else if (window.CRSound) CRSound.uiClick(b);
      });
    });
    setInterval(function () { syncSoundIcon(); syncMuteButton(); }, 4000);

    /* Mise à jour */
    loadManifest().then(function (manifest) {
      refreshUpdateBadge(manifest);
      refreshChangelog(manifest);
    });
    var bell = $('#btn-updates');
    if (bell) bell.addEventListener('click', function () { setTimeout(function () { loadManifest().then(refreshUpdateBadge); }, 120); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
