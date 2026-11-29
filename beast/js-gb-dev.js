/* The Golden Beast — outils développeur locaux (lot 6).
   Tout est local, sauf les deux actions AMR qui délèguent au gestionnaire
   existing de app.js (jeton + confirmation + rafraîchissement des vues). */
(function () {
  'use strict';
  var GB = window.GB;
  if (!GB) return;
  var $ = GB.$, $$ = GB.$$, esc = GB.esc;

  /* ---------- Générer le prompt à partir de la sélection ---------- */
  var rectPrompt = $('#rect-prompt');
  if (rectPrompt) rectPrompt.addEventListener('click', async function () {
    var raw = '';
    try { raw = localStorage.getItem('cr_rect_selection') || ''; } catch (e) {}
    var data = null;
    try { data = JSON.parse(raw); } catch (e) {}
    if (!data) { GB.toast('Aucune sélection enregistrée : tracez d’abord une zone.'); return; }
    var p = data.page || {}, v = data.viewport || {};
    var elements = (data.elements || []).slice(0, 8).join(', ') || 'aucun élément identifié';
    var text = 'Contexte The Golden Beast — zone ciblée\n' +
      'Zone (page) : x=' + (p.x || 0) + ', y=' + (p.y || 0) + ', largeur=' + (p.width || 0) + ', hauteur=' + (p.height || 0) + ' px.\n' +
      'Affichage : ' + (v.width || 0) + '×' + (v.height || 0) + ' px ( zoom ' + (v.dpr || 1) + ' ).\n' +
      'Éléments visés : ' + elements + '.\n' +
      'Demande : repérer précisément cette zone de l’interface, expliquer son rôle et proposer une modification ciblée sans déplacer les autres éléments.\n' +
      'Capture faite le ' + String(data.at || new Date().toISOString()).slice(0, 19).replace('T', ' ') + '.';
    try {
      await navigator.clipboard.writeText(text);
      GB.toast('Prompt de sélection copié.');
    } catch (e) {
      window.prompt('Copiez ce contexte :', text);
    }
  });

  /* ---------- Filtre du flux local (les lignes se masquent, la boîte ne bouge pas) ---------- */
  var FILTER_TERMS = {
    audit: ['audit', 'vérif', 'verif', 'contrôle', 'controle'],
    fichiers: ['fichier', '.json', '.js', '.css', '.html', 'asset'],
    decks: ['deck', 'carte', 'évolution', 'evolution', 'héros', 'heros'],
    audio: ['audio', 'son', 'musique', 'weba'],
    notifications: ['notification', 'notif', 'message', 'mise à jour'],
    erreurs: ['erreur', 'error', 'fail', 'échec', 'exception']
  };
  function applyFeedFilter() {
    var sel = $('#dev-feed-filter'), steps = $('#dev-feed-steps');
    if (!sel || !steps) return;
    var mode = sel.value || 'all';
    var terms = FILTER_TERMS[mode] || [];
    $$('#dev-feed-steps li').forEach(function (li) {
      if (li.classList.contains('df-empty')) return;
      var hay = (li.textContent || '').toLowerCase();
      var visible = mode === 'all' || terms.some(function (t) { return hay.indexOf(t) >= 0; });
      li.classList.toggle('hidden', !visible);
    });
  }
  var feedFilter = $('#dev-feed-filter');
  if (feedFilter) {
    feedFilter.addEventListener('change', applyFeedFilter);
    if (window.MutationObserver) {
      var steps = $('#dev-feed-steps');
      if (steps) new MutationObserver(applyFeedFilter).observe(steps, { childList: true });
    }
  }

  /* ---------- Grille d'alignement temporaire ---------- */
  function closeGrid() {
    if (!document.body.classList.contains('align-grid')) return false;
    document.body.classList.remove('align-grid');
    var b = $('#dev-align-grid'); if (b) b.setAttribute('aria-pressed', 'false');
    return true;
  }
  var gridBtn = $('#dev-align-grid');
  if (gridBtn) gridBtn.addEventListener('click', function () {
    if (closeGrid()) return;
    document.body.classList.add('align-grid');
    gridBtn.setAttribute('aria-pressed', 'true');
    GB.toast('Grille activée — même bouton ou Échap pour la retirer.');
  });
  GB.onEsc(closeGrid);

  /* ---------- Testeur de notification ---------- */
  function closeNotif() { return GB.closeIfOpen('#notif-tester'); }
  GB.onEsc(closeNotif);
  var notifBtn = $('#dev-notif-test');
  if (notifBtn) notifBtn.addEventListener('click', function () { $('#notif-tester').classList.remove('hidden'); });
  var notifClose = $('#notif-close');
  if (notifClose) notifClose.addEventListener('click', closeNotif);
  var notifModal = $('#notif-tester');
  if (notifModal) notifModal.addEventListener('click', function (e) { if (e.target === notifModal) closeNotif(); });
  $$('[data-notif-style]').forEach(function (b) {
    b.addEventListener('click', function () {
      var box = $('#notif-preview');
      if (!box) return;
      box.classList.toggle('client', b.dataset.notifStyle === 'client');
      box.innerHTML = b.dataset.notifStyle === 'client'
        ? '<b>Nouveautés disponibles</b><br>La mise à jour est prête. Ouvrez le panneau pour voir les changements.'
        : '<b>Message du clan</b><br>Le développeur a publié une nouvelle information pour les membres.';
    });
  });

  /* ---------- Vérification des fichiers locaux ---------- */
  var ASSETS = ['version.json', 'audio/golden-beast-ambient.weba', 'travail_live.json'];
  async function checkAsset(url) {
    try {
      var r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (r.ok) return true;
      if (r.status === 405 || r.status === 403 || r.status === 501) {
        var r2 = await fetch(url, { cache: 'no-store', headers: { Range: 'bytes=0-0' } });
        return r2.ok || r2.status === 206;
      }
      return false;
    } catch (e) { return false; }
  }
  var assetBtn = $('#dev-asset-check');
  if (assetBtn) assetBtn.addEventListener('click', async function () {
    var out = $('#dev-asset-result');
    if (!out) return;
    out.innerHTML = '<span class="pill">Vérification en cours…</span>';
    var results = await Promise.all(ASSETS.map(function (u) { return checkAsset(u); }));
    out.innerHTML = ASSETS.map(function (u, i) {
      return '<span class="pill ' + (results[i] ? 'green' : 'red') + '">' + (results[i] ? 'OK' : 'FAIL') + ' · ' + esc(u) + '</span>';
    }).join('');
    GB.toast(results.every(Boolean) ? 'Tous les fichiers locaux sont présents.' : 'Certains fichiers locaux manquent.');
  });

  /* ---------- Marqueurs d'étape ---------- */
  function paintCheckpoint() {
    var el = $('#dev-last-checkpoint');
    if (!el) return;
    var arr = GB.get('cr_checkpoints', []);
    var last = arr[arr.length - 1];
    el.textContent = last
      ? 'Dernière étape : ' + String(last.at || '').slice(0, 19).replace('T', ' ') + (last.note ? ' — ' + last.note : '') + ' (' + arr.length + ' au total)'
      : 'Aucune étape enregistrée.';
  }
  var cpBtn = $('#dev-checkpoint');
  if (cpBtn) cpBtn.addEventListener('click', function () {
    var note = ($('#dev-checkpoint-note') || {}).value || '';
    var arr = GB.get('cr_checkpoints', []);
    arr.push({ at: new Date().toISOString(), note: String(note).trim().slice(0, 140) });
    GB.set('cr_checkpoints', arr.slice(-100));
    $('#dev-checkpoint-note').value = '';
    paintCheckpoint();
    GB.toast('Étape enregistrée sur cet appareil.');
  });
  paintCheckpoint();

  /* ---------- Aperçu Membre / Client ---------- */
  var preview = $('#dev-member-preview'), previewExit = $('#dev-member-preview-exit');
  function paintPreview() {
    var on = document.body.classList.contains('member-preview');
    if (preview) { preview.checked = on; if (preview.parentElement) preview.parentElement.querySelector('.toggle-state').textContent = on ? 'ON' : 'OFF'; }
    var exit = $('#gb-preview-exit');
    if (on && !exit) {
      exit = document.createElement('button');
      exit.id = 'gb-preview-exit';
      exit.type = 'button';
      exit.className = 'btn primary';
      exit.textContent = '👁 Quitter l’aperçu membre';
      exit.style.cssText = 'position:fixed;right:14px;bottom:112px;z-index:160;min-height:36px';
      exit.addEventListener('click', function () { setPreview(false); });
      document.body.appendChild(exit);
    } else if (!on && exit) { exit.remove(); }
  }
  function setPreview(on) {
    document.body.classList.toggle('member-preview', !!on);
    if (on) {
      ['#dev-panel', '#dev-feed', '#search-box', '#prefs-panel'].forEach(function (s) {
        var el = $(s); if (el) el.classList.add('hidden');
      });
    }
    paintPreview();
    GB.toast(on ? 'Aperçu membre activé.' : 'Aperçu membre désactivé.');
  }
  if (preview) preview.addEventListener('change', function () { setPreview(preview.checked); });
  if (previewExit) previewExit.addEventListener('click', function () { setPreview(false); });
  GB.onEsc(function () {
    if (!document.body.classList.contains('member-preview')) return false;
    setPreview(false); return true;
  });

  /* ---------- Antidote général : données locales + AMR serveur ---------- */
  var LOCAL_LABELS = {
    cr_arena_registrations: 'inscriptions aux arènes',
    cr_amr_registrations: 'inscriptions AMR locales',
    cr_standings_sim: 'points simulés',
    cr_deck_favorites: 'decks favoris',
    cr_deck_notes: 'notes de decks',
    cr_deck_history: 'historique de decks',
    cr_checkpoints: 'étapes enregistrées'
  };
  function currentKey() { return ($('#dev-generic-key') || {}).value || 'cr_arena_registrations'; }
  function paintGenericList() {
    var out = $('#dev-generic-list');
    if (!out) return;
    var raw = '';
    try { raw = localStorage.getItem(currentKey()) || ''; } catch (e) {}
    var data;
    try { data = JSON.parse(raw); } catch (e) { data = raw ? [{ value: raw }] : []; }
    var items = Array.isArray(data) ? data : Object.keys(data || {}).map(function (k) { return { key: k, value: (data || {})[k] }; });
    if (!items.length) { out.textContent = 'Aucune donnée dans ' + LOCAL_LABELS[currentKey()] + '.'; return; }
    out.innerHTML = items.slice(0, 60).map(function (x, i) {
      var label = x.nick || x.name || x.sig || x.key || x.status || ('entrée ' + (i + 1));
      var value = x.status || x.points || x.note || '';
      return '<div data-entry="' + i + '">' + esc(String(label).slice(0, 90)) + (value ? ' — ' + esc(String(value).slice(0, 60)) : '') + '</div>';
    }).join('');
  }
  var gRefresh = $('#dev-generic-refresh');
  if (gRefresh) gRefresh.addEventListener('click', paintGenericList);
  var gKey = $('#dev-generic-key');
  if (gKey) gKey.addEventListener('change', paintGenericList);
  var gRemove = $('#dev-generic-remove');
  if (gRemove) gRemove.addEventListener('click', function () {
    var key = currentKey(), entry = ($('#dev-generic-entry') || {}).value.trim();
    var raw = '';
    try { raw = localStorage.getItem(key) || ''; } catch (e) {}
    if (!raw) { GB.toast('Aucune donnée locale à retirer.'); return; }
    if (!entry) { GB.toast('Indiquez un pseudo, une clé ou un extrait à retirer.'); return; }
    if (!window.confirm('Retirer « ' + entry + ' » de ' + LOCAL_LABELS[key] + ' sur cet appareil ?')) return;
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    var out = $('#dev-generic-result');
    if (Array.isArray(data)) {
      var kept = data.filter(function (x) {
        var hay = JSON.stringify(x).toLowerCase();
        return hay.indexOf(entry.toLowerCase()) < 0;
      });
      GB.set(key, kept);
      if (out) out.innerHTML = '<span class="pill green">' + (data.length - kept.length) + ' entrée(s) retirée(s)</span>';
    } else if (data && typeof data === 'object') {
      var count = 0;
      Object.keys(data).forEach(function (k) {
        if (JSON.stringify(k).toLowerCase().indexOf(entry.toLowerCase()) >= 0) { delete data[k]; count++; }
      });
      GB.set(key, data);
      if (out) out.innerHTML = '<span class="pill green">' + count + ' entrée(s) retirée(s)</span>';
    } else {
      GB.del(key);
      if (out) out.innerHTML = '<span class="pill green">Stockage nettoyé</span>';
    }
    paintGenericList();
    if (window.GBArena) GBArena.refresh();
    document.dispatchEvent(new Event('gb-decks-refresh'));
    GB.toast('Entrée locale retirée.');
  });
  var gReset = $('#dev-generic-reset');
  if (gReset) gReset.addEventListener('click', function () {
    var key = currentKey();
    if (!window.confirm('Réinitialiser « ' + LOCAL_LABELS[key] + ' » sur cet appareil ?')) return;
    GB.del(key);
    paintGenericList();
    if (window.GBArena) GBArena.refresh();
    document.dispatchEvent(new Event('gb-decks-refresh'));
    var out = $('#dev-generic-result');
    if (out) out.innerHTML = '<span class="pill green">Stockage réinitialisé</span>';
    GB.toast('Stockage local réinitialisé.');
  });
  var amrGenericRemove = $('#dev-amr-generic-remove');
  if (amrGenericRemove) amrGenericRemove.addEventListener('click', function () {
    var nick = ($('#dev-amr-generic-nick') || {}).value.trim();
    if (!nick) { GB.toast('Indiquez le pseudo AMR à retirer.'); return; }
    /* Délégation au gestionnaire serveur existant : token, confirmation, refresh. */
    var input = $('#dev-amr-nick');
    if (input) input.value = nick;
    var button = $('#dev-amr-remove');
    if (button) button.click();
    else GB.toast('Outil AMR indisponible.');
  });
  var amrGenericReset = $('#dev-amr-generic-reset');
  if (amrGenericReset) amrGenericReset.addEventListener('click', function () {
    var button = $('#dev-amr-reset');
    if (button) button.click(); else GB.toast('Outil AMR indisponible.');
  });

  paintGenericList();
  paintPreview();
})();
