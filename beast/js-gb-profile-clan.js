/* The Golden Beast — Profils & Clans (idées 451-470, 591-610, 642).
   Module autonome, ES5, local uniquement. Toutes les valeurs sont des
   « Données locales de démonstration » : aucune statistique officielle,
   aucun appel réseau, aucune modification du DOM existant (un simple root
   fixe est ajouté à <body>). Persistance : clés localStorage cr_pc_* . */
(function () {
  'use strict';

  if (window.__gbProfileClanReady) return;

  var doc = document;
  var PREFIX = 'cr_pc_';
  var LABEL = 'Données locales de démonstration';

  /* ------------------------------------------------------------------ */
  /* 1. Utilitaires ES5                                                  */
  /* ------------------------------------------------------------------ */
  var ESC_KEYS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC_KEYS[c]; }); }
  function isArray(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function num(v, fallback) { var n = Number(v); return isFinite(n) ? n : fallback; }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function avg(list) {
    if (!list || !list.length) return 0;
    var t = 0;
    for (var i = 0; i < list.length; i++) t += num(list[i], 0);
    return t / list.length;
  }
  function sum(list) {
    var t = 0;
    for (var i = 0; i < (list || []).length; i++) t += num(list[i], 0);
    return t;
  }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function findById(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }
  function el(id) { return doc.getElementById(id); }
  function on(node, evt, fn) { if (node && node.addEventListener) node.addEventListener(evt, fn, false); }
  function contains(node, child) {
    while (child) { if (child === node) return true; child = child.parentNode; }
    return false;
  }
  function qsa(sel, root) {
    try { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); } catch (e) { return []; }
  }
  function lsGet(key) { try { return localStorage.getItem(PREFIX + key); } catch (e) { return null; } }
  function lsSet(key, value) { try { localStorage.setItem(PREFIX + key, String(value)); } catch (e) {} }
  function lsDel(key) { try { localStorage.removeItem(PREFIX + key); } catch (e) {} }
  function jsonGet(key, fallback) {
    try { var raw = lsGet(key); return raw === null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
  }
  function jsonSet(key, value) { lsSet(key, JSON.stringify(value)); }
  function cleanName(value) {
    return String(value == null ? '' : value).replace(/[<>\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  }
  function isoDay(ts) {
    var d = new Date(ts == null ? Date.now() : ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '—';
    return isoDay(ts) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function dtLocalValue(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function setHtml(id, html) { var node = el(id); if (node) node.innerHTML = html; }
  function toggleHidden(id, hide) { var node = el(id); if (node) node.classList.toggle('hidden', !!hide); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  /* ------------------------------------------------------------------ */
  /* 2. Données de démonstration (fictives, jamais officielles)          */
  /* ------------------------------------------------------------------ */
  var CARD_KEYS = ['hog', 'archers', 'barbs', 'giant', 'furnace', 'fireball', 'edragon', 'rage'];
  var CARD_LABELS = {
    hog: 'Cochon volant', archers: 'Archers', barbs: 'Barbiers', giant: 'Géant',
    furnace: 'Fournaise', fireball: 'Boule de feu', edragon: 'Dragon électrique', rage: 'Rage'
  };
  var DEMO_PROFILES = [
    {
      id: 'p1', name: 'Youssef (démo)', level: 42, trophies: 5420, best: 5680, streak: 4,
      wins: 318, losses: 214, regularity: 82, activeDays: [1, 1, 0, 1, 1, 1, 0],
      cards: { hog: 11, archers: 10, barbs: 9, giant: 12, furnace: 8, fireball: 10, edragon: 7, rage: 9 },
      scores: [
        { d: '2026-11-02', v: 4980 }, { d: '2026-11-09', v: 5120 },
        { d: '2026-11-16', v: 5310 }, { d: '2026-11-23', v: 5420 }
      ]
    },
    {
      id: 'p2', name: 'AmiTest (démo)', level: 35, trophies: 4810, best: 5010, streak: 2,
      wins: 221, losses: 190, regularity: 64, activeDays: [1, 0, 1, 1, 0, 1, 1],
      cards: { hog: 9, archers: 8, barbs: 10, giant: 7, furnace: 6, fireball: 8, edragon: 5, rage: 7 },
      scores: [
        { d: '2026-11-03', v: 4420 }, { d: '2026-11-10', v: 4610 },
        { d: '2026-11-17', v: 4750 }, { d: '2026-11-24', v: 4810 }
      ]
    },
    {
      id: 'p3', name: 'ClubTest (démo)', level: 28, trophies: 4130, best: 4320, streak: 1,
      wins: 146, losses: 171, regularity: 51, activeDays: [0, 1, 1, 0, 1, 0, 0],
      cards: { hog: 7, archers: 9, barbs: 6, giant: 8, furnace: 5, fireball: 7, edragon: 4, rage: 6 },
      scores: [
        { d: '2026-11-01', v: 3890 }, { d: '2026-11-08', v: 3970 },
        { d: '2026-11-15', v: 4050 }, { d: '2026-11-22', v: 4130 }
      ]
    }
  ];
  var DEMO_CLANS = [
    {
      id: 'c1', name: 'The Golden Beast', tag: 'TGB', crest: 'TGB', requirement: 4800,
      activity: 'actif', description: 'Club fictif de démonstration locale, sans lien avec un clan officiel.',
      membersList: [
        { name: 'Youssef (démo)', role: 'Chef', level: 42, points: 5420, presence: 'En ligne', donations: 82, exchanges: 14 },
        { name: 'AmiTest (démo)', role: 'Adjoint', level: 35, points: 4810, presence: 'En ligne', donations: 64, exchanges: 9 },
        { name: 'ClubTest (démo)', role: 'Membre', level: 28, points: 4130, presence: 'Hors ligne', donations: 31, exchanges: 4 },
        { name: 'Nova (démo)', role: 'Membre', level: 31, points: 4390, presence: 'En ligne', donations: 47, exchanges: 7 }
      ]
    },
    {
      id: 'c2', name: 'Les Éclaireurs', tag: 'ECL', crest: 'ECL', requirement: 4300,
      activity: 'moyen', description: 'Second club fictif, créé pour tester les filtres et comparaisons.',
      membersList: [
        { name: 'Éclair (démo)', role: 'Chef', level: 38, points: 4920, presence: 'En ligne', donations: 58, exchanges: 11 },
        { name: 'Lune (démo)', role: 'Membre', level: 33, points: 4510, presence: 'Hors ligne', donations: 39, exchanges: 5 },
        { name: 'Brume (démo)', role: 'Membre', level: 29, points: 4180, presence: 'En ligne', donations: 26, exchanges: 3 }
      ]
    },
    {
      id: 'c3', name: 'Rivale Locale', tag: 'RVL', crest: 'RVL', requirement: 5000,
      activity: 'calme', description: 'Club rival fictif, utilisé uniquement pour la comparaison locale.',
      membersList: [
        { name: 'Rival (démo)', role: 'Chef', level: 45, points: 5710, presence: 'Hors ligne', donations: 41, exchanges: 8 },
        { name: 'Écho (démo)', role: 'Adjoint', level: 40, points: 5230, presence: 'En ligne', donations: 35, exchanges: 6 },
        { name: 'Ombre (démo)', role: 'Membre', level: 36, points: 4880, presence: 'Hors ligne', donations: 18, exchanges: 2 }
      ]
    }
  ];
  var BADGES = [
    { id: 'b1', icon: '📅', name: 'Régularité', need: 'Régularité ≥ 75 % (local)' },
    { id: 'b2', icon: '🔥', name: 'Série en cours', need: 'Série ≥ 3 victoires (local)' },
    { id: 'b3', icon: '🏆', name: 'Record personnel', need: 'Meilleur score ≥ 5000 (local)' },
    { id: 'b4', icon: '⚔️', name: 'Vétéran', need: 'Victoires ≥ 200 (local)' }
  ];
  var EVENTS = [
    { name: 'Tournoi local de démonstration', offset: 5 },
    { name: 'Défi 1v1 fictif', offset: 2 },
    { name: 'Fin de saison locale (fictive)', offset: 0 }
  ];
  var PANEL_DEFS = [
    { id: 'profil', title: '451-460 · Profils joueurs' },
    { id: 'partage', title: '456-457 · Comparaison & partage' },
    { id: 'clans', title: '461-470 · Explorateur de clans' },
    { id: 'dashboard', title: '591-594, 609 · Tableau de bord clan' },
    { id: 'tournoi', title: '595-597, 606-608 · Mini-tournoi local' },
    { id: 'saison', title: '598-605 · Saison & badges' },
    { id: 'confidentialite', title: '610, 642 · Confidentialité & états' }
  ];

  /* ------------------------------------------------------------------ */
  /* 3. État et persistance                                              */
  /* ------------------------------------------------------------------ */
  var state = {
    panel: '', menu: false, quick: '', toastTimer: null,
    profileId: '', clanId: 'c1', compareA: 'p1', compareB: 'p2',
    compareClanA: 'c1', compareClanB: 'c2', vsA: '', vsB: '',
    filters: { activity: 'all', score: 'all', role: 'all', presence: 'all' },
    editingClan: '', draftHistory: [], rendered: {}
  };
  var profiles, clans, favorites, privacy, activities, tournament, seasonEnd;

  function defaultSeasonEnd() { return Date.now() + (3 * 86400000) + (7 * 3600000); }
  function loadAll() {
    var stored = jsonGet('profiles', null);
    profiles = (isArray(stored) && stored.length) ? stored : clone(DEMO_PROFILES);
    stored = jsonGet('clans', null);
    clans = (isArray(stored) && stored.length) ? stored : clone(DEMO_CLANS);
    stored = jsonGet('favorites', []);
    favorites = isArray(stored) ? stored : [];
    stored = jsonGet('privacy', null);
    privacy = (stored && typeof stored === 'object') ? stored : { hidePseudo: false, allowCompare: true, showActivity: true };
    stored = jsonGet('activities', null);
    activities = isArray(stored) ? stored : [
      { at: Date.now() - 7200000, text: 'Clan de démonstration initialisé (local)' },
      { at: Date.now() - 1800000, text: 'Membres fictifs chargés (local)' }
    ];
    tournament = jsonGet('tournament', null);
    if (!tournament || typeof tournament !== 'object' || !isArray(tournament.participants)) tournament = null;
    seasonEnd = num(lsGet('season_end'), 0);
    if (seasonEnd <= 0) { seasonEnd = defaultSeasonEnd(); lsSet('season_end', seasonEnd); }
    state.profileId = lsGet('active_profile') || profiles[0].id;
    if (!findById(profiles, state.profileId)) state.profileId = profiles[0].id;
    if (!findById(clans, state.clanId)) state.clanId = clans[0].id;
  }
  function saveProfiles() { jsonSet('profiles', profiles); }
  function saveClans() { jsonSet('clans', clans); }
  function savePrivacy() { jsonSet('privacy', privacy); }
  function activeProfile() { return findById(profiles, state.profileId) || profiles[0]; }
  function activeClan() { return findById(clans, state.clanId) || clans[0]; }
  function logActivity(text) {
    activities.unshift({ at: Date.now(), text: String(text || '').slice(0, 120) });
    if (activities.length > 60) activities = activities.slice(0, 60);
    jsonSet('activities', activities);
  }

  /* ------------------------------------------------------------------ */
  /* 4. Calculs locaux                                                   */
  /* ------------------------------------------------------------------ */
  function cardLevels(p) {
    var out = [];
    for (var i = 0; i < CARD_KEYS.length; i++) out.push(num(p && p.cards ? p.cards[CARD_KEYS[i]] : 1, 1));
    return out;
  }
  function collectionAvg(p) { return avg(cardLevels(p)); }
  function deckTarget() {
    var input = el('gpc-target-level');
    return clamp(Math.round(num(input ? input.value : 10, 10)), 1, 15);
  }
  function deckCalc(p, target) {
    var rows = [];
    var ready = 0;
    for (var i = 0; i < CARD_KEYS.length; i++) {
      var key = CARD_KEYS[i];
      var lvl = clamp(Math.round(num(p.cards ? p.cards[key] : 1, 1)), 1, 15);
      var diff = target - lvl;
      if (diff <= 0) ready++;
      rows.push({ name: CARD_LABELS[key], level: lvl, diff: diff });
    }
    return { rows: rows, ready: ready === rows.length, readyCount: ready, average: collectionAvg(p) };
  }
  function clanAvg(c) { return avg((c.membersList || []).map(function (m) { return num(m.points, 0); })); }
  function clanHealth(c) {
    var list = c.membersList || [];
    if (!list.length) return 0;
    var present = 0, donations = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].presence === 'En ligne') present++;
      donations += num(list[i].donations, 0);
    }
    var presence = present / list.length;
    var points = Math.min(clanAvg(c) / Math.max(num(c.requirement, 1), 1), 1.1) / 1.1;
    var giving = Math.min((donations / list.length) / 60, 1);
    return clamp(Math.round((presence * 0.4 + points * 0.35 + giving * 0.25) * 100), 0, 100);
  }
  function healthLabel(v) { return v >= 80 ? 'Excellente' : v >= 60 ? 'Bonne' : v >= 40 ? 'Moyenne' : 'Faible'; }
  function meter(value, cls) {
    var v = clamp(Math.round(num(value, 0)), 0, 100);
    return '<div class="gpc-meter"><div class="gpc-meter-fill ' + esc(cls || '') + '" style="width:' + v + '%"></div></div>';
  }
  function stat(label, value) {
    return '<div class="gpc-stat"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
  }
  function emptyHtml(msg) { return '<div class="gpc-empty">' + esc(msg || 'Aucune donnée locale disponible.') + '</div>'; }
  function loadingHtml() {
    return '<div class="gpc-loading"><span class="gpc-skeleton"></span>' +
      '<span class="gpc-skeleton short"></span><span class="gpc-skeleton"></span></div>';
  }
  function loadInto(id, fn) {
    setHtml(id, loadingHtml());
    setTimeout(fn, 140);
  }
  function paint(first, id, fn) { if (first) loadInto(id, fn); else fn(); }
  function toast(message) {
    var node = el('gpc-toast');
    if (!node) return;
    node.textContent = String(message || '');
    node.classList.remove('hidden');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { node.classList.add('hidden'); }, 2800);
  }
  function copyText(text) {
    var value = String(text || '');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value);
        toast('Carte copiée localement dans le presse-papiers.');
        return;
      }
    } catch (e) {}
    var ta = doc.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    doc.body.appendChild(ta);
    ta.select();
    try { doc.execCommand('copy'); toast('Carte copiée localement dans le presse-papiers.'); }
    catch (e2) { toast('Copie indisponible : sélectionnez le texte affiché.'); }
    doc.body.removeChild(ta);
  }

  /* ------------------------------------------------------------------ */
  /* 5. Construction du DOM (aucun changement de la page existante)      */
  /* ------------------------------------------------------------------ */
  function card(num, title, inner) {
    return '<div class="gpc-card"><h4>' + esc(num) + ' · ' + esc(title) + '</h4>' + inner + '</div>';
  }
  function panelShell(id, title, body) {
    return '<section id="gpc-panel-' + id + '" class="gpc-panel hidden" role="dialog" aria-modal="false" aria-label="' + esc(title) + '">' +
      '<header class="gpc-head"><b>' + esc(title) + '</b>' +
      '<button type="button" class="gpc-close" data-gpc-action="close" aria-label="Fermer ce panneau">✕</button></header>' +
      '<div class="gpc-demo">' + LABEL + ' — valeurs fictives, aucun appel réseau.</div>' +
      '<div class="gpc-body">' + body + '</div>' +
      '<footer class="gpc-foot">Local uniquement · rien n’est envoyé · ' + LABEL + '</footer></section>';
  }
  function buildDom() {
    if (el('gbProfileClanRoot')) return;
    var root = doc.createElement('div');
    root.id = 'gbProfileClanRoot';
    root.className = 'gb-profile-clan';

    var bodies = {};
    bodies.profil = [
      card('458', 'Sélecteur de profils locaux',
        '<div class="gpc-row"><select id="gpc-profile-select" aria-label="Profil local"></select>' +
        '<button type="button" class="gpc-btn" data-gpc-action="profile-create">Créer un profil local</button></div>' +
        '<div id="gpc-profile-create" class="gpc-inline hidden"><input id="gpc-new-profile-name" type="text" maxlength="40" placeholder="Nom du profil de démonstration">' +
        '<button type="button" class="gpc-btn primary" data-gpc-action="profile-add">Ajouter</button></div>' +
        '<p class="gpc-hint">Profils enregistrés sur cet appareil uniquement (clés <code>cr_pc_*</code>).</p>'),
      card('451', 'Fiche profil joueur', '<div id="gpc-profile-card"></div>'),
      card('452', 'Simulateur niveaux collection',
        '<p class="gpc-hint">Simulation locale : chaque curseur modifie le niveau fictif d’une carte.</p><div id="gpc-collection"></div>'),
      card('453', 'Calculateur de deck prêt à jouer au niveau',
        '<div class="gpc-row"><label>Niveau cible <input id="gpc-target-level" type="number" min="1" max="15" value="10"></label>' +
        '<button type="button" class="gpc-btn" data-gpc-action="deck-calc">Recalculer</button></div><div id="gpc-deck"></div>'),
      card('454', 'Badge niveau moyen deck', '<div id="gpc-deck-badge"></div>'),
      card('455', 'Historique des meilleurs scores', '<div id="gpc-history"></div>' +
        '<div class="gpc-row"><button type="button" class="gpc-btn" data-gpc-action="score-add">Enregistrer les trophées actuels</button></div>'),
      card('460', 'Indicateur régularité / activité', '<div id="gpc-regularity"></div>' +
        '<div class="gpc-row"><button type="button" class="gpc-btn tiny" data-gpc-action="day-toggle">Marquer aujourd’hui actif</button></div>'),
      card('459', 'Réinitialisation sélective d’un profil',
        '<p class="gpc-hint">Seul le profil sélectionné est réinitialisé, les autres restent inchangés.</p>' +
        '<button type="button" class="gpc-btn danger" data-gpc-action="reset-ask">Réinitialiser ce profil</button>' +
        '<div id="gpc-reset-confirm" class="gpc-inline hidden">' +
        '<button type="button" class="gpc-btn danger" data-gpc-action="reset-confirm">Confirmer</button>' +
        '<button type="button" class="gpc-btn" data-gpc-action="reset-cancel">Annuler</button></div>')
    ].join('');

    bodies.partage = [
      card('456', 'Comparaison de profils entre amis',
        '<div class="gpc-row"><select id="gpc-cmp-a" aria-label="Premier profil"></select><select id="gpc-cmp-b" aria-label="Second profil"></select></div>' +
        '<div id="gpc-compare"></div>'),
      card('457', 'Carte de partage profil', '<div id="gpc-share"></div>' +
        '<div class="gpc-row"><button type="button" class="gpc-btn" data-gpc-action="copy-share">Copier la carte (texte local)</button></div>')
    ].join('');

    bodies.clans = [
      card('461 / 465', 'Explorateur de clans et filtres activité / score',
        '<div class="gpc-row"><label>Activité <select id="gpc-filter-activity">' +
        '<option value="all">Toutes</option><option value="actif">Actif</option><option value="moyen">Moyen</option><option value="calme">Calme</option>' +
        '</select></label><label>Score min <select id="gpc-filter-score">' +
        '<option value="all">Tous</option><option value="4000">4000</option><option value="4500">4500</option><option value="5000">5000</option>' +
        '</select></label></div><div id="gpc-clan-list"></div>'),
      card('462 / 470', 'Fiche clan détaillée et indicateur santé', '<div id="gpc-clan-detail"></div>'),
      card('463 / 466', 'Tableau des membres et fiche membre rapide',
        '<div id="gpc-clan-members"></div><div id="gpc-clan-quick" class="gpc-quick hidden"></div>'),
      card('464', 'Classement local joueurs / clans — médailles top 3', '<div id="gpc-podium"></div>'),
      card('467', 'Comparaison de deux clans',
        '<div class="gpc-row"><select id="gpc-cmp-clan-a" aria-label="Premier clan"></select><select id="gpc-cmp-clan-b" aria-label="Second clan"></select></div>' +
        '<div id="gpc-clan-compare"></div>'),
      card('468', 'Favoris clans épinglés', '<div id="gpc-fav-list"></div>'),
      card('469', 'Création / édition locale d’un clan de test',
        '<div class="gpc-row"><label>Nom <input id="gpc-clan-name" type="text" maxlength="40" placeholder="Nom du clan fictif"></label>' +
        '<label>Tag <input id="gpc-clan-tag" type="text" maxlength="6" placeholder="TGB"></label></div>' +
        '<div class="gpc-row"><label>Exigence <input id="gpc-clan-requirement" type="number" min="0" max="99999" value="4000"></label>' +
        '<label>Activité <select id="gpc-clan-activity"><option value="actif">Actif</option><option value="moyen">Moyen</option><option value="calme">Calme</option></select></label></div>' +
        '<div class="gpc-actions"><button type="button" class="gpc-btn primary" data-gpc-action="clan-create">Créer le clan de test</button>' +
        '<button type="button" class="gpc-btn" data-gpc-action="clan-save-edit">Enregistrer la modification</button>' +
        '<button type="button" class="gpc-btn danger" data-gpc-action="clan-reset">Rétablir les clans démo</button></div>' +
        '<div id="gpc-clan-form-msg" class="gpc-hint"></div>')
    ].join('');

    bodies.dashboard = [
      card('591', 'Tableau de bord clan simplifié', '<div id="gpc-dash-summary"></div>'),
      card('592 / 593', 'Filtres membres puis carte membre détaillée',
        '<div class="gpc-row"><label>Rôle <select id="gpc-filter-role">' +
        '<option value="all">Tous</option><option value="Chef">Chef</option><option value="Adjoint">Adjoint</option><option value="Membre">Membre</option>' +
        '</select></label><label>Activité <select id="gpc-filter-presence">' +
        '<option value="all">Toutes</option><option value="En ligne">En ligne</option><option value="Hors ligne">Hors ligne</option>' +
        '</select></label></div><div id="gpc-dash-members"></div><div id="gpc-dash-quick" class="gpc-quick hidden"></div>'),
      card('594', 'Tableau dons / échanges', '<div id="gpc-dash-donations"></div>'),
      card('609', 'Journal d’activités clan', '<div id="gpc-dash-log"></div>' +
        '<div class="gpc-row"><button type="button" class="gpc-btn tiny danger" data-gpc-action="log-clear">Effacer le journal local</button></div>')
    ].join('');

    bodies.tournoi = [
      card('595', 'Créateur mini-tournoi entre amis',
        '<div class="gpc-row"><input id="gpc-tourn-name" type="text" maxlength="40" placeholder="Nom du mini-tournoi local"></div>' +
        '<div id="gpc-tourn-participants"></div>' +
        '<div class="gpc-actions"><button type="button" class="gpc-btn primary" data-gpc-action="tourn-create">Créer le mini-tournoi</button>' +
        '<button type="button" class="gpc-btn danger" data-gpc-action="tourn-reset">Réinitialiser</button></div>'),
      card('596', 'Classement direct du mini-tournoi', '<div id="gpc-tourn-rank"></div>'),
      card('597', 'Mode défi 1v1 / amical',
        '<div class="gpc-row"><select id="gpc-vs-a" aria-label="Premier joueur"></select><select id="gpc-vs-b" aria-label="Second joueur"></select>' +
        '<button type="button" class="gpc-btn" data-gpc-action="challenge-start">Lancer le défi local</button></div><div id="gpc-challenge"></div>'),
      card('606', 'Règles rapides par mode (simplification locale)',
        '<ol class="gpc-rules"><li><b>Mini-tournoi</b> : chaque victoire rapporte 3 points, le classement est trié localement.</li>' +
        '<li><b>Défi 1v1</b> : deux joueurs choisis, une victoire est enregistrée manuellement.</li>' +
        '<li><b>Amical</b> : aucune statistique officielle n’est modifiée.</li>' +
        '<li><b>Draft</b> : deux choix proposés, un tirage au sort local désigne la carte retenue.</li></ol>'),
      card('607', 'Tirage Draft 2 choix',
        '<div class="gpc-row"><button type="button" class="gpc-btn" data-gpc-action="draft-draw">Tirer deux choix</button></div>' +
        '<div id="gpc-draft"></div><div id="gpc-draft-history"></div>'),
      card('608', 'Copier un deck de tournoi',
        '<textarea id="gpc-deck-text" rows="3" readonly aria-label="Deck de tournoi local"></textarea>' +
        '<div class="gpc-row"><button type="button" class="gpc-btn" data-gpc-action="deck-copy">Copier le deck</button></div>')
    ].join('');

    bodies.saison = [
      card('598', 'Feuille de route saison (locale)',
        '<ol class="gpc-rules"><li>Étape fictive 1 — préparation du club (local).</li>' +
        '<li>Étape fictive 2 — mini-tournoi entre amis (local).</li>' +
        '<li>Étape fictive 3 — bilan et récapitulatif (local).</li></ol>'),
      card('599', 'Compteur jours / heures avant la fin',
        '<div id="gpc-season-count"></div><div class="gpc-row"><input id="gpc-season-input" type="datetime-local" aria-label="Échéance locale fictive">' +
        '<button type="button" class="gpc-btn" data-gpc-action="season-apply">Appliquer</button>' +
        '<button type="button" class="gpc-btn tiny" data-gpc-action="season-reset">Réinitialiser l’échéance démo</button></div>' +
        '<p class="gpc-hint">Échéance fictive paramétrable sur cet appareil, sans rapport avec une saison officielle.</p>'),
      card('600', 'Récapitulatif de fin de saison', '<div id="gpc-season-recap"></div>'),
      card('601', 'Suivi séries / records', '<div id="gpc-records"></div>'),
      card('602', 'Comparaison progression hebdo', '<div id="gpc-weekly"></div>'),
      card('603 / 604', 'Badges réussite communautaires et galerie',
        '<div id="gpc-badges"></div><div id="gpc-badge-gallery" class="gpc-badges"></div>'),
      card('605', 'Événements à venir (démo)', '<div id="gpc-events"></div>')
    ].join('');

    bodies.confidentialite = [
      card('610', 'Réglages confidentialité profil',
        '<label class="gpc-check"><input type="checkbox" id="gpc-priv-pseudo"> Masquer le pseudo dans la carte de partage</label>' +
        '<label class="gpc-check"><input type="checkbox" id="gpc-priv-compare"> Autoriser la comparaison locale des profils</label>' +
        '<label class="gpc-check"><input type="checkbox" id="gpc-priv-activity"> Afficher les détails d’activité dans le journal</label>' +
        '<p class="gpc-hint">Ces réglages ne concernent que cet appareil : aucune donnée n’est envoyée.</p>'),
      card('642', 'États vides et de chargement sobres',
        '<p class="gpc-hint">Les panneaux affichent un chargement discret à la première ouverture et un état vide quand une liste est sans résultat.</p>' +
        '<button type="button" class="gpc-btn" data-gpc-action="states-toggle">Afficher l’aperçu des états</button>' +
        '<div id="gpc-states" class="hidden"></div>')
    ].join('');

    var menuButtons = PANEL_DEFS.map(function (def) {
      return '<button type="button" role="menuitem" data-gpc-action="open-panel" data-panel="' + def.id + '">' + esc(def.title) + '</button>';
    }).join('');

    var html = [
      '<button id="gpc-toggle" class="gpc-toggle" type="button" aria-controls="gpc-menu" aria-expanded="false" title="Profils & clans (local)">🛡️</button>',
      '<div id="gpc-menu" class="gpc-menu hidden" role="menu"><div class="gpc-menu-title">' + LABEL + '</div>' + menuButtons + '</div>',
      '<div id="gpc-backdrop" class="gpc-backdrop hidden"></div>'
    ];
    for (var i = 0; i < PANEL_DEFS.length; i++) {
      var def = PANEL_DEFS[i];
      html.push(panelShell(def.id, def.title, bodies[def.id]));
    }
    html.push('<div id="gpc-toast" class="gpc-toast hidden" role="status" aria-live="polite"></div>');
    root.innerHTML = html.join('');
    doc.body.appendChild(root);
    var deckText = el('gpc-deck-text');
    if (deckText) deckText.value = 'Deck tournoi (démo) : ' + CARD_KEYS.map(function (k) { return CARD_LABELS[k]; }).join(' · ');
  }

  /* ------------------------------------------------------------------ */
  /* 6. Ouverture / fermeture garantie (bouton + Échap + clic extérieur)  */
  /* ------------------------------------------------------------------ */
  function panelEl(id) { return el('gpc-panel-' + id); }
  function hideMenu() {
    var menu = el('gpc-menu'), toggle = el('gpc-toggle');
    if (menu) menu.classList.add('hidden');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    state.menu = false;
  }
  function closeQuick() {
    var a = el('gpc-clan-quick'), b = el('gpc-dash-quick');
    if (a) a.classList.add('hidden');
    if (b) b.classList.add('hidden');
    state.quick = '';
  }
  function closePanel() {
    if (!state.panel) return false;
    var p = panelEl(state.panel);
    if (p) p.classList.add('hidden');
    var backdrop = el('gpc-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
    closeQuick();
    state.panel = '';
    hideMenu();
    return true;
  }
  function openPanel(id) {
    var known = false;
    for (var i = 0; i < PANEL_DEFS.length; i++) if (PANEL_DEFS[i].id === id) known = true;
    if (!known) return;
    closePanel();
    var p = panelEl(id);
    var backdrop = el('gpc-backdrop');
    if (!p || !backdrop) return;
    p.classList.remove('hidden');
    backdrop.classList.remove('hidden');
    state.panel = id;
    hideMenu();
    var first = !state.rendered[id];
    state.rendered[id] = true;
    renderPanel(id, first);
  }
  function toggleMenu() {
    if (state.panel) { closePanel(); return; }
    var menu = el('gpc-menu');
    if (!menu) return;
    if (state.menu) hideMenu();
    else {
      menu.classList.remove('hidden');
      state.menu = true;
      var toggle = el('gpc-toggle');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
    }
  }
  function openQuick(containerId, html) {
    var node = el(containerId);
    if (!node) return;
    node.innerHTML = html;
    node.classList.remove('hidden');
    state.quick = containerId;
  }
  function quickMember(containerId, index, detailed) {
    var c = activeClan();
    var m = c && c.membersList ? c.membersList[clamp(Math.round(num(index, 0)), 0, c.membersList.length - 1)] : null;
    if (!m) return;
    var hidden = privacy.showActivity === false;
    var html = '<div class="gpc-row"><b>' + esc(m.name) + '</b>' +
      '<button type="button" class="gpc-btn tiny" data-gpc-action="quick-close" aria-label="Fermer la fiche membre">✕ Fermer</button></div>' +
      '<div class="gpc-stat-grid">' + stat('Rôle', m.role) + stat('Niveau', m.level) + stat('Points', m.points) +
      (hidden ? '' : stat('Présence', m.presence)) +
      (detailed ? stat('Dons', m.donations) + stat('Échanges', m.exchanges) : '') + '</div>' +
      '<p class="gpc-hint">' + LABEL + ' — fiche membre fictive.</p>';
    openQuick(containerId, html);
  }

  /* ------------------------------------------------------------------ */
  /* 7. Rendu — profil et partage                                        */
  /* ------------------------------------------------------------------ */
  function fillSelect(id, items, value, textFn) {
    var sel = el(id);
    if (!sel) return;
    var list = items || [];
    sel.innerHTML = list.map(function (item) {
      return '<option value="' + esc(item.id) + '">' + esc(textFn ? textFn(item) : item.name) + '</option>';
    }).join('');
    var found = false;
    for (var i = 0; i < list.length; i++) if (list[i].id === value) found = true;
    sel.value = found ? value : (list.length ? list[0].id : '');
  }
  function nameOf(item) { return item ? item.name : ''; }
  function fillProfileSelects() {
    fillSelect('gpc-profile-select', profiles, state.profileId, nameOf);
    fillSelect('gpc-cmp-a', profiles, state.compareA, nameOf);
    fillSelect('gpc-cmp-b', profiles, state.compareB, nameOf);
    var a = el('gpc-cmp-a'), b = el('gpc-cmp-b');
    state.compareA = a ? a.value : '';
    state.compareB = b ? b.value : '';
  }
  function fillClanSelects() {
    fillSelect('gpc-cmp-clan-a', clans, state.compareClanA, nameOf);
    fillSelect('gpc-cmp-clan-b', clans, state.compareClanB, nameOf);
    var a = el('gpc-cmp-clan-a'), b = el('gpc-cmp-clan-b');
    state.compareClanA = a ? a.value : '';
    state.compareClanB = b ? b.value : '';
  }
  function fillVsSelects() {
    var list = (tournament && tournament.participants && tournament.participants.length) ? tournament.participants : profiles;
    fillSelect('gpc-vs-a', list, state.vsA, nameOf);
    fillSelect('gpc-vs-b', list, state.vsB, nameOf);
    var a = el('gpc-vs-a'), b = el('gpc-vs-b');
    state.vsA = a ? a.value : '';
    state.vsB = b ? b.value : '';
  }
  function renderProfileCard(p) {
    var total = num(p.wins, 0) + num(p.losses, 0);
    var rate = total ? (num(p.wins, 0) / total * 100).toFixed(1) + ' %' : '—';
    setHtml('gpc-profile-card', '<div class="gpc-stat-grid">' +
      stat('Pseudo', p.name) + stat('Niveau', p.level) + stat('Trophées / points', p.trophies) +
      stat('Meilleur score', p.best) + stat('Série', p.streak + ' victoires') +
      stat('Victoires', p.wins) + stat('Défaites', p.losses) + stat('Taux de victoire', rate) + '</div>' +
      '<p class="gpc-hint">' + LABEL + ' — fiche joueur fictive.</p>');
  }
  function renderCollection(p) {
    var html = '';
    for (var i = 0; i < CARD_KEYS.length; i++) {
      var key = CARD_KEYS[i];
      var level = clamp(Math.round(num(p.cards ? p.cards[key] : 1, 1)), 1, 15);
      html += '<label class="gpc-slider"><span>' + esc(CARD_LABELS[key]) + '</span>' +
        '<input type="range" min="1" max="15" value="' + level + '" data-gpc-card="' + key + '" aria-label="Niveau ' + esc(CARD_LABELS[key]) + '">' +
        '<b id="gpc-lvl-' + key + '">' + level + '</b></label>';
    }
    html += '<p class="gpc-hint">Niveau moyen de collection simulé : <b id="gpc-collection-avg">' +
      collectionAvg(p).toFixed(1) + '</b> / 15</p>';
    setHtml('gpc-collection', html);
  }
  function renderDeck(p) {
    var target = deckTarget();
    var calc = deckCalc(p, target);
    var rows = calc.rows.map(function (r) {
      var ok = r.diff <= 0;
      return '<tr><td>' + esc(r.name) + '</td><td>' + r.level + '</td><td>' + target + '</td><td>' +
        (ok ? 'Prête' : '+' + r.diff + ' niveaux') + '</td></tr>';
    }).join('');
    setHtml('gpc-deck', '<div class="gpc-table-wrap"><table class="gpc-table"><thead><tr>' +
      '<th>Carte</th><th>Niveau local</th><th>Cible</th><th>Manquant</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="gpc-hint">' + calc.readyCount + ' / ' + CARD_KEYS.length + ' cartes au niveau ' + target +
      ' — calcul local, aucune donnée officielle.</p>');
  }
  function renderDeckBadge(p) {
    var average = collectionAvg(p);
    var ready = deckCalc(p, deckTarget()).ready;
    var label = average >= 10 ? 'Deck prêt (simulation)' : 'Deck en progression (simulation)';
    setHtml('gpc-deck-badge', '<span class="gpc-pill ' + (ready ? 'ok' : 'warn') + '">' +
      'Niveau moyen ' + average.toFixed(1) + ' · ' + esc(label) + '</span>' +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderHistory(p) {
    var scores = (p.scores || []).slice().sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
    if (!scores.length) { setHtml('gpc-history', emptyHtml('Aucun score local enregistré pour ce profil.')); return; }
    setHtml('gpc-history', '<ul class="gpc-list">' + scores.map(function (s) {
      return '<li><b>' + esc(s.d) + '</b> — ' + esc(s.v) + ' points <span class="gpc-pill">' + LABEL + '</span></li>';
    }).join('') + '</ul>');
  }
  function renderRegularity(p) {
    var days = p.activeDays || [0, 0, 0, 0, 0, 0, 0];
    var bars = days.slice(0, 7).map(function (v, i) {
      return '<div class="gpc-bar ' + (v ? 'active' : '') + '" title="J-' + (6 - i) + '"><i></i></div>';
    }).join('');
    var rate = Math.round(sum(days.slice(0, 7)) / 7 * 100);
    setHtml('gpc-regularity', '<div class="gpc-bars">' + bars + '</div>' +
      '<p class="gpc-hint"> Activité sur 7 jours : <b>' + rate + ' %</b> · régularité enregistrée : <b>' +
      esc(p.regularity) + ' %</b>. ' + LABEL + '.</p>' + meter(rate, rate >= 70 ? 'ok' : 'warn'));
  }
  function renderCompare() {
    if (privacy.allowCompare === false) {
      setHtml('gpc-compare', emptyHtml('Comparaison désactivée dans les réglages de confidentialité locaux.'));
      return;
    }
    var a = findById(profiles, state.compareA) || profiles[0];
    var b = findById(profiles, state.compareB) || profiles[1] || profiles[0];
    if (!a || !b) { setHtml('gpc-compare', emptyHtml('Deux profils sont nécessaires.')); return; }
    function row(label, va, vb) {
      return '<tr><td>' + esc(label) + '</td><td>' + esc(va) + '</td><td>' + esc(vb) + '</td></tr>';
    }
    setHtml('gpc-compare', '<div class="gpc-table-wrap"><table class="gpc-table"><thead><tr><th>Critère</th><th>' +
      esc(a.name) + '</th><th>' + esc(b.name) + '</th></tr></thead><tbody>' +
      row('Niveau', a.level, b.level) + row('Trophées', a.trophies, b.trophies) +
      row('Meilleur score', a.best, b.best) + row('Série', a.streak, b.streak) +
      row('Régularité', a.regularity + ' %', b.regularity + ' %') +
      row('Niveau moyen deck', collectionAvg(a).toFixed(1), collectionAvg(b).toFixed(1)) +
      '</tbody></table></div><p class="gpc-hint">' + LABEL + '.</p>');
  }
  function shareText(p) {
    var name = privacy.hidePseudo ? 'Pseudo masqué (local)' : p.name;
    return LABEL + ' — Carte de partage locale\n' + name + ' · Niveau ' + p.level +
      '\nTrophées : ' + p.trophies + ' · Meilleur : ' + p.best +
      '\nSérie : ' + p.streak + ' · Régularité : ' + p.regularity + ' %';
  }
  function renderShare() {
    var p = activeProfile();
    var name = privacy.hidePseudo ? 'Pseudo masqué (local)' : p.name;
    setHtml('gpc-share', '<div class="gpc-share-card"><h5>' + esc(name) + '</h5>' +
      '<span class="gpc-pill">' + LABEL + '</span><div class="gpc-stat-grid">' +
      stat('Niveau', p.level) + stat('Trophées', p.trophies) + stat('Meilleur', p.best) +
      stat('Série', p.streak) + '</div><p class="gpc-hint">Aucune donnée n’est envoyée : la carte reste sur cet appareil.</p></div>');
  }

  /* ------------------------------------------------------------------ */
  /* 8. Rendu — clans                                                    */
  /* ------------------------------------------------------------------ */
  function filteredClans() {
    return clans.filter(function (c) {
      var activity = state.filters.activity;
      var score = num(state.filters.score, 0);
      if (activity !== 'all' && c.activity !== activity) return false;
      if (activity === 'all' && state.filters.score !== 'all' && clanAvg(c) < score) return false;
      if (activity !== 'all' && state.filters.score !== 'all' && clanAvg(c) < score) return false;
      return true;
    });
  }
  function renderExplorer() {
    var list = filteredClans();
    if (!list.length) { setHtml('gpc-clan-list', emptyHtml('Aucun clan local ne correspond aux filtres.')); return; }
    setHtml('gpc-clan-list', list.map(function (c) {
      var pinned = favorites.indexOf(c.id) >= 0;
      var health = clanHealth(c);
      return '<div class="gpc-clan-item ' + (c.id === state.clanId ? 'selected' : '') + '">' +
        '<div class="gpc-crest">' + esc(c.crest || c.tag || '?') + '</div>' +
        '<div class="gpc-grow"><b>' + esc(c.name) + '</b> <span class="gpc-pill">#' + esc(c.tag) + '</span>' +
        '<small>' + (c.membersList || []).length + ' membres · score moyen ' + Math.round(clanAvg(c)) +
        ' · exigence ' + esc(c.requirement) + ' · activité ' + esc(c.activity) + '</small>' +
        meter(health, health >= 70 ? 'ok' : 'warn') + '</div>' +
        '<div class="gpc-actions"><button type="button" class="gpc-btn tiny" data-gpc-action="clan-select" data-id="' + esc(c.id) + '">Voir la fiche</button>' +
        '<button type="button" class="gpc-btn tiny" data-gpc-action="clan-pin" data-id="' + esc(c.id) + '">' + (pinned ? 'Désépingler' : 'Épingler') + '</button>' +
        '<button type="button" class="gpc-btn tiny" data-gpc-action="clan-edit" data-id="' + esc(c.id) + '">Modifier</button></div></div>';
    }).join(''));
  }
  function renderClanDetail() {
    var c = activeClan();
    if (!c) { setHtml('gpc-clan-detail', emptyHtml('Aucun clan local sélectionné.')); return; }
    var health = clanHealth(c);
    setHtml('gpc-clan-detail', '<div class="gpc-row"><div class="gpc-crest">' + esc(c.crest || c.tag || '?') + '</div>' +
      '<div class="gpc-grow"><b>' + esc(c.name) + '</b> <span class="gpc-pill">#' + esc(c.tag) + '</span>' +
      '<small>' + esc(c.description) + '</small></div></div><div class="gpc-stat-grid">' +
      stat('Membres', (c.membersList || []).length) + stat('Score moyen', Math.round(clanAvg(c))) +
      stat('Exigence', c.requirement) + stat('Activité', c.activity) + '</div>' +
      '<p class="gpc-hint">Santé du clan (calcul local) : <b>' + health + ' % — ' + healthLabel(health) + '</b></p>' +
      meter(health, health >= 70 ? 'ok' : 'warn') + '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function memberTable(list, action) {
    if (!list.length) return emptyHtml('Aucun membre ne correspond aux filtres locaux.');
    return '<div class="gpc-table-wrap"><table class="gpc-table"><thead><tr>' +
      '<th>Membre</th><th>Rôle</th><th>Niveau</th><th>Points</th><th>Présence</th><th>Fiche</th></tr></thead><tbody>' +
      list.map(function (m, i) {
        return '<tr><td>' + esc(m.name) + '</td><td>' + esc(m.role) + '</td><td>' + esc(m.level) + '</td><td>' +
          esc(m.points) + '</td><td>' + esc(m.presence) + '</td><td><button type="button" class="gpc-btn tiny" data-gpc-action="' +
          action + '" data-index="' + i + '">Voir</button></td></tr>';
      }).join('') + '</tbody></table></div><p class="gpc-hint">' + LABEL + '.</p>';
  }
  function renderClanMembers() {
    var c = activeClan();
    setHtml('gpc-clan-members', c ? memberTable(c.membersList || [], 'quick-clan') : emptyHtml('Aucun clan sélectionné.'));
  }
  function renderPodium() {
    var topPlayers = profiles.slice().sort(function (a, b) { return num(b.trophies, 0) - num(a.trophies, 0); }).slice(0, 3);
    var topClans = clans.slice().sort(function (a, b) { return clanAvg(b) - clanAvg(a); }).slice(0, 3);
    var medals = ['🥇', '🥈', '🥉'];
    function block(title, list, fn) {
      return '<b>' + esc(title) + '</b><div class="gpc-podium">' + list.map(function (item, i) {
        return '<div class="gpc-medal">' + medals[i] + '<b>' + esc(item.name) + '</b>' + esc(fn(item)) + '</div>';
      }).join('') + '</div>';
    }
    setHtml('gpc-podium', block('Joueurs (local)', topPlayers, function (p) { return p.trophies + ' points'; }) +
      block('Clans (local)', topClans, function (c) { return Math.round(clanAvg(c)) + ' points moyens'; }) +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderClanCompare() {
    var a = findById(clans, state.compareClanA) || clans[0];
    var b = findById(clans, state.compareClanB) || clans[1] || clans[0];
    if (!a || !b) { setHtml('gpc-clan-compare', emptyHtml('Deux clans sont nécessaires.')); return; }
    function row(label, va, vb) { return '<tr><td>' + esc(label) + '</td><td>' + esc(va) + '</td><td>' + esc(vb) + '</td></tr>'; }
    setHtml('gpc-clan-compare', '<div class="gpc-table-wrap"><table class="gpc-table"><thead><tr><th>Critère</th><th>' +
      esc(a.name) + '</th><th>' + esc(b.name) + '</th></tr></thead><tbody>' +
      row('Membres', (a.membersList || []).length, (b.membersList || []).length) +
      row('Score moyen', Math.round(clanAvg(a)), Math.round(clanAvg(b))) +
      row('Exigence', a.requirement, b.requirement) + row('Activité', a.activity, b.activity) +
      row('Santé', clanHealth(a) + ' %', clanHealth(b) + ' %') +
      '</tbody></table></div><p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderFavorites() {
    var list = clans.filter(function (c) { return favorites.indexOf(c.id) >= 0; });
    if (!list.length) { setHtml('gpc-fav-list', emptyHtml('Aucun clan épinglé pour le moment.')); return; }
    setHtml('gpc-fav-list', '<ul class="gpc-list">' + list.map(function (c) {
      return '<li>📌 <b>' + esc(c.name) + '</b> #' + esc(c.tag) + '</li>';
    }).join('') + '</ul>');
  }
  function renderClanFormMsg() {
    var node = el('gpc-clan-form-msg');
    if (!node) return;
    node.textContent = state.editingClan ?
      'Modification en cours du clan fictif « ' + (findById(clans, state.editingClan) || {}).name + ' ». ' + LABEL + '.' :
      'Création d’un clan de test local. ' + LABEL + '.';
  }

  /* ------------------------------------------------------------------ */
  /* 9. Rendu — tableau de bord clan                                     */
  /* ------------------------------------------------------------------ */
  function renderDashboard() {
    var c = activeClan();
    if (!c) { setHtml('gpc-dash-summary', emptyHtml('Aucun clan local sélectionné.')); return; }
    var donations = sum((c.membersList || []).map(function (m) { return num(m.donations, 0); }));
    var health = clanHealth(c);
    setHtml('gpc-dash-summary', '<div class="gpc-stat-grid">' +
      stat('Clan', c.name) + stat('Membres', (c.membersList || []).length) +
      stat('Points moyens', Math.round(clanAvg(c))) + stat('Dons cumulés', donations) +
      stat('Santé', health + ' %') + stat('Activité', c.activity) + '</div>' + meter(health, health >= 70 ? 'ok' : 'warn') +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderDashMembers() {
    var c = activeClan();
    var list = (c && c.membersList ? c.membersList : []).filter(function (m) {
      if (state.filters.role !== 'all' && m.role !== state.filters.role) return false;
      if (state.filters.presence !== 'all' && m.presence !== state.filters.presence) return false;
      return true;
    });
    setHtml('gpc-dash-members', memberTable(list, 'quick-dash'));
  }
  function renderDonations() {
    var c = activeClan();
    var list = c && c.membersList ? c.membersList : [];
    if (!list.length) { setHtml('gpc-dash-donations', emptyHtml('Aucun échange local à afficher.')); return; }
    setHtml('gpc-dash-donations', '<div class="gpc-table-wrap"><table class="gpc-table"><thead><tr>' +
      '<th>Membre</th><th>Dons</th><th>Échanges</th></tr></thead><tbody>' +
      list.map(function (m) {
        return '<tr><td>' + esc(m.name) + '</td><td>' + esc(m.donations) + '</td><td>' + esc(m.exchanges) + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td><b>Total local</b></td><td><b>' +
      sum(list.map(function (m) { return num(m.donations, 0); })) + '</b></td><td><b>' +
      sum(list.map(function (m) { return num(m.exchanges, 0); })) + '</b></td></tr></tfoot></table></div>' +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderLog() {
    if (privacy.showActivity === false) {
      setHtml('gpc-dash-log', emptyHtml('Détails masqués par les réglages de confidentialité locaux.'));
      return;
    }
    if (!activities.length) { setHtml('gpc-dash-log', emptyHtml('Journal local vide.')); return; }
    setHtml('gpc-dash-log', '<ul class="gpc-list">' + activities.slice(0, 20).map(function (a) {
      return '<li><b>' + esc(fmtDate(a.at)) + '</b> — ' + esc(a.text) + '</li>';
    }).join('') + '</ul><p class="gpc-hint">' + LABEL + '.</p>');
  }

  /* ------------------------------------------------------------------ */
  /* 10. Rendu — mini-tournoi                                            */
  /* ------------------------------------------------------------------ */
  function renderTournParticipants() {
    var html = profiles.map(function (p) {
      var checked = tournament && tournament.participants &&
        tournament.participants.some(function (t) { return t.id === p.id; });
      return '<label class="gpc-check"><input type="checkbox" value="' + esc(p.id) + '"' + (checked ? ' checked' : '') + '> ' +
        esc(p.name) + '</label>';
    }).join('');
    setHtml('gpc-tourn-participants', html || emptyHtml('Aucun profil local disponible.'));
  }
  function renderRank() {
    if (!tournament) { setHtml('gpc-tourn-rank', emptyHtml('Aucun mini-tournoi local créé.')); return; }
    var list = tournament.participants.slice().sort(function (a, b) { return num(b.score, 0) - num(a.score, 0); });
    setHtml('gpc-tourn-rank', '<b>' + esc(tournament.name) + '</b><ul class="gpc-list">' +
      list.map(function (t, i) {
        return '<li>' + (i + 1) + '. <b>' + esc(t.name) + '</b> — ' + esc(t.score) + ' pts · ' +
          esc(t.wins) + ' victoire(s) <button type="button" class="gpc-btn tiny" data-gpc-action="tourn-point" data-id="' +
          esc(t.id) + '" data-points="1">+1</button> <button type="button" class="gpc-btn tiny" data-gpc-action="tourn-point" data-id="' +
          esc(t.id) + '" data-points="3">+3</button></li>';
      }).join('') + '</ul><p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderChallenge() {
    fillVsSelects();
    if (!tournament || !tournament.challenge || !tournament.challenge.a || !tournament.challenge.b) {
      setHtml('gpc-challenge', emptyHtml('Aucun défi 1v1 local lancé.'));
      return;
    }
    var a = findById(tournament.participants, tournament.challenge.a) || { name: '?' };
    var b = findById(tournament.participants, tournament.challenge.b) || { name: '?' };
    setHtml('gpc-challenge', '<div class="gpc-share-card"><b>Défi local : ' + esc(a.name) + ' contre ' + esc(b.name) + '</b>' +
      '<div class="gpc-actions"><button type="button" class="gpc-btn primary" data-gpc-action="challenge-win" data-side="a">Victoire ' + esc(a.name) + '</button>' +
      '<button type="button" class="gpc-btn" data-gpc-action="challenge-win" data-side="b">Victoire ' + esc(b.name) + '</button></div>' +
      '<p class="gpc-hint">' + LABEL + ' — aucun résultat officiel.</p></div>');
  }
  function renderDraft() {
    var last = state.draftHistory[0];
    if (!last) { setHtml('gpc-draft', emptyHtml('Aucun tirage local effectué.')); }
    else {
      setHtml('gpc-draft', '<div class="gpc-share-card"><b>Choix proposés</b><div class="gpc-actions">' +
        '<span class="gpc-pill ' + (last.chosen === last.a ? 'ok' : '') + '">' + esc(last.a) + '</span>' +
        '<span class="gpc-pill ' + (last.chosen === last.b ? 'ok' : '') + '">' + esc(last.b) + '</span></div>' +
        '<p class="gpc-hint">Choix retenu (tirage local) : <b>' + esc(last.chosen) + '</b></p></div>');
    }
  }
  function renderDraftHistory() {
    setHtml('gpc-draft-history', state.draftHistory.length ?
      '<ul class="gpc-list">' + state.draftHistory.map(function (d) {
        return '<li>' + esc(fmtDate(d.at)) + ' — ' + esc(d.a) + ' / ' + esc(d.b) + ' → <b>' + esc(d.chosen) + '</b></li>';
      }).join('') + '</ul>' : emptyHtml('Aucun tirage local enregistré.'));
  }

  /* ------------------------------------------------------------------ */
  /* 11. Rendu — saison, badges, confidentialité                         */
  /* ------------------------------------------------------------------ */
  function countdownText() {
    var diff = seasonEnd - Date.now();
    if (diff <= 0) return 'Échéance locale atteinte';
    var days = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    return days + ' j ' + hours + ' h';
  }
  function renderSeasonCount() {
    var node = el('gpc-season-input');
    if (node) node.value = dtLocalValue(seasonEnd);
    setHtml('gpc-season-count', '<div class="gpc-stat-grid">' +
      stat('Temps restant (local)', countdownText()) + stat('Échéance fictive', fmtDate(seasonEnd)) + '</div>' +
      '<p class="gpc-hint">' + LABEL + ' — compteur fictif, sans lien avec une saison officielle.</p>');
  }
  function renderRecap() {
    var p = activeProfile();
    setHtml('gpc-season-recap', '<div class="gpc-stat-grid">' +
      stat('Profil', p.name) + stat('Trophées', p.trophies) + stat('Meilleur score', p.best) +
      stat('Série', p.streak) + stat('Victoires', p.wins) + stat('Régularité', p.regularity + ' %') + '</div>' +
      '<p class="gpc-hint">' + LABEL + ' — récapitulatif local de fin de saison fictive.</p>');
  }
  function renderRecords() {
    var p = activeProfile();
    var bestScore = (p.scores || []).reduce(function (acc, s) { return Math.max(acc, num(s.v, 0)); }, num(p.best, 0));
    setHtml('gpc-records', '<ul class="gpc-list">' +
      '<li>🏆 Meilleur score local : <b>' + bestScore + '</b></li>' +
      '<li>🔥 Série en cours : <b>' + esc(p.streak) + '</b></li>' +
      '<li>📅 Régularité : <b>' + esc(p.regularity) + ' %</b></li>' +
      '<li>⚔️ Victoires enregistrées : <b>' + esc(p.wins) + '</b></li></ul>' +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderWeekly() {
    var p = activeProfile();
    var scores = (p.scores || []).slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var prev = scores.slice(Math.max(0, scores.length - 8), Math.max(0, scores.length - 4));
    var cur = scores.slice(Math.max(0, scores.length - 4));
    var pv = sum(prev.map(function (s) { return num(s.v, 0); }));
    var cv = sum(cur.map(function (s) { return num(s.v, 0); }));
    var max = Math.max(pv, cv, 1);
    setHtml('gpc-weekly', '<div class="gpc-stat-grid">' +
      stat('Semaine précédente (démo)', pv) + stat('Semaine actuelle (démo)', cv) +
      stat('Écart local', (cv - pv >= 0 ? '+' : '') + (cv - pv)) + '</div>' +
      '<p class="gpc-hint">Progression précédente</p>' + meter(pv / max * 100, 'warn') +
      '<p class="gpc-hint">Progression actuelle</p>' + meter(cv / max * 100, 'ok') +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }
  function badgeUnlocked(id, p) {
    if (id === 'b1') return num(p.regularity, 0) >= 75;
    if (id === 'b2') return num(p.streak, 0) >= 3;
    if (id === 'b3') return num(p.best, 0) >= 5000;
    if (id === 'b4') return num(p.wins, 0) >= 200;
    return false;
  }
  function renderBadgeList() {
    var p = activeProfile();
    setHtml('gpc-badges', '<ul class="gpc-list">' + BADGES.map(function (b) {
      var ok = badgeUnlocked(b.id, p);
      return '<li>' + esc(b.icon) + ' <b>' + esc(b.name) + '</b> — ' + esc(b.need) +
        ' <span class="gpc-pill ' + (ok ? 'ok' : 'warn') + '">' + (ok ? 'Débloqué (local)' : 'À débloquer (local)') + '</span></li>';
    }).join('') + '</ul>');
  }
  function renderBadgeGallery() {
    var p = activeProfile();
    setHtml('gpc-badge-gallery', BADGES.map(function (b) {
      return '<div class="gpc-badge ' + (badgeUnlocked(b.id, p) ? '' : 'locked') + '"><span>' + esc(b.icon) + '</span>' +
        esc(b.name) + '</div>';
    }).join(''));
  }
  function renderBadges() { renderBadgeList(); renderBadgeGallery(); }
  function renderEvents() {
    setHtml('gpc-events', '<ul class="gpc-list">' + EVENTS.map(function (ev) {
      var d = Math.max(0, Math.ceil((seasonEnd - ev.offset * 86400000 - Date.now()) / 86400000));
      return '<li>' + esc(ev.name) + ' — dans <b>' + d + ' jour(s)</b> (échéance locale fictive)</li>';
    }).join('') + '</ul><p class="gpc-hint">' + LABEL + '.</p>');
  }
  function renderPrivacy() {
    var a = el('gpc-priv-pseudo'), b = el('gpc-priv-compare'), c = el('gpc-priv-activity');
    if (a) a.checked = privacy.hidePseudo === true;
    if (b) b.checked = privacy.allowCompare !== false;
    if (c) c.checked = privacy.showActivity !== false;
  }
  function renderStates() {
    setHtml('gpc-states', '<p class="gpc-hint">Chargement sobre</p>' + loadingHtml() +
      '<p class="gpc-hint">État vide</p>' + emptyHtml('Aucun élément local à afficher.') +
      '<p class="gpc-hint">' + LABEL + '.</p>');
  }

  /* ------------------------------------------------------------------ */
  /* 12. Dispatch de rendu                                               */
  /* ------------------------------------------------------------------ */
  function renderPanel(id, first) {
    if (id === 'profil') {
      fillProfileSelects();
      var p = el('gpc-profile-select');
      if (p) state.profileId = p.value;
      var profile = activeProfile();
      paint(first, 'gpc-profile-card', function () { renderProfileCard(profile); });
      paint(first, 'gpc-collection', function () { renderCollection(profile); });
      paint(first, 'gpc-deck', function () { renderDeck(profile); });
      paint(first, 'gpc-deck-badge', function () { renderDeckBadge(profile); });
      paint(first, 'gpc-history', function () { renderHistory(profile); });
      paint(first, 'gpc-regularity', function () { renderRegularity(profile); });
      toggleHidden('gpc-reset-confirm', true);
      toggleHidden('gpc-profile-create', true);
      return;
    }
    if (id === 'partage') {
      fillProfileSelects();
      paint(first, 'gpc-compare', renderCompare);
      paint(first, 'gpc-share', renderShare);
      return;
    }
    if (id === 'clans') {
      fillClanSelects();
      paint(first, 'gpc-clan-list', renderExplorer);
      paint(first, 'gpc-clan-detail', renderClanDetail);
      paint(first, 'gpc-clan-members', renderClanMembers);
      paint(first, 'gpc-podium', renderPodium);
      paint(first, 'gpc-clan-compare', renderClanCompare);
      paint(first, 'gpc-fav-list', renderFavorites);
      renderClanFormMsg();
      closeQuick();
      return;
    }
    if (id === 'dashboard') {
      paint(first, 'gpc-dash-summary', renderDashboard);
      paint(first, 'gpc-dash-members', renderDashMembers);
      paint(first, 'gpc-dash-donations', renderDonations);
      paint(first, 'gpc-dash-log', renderLog);
      closeQuick();
      return;
    }
    if (id === 'tournoi') {
      renderTournParticipants();
      fillVsSelects();
      paint(first, 'gpc-tourn-rank', renderRank);
      paint(first, 'gpc-challenge', renderChallenge);
      paint(first, 'gpc-draft', renderDraft);
      paint(first, 'gpc-draft-history', renderDraftHistory);
      return;
    }
    if (id === 'saison') {
      renderSeasonCount();
      paint(first, 'gpc-season-recap', renderRecap);
      paint(first, 'gpc-records', renderRecords);
      paint(first, 'gpc-weekly', renderWeekly);
      paint(first, 'gpc-badges', renderBadgeList);
      paint(first, 'gpc-badge-gallery', renderBadgeGallery);
      paint(first, 'gpc-events', renderEvents);
      return;
    }
    if (id === 'confidentialite') {
      renderPrivacy();
      setHtml('gpc-states', '');
      toggleHidden('gpc-states', true);
    }
  }
  function refreshAll() {
    fillProfileSelects();
    fillClanSelects();
    for (var i = 0; i < PANEL_DEFS.length; i++) {
      var id = PANEL_DEFS[i].id;
      if (state.rendered[id]) renderPanel(id);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 13. Actions                                                         */
  /* ------------------------------------------------------------------ */
  function createProfile() {
    var input = el('gpc-new-profile-name');
    var name = cleanName(input ? input.value : '');
    if (!name) { toast('Saisissez un nom de profil local.'); return; }
    var p = clone(DEMO_PROFILES[0]);
    p.id = 'p' + Date.now().toString(36);
    p.name = name + ' (démo)';
    p.level = 20; p.trophies = 3000; p.best = 3000; p.streak = 0;
    p.wins = 0; p.losses = 0; p.regularity = 0; p.activeDays = [0, 0, 0, 0, 0, 0, 0]; p.scores = [];
    for (var i = 0; i < CARD_KEYS.length; i++) p.cards[CARD_KEYS[i]] = 1;
    profiles.push(p);
    state.profileId = p.id;
    saveProfiles();
    lsSet('active_profile', p.id);
    if (input) input.value = '';
    logActivity('Profil local de démonstration créé');
    refreshAll();
    toast('Profil local de démonstration créé.');
  }
  function addScore() {
    var p = activeProfile();
    p.scores = (p.scores || []).concat([{ d: isoDay(Date.now()), v: num(p.trophies, 0) }]);
    if (num(p.trophies, 0) > num(p.best, 0)) p.best = num(p.trophies, 0);
    saveProfiles();
    renderHistory(p);
    renderRecords();
    toast('Score local enregistré dans l’historique.');
  }
  function toggleDay() {
    var p = activeProfile();
    p.activeDays = (p.activeDays || [0, 0, 0, 0, 0, 0, 0]).slice(0, 7);
    while (p.activeDays.length < 7) p.activeDays.push(0);
    p.activeDays[6] = p.activeDays[6] ? 0 : 1;
    p.regularity = Math.round(sum(p.activeDays) / 7 * 100);
    saveProfiles();
    renderRegularity(p);
    toast('Activité du jour mise à jour en local.');
  }
  function resetProfile() {
    var p = activeProfile();
    var base = findById(DEMO_PROFILES, p.id);
    if (base) {
      var index = profiles.indexOf(p);
      if (index >= 0) profiles[index] = clone(base);
    } else {
      p.level = 20; p.trophies = 3000; p.best = 3000; p.streak = 0; p.wins = 0; p.losses = 0;
      p.regularity = 0; p.activeDays = [0, 0, 0, 0, 0, 0, 0]; p.scores = [];
      for (var i = 0; i < CARD_KEYS.length; i++) p.cards[CARD_KEYS[i]] = 1;
    }
    saveProfiles();
    logActivity('Réinitialisation sélective d’un profil local');
    refreshAll();
    toast('Profil sélectionné réinitialisé (les autres sont intacts).');
  }
  function toggleFavorite(id) {
    var i = favorites.indexOf(id);
    if (i >= 0) favorites.splice(i, 1); else favorites.push(id);
    jsonSet('favorites', favorites);
    renderExplorer();
    renderFavorites();
  }
  function fillClanForm(c) {
    var name = el('gpc-clan-name'), tag = el('gpc-clan-tag');
    var req = el('gpc-clan-requirement'), act = el('gpc-clan-activity');
    if (name) name.value = c ? c.name : '';
    if (tag) tag.value = c ? c.tag : '';
    if (req) req.value = c ? c.requirement : 4000;
    if (act) act.value = c ? c.activity : 'actif';
  }
  function readClanForm() {
    var name = cleanName(el('gpc-clan-name') ? el('gpc-clan-name').value : '');
    var tag = cleanName(el('gpc-clan-tag') ? el('gpc-clan-tag').value : '').replace(/\s/g, '').slice(0, 6).toUpperCase();
    if (!name || !tag) { toast('Renseignez un nom et un tag pour le clan de test.'); return null; }
    return {
      name: name, tag: tag, crest: tag.slice(0, 3),
      requirement: clamp(Math.round(num(el('gpc-clan-requirement') ? el('gpc-clan-requirement').value : 4000, 4000)), 0, 99999),
      activity: el('gpc-clan-activity') ? el('gpc-clan-activity').value : 'actif',
      description: 'Clan fictif de démonstration locale.',
      membersList: []
    };
  }
  function createClan() {
    var c = readClanForm();
    if (!c) return;
    c.id = 'c' + Date.now().toString(36);
    clans.push(c);
    state.clanId = c.id;
    saveClans();
    state.editingClan = '';
    fillClanForm(null);
    logActivity('Clan de test local créé');
    refreshAll();
    toast('Clan de test local créé.');
  }
  function editClan(id) {
    var c = findById(clans, id);
    if (!c) return;
    state.editingClan = id;
    state.clanId = id;
    fillClanForm(c);
    renderClanFormMsg();
    renderClanDetail();
    renderClanMembers();
    renderDashboard();
    toast('Clan fictif chargé dans le formulaire.');
  }
  function saveEditClan() {
    if (!state.editingClan) { toast('Sélectionnez d’abord « Modifier » sur un clan.'); return; }
    var c = findById(clans, state.editingClan);
    var data = readClanForm();
    if (!c || !data) return;
    c.name = data.name; c.tag = data.tag; c.crest = data.crest;
    c.requirement = data.requirement; c.activity = data.activity;
    saveClans();
    state.editingClan = '';
    logActivity('Clan de test local modifié');
    refreshAll();
    toast('Clan de test local modifié.');
  }
  function resetClans() {
    clans = clone(DEMO_CLANS);
    saveClans();
    state.clanId = clans[0].id;
    favorites = favorites.filter(function (id) { return !!findById(clans, id); });
    jsonSet('favorites', favorites);
    state.editingClan = '';
    fillClanForm(null);
    logActivity('Clans de démonstration rétablis');
    refreshAll();
    toast('Clans de démonstration rétablis.');
  }
  function createTournament() {
    var name = cleanName(el('gpc-tourn-name') ? el('gpc-tourn-name').value : '') || 'Mini-tournoi local';
    var ids = [];
    qsa('#gpc-tourn-participants input[type="checkbox"]').forEach(function (cb) { if (cb.checked) ids.push(cb.value); });
    if (ids.length < 2) { toast('Sélectionnez au moins deux participants locaux.'); return; }
    tournament = {
      name: name,
      participants: ids.map(function (id) {
        var p = findById(profiles, id);
        return { id: id, name: p ? p.name : id, score: 0, wins: 0 };
      }),
      challenge: { a: '', b: '' }
    };
    jsonSet('tournament', tournament);
    logActivity('Mini-tournoi local créé');
    renderTournParticipants();
    renderRank();
    renderChallenge();
    toast('Mini-tournoi local créé.');
  }
  function resetTournament() {
    tournament = null;
    lsDel('tournament');
    renderTournParticipants();
    renderRank();
    renderChallenge();
    toast('Mini-tournoi local réinitialisé.');
  }
  function tournPoint(id, points) {
    if (!tournament) { toast('Créez d’abord un mini-tournoi local.'); return; }
    var t = findById(tournament.participants, id);
    if (!t) return;
    t.score += clamp(Math.round(num(points, 0)), 0, 100);
    jsonSet('tournament', tournament);
    renderRank();
  }
  function startChallenge() {
    if (!tournament) { toast('Créez d’abord un mini-tournoi local.'); return; }
    var a = el('gpc-vs-a') ? el('gpc-vs-a').value : '';
    var b = el('gpc-vs-b') ? el('gpc-vs-b').value : '';
    if (!a || !b || a === b) { toast('Choisissez deux participants différents.'); return; }
    tournament.challenge = { a: a, b: b };
    jsonSet('tournament', tournament);
    renderChallenge();
    toast('Défi 1v1 local lancé.');
  }
  function winChallenge(side) {
    if (!tournament || !tournament.challenge) return;
    var id = side === 'a' ? tournament.challenge.a : tournament.challenge.b;
    var t = findById(tournament.participants, id);
    if (!t) return;
    t.wins += 1;
    t.score += 3;
    jsonSet('tournament', tournament);
    logActivity('Victoire locale enregistrée pour ' + t.name);
    renderRank();
    renderChallenge();
    toast('Victoire locale enregistrée.');
  }
  function drawDraft() {
    var pairs = [
      [CARD_LABELS.hog, CARD_LABELS.archers],
      [CARD_LABELS.giant, CARD_LABELS.fireball],
      [CARD_LABELS.edragon, CARD_LABELS.rage],
      [CARD_LABELS.furnace, CARD_LABELS.barbs]
    ];
    var pair = pick(pairs);
    state.draftHistory.unshift({ a: pair[0], b: pair[1], chosen: pick(pair), at: Date.now() });
    if (state.draftHistory.length > 8) state.draftHistory.pop();
    renderDraft();
    renderDraftHistory();
  }
  function applySeason() {
    var input = el('gpc-season-input');
    var ts = input ? new Date(input.value).getTime() : NaN;
    if (!isFinite(ts) || ts <= 0) { toast('Échéance locale invalide.'); return; }
    seasonEnd = ts;
    lsSet('season_end', seasonEnd);
    renderSeasonCount();
    renderEvents();
    toast('Échéance fictive locale enregistrée.');
  }
  function resetSeason() {
    seasonEnd = defaultSeasonEnd();
    lsSet('season_end', seasonEnd);
    renderSeasonCount();
    renderEvents();
    toast('Échéance de démonstration réinitialisée.');
  }

  function handleAction(action, node) {
    switch (action) {
      case 'close': closePanel(); break;
      case 'menu': toggleMenu(); break;
      case 'open-panel': openPanel(node.getAttribute('data-panel')); break;
      case 'profile-create': toggleHidden('gpc-profile-create', !el('gpc-profile-create').classList.contains('hidden')); break;
      case 'profile-add': createProfile(); break;
      case 'deck-calc': renderDeck(activeProfile()); renderDeckBadge(activeProfile()); break;
      case 'score-add': addScore(); break;
      case 'day-toggle': toggleDay(); break;
      case 'reset-ask': toggleHidden('gpc-reset-confirm', false); break;
      case 'reset-cancel': toggleHidden('gpc-reset-confirm', true); break;
      case 'reset-confirm': resetProfile(); break;
      case 'copy-share': copyText(shareText(activeProfile())); break;
      case 'clan-select':
        state.clanId = node.getAttribute('data-id') || state.clanId;
        renderExplorer(); renderClanDetail(); renderClanMembers(); renderDashboard(); renderDonations(); renderClanFormMsg();
        break;
      case 'clan-pin': toggleFavorite(node.getAttribute('data-id')); break;
      case 'clan-edit': editClan(node.getAttribute('data-id')); break;
      case 'clan-create': createClan(); break;
      case 'clan-save-edit': saveEditClan(); break;
      case 'clan-reset': resetClans(); break;
      case 'quick-clan': quickMember('gpc-clan-quick', node.getAttribute('data-index'), false); break;
      case 'quick-dash': quickMember('gpc-dash-quick', node.getAttribute('data-index'), true); break;
      case 'quick-close': closeQuick(); break;
      case 'log-clear':
        activities = [];
        jsonSet('activities', activities);
        renderLog();
        toast('Journal local effacé.');
        break;
      case 'tourn-create': createTournament(); break;
      case 'tourn-reset': resetTournament(); break;
      case 'tourn-point': tournPoint(node.getAttribute('data-id'), node.getAttribute('data-points')); break;
      case 'challenge-start': startChallenge(); break;
      case 'challenge-win': winChallenge(node.getAttribute('data-side')); break;
      case 'draft-draw': drawDraft(); break;
      case 'deck-copy':
        copyText(el('gpc-deck-text') ? el('gpc-deck-text').value : '');
        break;
      case 'season-apply': applySeason(); break;
      case 'season-reset': resetSeason(); break;
      case 'states-toggle':
        renderStates();
        toggleHidden('gpc-states', !el('gpc-states').classList.contains('hidden'));
        break;
      default: break;
    }
  }
  function handleChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var id = t.id || '';
    if (id === 'gpc-profile-select') {
      state.profileId = t.value;
      lsSet('active_profile', state.profileId);
      refreshAll();
      return;
    }
    if (id === 'gpc-cmp-a') { state.compareA = t.value; renderCompare(); return; }
    if (id === 'gpc-cmp-b') { state.compareB = t.value; renderCompare(); return; }
    if (id === 'gpc-cmp-clan-a') { state.compareClanA = t.value; renderClanCompare(); return; }
    if (id === 'gpc-cmp-clan-b') { state.compareClanB = t.value; renderClanCompare(); return; }
    if (id === 'gpc-filter-activity') { state.filters.activity = t.value; renderExplorer(); return; }
    if (id === 'gpc-filter-score') { state.filters.score = t.value; renderExplorer(); return; }
    if (id === 'gpc-filter-role') { state.filters.role = t.value; renderDashMembers(); return; }
    if (id === 'gpc-filter-presence') { state.filters.presence = t.value; renderDashMembers(); return; }
    if (id === 'gpc-priv-pseudo') { privacy.hidePseudo = !!t.checked; savePrivacy(); renderShare(); return; }
    if (id === 'gpc-priv-compare') { privacy.allowCompare = !!t.checked; savePrivacy(); renderCompare(); return; }
    if (id === 'gpc-priv-activity') {
      privacy.showActivity = !!t.checked;
      savePrivacy();
      renderLog();
      closeQuick();
      return;
    }
  }
  function handleInput(e) {
    var t = e.target;
    var key = t && t.getAttribute ? t.getAttribute('data-gpc-card') : null;
    if (!key) return;
    var p = activeProfile();
    var level = clamp(Math.round(num(t.value, 1)), 1, 15);
    p.cards = p.cards || {};
    p.cards[key] = level;
    saveProfiles();
    var label = el('gpc-lvl-' + key);
    if (label) label.textContent = String(level);
    var average = el('gpc-collection-avg');
    if (average) average.textContent = collectionAvg(p).toFixed(1);
    renderDeck(p);
    renderDeckBadge(p);
  }

  function bind() {
    var toggle = el('gpc-toggle');
    var backdrop = el('gpc-backdrop');
    on(toggle, 'click', function () { toggleMenu(); });
    on(backdrop, 'click', function () { closePanel(); });
    on(doc, 'click', function (e) {
      var node = e.target;
      while (node && node.nodeType === 1) {
        var action = node.getAttribute && node.getAttribute('data-gpc-action');
        if (action) { handleAction(action, node); return; }
        node = node.parentNode;
      }
      if (!state.panel && !state.menu) return;
      var root = el('gbProfileClanRoot');
      var panel = state.panel ? panelEl(state.panel) : null;
      if ((panel && contains(panel, e.target)) || contains(root, e.target)) return;
      if (state.panel) closePanel(); else hideMenu();
    }, false);
    on(doc, 'keydown', function (e) {
      if (e.key !== 'Escape' && e.keyCode !== 27) return;
      if (state.quick) { closeQuick(); e.preventDefault(); return; }
      if (state.panel) { closePanel(); e.preventDefault(); return; }
      if (state.menu) { hideMenu(); e.preventDefault(); }
    }, false);
    on(doc, 'change', handleChange, false);
    on(doc, 'input', handleInput, false);
    try {
      if (window.GB && typeof window.GB.onEsc === 'function') {
        window.GB.onEsc(function () {
          if (state.quick) { closeQuick(); return true; }
          if (state.panel) { closePanel(); return true; }
          if (state.menu) { hideMenu(); return true; }
          return false;
        });
      }
    } catch (e) {}
    setInterval(function () {
      if (state.panel === 'saison') {
        renderSeasonCount();
        renderEvents();
      }
    }, 60000);
  }

  /* ------------------------------------------------------------------ */
  /* 14. Démarrage                                                       */
  /* ------------------------------------------------------------------ */
  function init() {
    loadAll();
    buildDom();
    bind();
    renderPrivacy();
    fillProfileSelects();
    fillClanSelects();
    fillVsSelects();
  }
  if (doc.readyState === 'loading') on(doc, 'DOMContentLoaded', init);
  else init();

  window.GBProfileClan = {
    open: openPanel,
    close: closePanel,
    label: LABEL,
    version: '1.0'
  };
  window.__gbProfileClanReady = true;
})();
