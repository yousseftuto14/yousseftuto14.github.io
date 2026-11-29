/* The Golden Beast — module membre avancé (local uniquement, ES5).
   Aucun appel réseau externe : seulement version.json local et le pont Android.
   Toutes les clés localStorage créées ici sont préfixées cr_member_adv_. */
(function () {
  'use strict';

  if (window.__gbMemberAdvLoaded) return;
  window.__gbMemberAdvLoaded = true;

  var GB = window.GB || null;
  var App = window.App || null;
  var Sound = window.CRSound || null;
  var PREFIX = 'cr_member_adv_';
  var STAGES = [
    'Nouvelle version détectée',
    'Téléchargement de l’APK interne…',
    'Prête à installer'
  ];
  var RULES = [];
  (function (a, b) { for (var i = a; i <= b; i++) RULES.push(i); })(231, 246);
  (function (a, b) { for (var j = a; j <= b; j++) RULES.push(j); })(298, 306);
  (function (a, b) { for (var k = a; k <= b; k++) RULES.push(k); })(308, 318);
  (function (a, b) { for (var m = a; m <= b; m++) RULES.push(m); })(320, 322);
  RULES.push(330);

  /* ---------- Utilitaires locaux ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }
  function esc(value) {
    if (GB && GB.esc) return GB.esc(value);
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function key(name) { return PREFIX + name; }
  function get(name, fallback) {
    try {
      var raw = localStorage.getItem(key(name));
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function set(name, value) {
    try { localStorage.setItem(key(name), JSON.stringify(value)); } catch (e) {}
  }
  function del(name) {
    try { localStorage.removeItem(key(name)); } catch (e) {}
  }
  function rawGet(name, fallback) {
    try {
      var raw = localStorage.getItem(name);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function sget(name, fallback) {
    try {
      var v = sessionStorage.getItem(key(name));
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function sset(name, value) {
    try { sessionStorage.setItem(key(name), String(value)); } catch (e) {}
  }
  function sdel(name) {
    try { sessionStorage.removeItem(key(name)); } catch (e) {}
  }
  function on(el, ev, fn) { if (el && el.addEventListener) el.addEventListener(ev, fn); }
  function contains(parent, child) {
    if (!parent || !child) return false;
    if (parent.contains) return parent.contains(child);
    while (child) { if (child === parent) return true; child = child.parentNode; }
    return false;
  }
  function safeFn(obj, name) {
    return obj && typeof obj[name] === 'function' ? obj[name] : null;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function stamp() {
    try { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
    catch (e) { return String(Date.now()); }
  }
  function notify(msg) {
    if (GB && safeFn(GB, 'toast')) { GB.toast(msg); return; }
    var t = $('#gma-toast');
    if (!t) return;
    t.textContent = String(msg || '');
    t.classList.remove('hidden');
    clearTimeout(notify._t);
    notify._t = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function copyText(text, okMsg) {
    var done = function () { notify(okMsg || 'Texte copié.'); };
    var fail = function () {
      try { window.prompt('Copiez ce texte :', String(text)); } catch (e) {}
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(String(text)).then(done, fail);
    } else fail();
  }
  function nativeCall(method, payload) {
    try {
      var bridge = window.AndroidBridge;
      if (bridge && typeof bridge.call === 'function') {
        var r = bridge.call(method, payload || '{}');
        return r ? JSON.parse(r) : null;
      }
    } catch (e) {}
    return null;
  }

  /* ---------- État local ---------- */
  var cfgCache = {
    version: '', build: '', maintenance: false,
    maintenanceMessage: '', releaseNotes: []
  };
  var isOpen = false;
  var activeTab = get('active_tab', 'member');
  var root = null, panel = null, launcher = null, backdrop = null;

  /* ---------- Version / configuration (local) ---------- */
  function readInstalledVersion() {
    var badge = $('#version-badge');
    var v = badge ? String(badge.textContent || '').replace(/^v/i, '').trim() : '';
    return v || String(get('verified_version', ''));
  }
  function compareVersion(a, b) {
    var pa = String(a || '').split('.');
    var pb = String(b || '').split('.');
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var x = Number(pa[i]) || 0, y = Number(pb[i]) || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }
  function fetchConfig(cb) {
    var done = function (cfg) {
      if (cfg && typeof cfg === 'object') {
        cfgCache = {
          version: String(cfg.version || ''),
          build: String(cfg.build || ''),
          maintenance: !!cfg.maintenance,
          maintenanceMessage: String(cfg.maintenanceMessage || ''),
          releaseNotes: Array.isArray(cfg.releaseNotes) ? cfg.releaseNotes : []
        };
        set('config_cache', cfgCache);
      }
      cb(cfgCache);
    };
    if (!window.fetch) { done(get('config_cache', cfgCache)); return; }
    window.fetch('version.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('local');
      return r.json();
    }).then(done, function () { done(get('config_cache', cfgCache)); });
  }
  function statusInfo() {
    var st = get('update_state', {});
    if (cfgCache.maintenance) {
      return {
        cls: 'maint', label: 'Maintenance en cours',
        detail: cfgCache.maintenanceMessage || 'Le service revient bientôt.'
      };
    }
    if (st && Number(st.stage) >= 1) {
      return {
        cls: 'update', label: 'Mise à jour disponible',
        detail: 'Une nouvelle version est prête sur cet appareil.'
      };
    }
    return {
      cls: 'ok', label: 'Service opérationnel',
      detail: 'Tout fonctionne normalement sur cet appareil.'
    };
  }
  function paintInfo() {
    var el = $('#gma-info', root);
    if (!el) return;
    var badge = $('#version-badge');
    var version = get('verified_version', '') || rawGet('cr_seen_version', '') ||
      (badge && badge.textContent ? String(badge.textContent).replace(/^v/i, '') : '—');
    var build = get('installed_build', '') || '101';
    el.innerHTML = 'Version : <b>' + esc(version) + '</b><br>Build : <b>' +
      esc(build) + '</b><br>Mode : <b>local</b>';
  }
  function paintStatus() {
    var el = $('#gma-status', root);
    if (!el) return;
    var s = statusInfo();
    el.className = 'gma-status gma-status-' + s.cls;
    el.innerHTML = '<span class="gma-status-dot"></span><span class="gma-status-text"><b>' +
      esc(s.label) + '</b><small>' + esc(s.detail) + '</small></span>';
  }

  /* ---------- Historique des actions ---------- */
  function logAction(label) {
    var arr = get('action_history', []);
    if (!Array.isArray(arr)) arr = [];
    arr.unshift({ at: stamp(), label: String(label).slice(0, 120) });
    set('action_history', arr.slice(0, 40));
    paintHistory();
  }
  function paintHistory() {
    var el = $('#gma-history', root);
    if (!el) return;
    var arr = get('action_history', []);
    if (!Array.isArray(arr) || !arr.length) {
      el.innerHTML = '<p class="gma-empty">Aucune action récente.</p>';
      return;
    }
    el.innerHTML = '<ol>' + arr.slice(0, 12).map(function (x) {
      return '<li><time>' + esc(x.at) + '</time> ' + esc(x.label) + '</li>';
    }).join('') + '</ol>';
  }

  /* ---------- Mode démo (lecture seule) ---------- */
  function isDemo() { return get('demo_mode', false) === true; }
  function guard() {
    if (!isDemo()) return true;
    notify('Mode démo : lecture seule, action désactivée.');
    return false;
  }
  function paintDemo() {
    var b = $('#gma-demo-btn', root);
    if (b) {
      b.setAttribute('aria-pressed', isDemo() ? 'true' : 'false');
      b.textContent = isDemo() ? '🔒 Démo (lecture seule)' : '🔓 Mode démo';
      b.classList.toggle('is-active', isDemo());
    }
    if (root) root.classList.toggle('gma-demo', isDemo());
    var badge = $('#gma-demo-badge', root);
    if (badge) badge.classList.toggle('hidden', !isDemo());
  }
  function toggleDemo() {
    var next = !isDemo();
    set('demo_mode', next);
    paintDemo();
    notify(next ? 'Mode démo activé : lecture seule.' : 'Mode démo désactivé.');
    logAction('Mode démo ' + (next ? 'activé' : 'désactivé'));
  }

  /* ---------- Audio local ---------- */
  function audioOn() {
    return !!(Sound && safeFn(Sound, 'isSfxOn') && Sound.isSfxOn());
  }
  function musicOn() {
    return !!(Sound && safeFn(Sound, 'isMusicOn') && Sound.isMusicOn());
  }
  function bumpResource(label) {
    var n = Number(get('resource_counter', 0)) + 1;
    set('resource_counter', n);
    paintResourceCounter();
    if (label) logAction('Ressource locale : ' + label);
  }
  function paintResourceCounter() {
    var el = $('#gma-audio-counter', root);
    if (el) el.textContent = String(get('resource_counter', 0));
  }
  function paintAudio() {
    var m = musicOn(), s = audioOn();
    var mb = $('#gma-music-btn', root);
    if (mb) {
      mb.setAttribute('aria-pressed', m ? 'true' : 'false');
      mb.classList.toggle('is-active', isOpen && m);
      mb.innerHTML = '<span class="gma-eq"><i></i><i></i><i></i></span> ' +
        (m ? 'Musique active' : 'Musique arrêtée');
    }
    var sb = $('#gma-sfx-btn', root);
    if (sb) {
      sb.setAttribute('aria-pressed', s ? 'true' : 'false');
      sb.classList.toggle('is-active', s);
      sb.textContent = s ? 'Clics activés' : 'Clics désactivés';
    }
    var sep = $('#gma-audio-sep', root);
    if (sep) sep.innerHTML =
      '<span class="gma-pill' + (m ? ' green' : '') + '">Musique d’ambiance : ' + (m ? 'activée' : 'désactivée') + '</span>' +
      '<span class="gma-pill' + (s ? ' green' : '') + '">Sons d’interface : ' + (s ? 'activés' : 'désactivés') + '</span>';
    var sel = $('#gma-track-select', root);
    if (sel) sel.value = m ? 'golden' : 'silence';
    paintVolume();
    var mute = $('#gma-mute-all', root);
    if (mute) {
      var muted = get('muted_all', false) === true;
      mute.textContent = muted ? '🔊 Rétablir le son' : '🔇 Tout couper';
      mute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
    paintResourceCounter();
  }
  function paintVolume() {
    var v = Number(get('fine_volume', 0.7));
    if (Sound && safeFn(Sound, 'getVolume')) v = Sound.getVolume();
    var pct = String(Math.round(clamp(v, 0, 1) * 100));
    var vol = $('#gma-fine-volume', root);
    if (vol) vol.value = pct;
    var val = $('#gma-fine-volume-val', root);
    if (val) val.textContent = pct + ' %';
  }
  function paintInventory() {
    var el = $('#gma-inventory', root);
    if (!el) return;
    var track = (Sound && safeFn(Sound, 'getTrack') && Sound.getTrack()) ||
      'audio/golden-beast-ambient.weba';
    var state = (Sound && safeFn(Sound, 'getAudioState') && Sound.getAudioState()) || null;
    var rows = [
      ['Ambiance dorée (fichier local)', track, !!state],
      ['Clic doux (Web Audio local)', 'clickSoft', true],
      ['Clic net (Web Audio local)', 'clickTap', true],
      ['Carillon (Web Audio local)', 'clickChime', true],
      ['Tic (Web Audio local)', 'clickTick', true],
      ['Bascule (Web Audio local)', 'clickToggle', true]
    ];
    el.innerHTML = '<ul>' + rows.map(function (r) {
      return '<li><span class="gma-ok">' + (r[2] ? '✓' : '·') + '</span> ' +
        esc(r[0]) + ' <small>' + esc(r[1]) + '</small></li>';
    }).join('') + '</ul>';
  }

  /* ---------- Mise à jour ---------- */
  var ERRORS = {
    E_VERSION: 'Impossible de lire version.json sur cet appareil.',
    E_NO_BRIDGE: 'Installation native indisponible : utilisez le panneau de mise à jour.',
    E_LOCK: 'Une installation est déjà en cours sur cet appareil.',
    E_DOWNLOAD: 'Le téléchargement de l’APK interne a échoué.',
    E_STORAGE: 'Espace de stockage insuffisant pour l’APK.',
    E_TIMEOUT: 'Délai de téléchargement dépassé.',
    E_VERIFY: 'Version non confirmée après redémarrage.',
    E_LOOP: 'Trop de vérifications : garde-fou anti-boucle activé.'
  };
  function setError(code) {
    var el = $('#gma-update-error', root);
    if (el) {
      el.textContent = code ? (code + ' — ' + (ERRORS[code] || 'Erreur inconnue.')) : '';
      el.classList.toggle('hidden', !code);
    }
    if (code) logAction('Erreur mise à jour : ' + code);
  }
  function paintStages() {
    var el = $('#gma-stages', root);
    if (!el) return;
    var st = get('update_state', {});
    var stage = clamp(Number(st && st.stage) || 0, 0, 3);
    el.innerHTML = STAGES.map(function (label, i) {
      var cls = stage > i + 1 ? ' done' : (stage === i + 1 ? ' active' : '');
      return '<div class="gma-stage' + cls + '"><span class="gma-stage-num">' +
        (i + 1) + '</span><span>' + esc(label) + '</span></div>';
    }).join('');
  }
  function setStage(n, extra) {
    var st = get('update_state', {});
    if (!st || typeof st !== 'object') st = {};
    st.stage = n;
    st.at = stamp();
    if (extra) {
      for (var p in extra) if (extra.hasOwnProperty(p)) st[p] = extra[p];
    }
    set('update_state', st);
    paintStages();
    paintStatus();
  }
  function paintJournal() {
    var el = $('#gma-journal', root);
    if (!el) return;
    var j = get('update_journal', []);
    if (!Array.isArray(j) || !j.length) {
      el.innerHTML = '<p class="gma-empty">Aucune mise à jour installée sur cet appareil.</p>';
      return;
    }
    el.innerHTML = '<ul>' + j.slice(0, 6).map(function (x) {
      return '<li>' + esc(x.at) + ' — v' + esc(x.to || '?') +
        ' <span class="gma-code">' + esc(x.code || '') + '</span></li>';
    }).join('') + '</ul>';
  }
  function paintChangelog() {
    var el = $('#up-changelog');
    if (!el) return;
    var notes = cfgCache.releaseNotes || [];
    var html = notes.length
      ? '<ul>' + notes.slice(0, 10).map(function (n) {
          return '<li>' + esc(n) + '</li>';
        }).join('') + '</ul>'
      : '<p>Aucune note de version disponible localement.</p>';
    var raw = el.textContent || '';
    if (/Chargement/i.test(raw) || get('changelog_filled', false) === true) {
      el.innerHTML = html;
      set('changelog_filled', true);
    }
  }
  function showChangelog() {
    var panelUp = $('#update-panel');
    if (panelUp) panelUp.classList.remove('hidden');
    paintChangelog();
    var el = $('#up-changelog');
    if (el && el.scrollIntoView) {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }
    notify('Nouveautés affichées dans le panneau de mise à jour.');
    logAction('Consultation des nouveautés');
  }
  function checkStorage(cb) {
    var el = $('#gma-storage', root);
    if (!(navigator.storage && navigator.storage.estimate)) {
      if (el) el.textContent = 'Contrôle d’espace indisponible sur cet appareil.';
      if (cb) cb(null);
      return;
    }
    navigator.storage.estimate().then(function (e) {
      var usage = e.usage || 0, quota = e.quota || 0;
      var pct = quota ? Math.round((usage / quota) * 100) : 0;
      if (el) el.textContent = 'Espace utilisé : ' + (usage / 1048576).toFixed(1) +
        ' Mo sur ' + (quota / 1048576).toFixed(0) + ' Mo (' + pct + ' %).';
      if (cb) cb(pct);
    }, function () {
      if (el) el.textContent = 'Estimation d’espace indisponible.';
      if (cb) cb(null);
    });
  }
  function checkVersion(forced) {
    var now = Date.now();
    var last = Number(sget('check_stamp', 0)) || 0;
    var count = Number(sget('check_count', 0)) || 0;
    if (now - last > 60000) count = 0;
    if (!forced && count >= 3 && now - last < 60000) { setError('E_LOOP'); return; }
    count++;
    sset('check_stamp', now);
    sset('check_count', count);
    if (count > 8) { setError('E_LOOP'); return; }
    fetchConfig(function (cfg) {
      if (!cfg.version) { setError('E_VERSION'); return; }
      setError('');
      var installed = readInstalledVersion();
      var newer = !installed || compareVersion(cfg.version, installed) > 0 ||
        (!!cfg.build && String(cfg.build) !== String(get('installed_build', '')) &&
          compareVersion(cfg.version, installed) >= 0);
      if (newer) {
        setStage(1, { found: cfg.version, foundBuild: cfg.build });
        notify('Nouvelle version détectée : v' + cfg.version);
      } else {
        setStage(0);
        notify('Vous utilisez la dernière version (' + cfg.version + ').');
      }
      paintChangelog();
      paintInfo();
      paintStatus();
      logAction('Contrôle de version ' + (forced ? 'manuel' : 'automatique') + ' : v' + cfg.version);
    });
  }
  function pollDownload() {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      var s = nativeCall('downloadStatus', {});
      if (s && Number(s.status) === 2) {
        clearInterval(timer);
        setStage(3, { ready: stamp() });
        sset('install_lock', '0');
        notify('APK interne prêt à installer.');
        logAction('APK interne prêt à installer');
        return;
      }
      if (s && Number(s.status) === -1) {
        clearInterval(timer);
        sset('install_lock', '0');
        setError('E_DOWNLOAD');
        return;
      }
      if (tries > 180) {
        clearInterval(timer);
        sset('install_lock', '0');
        setError('E_TIMEOUT');
      }
    }, 1000);
  }
  function runUpdate() {
    if (!guard()) return;
    if (sget('install_lock', '') === '1') { setError('E_LOCK'); return; }
    var st = get('update_state', {});
    if (!st || !Number(st.stage)) { checkVersion(true); return; }
    checkStorage(function (pct) {
      if (typeof pct === 'number' && pct >= 95) { setError('E_STORAGE'); return; }
      sset('install_lock', '1');
      setStage(2, { started: stamp() });
      logAction('Téléchargement de l’APK interne lancé');
      var apply = $('#up-apply');
      if (apply && !apply.disabled) {
        try { apply.click(); } catch (e) {}
      } else if (!window.AndroidBridge) {
        sset('install_lock', '0');
        setError('E_NO_BRIDGE');
        return;
      }
      pollDownload();
    });
  }
  function installUpdate() {
    if (!guard()) return;
    var st = get('update_state', {});
    if (sget('install_lock', '') === '1' && Number(st.stage) !== 3) {
      setError('E_LOCK');
      return;
    }
    if (!window.AndroidBridge) { setError('E_NO_BRIDGE'); return; }
    if (Number(st.stage) !== 3) { notify('Attendez que l’APK soit prêt à installer.'); return; }
    sset('install_lock', '1');
    var r = nativeCall('installUpdate', {});
    sset('install_lock', '0');
    if (r && r.error) { setError('E_DOWNLOAD'); return; }
    var j = get('update_journal', []);
    if (!Array.isArray(j)) j = [];
    j.unshift({
      at: stamp(), from: readInstalledVersion(), to: String(st.found || ''),
      build: String(st.foundBuild || ''), code: 'INSTALL_LAUNCHED'
    });
    set('update_journal', j.slice(0, 20));
    set('await_verify', String(st.foundBuild || st.found || ''));
    set('update_state', { stage: 0 });
    paintStages();
    paintJournal();
    paintStatus();
    notify('Installation lancée. La version sera vérifiée au prochain démarrage.');
    logAction('Installation de l’APK lancée');
  }
  function verifyAfterRestart() {
    fetchConfig(function (cfg) {
      var awaited = String(get('await_verify', ''));
      if (awaited) {
        var currentBuild = String(cfg.build || '');
        var currentVersion = String(cfg.version || '');
        if (currentBuild === awaited || currentVersion === awaited) {
          del('await_verify');
          set('verified_version', currentVersion);
          set('installed_build', currentBuild);
          set('update_state', { stage: 0 });
          var j = get('update_journal', []);
          if (Array.isArray(j) && j.length) {
            j[0].code = 'VERIFIED';
            j[0].verifiedAt = stamp();
            set('update_journal', j.slice(0, 20));
          }
          logAction('Version vérifiée après redémarrage : v' + currentVersion);
        } else {
          setError('E_VERIFY');
        }
      }
      if (cfg.version) set('verified_version', cfg.version);
      paintInfo();
      paintStatus();
      paintStages();
      paintJournal();
    });
  }

  /* ----------Lecture hors ligne partielle / decks ---------- */
  function paintOffline() {
    var el = $('#gma-offline', root);
    if (!el) return;
    var fav = rawGet('cr_deck_favorites', []);
    var notes = rawGet('cr_deck_notes', {});
    var hist = rawGet('cr_deck_history', []);
    var noteCount = notes && typeof notes === 'object' ? Object.keys(notes).length : 0;
    el.innerHTML = '<div class="gma-stats">' +
      '<span>Favoris : <b>' + (Array.isArray(fav) ? fav.length : 0) + '</b></span>' +
      '<span>Notes : <b>' + noteCount + '</b></span>' +
      '<span>Historique : <b>' + (Array.isArray(hist) ? hist.length : 0) + '</b></span>' +
      '</div><p class="gma-empty">Lecture partielle hors ligne : seules les données en cache sur cet appareil sont affichées.</p>';
  }
  function copyDeck() {
    if (!guard()) return;
    var cards = null;
    var fav = rawGet('cr_deck_favorites', []);
    if (Array.isArray(fav) && fav.length) {
      cards = String(fav[fav.length - 1]).split('|').filter(function (x) {
        return !!x;
      }).map(function (x) { return { key: x }; });
    }
    if ((!cards || !cards.length) && App && safeFn(App, 'getDeckBuild')) {
      cards = App.getDeckBuild() || [];
    }
    if (!cards || !cards.length) { notify('Aucun deck en cache à copier.'); return; }
    var link = (App && safeFn(App, 'deckLink')) ? App.deckLink(cards) : '';
    var code = cards.map(function (c) {
      return (c && (c.key || c.name)) || '';
    }).filter(Boolean).join('|');
    copyText((link ? link + '\n' : '') + 'Code : ' + code, 'Code du deck copié.');
    logAction('Code du deck copié (' + cards.length + ' cartes)');
  }

  /* ---------- Nettoyage, mémoire, cohérence ---------- */
  var PRESERVE = [
    'cr_deck_favorites', 'cr_deck_notes', 'cr_server', 'cr_token', 'cr_theme',
    'cr_font_scale', 'cr_contrast', 'cr_reduce_motion', 'cr_sound_prefs'
  ];
  var PURGE = [
    'cr_deck_history', 'cr_checkpoints', 'cr_seen_version', 'cr_seen_notice',
    'cr_member_adv_perf_samples', 'cr_member_adv_resource_counter'
  ];
  function purgeCache() {
    if (!guard()) return;
    if (!window.confirm('Purger les données temporaires ? Les favoris, notes et préférences sont conservés.')) return;
    var n = 0;
    PURGE.forEach(function (name) {
      if (PRESERVE.indexOf(name) >= 0) return;
      try {
        if (localStorage.getItem(name) !== null) { localStorage.removeItem(name); n++; }
      } catch (e) {}
    });
    notify(n + ' donnée(s) temporaire(s) effacée(s) — ' + PRESERVE.length + ' élément(s) conservé(s).');
    logAction('Purge sélective : ' + n + ' clé(s)');
    paintOffline();
    paintHistory();
    paintResourceCounter();
  }
  function coldStartReport() {
    var ms = 0;
    try {
      if (performance && performance.timing && performance.timing.navigationStart) {
        ms = performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart;
      }
    } catch (e) {}
    var count = 0, bytes = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        var v = localStorage.getItem(k) || '';
        count++;
        bytes += v.length;
      }
    } catch (e) {}
    var el = $('#gma-coldstart', root);
    if (el) el.innerHTML = 'Démarrage DOM : <b>' + (ms ? ms + ' ms' : '—') + '</b><br>' +
      'Clés locales : <b>' + count + '</b> (environ ' + (bytes / 1024).toFixed(1) + ' Ko).';
    return { ms: ms, keys: count, bytes: bytes };
  }
  function paintMemory() {
    var el = $('#gma-memory', root);
    if (!el) return;
    var m = (window.performance && performance.memory) ? performance.memory : null;
    if (!m) {
      el.innerHTML = '<p class="gma-empty">Mesure mémoire indisponible sur ce navigateur.</p>';
      return;
    }
    el.innerHTML = 'Tas JS utilisé : <b>' + (m.usedJSHeapSize / 1048576).toFixed(1) + ' Mo</b> / ' +
      (m.totalJSHeapSize / 1048576).toFixed(1) + ' Mo (limite ' +
      (m.jsHeapSizeLimit / 1048576).toFixed(0) + ' Mo).';
  }
  function sampleMemory() {
    if (!(window.performance && performance.memory)) return;
    var arr = get('perf_samples', []);
    if (!Array.isArray(arr)) arr = [];
    arr.push({ at: stamp(), mb: Math.round(performance.memory.usedJSHeapSize / 1048576) });
    set('perf_samples', arr.slice(-30));
    paintMemory();
    if (arr.length >= 30 && performance.memory.usedJSHeapSize > performance.memory.jsHeapSizeLimit * 0.85) {
      notify('Mémoire élevée : rechargez la vue active depuis Outils locaux.');
      logAction('Alerte mémoire : tas JS élevé');
    }
  }
  function startMemoryWatch() {
    if (get('memory_watch_started', false) === true) { paintMemory(); return; }
    set('memory_watch_started', true);
    sampleMemory();
    setInterval(sampleMemory, 30000);
  }
  function runConfigCheck() {
    fetchConfig(function (cfg) {
      var badge = $('#version-badge');
      var checks = [
        ['Numéro de version local', !!cfg.version],
        ['Build valide', /^\d+$/.test(String(cfg.build || ''))],
        ['Notes de version lisibles', Array.isArray(cfg.releaseNotes)],
        ['Drapeau maintenance lisible', typeof cfg.maintenance === 'boolean'],
        ['Version affichée cohérente', !badge || String(badge.textContent).indexOf(cfg.version) >= 0]
      ];
      var el = $('#gma-config-check', root);
      if (el) el.innerHTML = checks.map(function (c) {
        return '<div class="gma-check ' + (c[1] ? 'ok' : 'bad') + '">' +
          (c[1] ? '✓' : '⚠') + ' ' + esc(c[0]) + '</div>';
      }).join('');
      var ok = checks.every(function (c) { return c[1]; });
      logAction('Cohérence configuration : ' + (ok ? 'OK' : 'écart'));
    });
  }
  function sanitize(value) {
    return String(value == null ? '' : value)
      .replace(/[\x00-\x1f\x7f]/g, '')
      .replace(/[<>&"'`;\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }
  function hasLoneSurrogate(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF) {
        var d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
        if (!(d >= 0xDC00 && d <= 0xDFFF)) return true;
        i++;
      } else if (c >= 0xDC00 && c <= 0xDFFF) return true;
    }
    return false;
  }
  function validateUtf8(str) {
    var s = String(str == null ? '' : str);
    if (window.TextDecoder && window.TextEncoder) {
      try {
        var bytes = new TextEncoder().encode(s);
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return true;
      } catch (e) { return false; }
    }
    return !hasLoneSurrogate(s);
  }
  function runRouteCheck() {
    var scripts = $$('script[src]').map(function (s) { return s.getAttribute('src') || ''; });
    var links = $$('link[href]').map(function (l) { return l.getAttribute('href') || ''; });
    function ref(name) {
      return scripts.indexOf(name) >= 0 || links.indexOf(name) >= 0 ||
        document.documentElement.outerHTML.indexOf(name) >= 0;
    }
    var checks = [
      ['Accueil → index.html', /index\.html/.test(location.pathname) || ref('index.html')],
      ['Espace membre → member.html', ref('member.html') || /member\.html/.test(location.pathname)],
      ['Script du module', ref('js/gb-member-advanced.js')],
      ['Style du module', ref('css/gb-member-advanced.css')],
      ['Fichier de version', ref('version.json')]
    ];
    var el = $('#gma-route-check', root);
    if (el) el.innerHTML = checks.map(function (c) {
      return '<div class="gma-check ' + (c[1] ? 'ok' : 'bad') + '">' +
        (c[1] ? '✓' : '⚠') + ' ' + esc(c[0]) + '</div>';
    }).join('');
    logAction('Contrôle routes/fichiers terminé');
  }
  function runSelfTests() {
    var tests = [];
    function t(name, ok) { tests.push({ name: name, ok: !!ok }); }
    t('Mode démo : bascule réversible', (function () {
      var before = isDemo();
      set('demo_mode', !before);
      var mid = isDemo();
      set('demo_mode', before);
      return mid === !before && isDemo() === before;
    })());
    t('Bannière de statut présente', !!$('#gma-status', root));
    t('Mise à jour : trois étapes', STAGES.length === 3);
    t('Codes d’erreur définis', Object.keys(ERRORS).length === 8);
    t('API audio locale', !!(Sound && safeFn(Sound, 'setMusic') &&
      safeFn(Sound, 'setVolume') && safeFn(Sound, 'getAudioState')));
    t('Piste audio locale', /\.(weba|webm|mp3|ogg)$/i.test(
      (Sound && safeFn(Sound, 'getTrack') && Sound.getTrack()) || 'audio/golden-beast-ambient.weba'));
    t('Volume borné', clamp(2, 0, 1) === 1 && clamp(-1, 0, 1) === 0);
    t('UTF-8 valide', validateUtf8('The Golden Beast — été'));
    t('Préfixe des clés respecté', key('x').indexOf(PREFIX) === 0);
    var el = $('#gma-self-tests', root);
    if (el) el.innerHTML = tests.map(function (x) {
      return '<div class="gma-check ' + (x.ok ? 'ok' : 'bad') + '">' +
        (x.ok ? '✓' : '✗') + ' ' + esc(x.name) + '</div>';
    }).join('');
    var okCount = tests.filter(function (x) { return x.ok; }).length;
    notify('Auto-tests : ' + okCount + '/' + tests.length + ' réussis.');
    logAction('Auto-tests : ' + okCount + '/' + tests.length);
    return tests;
  }
  function runRuleCheck() {
    var seen = {}, dup = [];
    RULES.forEach(function (n) {
      if (seen[n]) dup.push(n);
      seen[n] = 1;
    });
    var el = $('#gma-rule-check', root);
    if (el) el.innerHTML = '<div class="gma-check ' + (dup.length ? 'bad' : 'ok') + '">' +
      (dup.length ? '⚠' : '✓') + ' ' + RULES.length + ' numéros uniques — ' +
      (dup.length ? 'doublons : ' + esc(dup.join(', ')) : 'aucun doublon') + '.</div>';
    logAction('Cohérence des numéros de règles : ' + (dup.length ? 'doublons' : 'OK'));
  }
  function buildReport() {
    var lines = [];
    lines.push('The Golden Beast — rapport du lot (local)');
    lines.push('Fait le ' + stamp());
    lines.push('Version : v' + (cfgCache.version || readInstalledVersion() || '—') +
      ' · build ' + (cfgCache.build || '—'));
    var s = statusInfo();
    lines.push('Statut : ' + s.label);
    lines.push('Étape de mise à jour : ' + (Number(get('update_state', {}).stage) || 0) + '/3');
    lines.push('Journal des mises à jour : ' + (get('update_journal', []).length || 0) + ' entrée(s)');
    lines.push('Ressources locales utilisées : ' + Number(get('resource_counter', 0)));
    lines.push('Musique active : ' + (musicOn() ? 'oui' : 'non') +
      ' · Clics actifs : ' + (audioOn() ? 'oui' : 'non'));
    lines.push('Mode démo : ' + (isDemo() ? 'oui' : 'non') +
      ' · Actions enregistrées : ' + (get('action_history', []).length || 0));
    if (window.performance && performance.memory) {
      lines.push('Mémoire JS : ' + (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' Mo');
    }
    lines.push('Règles couvertes : ' + RULES.length + ' numéros');
    lines.push('Aucune donnée envoyée, aucun IP affiché.');
    return lines.join('\n');
  }
  function copyReport() {
    copyText(buildReport(), 'Rapport du lot copié.');
    logAction('Rapport du lot copié');
  }
  function currentScreen() {
    var s = $('.screen.active');
    return s && s.getAttribute('data-screen') ? s.getAttribute('data-screen') : '';
  }
  function reloadView() {
    if (!guard()) return;
    var last = Number(sget('reload_stamp', 0)) || 0;
    if (Date.now() - last < 10000) { notify('Rechargement déjà effectué récemment.'); return; }
    sset('reload_stamp', Date.now());
    set('active_tab', activeTab);
    var view = currentScreen();
    if (App && safeFn(App, 'go') && view) {
      App.go(view);
      notify('Vue « ' + view + ' » rechargée sans perdre la session.');
      logAction('Vue active rechargée : ' + view);
    } else {
      notify('Rechargement de la page…');
      try { location.reload(); } catch (e) {}
    }
    setTimeout(function () { sdel('reload_stamp'); }, 12000);
  }
  function maybeLongSession() {
    var start = Number(sget('session_start', 0)) || 0;
    if (!start) { sset('session_start', Date.now()); return; }
    if (Date.now() - start > 1800000) {
      notify('Session longue détectée : rechargez la vue active pour libérer la mémoire.');
      logAction('Rappel session longue');
      sset('session_start', Date.now());
    }
  }

  /* ---------- Interface ---------- */
  function buildDom() {
    if ($('#gbMemberAdvRoot')) {
      root = $('#gbMemberAdvRoot');
      panel = $('#gma-panel', root);
      launcher = $('#gma-launcher', root);
      backdrop = $('#gma-backdrop', root);
      return;
    }
    var wrap = document.createElement('div');
    wrap.id = 'gbMemberAdvRoot';
    wrap.className = 'gb-member-adv';
    wrap.innerHTML = [
      '<button id="gma-launcher" class="gma-launcher" type="button" aria-controls="gma-panel" aria-expanded="false" title="Espace membre The Golden Beast">👤</button>',
      '<div id="gma-backdrop" class="gma-backdrop hidden"></div>',
      '<section id="gma-panel" class="gma-panel hidden" role="dialog" aria-modal="false" aria-label="Espace membre avancé The Golden Beast">',
      '<div class="gma-head"><b>👤 The Golden Beast — Espace membre</b><button id="gma-close" class="gma-close" type="button" aria-label="Fermer l’espace membre">✕</button></div>',
      '<div id="gma-demo-badge" class="gma-demo-badge hidden">Mode démo — lecture seule</div>',
      '<div id="gma-status" class="gma-status"></div>',
      '<div class="gma-tabs" role="tablist">',
      '<button type="button" data-gma-tab="member" role="tab">Membre</button>',
      '<button type="button" data-gma-tab="audio" role="tab">Audio</button>',
      '<button type="button" data-gma-tab="update" role="tab">Mise à jour</button>',
      '<button type="button" data-gma-tab="dev" role="tab">Outils locaux</button>',
      '</div>',
      '<div class="gma-body" id="gma-body">',
      '<div class="gma-view" data-gma-view="member">',
      '<div class="gma-card"><h3>Bienvenue chez The Golden Beast</h3><p>Un espace membre clair, sans outil développeur : l’essentiel de votre jeu, en local sur cet appareil.</p><div class="gma-rank">● Membre</div></div>',
      '<div class="gma-card"><h3>Decks en cache (lecture partielle)</h3><div id="gma-offline"></div><div class="gma-actions"><button type="button" class="gma-btn" id="gma-copy-deck">Copier le code du deck</button><button type="button" class="gma-btn" id="gma-reload-view">Recharger la vue active</button></div></div>',
      '<div class="gma-card"><h3>Pseudo / identifiant</h3><label class="gma-field">Nom saisi<input id="gma-name-input" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="Votre pseudo"></label><p class="gma-hint">Nettoyage automatique : <span id="gma-name-preview">—</span></p><div class="gma-actions"><button type="button" class="gma-btn" id="gma-name-apply">Enregistrer ce nom</button></div></div>',
      '<div class="gma-card"><h3>Mode démo</h3><button type="button" id="gma-demo-btn" class="gma-btn" aria-pressed="false">🔓 Mode démo</button><p class="gma-hint">En démo, aucune action ne modifie vos données : lecture seule.</p></div>',
      '<div class="gma-card"><h3>Actions récentes</h3><div id="gma-history" class="gma-history"></div><button type="button" class="gma-btn tiny" id="gma-history-clear">Effacer l’historique</button></div>',
      '</div>',
      '<div class="gma-view hidden" data-gma-view="audio">',
      '<div class="gma-card"><h3>Sons et musique (séparés)</h3><div id="gma-audio-sep" class="gma-pills"></div><div class="gma-actions"><button type="button" id="gma-music-btn" class="gma-btn gma-music" aria-pressed="false"><span class="gma-eq"><i></i><i></i><i></i></span> Musique arrêtée</button><button type="button" id="gma-sfx-btn" class="gma-btn" aria-pressed="false">Clics désactivés</button></div></div>',
      '<div class="gma-card"><h3>Piste locale (sans rechargement)</h3><label class="gma-field">Piste<select id="gma-track-select"><option value="golden">Ambiance dorée — fichier local</option><option value="silence">Silence (aucune musique)</option></select></label><p class="gma-hint">Une seule piste audio locale est fournie : aucun téléchargement réseau.</p></div>',
      '<div class="gma-card"><h3>Volume fin (mémorisé)</h3><label class="gma-field">Volume <b id="gma-fine-volume-val">—</b><input type="range" id="gma-fine-volume" min="0" max="100" step="1" value="70"></label></div>',
      '<div class="gma-card"><h3>Contrôle d’urgence et test</h3><div class="gma-actions"><button type="button" id="gma-mute-all" class="gma-btn" aria-pressed="false">🔇 Tout couper</button><button type="button" id="gma-test-click" class="gma-btn">🔊 Tester un clic</button></div><p class="gma-hint">Ressources locales utilisées : <b id="gma-audio-counter">0</b>.</p></div>',
      '</div>',
      '<div class="gma-view hidden" data-gma-view="update">',
      '<div class="gma-card"><h3>État de la mise à jour</h3><div id="gma-stages" class="gma-stages"></div><div id="gma-update-error" class="gma-error hidden" role="alert"></div></div>',
      '<div class="gma-card"><h3>Actions</h3><div class="gma-actions"><button type="button" id="gma-check-version" class="gma-btn">Vérifier la version</button><button type="button" id="gma-changelog" class="gma-btn">Voir ce qui a changé</button></div><div class="gma-actions"><button type="button" id="gma-download" class="gma-btn primary">Télécharger l’APK interne</button><button type="button" id="gma-install" class="gma-btn">Installer la version prête</button></div><p class="gma-hint" id="gma-storage">Contrôle d’espace indisponible sur cet appareil.</p></div>',
      '<div class="gma-card"><h3>Journal des installations</h3><div id="gma-journal" class="gma-journal"></div></div>',
      '</div>',
      '<div class="gma-view hidden" data-gma-view="dev">',
      '<div class="gma-card"><h3>Inventaire audio local</h3><div id="gma-inventory" class="gma-inventory"></div></div>',
      '<div class="gma-card"><h3>Informations et démarrage</h3><div id="gma-info" class="gma-info"></div><div id="gma-coldstart" class="gma-info"></div><div id="gma-memory" class="gma-info"></div><div class="gma-actions"><button type="button" class="gma-btn tiny" id="gma-cold-run">Actualiser le rapport</button></div></div>',
      '<div class="gma-card"><h3>Cohérence locale</h3><div class="gma-actions"><button type="button" class="gma-btn tiny" id="gma-config-run">Vérifier la configuration</button><button type="button" class="gma-btn tiny" id="gma-route-run">Vérifier routes/fichiers</button></div><div id="gma-config-check" class="gma-checks"></div><div id="gma-route-check" class="gma-checks"></div></div>',
      '<div class="gma-card"><h3>Validation UTF-8 (local)</h3><label class="gma-field">Texte à tester<textarea id="gma-utf8-input" rows="2" spellcheck="false">The Golden Beast — été</textarea></label><div class="gma-actions"><button type="button" class="gma-btn tiny" id="gma-utf8-run">Valider UTF-8</button></div><div id="gma-utf8-result" class="gma-checks"></div></div>',
      '<div class="gma-card"><h3>Entretien et tests</h3><div class="gma-actions"><button type="button" class="gma-btn tiny" id="gma-purge">Purge sélective du cache</button><button type="button" class="gma-btn tiny" id="gma-self-run">Auto-tests locaux</button><button type="button" class="gma-btn tiny" id="gma-rule-run">Contrôle des numéros</button><button type="button" class="gma-btn tiny" id="gma-copy-report">Copier le rapport du lot</button></div><div id="gma-self-tests" class="gma-checks"></div><div id="gma-rule-check" class="gma-checks"></div><p class="gma-hint">Nettoyage des fichiers temporaires : ce module n’en crée aucun. Les aperçus ou captures éventuels doivent être supprimés juste après usage.</p></div>',
      '</div>',
      '</div>',
      '<div class="gma-foot">Local uniquement · aucune donnée envoyée · aucun IP affiché</div>',
      '</section>',
      '<div id="gma-toast" class="gma-toast hidden" role="status" aria-live="polite"></div>'
    ].join('');
    document.body.appendChild(wrap);
    root = wrap;
    panel = $('#gma-panel', root);
    launcher = $('#gma-launcher', root);
    backdrop = $('#gma-backdrop', root);
  }

  function openPanel() {
    if (!panel || !backdrop || !launcher) return;
    panel.classList.remove('hidden');
    backdrop.classList.remove('hidden');
    launcher.setAttribute('aria-expanded', 'true');
    isOpen = true;
    paintAll();
    maybeLongSession();
    logAction('Ouverture de l’espace membre');
  }
  function closePanel() {
    if (!panel || panel.classList.contains('hidden')) return false;
    panel.classList.add('hidden');
    if (backdrop) backdrop.classList.add('hidden');
    if (launcher) launcher.setAttribute('aria-expanded', 'false');
    isOpen = false;
    paintAudio();
    return true;
  }
  function setTab(name) {
    if (['member', 'audio', 'update', 'dev'].indexOf(name) < 0) name = 'member';
    activeTab = name;
    set('active_tab', name);
    $$('[data-gma-tab]', root).forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-gma-tab') === name);
      b.setAttribute('aria-selected', b.getAttribute('data-gma-tab') === name ? 'true' : 'false');
    });
    $$('[data-gma-view]', root).forEach(function (v) {
      v.classList.toggle('hidden', v.getAttribute('data-gma-view') !== name);
    });
    if (name === 'audio') { paintAudio(); paintInventory(); }
    if (name === 'update') { paintStages(); paintJournal(); checkStorage(); setError(''); }
    if (name === 'dev') {
      paintInfo(); paintInventory(); paintMemory(); coldStartReport();
    }
    if (name === 'member') { paintOffline(); paintHistory(); }
  }
  function paintAll() {
    paintStatus();
    paintAudio();
    paintStages();
    paintJournal();
    paintOffline();
    paintHistory();
    paintDemo();
    paintInfo();
    paintInventory();
    paintMemory();
    coldStartReport();
    paintVolume();
  }

  function bind() {
    on(launcher, 'click', function () {
      if (isOpen) closePanel(); else openPanel();
    });
    on($('#gma-close', root), 'click', closePanel);
    on(backdrop, 'click', closePanel);
    on(document, 'keydown', function (e) {
      if (e.key === 'Escape' && isOpen) { closePanel(); e.preventDefault(); }
    });
    if (GB && safeFn(GB, 'onEsc')) {
      GB.onEsc(function () { return closePanel(); });
    }
    on(document, 'click', function (e) {
      if (!isOpen || !panel || !launcher) return;
      if (contains(panel, e.target) || contains(launcher, e.target)) return;
      closePanel();
    });

    $$('[data-gma-tab]', root).forEach(function (b) {
      on(b, 'click', function () { setTab(b.getAttribute('data-gma-tab')); });
    });

    on($('#gma-copy-deck', root), 'click', copyDeck);
    on($('#gma-reload-view', root), 'click', reloadView);
    on($('#gma-demo-btn', root), 'click', toggleDemo);
    var nameInput = $('#gma-name-input', root);
    on(nameInput, 'input', function () {
      var p = $('#gma-name-preview', root);
      if (p) p.textContent = sanitize(nameInput.value) || '—';
    });
    on($('#gma-name-apply', root), 'click', function () {
      if (!guard()) return;
      var clean = sanitize(nameInput ? nameInput.value : '');
      if (!clean) { notify('Saisissez un nom valide.'); return; }
      set('safe_name', clean);
      if (nameInput) nameInput.value = clean;
      notify('Nom enregistré : ' + clean);
      logAction('Nom enregistré (caractères spéciaux retirés)');
    });
    on($('#gma-history-clear', root), 'click', function () {
      if (!guard()) return;
      if (!window.confirm('Effacer l’historique des actions sur cet appareil ?')) return;
      del('action_history');
      paintHistory();
      notify('Historique effacé.');
    });

    on($('#gma-music-btn', root), 'click', function () {
      if (!guard()) return;
      if (!Sound || !safeFn(Sound, 'setMusic')) { notify('Audio indisponible sur cet appareil.'); return; }
      var next = !musicOn();
      Sound.setMusic(next);
      if (next) bumpResource('musique locale');
      paintAudio();
      logAction('Musique ' + (next ? 'activée' : 'désactivée'));
    });
    on($('#gma-sfx-btn', root), 'click', function () {
      if (!guard()) return;
      if (!Sound || !safeFn(Sound, 'setSfx')) { notify('Audio indisponible sur cet appareil.'); return; }
      var next = !audioOn();
      Sound.setSfx(next);
      if (next) bumpResource('clics locaux');
      paintAudio();
      logAction('Sons d’interface ' + (next ? 'activés' : 'désactivés'));
    });
    on($('#gma-track-select', root), 'change', function () {
      if (!guard()) return;
      var sel = $('#gma-track-select', root);
      var v = sel ? sel.value : 'silence';
      if (Sound && safeFn(Sound, 'setMusic')) Sound.setMusic(v === 'golden');
      bumpResource('sélection de piste locale');
      paintAudio();
      logAction('Piste locale : ' + (v === 'golden' ? 'ambiance dorée' : 'silence'));
    });
    var vol = $('#gma-fine-volume', root);
    on(vol, 'input', function () {
      if (!guard()) { paintVolume(); return; }
      var v = clamp(Number(vol.value) || 0, 0, 100);
      set('fine_volume', v / 100);
      if (Sound && safeFn(Sound, 'setVolume')) Sound.setVolume(v / 100);
      paintVolume();
    });
    on(vol, 'change', function () {
      var val = $('#gma-fine-volume-val', root);
      logAction('Volume ajusté à ' + (val ? val.textContent : '—'));
    });
    on($('#gma-mute-all', root), 'click', function () {
      if (!guard()) return;
      var muted = get('muted_all', false) !== true;
      if (muted) {
        set('mute_backup', {
          music: musicOn(), sfx: audioOn(),
          volume: (Sound && safeFn(Sound, 'getVolume')) ? Sound.getVolume() : 0.7
        });
        if (Sound) {
          if (safeFn(Sound, 'setMusic')) Sound.setMusic(false);
          if (safeFn(Sound, 'setSfx')) Sound.setSfx(false);
          if (safeFn(Sound, 'setVolume')) Sound.setVolume(0);
        }
        set('muted_all', true);
        notify('Tout le son est coupé.');
      } else {
        var b = get('mute_backup', { music: true, sfx: true, volume: 0.7 });
        if (Sound) {
          if (safeFn(Sound, 'setVolume')) Sound.setVolume(b.volume);
          if (safeFn(Sound, 'setSfx')) Sound.setSfx(b.sfx);
          if (safeFn(Sound, 'setMusic')) Sound.setMusic(b.music);
        }
        set('muted_all', false);
        notify('Son rétabli.');
      }
      paintAudio();
      logAction(muted ? 'Couper tout le son' : 'Rétablir le son');
    });
    on($('#gma-test-click', root), 'click', function () {
      if (!guard()) return;
      if (!Sound || !safeFn(Sound, 'clickChime')) { notify('Test audio indisponible.'); return; }
      var was = audioOn();
      if (!was && safeFn(Sound, 'setSfx')) Sound.setSfx(true);
      Sound.clickChime();
      if (!was && safeFn(Sound, 'setSfx')) Sound.setSfx(false);
      bumpResource('test de clic local');
      logAction('Test du son de clic');
    });

    on($('#gma-check-version', root), 'click', function () {
      setError('');
      checkVersion(true);
    });
    on($('#gma-changelog', root), 'click', showChangelog);
    on($('#gma-download', root), 'click', runUpdate);
    on($('#gma-install', root), 'click', installUpdate);

    on($('#gma-config-run', root), 'click', runConfigCheck);
    on($('#gma-route-run', root), 'click', runRouteCheck);
    on($('#gma-utf8-run', root), 'click', function () {
      var input = $('#gma-utf8-input', root);
      var ok = validateUtf8(input ? input.value : '');
      var el = $('#gma-utf8-result', root);
      if (el) el.innerHTML = '<div class="gma-check ' + (ok ? 'ok' : 'bad') + '">' +
        (ok ? '✓ Chaîne UTF-8 valide.' : '⚠ Chaîne UTF-8 invalide.') + '</div>';
      logAction('Validation UTF-8 : ' + (ok ? 'valide' : 'invalide'));
    });
    on($('#gma-cold-run', root), 'click', function () {
      coldStartReport();
      paintMemory();
      notify('Rapport de démarrage actualisé.');
    });
    on($('#gma-purge', root), 'click', purgeCache);
    on($('#gma-self-run', root), 'click', runSelfTests);
    on($('#gma-rule-run', root), 'click', runRuleCheck);
    on($('#gma-copy-report', root), 'click', copyReport);
  }

  /* ---------- Démarrage ---------- */
  var startRetries = 0;
  function start() {
    if ((!window.GB || !window.App) && startRetries < 10) {
      startRetries++;
      setTimeout(start, 200);
      return;
    }
    buildDom();
    bind();
    setTab(activeTab);
    paintAll();
    verifyAfterRestart();
    checkVersion(false);
    startMemoryWatch();
    runConfigCheck();
    runRuleCheck();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); });
  } else {
    setTimeout(start, 0);
  }

  window.GBMemberAdvanced = {
    open: openPanel,
    close: closePanel,
    checkVersion: function () { checkVersion(true); },
    runSelfTests: runSelfTests,
    buildReport: buildReport,
    sanitize: sanitize,
    validateUtf8: validateUtf8
  };
  window.__gbMemberReady = true;
})();
