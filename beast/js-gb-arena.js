/* The Golden Beast — arènes, ligues et simulateur local (lot 4).
   Uniquement des informations déjà présentes dans l'application ; aucun fait
   inventé, aucune écriture serveur. */
(function () {
  'use strict';
  var GB = window.GB;
  if (!GB) return;
  var $ = GB.$, $$ = GB.$$, esc = GB.esc;
  var ARENA_KEY = 'cr_arena_registrations', AMR_KEY = 'cr_amr_registrations', SIM_KEY = 'cr_standings_sim';

  function list(key) { return GB.get(key, []); }
  function save(key, value) { GB.set(key, value.slice(0, 100)); }
  function upsert(key, nick, status) {
    var clean = String(nick || '').trim();
    if (!clean) return;
    var arr = list(key).filter(function (x) { return String(x.nick || '').toLowerCase() !== clean.toLowerCase(); });
    arr.unshift({ nick: clean, status: status, at: new Date().toISOString() });
    save(key, arr);
    paintInfo();
  }

  function exampleDeck(archKey) {
    var g = (window.STRATEGY_GUIDE || {})[archKey];
    if (!g || !g.example) return '';
    return g.example.map(function (k) {
      return (window.CR_FR || {})[k] || ((window.CR_DATA || {}).catalog || []).filter(function (c) { return Engine.key(c.name) === k; }).map(function (c) { return c.name; })[0] || k;
    }).join(', ');
  }
  function badgeHTML(arr) {
    if (!arr.length) return '<span class="gb-status">Aucune inscription locale enregistrée</span>';
    return arr.slice(0, 8).map(function (x) {
      return '<span class="gb-status' + (/valid|confirm|inscrit/i.test(x.status || '') ? ' on' : '') + '">' +
        esc(x.nick) + ' — ' + esc(x.status || 'inscrit localement') + '</span>';
    }).join('');
  }
  function paintInfo() {
    var arena = $('#arena-local-info'), amr = $('#amr-local-info');
    if (arena) arena.innerHTML =
      '<h3>🛡️ Arènes — repères locaux</h3>' +
      '<p><b>Objectifs</b> (règles déjà indiquées plus haut) : 8 places, choisissez votre case, verrouillez-la, puis le combat démarre quand toutes les cases sont prêtes. Le vainqueur reçoit la 👑 couronne.</p>' +
      '<p><b>Conseils</b> : renseignez le pseudo utilisé dans le chat avant de rejoindre ; vérifiez votre case dans la liste des arènes.</p>' +
      '<p><b>Decks conseillés</b> (exemples du guide intégré, non des règles officielles) :</p>' +
      '<ul><li>Cycle rapide — ' + esc(exampleDeck('cycle')) + '</li>' +
      '<li>Contrôle — ' + esc(exampleDeck('control')) + '</li>' +
      '<li>Bridge spam — ' + esc(exampleDeck('bridge_spam')) + '</li></ul>' +
      '<p><b>Suivi local</b> : ' + badgeHTML(list(ARENA_KEY)) + '</p>';
    if (amr) amr.innerHTML =
      '<h3>🏆 AMR League — repères locaux</h3>' +
      '<p><b>Objectifs</b> (règles déjà indiquées plus haut) : duels 1v1, 10 joueurs minimum. Victoire 3 points (+1 en 3-0) ; défaite 0 point (+1 en 2-3) ; différence de couronnes prise en compte.</p>' +
      '<p><b>Conseils</b> : utilisez le même pseudo que dans le chat, puis vérifiez votre présence dans le tableau des duels.</p>' +
      '<p><b>Decks conseillés</b> (exemples du guide intégré) : ' + esc(exampleDeck('beatdown')) + ' · ' + esc(exampleDeck('cycle')) + '</p>' +
      '<p><b>Suivi local</b> : ' + badgeHTML(list(AMR_KEY)) + '</p>';
  }

  /* ---------- Simulateur de points ---------- */
  function simRows() { return list(SIM_KEY); }
  function paintSim() {
    var box = $('#sim-list');
    if (!box) return;
    var rows = simRows().slice().sort(function (a, b) { return (Number(b.points) || 0) - (Number(a.points) || 0); });
    box.innerHTML = rows.length ? rows.map(function (r, i) {
      return '<div class="sim-row"><span>' + (i + 1) + '.</span><span>' + esc(r.name) + '</span><b>' + esc(r.points) + ' pt(s)</b>' +
        '<button type="button" class="btn tiny" data-sim-del="' + i + '" aria-label="Retirer ' + esc(r.name) + '">✕</button></div>';
    }).join('') : '<p class="gb-modal-note">Aucun point simulé. Ajoutez un nom et un score pour essayer un classement.</p>';
  }
  function openSim(open) {
    var wrap = $('#sim-card-wrap'), btn = $('#btn-standings-sim');
    if (!wrap || !btn) return;
    wrap.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? '🧮 Fermer le simulateur de points' : '🧮 Ouvrir le simulateur de points';
    if (open) paintSim();
  }
  var simBtn = $('#btn-standings-sim');
  if (simBtn) simBtn.addEventListener('click', function () { openSim($('#sim-card-wrap').classList.contains('hidden')); });
  var simClose = $('#sim-close');
  if (simClose) simClose.addEventListener('click', function () { openSim(false); });
  GB.onEsc(function () { return GB.closeIfOpen('#sim-card-wrap') && (openSim(false), true); });
  var simAdd = $('#sim-add');
  if (simAdd) simAdd.addEventListener('click', function () {
    var nick = ($('#sim-name') || {}).value || 'Joueur';
    var pts = Number(($('#sim-points') || {}).value || 0);
    if (!Number.isFinite(pts)) pts = 0;
    pts = Math.max(0, Math.min(99, Math.round(pts)));
    var rows = simRows().filter(function (r) { return String(r.name).toLowerCase() !== String(nick).trim().toLowerCase(); });
    rows.push({ name: String(nick).trim() || 'Joueur', points: pts });
    save(SIM_KEY, rows);
    $('#sim-name').value = '';
    paintSim();
    GB.toast('Point simulé ajouté localement.');
  });
  var simReset = $('#sim-reset');
  if (simReset) simReset.addEventListener('click', function () {
    if (!window.confirm('Effacer tous les points simulés sur cet appareil ?')) return;
    save(SIM_KEY, []);
    paintSim();
    GB.toast('Simulation réinitialisée.');
  });
  var simList = $('#sim-list');
  if (simList) simList.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sim-del]');
    if (!b) return;
    var rows = simRows(), at = Number(b.dataset.simDel);
    if (rows[at]) { rows.splice(at, 1); save(SIM_KEY, rows); paintSim(); }
  });

  /* ---------- Suivi des inscriptions (local, sans serveur) ---------- */
  var arenaJoin = $('#btn-arena-join');
  if (arenaJoin) arenaJoin.addEventListener('click', function () {
    setTimeout(function () { upsert(ARENA_KEY, ($('#arena-nick') || {}).value, 'inscrit localement'); }, 40);
  });
  var arenaLock = $('#btn-arena-lock');
  if (arenaLock) arenaLock.addEventListener('click', function () {
    setTimeout(function () { upsert(ARENA_KEY, ($('#arena-nick') || {}).value, 'place validée localement'); }, 40);
  });
  var arenaQuit = $('#btn-arena-quit');
  if (arenaQuit) arenaQuit.addEventListener('click', function () {
    setTimeout(function () {
      var n = String(($('#arena-nick') || {}).value || '').trim().toLowerCase();
      save(ARENA_KEY, list(ARENA_KEY).filter(function (x) { return String(x.nick).toLowerCase() !== n; }));
      paintInfo();
    }, 40);
  });
  var amrJoin = $('#amr-join');
  if (amrJoin) amrJoin.addEventListener('click', function () {
    setTimeout(function () { upsert(AMR_KEY, ($('#amr-nick') || {}).value, 'inscrit localement'); }, 40);
  });

  paintInfo();
  paintSim();
  window.GBArena = {
    keys: [ARENA_KEY, AMR_KEY, SIM_KEY],
    refresh: function () { paintInfo(); paintSim(); }
  };
})();
