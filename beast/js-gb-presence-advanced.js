/* The Golden Beast — Présence avancée « Amis & Membres » (module autonome).
   Aucune modification du code existant : ce fichier lit le DOM et le cache
   déjà produit par app.js. Les IP ne sont jamais rendues hors mode développeur.
   Toutes les clés locales sont préfixées cr_adv_ . */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 0. Prérequis et utilitaires ES5                                     */
  /* ------------------------------------------------------------------ */
  var doc = document;
  var GB = window.GB || null;
  var $ = function (sel, root) { return (root || doc).querySelector(sel); };
  var $$ = function (sel, root) {
    try { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); } catch (e) { return []; }
  };
  var esc = function (value) {
    var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return map[c]; });
  };
  function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function lsSet(key, value) { try { localStorage.setItem(key, String(value)); } catch (e) {} }
  function lsDel(key) { try { localStorage.removeItem(key); } catch (e) {} }
  function jsonGet(key, fallback) {
    try { var raw = lsGet(key); return raw === null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
  }
  function jsonSet(key, value) { lsSet(key, JSON.stringify(value)); }

  function notify(message) {
    var msg = String(message || '');
    if (GB && typeof GB.toast === 'function') GB.toast(msg);
    else if (window.App && typeof App.notify === 'function') App.notify(msg);
  }
  function onEscape(fn) {
    if (GB && typeof GB.onEsc === 'function') { GB.onEsc(fn); return; }
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.keyCode === 27) fn(); });
  }
  function baseUrl() {
    if (/^https?:$/i.test(location.protocol)) return location.origin;
    return lsGet('cr_server') || 'http://127.0.0.1:5000';
  }

  var MAX_LOG = 100;
  var DEFAULT_DISPLAY_MS = 5000;
  var DEFAULT_INACTIVITY_MIN = 30;
  var SIM_NICK = 'AmiTest';

  var settings = jsonGet('cr_adv_settings', {}) || {};
  var cfg = {
    displayMs: clampNum(settings.displayMs, 1000, 60000, DEFAULT_DISPLAY_MS),
    inactivityMin: clampNum(settings.inactivityMin, 1, 480, DEFAULT_INACTIVITY_MIN),
    maskIp: !!settings.maskIp,
    hideDepartures: !!settings.hideDepartures,
    onlineOnly: settings.onlineOnly !== false,
    sortBy: settings.sortBy || 'arrival'
  };
  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }
  function saveCfg() { jsonSet('cr_adv_settings', cfg); }

  /* ------------------------------------------------------------------ */
  /* 1. État local                                                       */
  /* ------------------------------------------------------------------ */
  var state = {
    users: {},           /* clé nick en minuscules -> fiche */
    log: [],             /* journal entrées/sorties, max 100 */
    ipHistory: {},       /* nick -> [{ip,at}] */
    profiles: [],        /* pseudos enregistrés (quick-pick) */
    initialized: false,
    linkLost: false,
    lastSyncAt: 0,
    newJoins: 0,
    devDenied: false,
    devDeniedAt: 0,
    devWasOn: false,
    hiddenAt: 0,
    leaving: false,
    sim: null,
    lastNetClass: ''
  };
  var isArray = function (v) { return Object.prototype.toString.call(v) === '[object Array]'; };
  var logStored = jsonGet('cr_adv_log', []);
  if (isArray(logStored)) state.log = logStored.slice(-MAX_LOG);
  var historyStored = jsonGet('cr_adv_ip_history', {});
  if (historyStored && typeof historyStored === 'object' && !isArray(historyStored)) state.ipHistory = historyStored;
  var profilesStored = jsonGet('cr_adv_profiles', []);
  if (isArray(profilesStored)) state.profiles = profilesStored.slice(0, 12);

  /* ------------------------------------------------------------------ */
  /* 2. Contrôle d'accès développeur (barrière stricte)                  */
  /* ------------------------------------------------------------------ */
  function isDev() {
    var token = null;
    try { token = localStorage.getItem('cr_dev_token'); } catch (e) {}
    var visible = !!(doc.body && doc.body.classList && doc.body.classList.contains('dev-visible'));
    var appDev = false;
    try {
      if (window.App && typeof App.isDevSurface === 'function') appDev = !!App.isDevSurface();
      else if (window.App && typeof App.getState === 'function') {
        var s = App.getState();
        appDev = !!(s && (s.devRole === 'owner' || (s.you && s.you.admin)));
      }
    } catch (e) {}
    return !!(token || visible || appDev);
  }

  /* ------------------------------------------------------------------ */
  /* 3. Validation IP (IPv4 / IPv6, privée ou publique)                  */
  /* ------------------------------------------------------------------ */
  var IPV4_OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
  var IPV4_RE = new RegExp('^' + IPV4_OCTET + '(?:\\.' + IPV4_OCTET + '){3}$');
  var IPV6_RE = /^(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:|(?:[0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,5}(?::[0-9a-f]{1,4}){1,2}|(?:[0-9a-f]{1,4}:){1,4}(?::[0-9a-f]{1,4}){1,3}|(?:[0-9a-f]{1,4}:){1,3}(?::[0-9a-f]{1,4}){1,4}|(?:[0-9a-f]{1,4}:){1,2}(?::[0-9a-f]{1,4}){1,5}|[0-9a-f]{1,4}:(?:(?::[0-9a-f]{1,4}){1,6})|:(?:(?::[0-9a-f]{1,4}){1,7}|:)|::ffff:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})$/i;
  function ipFamily(value) {
    var s = String(value == null ? '' : value).trim();
    if (!s) return null;
    if (IPV4_RE.test(s)) return 'IPv4';
    if (s.indexOf(':') >= 0 && IPV6_RE.test(s)) return 'IPv6';
    return null;
  }
  function ipIsPrivate(value) {
    var s = String(value || '').trim();
    var fam = ipFamily(s);
    if (fam === 'IPv4') {
      var p = s.split('.').map(Number);
      if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
      if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
      if (p[0] === 192 && p[1] === 168) return true;
      if (p[0] === 169 && p[1] === 254) return true;
      if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
      return false;
    }
    if (fam === 'IPv6') {
      var low = s.toLowerCase();
      if (low === '::1' || low.indexOf('::1') === 0) return true;
      if (/^f[cd][0-9a-f]{2}:/.test(low)) return true;
      if (/^fe[89ab][0-9a-f]:/.test(low)) return true;
      if (low.indexOf('::ffff:') === 0) return ipIsPrivate(low.slice(7));
      return false;
    }
    return false;
  }
  function cleanIp(value) {
    var s = String(value == null ? '' : value).trim().replace(/\s*\/\d+$/, '');
    if (!ipFamily(s)) return '';
    /* Une IP publique confidentielle n'est jamais tronquée : on stocke la valeur validée. */
    return s;
  }
  function ipLabel(value) {
    var fam = ipFamily(value);
    if (!fam) return '—';
    return fam + (ipIsPrivate(value) ? ' · Privée' : ' · Publique');
  }
  function mask(value) {
    if (!cfg.maskIp || !value) return value;
    return '••••••••';
  }

  /* ------------------------------------------------------------------ */
  /* 4. Journal borné et historique IP                                   */
  /* ------------------------------------------------------------------ */
  function pushLog(entry) {
    state.log.push(entry);
    if (state.log.length > MAX_LOG) state.log = state.log.slice(-MAX_LOG);
    jsonSet('cr_adv_log', state.log);
  }
  function rememberIp(nick, ip) {
    var valid = cleanIp(ip);
    if (!valid) return;
    var key = String(nick || '').toLowerCase();
    if (!key) return;
    var arr = state.ipHistory[key] || [];
    var last = arr.length ? arr[arr.length - 1] : null;
    if (last && last.ip === valid) {
      last.at = Date.now();
    } else {
      arr.push({ ip: valid, at: Date.now() });
      if (arr.length > 20) arr = arr.slice(-20);
    }
    state.ipHistory[key] = arr;
    jsonSet('cr_adv_ip_history', state.ipHistory);
  }

  /* ------------------------------------------------------------------ */
  /* 5. Lecture de la présence existante (cache + DOM, sans réseau)      */
  /* ------------------------------------------------------------------ */
  function cachedMembers() {
    var data = jsonGet('cr_cached_state', null);
    if (!data || !isArray(data.members)) return [];
    return data.members;
  }
  function domMembers() {
    var box = $('#online-members');
    var out = [];
    if (!box) return out;
    $$('.member', box).forEach(function (row) {
      var bold = $('b', row);
      if (!bold) return;
      var nick = '';
      for (var i = 0; i < bold.childNodes.length; i++) {
        if (bold.childNodes[i].nodeType === 3) { nick = bold.childNodes[i].nodeValue.trim(); break; }
      }
      if (!nick) nick = (bold.textContent || '').replace(/ADMIN|MUTE|● En maintenance/gi, '').trim();
      if (!nick) return;
      var dot = $('.presence', row);
      var status = dot ? String(dot.className || '').replace('presence', '').trim() : 'offline';
      out.push({ nick: nick, online: status === 'online', status: status, source: 'dom' });
    });
    return out;
  }
  function pickIps(raw) {
    var result = { priv: '', pub: '' };
    var explicitPriv = cleanIp(raw.ipPrivate || raw.privateIp || raw.private_ip || '');
    var explicitPub = cleanIp(raw.ipPublic || raw.publicIp || raw.public_ip || '');
    var generic = cleanIp(raw.ip || raw.lastIp || raw.address || raw.remoteAddress || '');
    if (explicitPriv) result.priv = explicitPriv;
    if (explicitPub) result.pub = explicitPub;
    if (generic) {
      if (ipIsPrivate(generic)) { if (!result.priv) result.priv = generic; }
      else { if (!result.pub) result.pub = generic; }
    }
    return result;
  }
  function normalize(raw, source) {
    raw = raw || {};
    var nick = String((raw.nick || raw.name || raw.pseudo) || '').trim();
    if (!nick || nick.length > 60) return null;
    var ips = pickIps(raw || {});
    var online = false;
    if (source === 'dom') online = raw.online === true;
    else if (typeof raw.online === 'boolean') online = raw.online;
    else online = raw.status === 'online' || raw.connected === true || raw.state === 'online' || raw.state === 'idle';
    var lv = Number(raw.level || 0);
    var role = 'Membre';
    if (raw.admin || raw.devRole === 'owner') role = 'Administrateur';
    else if (raw.devRole === 'guest') role = 'Développeur';
    else if (lv >= 5) role = 'Chef IV';
    else if (lv >= 1) role = 'Chef';
    else if (raw.guest || raw.demo) role = 'Invité';
    return {
      key: nick.toLowerCase(), nick: nick, role: (typeof raw.role === 'string' && raw.role) ? raw.role : role, status: raw.status || raw.state || (online ? 'online' : 'offline'),
      online: online, ipPrivate: ips.priv, ipPublic: ips.pub, ipAt: Date.now(),
      level: lv, admin: !!raw.admin, source: source, sim: !!raw.sim,
      firstSeen: Date.now(), lastSeen: Date.now(), arrivedAt: Date.now(), lastActivity: Date.now()
    };
  }
  function collect() {
    var found = {};
    cachedMembers().forEach(function (raw) {
      var u = normalize(raw, 'cache');
      if (u && u.online) found[u.key] = u;
    });
    domMembers().forEach(function (raw) {
      var u = normalize(raw, 'dom');
      if (u && u.online && !found[u.key]) found[u.key] = u;
    });
    if (state.sim) found[state.sim.key] = state.sim;
    return found;
  }

  /* ------------------------------------------------------------------ */
  /* 6. Construction de l'interface (aucun existant n'est modifié)       */
  /* ------------------------------------------------------------------ */
  var screen = $('.screen[data-screen="online"]') || $('#screen-online');
  if (!screen || $('#gb-presence-adv')) {
    window.__gbPresenceReady = true;
    return;
  }
  var root = doc.createElement('div');
  root.className = 'gb-presence-adv';
  root.id = 'gb-presence-adv';
  root.innerHTML =
    '<div class="gb-adv-bar">' +
      '<span class="gb-adv-live" id="gb-adv-live"><i class="gb-adv-dot"></i>Connecté en temps réel</span>' +
      '<span class="gb-adv-count" id="gb-adv-count">0 en ligne</span>' +
      '<span class="gb-adv-new badge hidden" id="gb-adv-new">Nouvelle connexion</span>' +
      '<button type="button" class="gb-adv-btn" id="gb-adv-open-join">➕ Amis &amp; Membres</button>' +
      '<button type="button" class="gb-adv-btn hidden" id="gb-adv-open-dev">🛠️ Console développeur</button>' +
    '</div>' +
    '<div class="gb-adv-banner hidden" id="gb-adv-banner" role="status">Reconnexion en cours...</div>' +

    '<section class="gb-adv-panel hidden" id="gb-adv-join" aria-label="Amis et Membres">' +
      '<div class="gb-adv-panel-head"><h3>Amis &amp; Membres</h3>' +
        '<button type="button" class="gb-adv-close" id="gb-adv-close-join" aria-label="Fermer">✕</button></div>' +
      '<p class="gb-adv-hint">Retrouvez vos proches connectés. Votre pseudo reste enregistré sur cet appareil uniquement.</p>' +
      '<div class="gb-adv-profiles" id="gb-adv-profiles"></div>' +
      '<label class="gb-adv-label" for="gb-adv-nick">Votre pseudo</label>' +
      '<input id="gb-adv-nick" type="text" maxlength="40" autocomplete="nickname" placeholder="Votre pseudo">' +
      '<div class="gb-adv-error hidden" id="gb-adv-error">Saisissez un pseudo (au moins une lettre ou un chiffre).</div>' +
      '<button type="button" class="gb-adv-btn primary" id="gb-adv-join-btn">Rejoindre la session</button>' +
      '<p class="gb-adv-note">Le pseudo sert uniquement à l’affichage ; il ne prouve pas l’identité.</p>' +
    '</section>' +

    '<section class="gb-adv-block">' +
      '<div class="gb-adv-block-head"><h3>Présents</h3>' +
        '<span class="gb-adv-subcount" id="gb-adv-subcount">0</span>' +
        '<button type="button" class="gb-adv-link" id="gb-adv-toggle-departures">Masquer les départs</button>' +
      '</div>' +
      '<div class="gb-adv-present" id="gb-adv-present"></div>' +
      '<div class="gb-adv-departures" id="gb-adv-departures"></div>' +
      '<details class="gb-adv-history"><summary>Historique des départs</summary>' +
        '<div id="gb-adv-history-list"></div></details>' +
    '</section>' +

    '<section class="gb-adv-panel hidden" id="gb-adv-dev" aria-label="Console développeur">' +
      '<div class="gb-adv-panel-head"><h3>Console développeur</h3>' +
        '<button type="button" class="gb-adv-close" id="gb-adv-close-dev" aria-label="Fermer">✕</button></div>' +
      '<div class="gb-adv-notices">' +
        '<p class="gb-adv-note">Les pseudos et les IP affichés ne constituent pas une preuve d’identité : une IP peut être partagée, masquée ou usurpée.</p>' +
        '<p class="gb-adv-note">Derrière un proxy ou un reverse-proxy, l’IP peut provenir du champ X-Forwarded-For et n’être qu’une indication approximative.</p>' +
      '</div>' +
      '<div class="gb-adv-devstatus" id="gb-adv-devstatus">Mode développeur actif — données locales.</div>' +
      '<div class="gb-adv-dup hidden" id="gb-adv-dup"></div>' +
      '<div class="gb-adv-tools">' +
        '<input id="gb-adv-search" type="search" placeholder="Rechercher un pseudo ou une IP…">' +
        '<select id="gb-adv-sort" aria-label="Trier">' +
          '<option value="arrival">Tri : arrivée</option><option value="name">Tri : nom</option>' +
          '<option value="role">Tri : rôle</option><option value="ip">Tri : IP</option>' +
        '</select>' +
        '<label class="gb-adv-check"><input type="checkbox" id="gb-adv-online-only" checked> En ligne seulement</label>' +
        '<label class="gb-adv-check"><input type="checkbox" id="gb-adv-mask"> Masquer les IP (captures)</label>' +
        '<label class="gb-adv-num">Affichage départs (ms) <input type="number" id="gb-adv-display" min="1000" max="60000" step="500"></label>' +
        '<label class="gb-adv-num">Inactivité (min) <input type="number" id="gb-adv-inactivity" min="1" max="480" step="1"></label>' +
      '</div>' +
      '<div class="gb-adv-actions">' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-sim-join">Simuler une arrivée</button>' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-sim-leave">Simuler un départ</button>' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-check">Vérifier la connexion</button>' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-export-json">Exporter JSON</button>' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-export-text">Exporter texte</button>' +
        '<button type="button" class="gb-adv-btn" id="gb-adv-cleanup">Nettoyer le local</button>' +
      '</div>' +
      '<div class="gb-adv-users" id="gb-adv-users"></div>' +
    '</section>';
  screen.appendChild(root);

  var el = {
    live: $('#gb-adv-live', root), count: $('#gb-adv-count', root), fresh: $('#gb-adv-new', root),
    banner: $('#gb-adv-banner', root), join: $('#gb-adv-join', root), dev: $('#gb-adv-dev', root),
    nick: $('#gb-adv-nick', root), error: $('#gb-adv-error', root), profiles: $('#gb-adv-profiles', root),
    present: $('#gb-adv-present', root), departures: $('#gb-adv-departures', root),
    history: $('#gb-adv-history-list', root), users: $('#gb-adv-users', root),
    search: $('#gb-adv-search', root), sort: $('#gb-adv-sort', root),
    onlineOnly: $('#gb-adv-online-only', root), mask: $('#gb-adv-mask', root),
    display: $('#gb-adv-display', root), inactivity: $('#gb-adv-inactivity', root),
    devStatus: $('#gb-adv-devstatus', root), dup: $('#gb-adv-dup', root),
    subcount: $('#gb-adv-subcount', root), toggleDep: $('#gb-adv-toggle-departures', root),
    openDev: $('#gb-adv-open-dev', root)
  };

  function show(panel) { if (panel) panel.classList.remove('hidden'); }
  function hide(panel) { if (panel) panel.classList.add('hidden'); }
  function isOpen(panel) { return !!panel && !panel.classList.contains('hidden'); }

  /* ------------------------------------------------------------------ */
  /* 7. Rendu                                                            */
  /* ------------------------------------------------------------------ */
  function duration(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return s + ' s';
    var m = Math.floor(s / 60);
    if (m < 60) return m + ' min ' + (s % 60) + ' s';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function ago(ts) {
    if (!ts) return 'il y a un moment';
    return 'il y a ' + duration(Date.now() - ts);
  }
  function userList() {
    var arr = [];
    Object.keys(state.users).forEach(function (k) { arr.push(state.users[k]); });
    return arr;
  }
  function onlineList() {
    return userList().filter(function (u) { return !!u.online; });
  }
  function renderLive() {
    var n = onlineList().length;
    if (el.count) el.count.textContent = n === 1 ? '1 en ligne' : n + ' en ligne';
    if (el.subcount) el.subcount.textContent = String(n);
    if (el.live) {
      el.live.classList.toggle('is-lost', !!state.linkLost);
      el.live.innerHTML = '<i class="gb-adv-dot"></i>' + (state.linkLost ? 'Lien instable' : 'Connecté en temps réel');
    }
    if (el.banner) el.banner.classList.toggle('hidden', !state.linkLost);
    if (el.openDev) el.openDev.classList.toggle('hidden', !isDev());
    if (el.fresh) {
      el.fresh.classList.toggle('hidden', state.newJoins < 1);
      el.fresh.textContent = state.newJoins > 1 ? state.newJoins + ' nouvelles connexions' : 'Nouvelle connexion';
    }
    if (el.toggleDep) el.toggleDep.textContent = cfg.hideDepartures ? 'Afficher les départs' : 'Masquer les départs';
  }
  function roleBadge(u) {
    var cls = 'gb-adv-role';
    if (u.role === 'Administrateur') cls += ' admin';
    else if (u.role.indexOf('Chef') === 0 || u.role === 'Développeur') cls += ' staff';
    else if (u.role === 'Invité') cls += ' guest';
    return '<span class="' + cls + '">' + esc(u.role) + '</span>';
  }
  function renderPresent() {
    if (!el.present) return;
    var list = onlineList().sort(function (a, b) { return a.arrivedAt - b.arrivedAt; });
    if (!list.length) {
      el.present.innerHTML = '<div class="gb-adv-empty">Aucun ami connecté pour le moment.</div>';
      return;
    }
    el.present.innerHTML = list.map(function (u) {
      return '<div class="gb-adv-person">' +
        '<span class="gb-adv-avatar">' + esc((u.nick || '?').charAt(0).toUpperCase()) + '</span>' +
        '<span class="gb-adv-person-main"><b>' + esc(u.nick) + '</b> ' + roleBadge(u) +
          '<span class="gb-adv-elapsed" data-arrived="' + u.arrivedAt + '">Depuis ' + duration(Date.now() - u.arrivedAt) + '</span>' +
        '</span>' +
        '<span class="gb-adv-activity" data-user="' + esc(u.key) + '" title="Dernière activité">Activité : ' + ago(u.lastActivity) + '</span>' +
      '</div>';
    }).join('');
  }
  function renderDepartures() {
    if (!el.departures) return;
    if (cfg.hideDepartures) { hide(el.departures); } else { show(el.departures); }
    var now = Date.now();
    var recent = state.log.filter(function (x) { return x.type === 'leave' && (now - x.at) <= cfg.displayMs; });
    el.departures.innerHTML = recent.slice().reverse().map(function (x) {
      return '<div class="gb-adv-depart">' + esc(x.text) + '</div>';
    }).join('');
    if (el.history) {
      var all = state.log.filter(function (x) { return x.type === 'leave'; }).slice().reverse().slice(0, MAX_LOG);
      el.history.innerHTML = all.length ? all.map(function (x) {
        return '<div class="gb-adv-hist-row">' + esc(x.text) + ' <small>' + esc(new Date(x.at).toLocaleString('fr-FR')) + '</small></div>';
      }).join('') : '<div class="gb-adv-empty">Aucun départ enregistré.</div>';
    }
  }
  function renderProfiles() {
    if (!el.profiles) return;
    var names = [];
    (state.profiles || []).forEach(function (p) { if (names.indexOf(p) < 0) names.push(p); });
    var last = lsGet('cr_adv_profile');
    if (last && names.indexOf(last) < 0) names.unshift(last);
    if (!names.length) {
      el.profiles.innerHTML = '<span class="gb-adv-empty">Aucun profil enregistré.</span>';
      return;
    }
    el.profiles.innerHTML = names.slice(0, 8).map(function (n) {
      return '<button type="button" class="gb-adv-chip" data-profile="' + esc(n) + '">' + esc(n) + '</button>';
    }).join('');
  }
  function validateNick(value) {
    var s = String(value == null ? '' : value).trim();
    return s.length > 0 && /[A-Za-z0-9À-ÿ_]/i.test(s);
  }
  function sortedUsers() {
    var list = userList();
    if (cfg.onlineOnly) list = list.filter(function (u) { return !!u.online; });
    var q = el.search ? String(el.search.value || '').trim().toLowerCase() : '';
    if (q) list = list.filter(function (u) {
      return u.nick.toLowerCase().indexOf(q) >= 0 ||
        (isDev() && ((u.ipPrivate || '').indexOf(q) >= 0 || (u.ipPublic || '').indexOf(q) >= 0));
    });
    list.sort(function (a, b) {
      if (cfg.sortBy === 'name') return a.nick.localeCompare(b.nick, 'fr');
      if (cfg.sortBy === 'role') return a.role.localeCompare(b.role, 'fr') || a.nick.localeCompare(b.nick, 'fr');
      if (cfg.sortBy === 'ip') return (a.ipPrivate || a.ipPublic || '~').localeCompare(b.ipPrivate || b.ipPublic || '~');
      return a.arrivedAt - b.arrivedAt;
    });
    return list;
  }
  function ipRow(label, value) {
    var shown = value ? mask(value) : '—';
    var copy = value
      ? '<button type="button" class="gb-adv-copy" data-copy="' + esc(value) + '">Copier</button>'
      : '';
    return '<div class="gb-adv-iprow"><span class="gb-adv-iplabel">' + esc(label) + '</span>' +
      '<code>' + esc(shown) + '</code>' +
      '<span class="gb-adv-iptype">' + esc(value ? ipLabel(value) : '—') + '</span>' + copy + '</div>';
  }
  function renderDev() {
    if (!el.users) return;
    var dev = isDev();
    state.devWasOn = dev;
    /* Barrière absolue : aucun noeud IP ne subsiste hors mode développeur. */
    if (!dev) {
      el.users.innerHTML = '';
      if (el.dup) { el.dup.innerHTML = ''; hide(el.dup); }
      if (el.devStatus) el.devStatus.textContent = 'Console indisponible hors mode développeur.';
      return;
    }
    if (el.devStatus) {
      el.devStatus.textContent = state.devDenied
        ? 'Endpoint développeur refusé (403) : affichage limité aux données locales.'
        : 'Mode développeur actif — données locales' + (cfg.maskIp ? ' · IP masquées.' : '.');
    }
    var list = sortedUsers();
    if (!list.length) {
      el.users.innerHTML = '<div class="gb-adv-empty">Aucun utilisateur à afficher.</div>';
    } else {
      el.users.innerHTML = list.map(function (u) {
        var hist = state.ipHistory[u.key] || [];
        var histText = hist.length ? hist.slice(-5).map(function (h) {
          return esc(mask(h.ip)) + ' <small>' + esc(new Date(h.at).toLocaleString('fr-FR')) + '</small>';
        }).join('<br>') : '—';
        return '<article class="gb-adv-user" data-key="' + esc(u.key) + '">' +
          '<div class="gb-adv-user-head"><b>' + esc(u.nick) + '</b> ' + roleBadge(u) +
            '<span class="gb-adv-status ' + (u.online ? 'on' : 'off') + '">' + esc(u.status || 'offline') + '</span></div>' +
          '<div class="gb-adv-user-meta">Arrivée : ' + esc(new Date(u.arrivedAt).toLocaleString('fr-FR')) +
            ' · ' + esc(ago(u.lastActivity)) + (u.sim ? ' · simulation' : '') + '</div>' +
          ipRow('IP privée', u.ipPrivate) + ipRow('IP publique', u.ipPublic) +
          '<div class="gb-adv-ipUpdated">Mise à jour IP : ' + esc(u.ipAt ? ago(u.ipAt) : '—') + '</div>' +
          '<div class="gb-adv-hist"><b>Historique IP</b><div>' + histText + '</div></div>' +
        '</article>';
      }).join('');
    }
    /* Détection d'IP dupliquée (dev uniquement, données validées). */
    var seen = {}, dup = [];
    userList().forEach(function (u) {
      [u.ipPrivate, u.ipPublic].forEach(function (ip) {
        if (!ip) return;
        if (seen[ip] && dup.indexOf(ip) < 0) dup.push(ip);
        seen[ip] = true;
      });
    });
    if (el.dup) {
      if (dup.length) {
        el.dup.textContent = '⚠️ IP partagée détectée : ' + dup.map(function (ip) { return mask(ip); }).join(', ') + '.';
        show(el.dup);
      } else { hide(el.dup); }
    }
  }
  function tick() {
    $$('.gb-adv-elapsed', root).forEach(function (node) {
      var at = Number(node.getAttribute('data-arrived') || 0);
      if (at) node.textContent = 'Depuis ' + duration(Date.now() - at);
    });
    $$('.gb-adv-activity', root).forEach(function (node) {
      var key = node.getAttribute('data-user');
      if (key && state.users[key]) node.textContent = 'Activité : ' + ago(state.users[key].lastActivity);
    });
    renderDepartures();
  }

  /* ------------------------------------------------------------------ */
  /* 8. Synchronisation, arrivées et départs                             */
  /* ------------------------------------------------------------------ */
  function departureText(u, reason) {
    var base = u.nick + ' a quitté la session';
    if (reason === 'signal') base = u.nick + ' — connexion perdue';
    else if (reason === 'expiry') base = u.nick + ' — session expirée pour inactivité';
    else if (reason === 'silent') base = u.nick + ' a quitté la session (déconnexion silencieuse)';
    return base + ' — durée : ' + duration(Date.now() - u.arrivedAt) + '.';
  }
  function reasonFor(u) {
    if (state.linkLost) return 'signal';
    if (u.leaveReason) return u.leaveReason;
    if (Date.now() - u.lastActivity > cfg.inactivityMin * 60000) return 'expiry';
    return 'silent';
  }
  function sync() {
    var current = collect();
    var now = Date.now();
    Object.keys(current).forEach(function (key) {
      var incoming = current[key];
      var existing = state.users[key];
      if (existing) {
        existing.lastSeen = now;
        existing.lastActivity = now;
        existing.online = true;
        existing.status = incoming.status || 'online';
        existing.role = incoming.role || existing.role;
        if (incoming.ipPrivate) { existing.ipPrivate = incoming.ipPrivate; existing.ipAt = now; rememberIp(existing.nick, incoming.ipPrivate); }
        if (incoming.ipPublic) { existing.ipPublic = incoming.ipPublic; existing.ipAt = now; rememberIp(existing.nick, incoming.ipPublic); }
      } else {
        incoming.arrivedAt = now;
        incoming.firstSeen = now;
        state.users[key] = incoming;
        if (incoming.ipPrivate) rememberIp(incoming.nick, incoming.ipPrivate);
        if (incoming.ipPublic) rememberIp(incoming.nick, incoming.ipPublic);
        if (state.initialized) {
          state.newJoins++;
          pushLog({ type: 'join', nick: incoming.nick, at: now, text: incoming.nick + ' a rejoint la session.' });
          notify('👥 ' + incoming.nick + ' a rejoint la session.');
        }
      }
    });
    Object.keys(state.users).forEach(function (key) {
      var u = state.users[key];
      if (current[key] || !u.online) return;
      if (u.sim) return; /* le départ simulé est géré explicitement */
      var reason = reasonFor(u);
      var text = departureText(u, reason);
      pushLog({ type: 'leave', nick: u.nick, reason: reason, at: now, text: text });
      notify(text);
      delete state.users[key];
    });
    if (!state.initialized) state.initialized = true; /* aucun message fantôme au chargement */
    state.lastSyncAt = now;
    renderLive(); renderPresent(); renderDepartures();
    if (isDev()) renderDev();
  }

  /* ------------------------------------------------------------------ */
  /* 9. Lien, bannière de reconnexion et contrôle de connexion            */
  /* ------------------------------------------------------------------ */
  function setLinkLost(lost) {
    if (state.linkLost === !!lost) { renderLive(); return; }
    state.linkLost = !!lost;
    renderLive();
    if (!lost && el.banner) el.banner.classList.add('hidden');
  }
  function observeNetDot() {
    var dot = $('#net-dot');
    if (dot && window.MutationObserver) {
      new MutationObserver(function () {
        setLinkLost(dot.classList.contains('offline'));
      }).observe(dot, { attributes: true, attributeFilter: ['class'] });
    }
  }
  function checkConnectivity(manual) {
    if (typeof fetch !== 'function') {
      if (manual) notify('Vérification indisponible sur cet appareil.');
      return Promise.resolve(false);
    }
    if (checkConnectivity._pending) return Promise.resolve(false);
    checkConnectivity._pending = true;
    var url = baseUrl().replace(/\/$/, '') + '/api/online/state';
    return fetch(url, { cache: 'no-store' }).then(function (res) {
      checkConnectivity._pending = false;
      var ok = res.ok;
      setLinkLost(!ok);
      if (ok) {
        notify('Connexion vérifiée.');
        try { res.json().then(function (data) {
          if (data && data.members && data.members.length) {
            /* fusion légère sans toucher à l'état de l'application existante */
            var enriched = {};
            data.members.forEach(function (raw) {
              var u = normalize(raw, 'cache');
              if (u && u.online) enriched[u.key] = u;
            });
            Object.keys(enriched).forEach(function (k) {
              var incoming = enriched[k], existing = state.users[k];
              if (existing) {
                if (incoming.ipPrivate) existing.ipPrivate = incoming.ipPrivate;
                if (incoming.ipPublic) existing.ipPublic = incoming.ipPublic;
                existing.lastActivity = Date.now();
                existing.online = true;
              } else { state.users[k] = incoming; }
            });
            sync();
          }
        }).catch(function () {}); } catch (e) {}
      } else if (manual) {
        notify('Serveur indisponible (' + res.status + ').');
      }
      return ok;
    }).catch(function () {
      checkConnectivity._pending = false;
      setLinkLost(true);
      if (manual) notify('Connexion perdue — nouvelle tentative en cours.');
      return false;
    });
  }
  function fetchDevState() {
    if (!isDev()) return;
    if (state.devDenied && Date.now() - state.devDeniedAt < 60000) return;
    if (typeof fetch !== 'function') return;
    var token = null;
    try { token = localStorage.getItem('cr_dev_token'); } catch (e) {}
    var headers = {};
    if (token) headers['X-Admin-Token'] = token;
    headers['Content-Type'] = 'application/json';
    var opts = { method: 'POST', cache: 'no-store', headers: headers, body: JSON.stringify({ export: 'json' }) };
    fetch(baseUrl().replace(/\/$/, '') + '/api/online/dev/state', opts).then(function (res) {
      if (res.status === 403) {
        state.devDenied = true; state.devDeniedAt = Date.now();
        if (isDev()) renderDev();
        notify('Accès développeur refusé par le serveur (403).');
        return;
      }
      if (!res.ok) return;
      state.devDenied = false;
      return res.json().then(function (data) {
        if (!data || !data.users) return;
        data.users.forEach(function (raw) {
          var u = normalize(raw, 'dev');
          if (!u) return;
          var existing = state.users[u.key];
          if (existing) {
            if (u.ipPrivate) { existing.ipPrivate = u.ipPrivate; existing.ipAt = Date.now(); rememberIp(existing.nick, u.ipPrivate); }
            if (u.ipPublic) { existing.ipPublic = u.ipPublic; existing.ipAt = Date.now(); rememberIp(existing.nick, u.ipPublic); }
            if (u.role) existing.role = u.role;
          } else if (u.online) {
            u.arrivedAt = Date.now(); u.leaveReason = '';
            state.users[u.key] = u;
          }
        });
        if (isDev()) renderDev();
      });
    }).catch(function () { /* endpoint facultatif : silence */ });
  }

  /* ------------------------------------------------------------------ */
  /* 10. Nettoyage local des orphelins (uniquement cr_adv_*)              */
  /* ------------------------------------------------------------------ */
  function cleanupOrphans() {
    var cutoff = Date.now() - 30 * 86400000;
    state.log = state.log.filter(function (x) { return x && x.at && x.at >= cutoff; });
    jsonSet('cr_adv_log', state.log);
    var active = {};
    Object.keys(state.users).forEach(function (k) { active[k] = true; });
    Object.keys(state.ipHistory).forEach(function (k) {
      var arr = (state.ipHistory[k] || []).filter(function (h) { return h && h.at && h.at >= cutoff; });
      if (!arr.length || (!active[k] && arr.length && arr[arr.length - 1].at < Date.now() - 7 * 86400000)) {
        delete state.ipHistory[k];
      } else { state.ipHistory[k] = arr; }
    });
    jsonSet('cr_adv_ip_history', state.ipHistory);
    state.profiles = (state.profiles || []).filter(function (p) { return typeof p === 'string' && p.trim(); });
    jsonSet('cr_adv_profiles', state.profiles);
    var keys = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('cr_adv_') === 0) keys.push(k);
    }
    keys.forEach(function (k) {
      var v = localStorage.getItem(k);
      if (v === '' || v === 'null' || v === '[]' || v === '{}') lsDel(k);
    });
    notify('Nettoyage local terminé.');
  }

  /* ------------------------------------------------------------------ */
  /* 11. Export (développeur uniquement)                                 */
  /* ------------------------------------------------------------------ */
  function exportPayload(asText) {
    if (!isDev()) return;
    var rows = userList().map(function (u) {
      return {
        nick: u.nick, role: u.role, status: u.status, online: !!u.online,
        ipPrivee: u.ipPrivate || null, ipPublique: u.ipPublic || null,
        arrivee: new Date(u.arrivedAt).toISOString(),
        derniereActivite: new Date(u.lastActivity).toISOString(),
        ipMiseAJour: u.ipAt ? new Date(u.ipAt).toISOString() : null
      };
    });
    if (!asText) {
      download('gb-presence-' + Date.now() + '.json', JSON.stringify({ exporteLe: new Date().toISOString(), utilisateurs: rows, journal: state.log }, null, 2), 'application/json');
    } else {
      var lines = rows.map(function (r) {
        return [r.nick, r.role, r.status, r.ipPrivee || '—', r.ipPublique || '—', r.arrivee, r.derniereActivite].join(' | ');
      });
      download('gb-presence-' + Date.now() + '.txt', lines.join('\n'), 'text/plain');
    }
    notify('Export préparé.');
  }
  function download(name, content, type) {
    try {
      var blob = new Blob([content], { type: type + ';charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    } catch (e) {
      try { window.prompt('Copiez l’export :', content); } catch (err) {}
    }
  }
  function copyText(value) {
    if (!isDev() || !value) return;
    var done = function () { notify('IP copiée.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(fallback);
    } else fallback();
    function fallback() {
      try {
        var ta = doc.createElement('textarea');
        ta.value = value; ta.style.position = 'fixed'; ta.style.opacity = '0';
        doc.body.appendChild(ta); ta.select(); doc.execCommand('copy'); doc.body.removeChild(ta); done();
      } catch (e) { notify('Copie impossible sur cet appareil.'); }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 12. Simulation développeur                                          */
  /* ------------------------------------------------------------------ */
  function simulateJoin() {
    if (!isDev()) return;
    if (state.sim) { notify('Une simulation est déjà active.'); return; }
    var u = normalize({ nick: SIM_NICK, status: 'online', online: true, level: 0, sim: true, ipPrivate: '192.168.1.77' }, 'sim');
    u.arrivedAt = Date.now(); u.firstSeen = Date.now(); u.lastActivity = Date.now();
    state.sim = u;
    state.users[u.key] = u;
    state.newJoins++;
    pushLog({ type: 'join', nick: u.nick, at: Date.now(), text: u.nick + ' a rejoint la session (simulation).' });
    renderLive(); renderPresent(); renderDev(); renderDepartures();
    notify('Arrivée simulée ajoutée.');
  }
  function simulateLeave() {
    if (!isDev() || !state.sim) { notify('Aucune simulation active.'); return; }
    var u = state.sim;
    u.leaveReason = 'voluntary';
    var text = departureText(u, 'voluntary') + ' (simulation)';
    pushLog({ type: 'leave', nick: u.nick, reason: 'voluntary', at: Date.now(), text: text });
    delete state.users[u.key];
    state.sim = null;
    renderLive(); renderPresent(); renderDev(); renderDepartures();
    notify('Départ simulé enregistré.');
  }

  /* ------------------------------------------------------------------ */
  /* 13. Événements                                                      */
  /* ------------------------------------------------------------------ */
  function closeAll() { hide(el.join); hide(el.dev); }
  onEscape(function () {
    if (isOpen(el.dev)) { hide(el.dev); return true; }
    if (isOpen(el.join)) { hide(el.join); return true; }
    return false;
  });
  doc.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#gb-adv-open-join')) { closeAll(); show(el.join); return; }
    if (t.closest('#gb-adv-open-dev')) {
      if (!isDev()) { notify('Mode développeur requis.'); return; }
      closeAll(); show(el.dev); fetchDevState(); renderDev(); return;
    }
    if (t.closest('#gb-adv-close-join')) { hide(el.join); return; }
    if (t.closest('#gb-adv-close-dev')) { hide(el.dev); return; }
    if (isOpen(el.join) && !t.closest('#gb-adv-join')) { hide(el.join); }
    if (isOpen(el.dev) && !t.closest('#gb-adv-dev')) { hide(el.dev); }
    var chip = t.closest('[data-profile]');
    if (chip && el.nick) {
      el.nick.value = chip.getAttribute('data-profile') || '';
      if (el.error) hide(el.error);
      return;
    }
    var copy = t.closest('[data-copy]');
    if (copy) { copyText(copy.getAttribute('data-copy')); return; }
  });
  if (el.nick) el.nick.addEventListener('input', function () {
    var ok = validateNick(el.nick.value);
    if (el.error) el.error.classList.toggle('hidden', ok);
    el.nick.classList.toggle('is-invalid', !ok && String(el.nick.value).length > 0);
  });
  var joinBtn = $('#gb-adv-join-btn', root);
  if (joinBtn) joinBtn.addEventListener('click', function () {
    var value = String((el.nick && el.nick.value) || '').trim();
    if (!validateNick(value)) {
      if (el.error) { show(el.error); el.error.textContent = 'Pseudo invalide : saisissez au moins une lettre ou un chiffre.'; }
      if (el.nick) el.nick.focus();
      return;
    }
    if (el.error) hide(el.error);
    lsSet('cr_adv_profile', value);
    if (state.profiles.indexOf(value) < 0) {
      state.profiles.unshift(value);
      state.profiles = state.profiles.slice(0, 12);
      jsonSet('cr_adv_profiles', state.profiles);
    }
    renderProfiles();
    notify('Profil enregistré sur cet appareil.');
  });
  if (el.search) el.search.addEventListener('input', function () { if (isDev()) renderDev(); });
  if (el.sort) { el.sort.value = cfg.sortBy; el.sort.addEventListener('change', function () { cfg.sortBy = el.sort.value; saveCfg(); renderDev(); }); }
  if (el.onlineOnly) { el.onlineOnly.checked = !!cfg.onlineOnly; el.onlineOnly.addEventListener('change', function () { cfg.onlineOnly = el.onlineOnly.checked; saveCfg(); renderDev(); }); }
  if (el.mask) { el.mask.checked = !!cfg.maskIp; el.mask.addEventListener('change', function () { cfg.maskIp = !!el.mask.checked; saveCfg(); renderDev(); }); }
  if (el.display) {
    el.display.value = String(cfg.displayMs);
    el.display.addEventListener('change', function () { cfg.displayMs = clampNum(el.display.value, 1000, 60000, DEFAULT_DISPLAY_MS); el.display.value = String(cfg.displayMs); saveCfg(); renderDepartures(); });
  }
  if (el.inactivity) {
    el.inactivity.value = String(cfg.inactivityMin);
    el.inactivity.addEventListener('change', function () { cfg.inactivityMin = clampNum(el.inactivity.value, 1, 480, DEFAULT_INACTIVITY_MIN); el.inactivity.value = String(cfg.inactivityMin); saveCfg(); });
  }
  if (el.toggleDep) el.toggleDep.addEventListener('click', function () { cfg.hideDepartures = !cfg.hideDepartures; saveCfg(); renderLive(); renderDepartures(); });
  var bind = function (sel, fn) { var b = $(sel, root); if (b) b.addEventListener('click', fn); };
  bind('#gb-adv-sim-join', simulateJoin);
  bind('#gb-adv-sim-leave', simulateLeave);
  bind('#gb-adv-check', function () { checkConnectivity(true); });
  bind('#gb-adv-export-json', function () { exportPayload(false); });
  bind('#gb-adv-export-text', function () { exportPayload(true); });
  bind('#gb-adv-cleanup', function () { if (isDev()) cleanupOrphans(); });
  if (el.fresh) el.fresh.addEventListener('click', function () { state.newJoins = 0; renderLive(); });

  /* Cycle de vie : sortie propre, retour d'onglet, perte de signal. */
  function onLeave() {
    state.leaving = true;
    state.users = {};
    state.sim = null;
    jsonSet('cr_adv_log', state.log.slice(-MAX_LOG));
  }
  window.addEventListener('pagehide', onLeave);
  window.addEventListener('beforeunload', onLeave);
  window.addEventListener('pageshow', function () {
    /* Retour depuis le cache du navigateur : resynchronisation sans faux départs. */
    state.leaving = false;
    state.initialized = false;
    sync();
  });
  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) { state.hiddenAt = Date.now(); return; }
    var gap = Date.now() - (state.hiddenAt || 0);
    state.hiddenAt = 0;
    if (gap > 60000) {
      setLinkLost(true);
      sync();
      checkConnectivity(false);
    } else {
      sync();
    }
  });
  window.addEventListener('focus', function () { sync(); });

  /* ------------------------------------------------------------------ */
  /* 14. Observation du DOM et minuteurs                                 */
  /* ------------------------------------------------------------------ */
  var membersBox = $('#online-members');
  var observerTimer = null;
  function scheduleSync() {
    if (observerTimer) clearTimeout(observerTimer);
    observerTimer = setTimeout(function () { observerTimer = null; sync(); }, 90);
  }
  if (membersBox && window.MutationObserver) {
    new MutationObserver(scheduleSync).observe(membersBox, { childList: true, subtree: true, characterData: true });
  }
  observeNetDot();
  if (doc.body && window.MutationObserver) {
    new MutationObserver(function () {
      var dev = isDev();
      if (dev !== state.devWasOn) {
        state.devWasOn = dev;
        renderLive();
        if (!dev) closeAll();
        renderDev();
      }
    }).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  }

  setInterval(tick, 1000);
  setInterval(function () {
    if (!doc.hidden) sync();
  }, 2500);
  setInterval(function () {
    if (state.linkLost) checkConnectivity(false);
  }, 5000);
  setInterval(function () {
    /* Déconnexion silencieuse pour inactivité (helper configurable). */
    var limit = Date.now() - cfg.inactivityMin * 60000;
    Object.keys(state.users).forEach(function (key) {
      var u = state.users[key];
      if (!u.online || u.lastActivity > limit || u.sim) return;
      u.leaveReason = 'expiry';
      var text = departureText(u, 'expiry');
      pushLog({ type: 'leave', nick: u.nick, reason: 'expiry', at: Date.now(), text: text });
      notify(text);
      delete state.users[key];
      sync();
    });
    renderPresent();
  }, 60000);
  /* Détection de dormant : absence de rafraîchissement du cache applicatif. */
  setInterval(function () {
    if (doc.hidden) return;
    var cached = jsonGet('cr_cached_state', null);
    if (!cached || !cached.at) return;
    if (Date.now() - cached.at > 12000) setLinkLost(true);
    else if (!checkConnectivity._pending && state.linkLost && $('#net-dot') && !$('#net-dot').classList.contains('offline')) {
      setLinkLost(false);
    }
  }, 4000);

  /* ------------------------------------------------------------------ */
  /* 15. Initialisation silencieuse                                      */
  /* ------------------------------------------------------------------ */
  renderProfiles();
  sync();                       /* premier remplissage : aucun message */
  renderLive();
  renderDepartures();
  if (isDev()) renderDev();
  window.__gbPresenceReady = true;
})();
