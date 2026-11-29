/* The Golden Beast — outils decks locaux (lot 3).
   Ajoute : remplacement de case, diagnostic lisible, comparateur,
   favoris / historique / notes. Les liens officiels existants restent intacts. */
(function () {
  'use strict';
  var GB = window.GB;
  if (!GB) return;
  var $ = GB.$, $$ = GB.$$, esc = GB.esc;

  function decks() { return (window.App && App.getGeneratedDecks && App.getGeneratedDecks()) || []; }
  function base(k) { return window.Engine ? Engine.baseKey(k || '') : String(k || '').replace(/_(evo|hero)$/, ''); }
  function label(k) {
    var b = base(k);
    var n = (window.CR_FR || {})[k] || (window.CR_FR || {})[b] ||
      ((window.CR_DATA || {}).catalog || []).filter(function (c) { return Engine.key(c.name) === b; }).map(function (c) { return c.name; })[0] || b;
    if (/_evo$/.test(k)) return n + ' Évolution';
    if (/_hero$/.test(k)) return n + ' Héros';
    return n;
  }
  function frRole(r) {
    return ({ win_condition: 'win condition', air_defense: 'défense anti-air', defense: 'défense',
      building: 'bâtiment', spell: 'sort', tank: 'tank', support: 'soutien', chip: 'chip', cycle: 'cycle' })[r] || r;
  }

  /* ---------- Remplacement d'une case du deck builder ---------- */
  function candidatesFor(key) {
    var b = base(key), rule = Engine.rule(b), roles = rule.r || [], elixir = Engine.elixir(b);
    var inDeck = (window.App && App.getDeckBuild && App.getDeckBuild()) || [];
    var used = {};
    inDeck.forEach(function (k) { used[base(k)] = true; });
    var out = [];
    (window.CR_ICONS || []).forEach(function (ic) {
      if (used[ic.key] || ic.key === b) return;
      var r = Engine.rule(ic.key), shared = (r.r || []).filter(function (x) { return roles.indexOf(x) >= 0; });
      var diff = Math.abs(Engine.elixir(ic.key) - elixir);
      if (!shared.length && diff > 1) return;
      out.push({ key: ic.key, name: label(ic.key), elixir: Engine.elixir(ic.key), shared: shared.length, diff: diff });
    });
    out.sort(function (a, b2) { return b2.shared - a.shared || a.diff - b2.diff || a.name.localeCompare(b2.name, 'fr'); });
    return out.slice(0, 40);
  }
  function closeReplacement() { return GB.closeIfOpen('#replacement-panel'); }
  GB.onEsc(closeReplacement);
  function openReplacement(key) {
    var panel = $('#replacement-panel');
    if (!panel) return;
    var t = $('#replacement-title');
    if (t) t.textContent = 'Remplacer ' + label(key);
    var list = $('#replacement-list');
    var items = candidatesFor(key);
    if (list) list.innerHTML = items.length ? items.map(function (c) {
      return '<button type="button" data-replace="' + esc(c.key) + '">' +
        '<img src="assets/cards/' + esc(c.key) + '.png" alt="" onerror="this.style.display=\'none\'">' +
        '<span>' + esc(c.name) + '</span><small>' + c.elixir + ' el</small></button>';
    }).join('') : '<div class="ur-empty">Aucune candidate disponible avec ces cartes.</div>';
    panel.dataset.sourceKey = key;
    panel.classList.remove('hidden');
  }
  var rp = $('#replacement-panel');
  if (rp) rp.addEventListener('click', function (e) {
    if (e.target === rp) closeReplacement();
  });
  var rc = $('#replacement-close');
  if (rc) rc.addEventListener('click', closeReplacement);
  var rr = $('#replacement-remove');
  if (rr) rr.addEventListener('click', function () {
    var panel = $('#replacement-panel');
    var source = panel && panel.dataset ? panel.dataset.sourceKey : '';
    var ok = window.App && App.removeDeckCard && App.removeDeckCard(source);
    closeReplacement();
    if (ok) GB.toast('Carte retirée du deck — surlignage effacé.');
  });
  var rl = $('#replacement-list');
  if (rl) rl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-replace]');
    if (!b) return;
    var source = ($('#replacement-panel') || {}).dataset ? $('#replacement-panel').dataset.sourceKey : '';
    var ok = window.App && App.replaceDeckCard && App.replaceDeckCard(source, b.dataset.replace);
    closeReplacement();
    if (ok) GB.toast('Carte remplacée : ' + label(b.dataset.replace));
    else GB.toast('Remplacement refusé par les limites officielles.');
  });
  var builder = $('#deck-builder');
  if (builder) builder.addEventListener('click', function (e) {
    var cell = e.target.closest('.deck-cell[data-k]');
    if (!cell) return;
    /* On remplace le retrait direct par le petit panneau de substitution. */
    e.stopPropagation();
    openReplacement(cell.dataset.k);
  }, true);

  /* ---------- Diagnostic complet et lisible ---------- */
  function diagnosticHTML(cards) {
    if (cards.length < 2) return '';
    var bases = cards.map(function (c) { return base(c); });
    var avg = bases.reduce(function (s, k) { return s + Engine.elixir(k); }, 0) / bases.length;
    var curve = [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) {
      return '<span>' + n + ' el : <b>' + bases.filter(function (k) { return Engine.elixir(k) === n; }).length + '</b></span>';
    }).join(' · ');
    var hasRole = function (r) { return bases.filter(function (k) { return (Engine.rule(k).r || []).indexOf(r) >= 0; }).length; };
    var air = hasRole('air_defense');
    var ground = bases.filter(function (k) {
      var r = Engine.rule(k).r || [];
      return r.indexOf('building') >= 0 || r.indexOf('defense') >= 0 || r.indexOf('tank') >= 0 || r.indexOf('win_condition') >= 0;
    }).length;
    var spells = bases.filter(function (k) { return Engine.has(k, 'spell'); });
    var light = spells.filter(function (k) { return Engine.elixir(k) <= 3; }).length;
    var heavy = spells.filter(function (k) { return Engine.elixir(k) >= 4; }).length;
    var weak = [];
    Engine.weaknessesFor(bases).forEach(function (w) { weak.push(frRole(w)); });
    if (!hasRole('win_condition')) weak.push('aucune win condition');
    if (!spells.length) weak.push('aucun sort');
    if (!air) weak.push('peu de réponses anti-air');
    if (avg > 4.2) weak.push('coût moyen élevé');
    if (light < 1 && spells.length) weak.push('pas de sort léger');
    weak = weak.filter(function (w, i) { return weak.indexOf(w) === i; }).slice(0, 8);
    return '<div id="gb-diagnostic" class="gb-diagnostic">' +
      '<div class="gb-diag-row"><b>Coût moyen</b> — ' + avg.toFixed(2) + ' élixir. ' +
      (avg <= 3.6 ? 'Le cycle est fluide.' : avg <= 4.2 ? 'Le cycle reste correct.' : 'Le deck peut manquer de réactivité.') + '</div>' +
      '<div class="gb-diag-row"><b>Courbe</b> — ' + curve + '</div>' +
      '<div class="gb-diag-row"><b>Couverture air</b> — ' + air + ' carte(s) anti-air. <b>Couverture sol</b> — ' + ground + ' carte(s) capables de défendre au sol.</div>' +
      '<div class="gb-diag-row"><b>Sorts</b> — ' + spells.length + ' sort(s) : ' + light + ' léger(s) (1-3 el), ' + heavy + ' lourd(s) (4+ el).</div>' +
      '<div class="gb-diag-row"><b>Points faibles</b> — ' + (weak.length ? esc(weak.join(', ')) : 'aucun point faible majeur repéré.') + '</div>' +
      '</div>';
  }
  function paintDiagnostic() {
    var out = $('#deck-analysis');
    if (!out) return;
    var build = (window.App && App.getDeckBuild && App.getDeckBuild()) || [];
    var stamp = build.join('|');
    var old = $('#gb-diagnostic');
    /* Garde-fou : on ne réécrit que si le tableau 8 cartes a réellement changé. */
    if (old && old.dataset.build === stamp) return;
    if (old) old.remove();
    var html = diagnosticHTML(build);
    if (!html) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = html;
    var node = wrap.firstChild;
    node.dataset.build = stamp;
    out.appendChild(node);
  }
  var analysisBox = $('#deck-analysis');
  if (analysisBox && window.MutationObserver) {
    var diagBusy = false;
    new MutationObserver(function () {
      if (diagBusy) return;
      diagBusy = true;
      paintDiagnostic();
      diagBusy = false;
    }).observe(analysisBox, { childList: true });
  }
  paintDiagnostic();
  /* Recalcule aussi quand le tableau 8 cartes change sans toucher au diagnostic. */
  var builderBox = $('#deck-builder');
  if (builderBox && window.MutationObserver) new MutationObserver(paintDiagnostic).observe(builderBox, { childList: true });

  /* ---------- Favoris, historique et notes ---------- */
  function favs() { return GB.get('cr_deck_favorites', []); }
  function notes() { return GB.get('cr_deck_notes', {}); }
  function history() { return GB.get('cr_deck_history', []); }
  function recordHistory() {
    var list = history().slice();
    decks().forEach(function (d) {
      var s = GB.sig(d.cards);
      if (list.some(function (x) { return x.sig === s; })) return;
      list.unshift({ sig: s, name: d.name || 'Deck', cards: (d.cards || []).map(function (c) { return c.key; }), at: new Date().toISOString() });
    });
    GB.set('cr_deck_history', list.slice(0, 60));
  }
  var noteTarget = null;
  function closeNote() { noteTarget = null; return GB.closeIfOpen('#note-modal'); }
  GB.onEsc(closeNote);
  var noteModal = $('#note-modal');
  if (noteModal) noteModal.addEventListener('click', function (e) { if (e.target === noteModal) closeNote(); });
  var noteClose = $('#note-close');
  if (noteClose) noteClose.addEventListener('click', closeNote);
  var noteSave = $('#note-save');
  if (noteSave) noteSave.addEventListener('click', function () {
    if (!noteTarget) return;
    var all = notes();
    var value = ($('#note-text') || {}).value || '';
    if (value.trim()) all[noteTarget] = value; else delete all[noteTarget];
    GB.set('cr_deck_notes', all);
    closeNote();
    paintDeckTools();
    GB.toast('Note enregistrée sur cet appareil.');
  });
  function openNote(s, name) {
    noteTarget = s;
    var t = $('#note-title'); if (t) t.textContent = 'Note — ' + name;
    var area = $('#note-text'); if (area) area.value = notes()[s] || '';
    $('#note-modal').classList.remove('hidden');
  }

  var compareTarget = null;
  function closeCompare() { compareTarget = null; return GB.closeIfOpen('#compare-modal'); }
  GB.onEsc(closeCompare);
  var cmpModal = $('#compare-modal');
  if (cmpModal) cmpModal.addEventListener('click', function (e) { if (e.target === cmpModal) closeCompare(); });
  var cmpClose = $('#compare-close');
  if (cmpClose) cmpClose.addEventListener('click', closeCompare);
  function deckStats(d) {
    var keys = (d.cards || []).map(function (c) { return c.key; });
    var avg = keys.length ? keys.reduce(function (s, k) { return s + Engine.elixir(k); }, 0) / keys.length : 0;
    return { avg: avg, air: keys.filter(function (k) { return Engine.has(k, 'air_defense'); }).length,
      spells: keys.filter(function (k) { return Engine.has(k, 'spell'); }).length,
      wc: keys.filter(function (k) { return Engine.isWC(k); }).length };
  }
  function renderCompare() {
    var sel = $('#compare-select'), view = $('#compare-view');
    if (!sel || !view || compareTarget === null) return;
    var all = decks(), other = all[Number(sel.value)];
    var a = all[compareTarget];
    if (!a || !other) { view.innerHTML = '<p class="gb-modal-note">Ce deck n’est plus disponible.</p>'; return; }
    var col = function (d, title) {
      var s = deckStats(d);
      var link = window.App && App.deckLink ? App.deckLink(d.cards) : '';
      return '<div class="compare-col"><h4>' + esc(title) + ' — ' + esc(d.name || 'Deck') + '</h4>' +
        '<p>' + esc(d.cards.length) + ' cartes · ' + s.avg.toFixed(2) + ' el · score ' + esc(d.score || '—') + '/100</p>' +
        '<p>Win condition : ' + s.wc + ' · Anti-air : ' + s.air + ' · Sorts : ' + s.spells + '</p>' +
        '<div class="compare-cards">' + (d.cards || []).map(function (c) {
          return '<img src="assets/cards/' + esc((c.key || '') + (c.variant || '')) + '.png" alt="' + esc(label(c.key)) + '" onerror="this.src=\'assets/cards/' + esc(c.key) + '.png\';this.onerror=null">';
        }).join('') + '</div>' +
        (link ? '<p><a href="' + esc(link) + '" target="_blank" rel="noopener">Ouvrir dans Clash Royale</a></p>' : '') +
        '</div>';
    };
    view.innerHTML = col(a, 'Deck A') + col(other, 'Deck B');
  }
  function openCompare(index) {
    var all = decks();
    if (all.length < 2) { GB.toast('Générez au moins deux decks pour les comparer.'); return; }
    compareTarget = index;
    var sel = $('#compare-select');
    if (sel) {
      sel.innerHTML = all.map(function (d, i) {
        return '<option value="' + i + '">' + esc(d.name || ('Deck ' + (i + 1))) + '</option>';
      }).join('');
      sel.value = String((index + 1) % all.length);
    }
    renderCompare();
    $('#compare-modal').classList.remove('hidden');
  }
  var cmpSel = $('#compare-select');
  if (cmpSel) cmpSel.addEventListener('change', renderCompare);

  var historyBox = null;
  function closeHistory() { return GB.closeIfOpen('#gb-history-box'); }
  function openHistory() {
    if (!historyBox) {
      historyBox = document.createElement('section');
      historyBox.id = 'gb-history-box';
      historyBox.className = 'gb-panel';
      historyBox.setAttribute('role', 'dialog');
      historyBox.setAttribute('aria-label', 'Historique des decks');
      historyBox.style.left = 'auto';
      historyBox.style.right = '14px';
      historyBox.innerHTML = '<div class="gb-panel-head"><b>🕘 Historique des decks</b><button id="gb-history-close" aria-label="Fermer">✕</button></div><div id="gb-history-list"></div>';
      document.body.appendChild(historyBox);
      historyBox.addEventListener('click', function (e) { if (e.target.id === 'gb-history-close') closeHistory(); });
      GB.onEsc(closeHistory);
    }
    var list = history();
    $('#gb-history-list').innerHTML = list.length ? list.map(function (h) {
      return '<div class="advice"><i>·</i><b>' + esc(h.name) + '</b> — ' + esc((h.at || '').slice(0, 16).replace('T', ' ')) + '</div>';
    }).join('') : '<p class="gb-modal-note">Aucun deck généré pour le moment.</p>';
    historyBox.classList.remove('hidden');
  }

  /* ---------- Décoration des cartes générées ---------- */
  function paintDeckTools() {
    var box = $('#decks-results');
    if (!box) return;
    var cards = $$('#decks-results .deck-card');
    var fav = favs(), noteMap = notes();
    cards.forEach(function (card, i) {
      card.dataset.gbIndex = String(i);
      if (card.dataset.gbDecorated === '1') return;
      card.dataset.gbDecorated = '1';
      var actions = card.querySelector('.deck-actions');
      if (!actions) return;
      var tools = document.createElement('div');
      tools.className = 'gb-deck-tools';
      actions.appendChild(tools);
      tools.innerHTML = '<button type="button" data-gb-compare>⚖️ Comparer</button>' +
        '<button type="button" data-gb-fav>☆ Favori</button>' +
        '<button type="button" data-gb-note>📝 Note</button>';
      var s = GB.sig(decks()[i] && decks()[i].cards);
      tools.dataset.sig = s;
      var favBtn = tools.querySelector('[data-gb-fav]');
      var hasFav = fav.indexOf(s) >= 0;
      favBtn.textContent = hasFav ? '★ Retirer' : '☆ Favori';
      favBtn.classList.toggle('on', hasFav);
      var noteBtn = tools.querySelector('[data-gb-note]');
      if (noteMap[s]) noteBtn.classList.add('on');
    });
    var count = $('#gen-count');
    if (count && !$('#gb-history-btn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'gb-history-btn'; b.className = 'btn tiny';
      b.textContent = '🕘 Historique';
      count.parentNode.insertBefore(b, count.nextSibling);
    }
  }
  function onDeckActions(e) {
    var b = e.target.closest('[data-gb-compare], [data-gb-fav], [data-gb-note]');
    if (!b) return;
    var card = b.closest('.deck-card');
    if (!card) return;
    var index = Number(card.dataset.gbIndex || 0);
    var d = decks()[index];
    if (!d) return;
    var s = GB.sig(d.cards);
    if (b.hasAttribute('data-gb-compare')) openCompare(index);
    else if (b.hasAttribute('data-gb-fav')) {
      var fav = favs();
      if (fav.indexOf(s) >= 0) { fav = fav.filter(function (x) { return x !== s; }); GB.toast('Deck retiré des favoris.'); }
      else { fav.push(s); GB.toast('Deck ajouté aux favoris.'); }
      GB.set('cr_deck_favorites', fav.slice(-80));
      paintDeckTools();
    } else openNote(s, d.name || 'Deck');
  }
  var results = $('#decks-results');
  if (results) {
    results.addEventListener('click', onDeckActions);
    if (window.MutationObserver) {
      new MutationObserver(function () { recordHistory(); paintDeckTools(); }).observe(results, { childList: true });
    }
  }
  recordHistory();
  paintDeckTools();

  var histBtn = $('#gb-history-btn');
  if (histBtn) histBtn.addEventListener('click', openHistory);
  /* Le bouton est créé après coup : on délègue depuis le document. */
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#gb-history-btn')) openHistory();
  });
  document.addEventListener('gb-decks-refresh', function () { recordHistory(); paintDeckTools(); paintDiagnostic(); });
})();
