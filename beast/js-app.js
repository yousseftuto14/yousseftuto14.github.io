/* Contrôleur de l'application mobile Clash Intelligence. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const D = window.CR_DATA || {};
  const E = window.Engine;

  // Outil développeur : sélection à la souris style Windows + coordonnées exactes.
  const RECT_STORAGE_KEY = 'cr_rect_selection';
  let rectMode = false, rectStart = null, rectCurrent = null, rectOverlay = null, rectBox = null;

  const state = {
    mode: 'demo',
    config: {
      version: '2.3.1', maintenance: false,
      serverUrl: localStorage.getItem('cr_server') || '',
      token: localStorage.getItem('cr_token') || ''
    },
    nickname: localStorage.getItem('cr_nick') || '',
    memberToken: localStorage.getItem('cr_member_token') || '',
    analyzedTag: '',
    onlineTab: 'members',
    pickMode: 'lock',
    pickFilter: 'all',
    pickType: 'all',
    sortBy: 'name',
    tournamentView: 'community',
    locked: new Set(),
    excluded: new Set(),
    deckBuild: [],
    lastPickedKey: '',
    genBatch: 0,
    seenDeckSigs: new Set(),
    seenOnline: null,
    wizard: [],
    wizardIndex: 0,
    liveJoins: [],
    generated: [],
    swapTarget: null,
    hidden: (function () { try { return JSON.parse(localStorage.getItem('cr_hidden') || '[]'); } catch (e) { return []; } })(),
    showHidden: false,
    lang: localStorage.getItem('cr_lang') || 'fr',
    deviceId: localStorage.getItem('cr_device_id') || (function () {
      const v = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('cr_device_id', v);
      return v;
    })(),
    translations: new Map(),
    members: [],
    messages: [],
    lastMessageId: 0,
    polling: null,
    pollingInFlight: false,
    maintCheckInFlight: null,
    versionCheckInFlight: null,
    lastMaintSync: 0,
    offlineNotified: false,
    devFeedOpen: false,
    devFeedDismissed: false,
    devFeedSeenTask: '',
    devFeedPoll: null,
    recorder: null,
    chunks: []
  };

  // Étiquettes ON/OFF des réglages et tuiles commande : purement visuel,
  // aucun localStorage ni handler n'est modifié ici (règle 121).
  function paintToggle(id, on) {
    const el = $(id);
    if (!el) return;
    el.classList.toggle('on', !!on);
    const badge = document.querySelector('[data-toggle-for="' + id.replace('#', '') + '"]');
    if (badge) badge.textContent = on ? 'ON' : 'OFF';
  }
  function paintCmdToggle(id, on) {
    const el = $(id);
    if (!el) return;
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    const badge = el.querySelector('.cmd-state');
    if (badge) badge.textContent = on ? 'ON' : 'OFF';
  }
  function paintMaintenanceTiles() {
    const m = state.maintPayload || {};
    paintCmdToggle('#dev-maint', !!m.maintenance);
    paintCmdToggle('#dev-full', !!(m.maintenance && m.full));
  }

  /* ---------- Utilitaires ---------- */
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function splitList(v) { return (v || '').split(/[;,]/).map(x => x.trim()).filter(Boolean); }
  // Ne réécrit le DOM que si le contenu change réellement : évite les à-coups de mise en page.
  function setHTML(el, html) {
    if (!el || el.dataset.htmlSig === html) return;
    el.dataset.htmlSig = html;
    el.innerHTML = html;
  }
  function rankLabel(level) {
    const n = Number(level || 0);
    if (n <= 0) return 'Membre';
    return 'Chef ' + ['I', 'II', 'III', 'IV'][Math.min(4, n) - 1];
  }
  function fmtDuration(s) {
    s = Math.max(0, Math.round(s || 0));
    if (s < 60) return Math.floor(s / 10) * 10 + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    return h + ' h ' + String(m % 60).padStart(2, '0') + ' min';
  }
  function normalizeTag(v) {
    let t = String(v || '').trim().replace(/\s+/g, '').toUpperCase();
    if (!t.startsWith('#')) t = '#' + t;
    return t;
  }
  function setProgress(p, text) {
    $('#loader-fill').style.width = p + '%';
    if (text) $('#splash-status').textContent = text;
  }

  /* ---------- Pont natif Android ---------- */
  function native(method, payload) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.call === 'function') {
        const r = window.AndroidBridge.call(method, payload || '{}');
        return r ? JSON.parse(r) : null;
      }
    } catch (e) { console.warn('native error', method, e); }
    return null;
  }
  function networkUp() {
    const n = native('isOnline');
    return !!(n && n.online) || navigator.onLine;
  }

  /* ---------- Démarrage ---------- */
  function renderSuggestions() {
    const list = $('#suggestions-list');
    if (!list) return;
    let items = [];
    try { items = (state.config.suggestions || []).slice(); } catch (e) {}
    if (!items.length) items = [
      'Tester l’installation native',
      'Vérifier le logo de mise à jour',
      'Vérifier le lien GitHub',
      'Contrôle automatique de l’asset APK'
    ];
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('cr_suggestions') || '[]'); } catch (e) {}
    list.innerHTML = '';
    items.forEach((label, i) => {
      const row = document.createElement('label');
      row.className = 'suggestion-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = String(i);
      cb.checked = saved.indexOf(String(i)) !== -1;
      cb.addEventListener('change', updateSuggestionsCount);
      const txt = document.createElement('span');
      txt.textContent = label;
      row.appendChild(cb); row.appendChild(txt); list.appendChild(row);
    });
    function updateSuggestionsCount() {
      const n = list.querySelectorAll('input:checked').length;
      const c = $('#suggestions-count');
      if (c) c.textContent = n + ' sélectionnée(s)';
    }
    updateSuggestionsCount();
    const save = $('#btn-suggestions-save');
    if (save && !save.dataset.bound) {
      save.dataset.bound = '1';
      save.addEventListener('click', () => {
        const vals = [...list.querySelectorAll('input:checked')].map(x => x.value);
        localStorage.setItem('cr_suggestions', JSON.stringify(vals));
        toast('Suggestions enregistrées (' + vals.length + ').');
      });
    }
  }

  async function boot() {
    setProgress(12, 'Chargement de la configuration…');
    let cfg = null;
    try {
      const res = await fetch('version.json', { cache: 'no-store' });
      if (res.ok) cfg = await res.json();
    } catch (e) { /* fichier absent : valeurs par défaut */ }
    const fromNative = native('getConfig');
    state.config = Object.assign({}, state.config, cfg || {}, fromNative || {});
    $('#version-badge').textContent = 'v' + state.config.version;
    $('#about-version').textContent = 'Version ' + state.config.version;
    $('#maint-version').textContent = 'Version ' + state.config.version;
    $('#server-input').value = state.config.serverUrl || '';
    $('#token-input').value = state.config.token || '';
    $('#btn-save-settings').addEventListener('click', () => {
      state.config.serverUrl = $('#server-input').value.trim();
      state.config.token = $('#token-input').value.trim();
      localStorage.setItem('cr_server', state.config.serverUrl);
      localStorage.setItem('cr_token', state.config.token);
      native('saveSettings', JSON.stringify(state.config));
      toast('Paramètres enregistrés.');
    });

    setProgress(42, 'Vérification du serveur…');
    applyMaintenance(state.config);
    // Source unique pour la version : le manifeste distant vérifié par checkVersion().
    await checkVersion('boot');
    try { renderSuggestions();
    try {
      var leftBtn = $('#btn-update-left');
      if (leftBtn) leftBtn.addEventListener('click', function () { showUpdatePanel(); try { showUpdateCta(); } catch (e) {} });
      document.querySelectorAll('#suggestions-list input[type=checkbox]').forEach(function (cb) {
        cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
      });
      localStorage.setItem('cr_suggestions', JSON.stringify(Array.from(document.querySelectorAll('#suggestions-list input[type=checkbox]:checked')).map(function (x) { return x.value || x.id; })));
    } catch (e) {} } catch (e) {}

    setProgress(72, 'Initialisation du moteur IA…');
    await new Promise(r => setTimeout(r, 350));
    setProgress(100, 'Prêt.');
    await new Promise(r => setTimeout(r, 250));
    $('#splash').classList.add('hidden');
    $('#app').classList.remove('hidden');
    updateNet();
    if (localStorage.getItem('cr_update_done')) {
      localStorage.removeItem('cr_update_done');
      if (window.CRSound) CRSound.updateDone();
      else if (navigator.vibrate) navigator.vibrate([200, 120, 200, 120, 320]);
      const doneBanner = $('#update-done-banner');
      if (doneBanner) {
        const dv = $('#update-done-version');
        if (dv) dv.textContent = state.config.version ? 'v' + state.config.version : 'nouvelle version';
        doneBanner.classList.remove('hidden');
        setTimeout(() => doneBanner.classList.add('hidden'), 8000);
      }
    }
    if (state.memberToken) {
      fetch(serverBase().replace(/\/$/, '') + '/api/member/me', {
        headers: { 'X-Member-Token': state.memberToken }, cache: 'no-store'
      }).then(r => r.ok ? r.json() : null).then(me => {
        if (me && me.nick) {
          state.nickname = me.nick;
          localStorage.setItem('cr_nick', me.nick);
        } else {
          state.memberToken = '';
          state.nickname = '';
          localStorage.removeItem('cr_member_token');
          localStorage.removeItem('cr_nick');
        }
        paintMemberSession();
      }).catch(() => paintMemberSession());
    } else {
      state.nickname = '';
      localStorage.removeItem('cr_nick');
      const nickInput = $('#nick-input');
      if (nickInput) nickInput.value = '';
      paintMemberSession();
    }
    loadAuthConfig();
    handleAuthQuery();
    renderLiveJoins();
    refreshHome();
    state.locked = new Set(splitList($('#lock-input').value));
    state.excluded = new Set(splitList($('#exclude-input').value));
    renderPicker();
    renderDeckBuilder();
    updateStrategyHelp();
    renderStrategyGuide();
    startPolling();
    presencePing();
    setInterval(presencePing, 10000);
    checkMaintenance();
    setInterval(checkMaintenance, 10000);
    updateDevButton();
    startDevFeed();
    const tickClock = () => {
      const el = $('#live-clock');
      if (!el) return;
      const d = new Date();
      el.textContent = d.toLocaleTimeString('fr-FR', { hour12: false });
      const dateEl = $('#live-date');
      if (dateEl) {
        dateEl.textContent = d.toLocaleDateString('fr-FR', {
          weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
        });
        dateEl.title = d.toLocaleDateString('fr-FR', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
      }
      el.title = (dateEl ? dateEl.title : d.toLocaleDateString('fr-FR')) + ' — ' + el.textContent;
    };
    tickClock();
    setInterval(tickClock, 1000);

    /* Badge appareil : batterie en direct et écouteurs si le navigateur les expose. */
    const deviceBadge = $('#device-badge');
    const detectDevice = () => {
      if (!deviceBadge) return;
      const ua = navigator.userAgent || '';
      const mobile = /Android/i.test(ua);
      const apple = /iPhone|iPad|iPod/i.test(ua);
      const icon = mobile ? '🤖' : apple ? '🍎' : '💻';
      const device = mobile ? 'Android' : apple ? 'iPhone' : 'Ordinateur';
      /* Badge batterie réservé au téléphone : rien sur l'ordinateur. */
      if (!mobile && !apple) {
        deviceBadge.style.display = 'none';
        return;
      }
      deviceBadge.style.display = '';
      const paint = (suffix, title) => {
        deviceBadge.textContent = icon + (suffix ? ' ' + suffix : '');
        deviceBadge.title = device + ' — ' + (title || 'appareil connecté');
      };
      paint('', 'appareil connecté');
      if (navigator.getBattery) {
        try {
          navigator.getBattery().then(b => {
            const upd = () => paint(Math.round(b.level * 100) + '%',
              'batterie ' + Math.round(b.level * 100) + '%' + (b.charging ? ' en charge' : ''));
            upd();
            b.addEventListener('levelchange', upd);
            b.addEventListener('chargingchange', upd);
          }).catch(() => {});
        } catch (e) {}
      }
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        try {
          navigator.mediaDevices.enumerateDevices().then(list => {
            const head = (list || []).find(d => d.kind === 'audiooutput' &&
              /head|airpod|casque|écouteur|earbud|buds/i.test((d.label || '').toLowerCase()));
            if (head) paint('🎧', 'écouteurs connectés : ' + head.label);
          }).catch(() => {});
        } catch (e) {}
      }
    };
    if (deviceBadge) deviceBadge.addEventListener('click', detectDevice);
    detectDevice();
    // Mise à jour automatique de l'APK : une seule fonction de vérification
    // (version + maintenance) est utilisée par tous les déclencheurs.
    setInterval(() => checkVersion('periodic'), 60000);

    // Retour sur l'onglet / reconnexion : resynchronisation immédiate mais
    // sans doublon grâce aux gardes dans checkVersion() et checkMaintenance().
    const resyncOnVisible = () => {
      if (document.hidden) return;
      checkVersion('focus');
      scheduleMaintenanceSync();
      if (state.nickname || document.querySelector('.screen.active[data-screen="online"]')) poll();
    };
    document.addEventListener('visibilitychange', resyncOnVisible);
    window.addEventListener('focus', resyncOnVisible);
    window.addEventListener('online', () => {
      updateNet();
      checkVersion('reconnect');
      checkMaintenance();
      if (state.nickname || document.querySelector('.screen.active[data-screen="online"]')) poll();
    });
    window.addEventListener('offline', updateNet);
    window.addEventListener('pagehide', () => {
      if (!state.nickname) return;
      try {
        const body = new Blob([JSON.stringify({ nick: state.nickname })], { type: 'application/json' });
        navigator.sendBeacon(serverBase().replace(/\/$/, '') + '/api/online/leave', body);
      } catch (e) {}
    });

    // Espace de travail privé : maintenance automatique pendant la session,
    // désactivation après 5 minutes sans activité.
    if (new URLSearchParams(location.search).has('annotate')) {
      const adminName = localStorage.getItem('cr_admin') || 'Youssef';
      const setMaintenance = (enabled, full) => fetch('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: adminName, maintenance: enabled, full,
          message: 'THE GOLDEN BEAST est en maintenance'
        })
      });
      setMaintenance(true, false);
      let idleTimer;
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => { setMaintenance(false, false); location.reload(); }, 5 * 60 * 1000);
      };
      ['click', 'keydown', 'mousemove'].forEach(evt =>
        document.addEventListener(evt, resetIdle, { passive: true }));
      resetIdle();
    }
    if (state.nickname) $('#nick-input').value = state.nickname;
  }
  function showUpdateNotice(manifest, isNew) {
    const version = String(manifest.version || '');
    if (!version) return;
    state.config.version = version;
    $('#about-version').textContent = 'Version ' + version;
    $('#maint-version').textContent = 'Version ' + version;
    const seen = localStorage.getItem('cr_seen_version') || '';
    const dev = manifest.developerNotes || {};
    const devNotes = Array.isArray(dev.notes) ? dev.notes : [];
    const history = Array.isArray(manifest.updateHistory) ? manifest.updateHistory : [];
    let html = '';
    if (devNotes.length) {
      html += `<li><b>${esc(dev.title || 'Message du développeur')}</b></li>`;
      html += devNotes.map(n => `<li>${esc(n)}</li>`).join('');
    }
    history.slice().reverse().forEach(h => {
      html += `<li><b>v${esc(h.version || '')} — ${esc(h.date || '')}</b></li>`;
      html += (h.notes || []).map(n => `<li>${esc(n)}</li>`).join('');
    });
    $('#update-version').textContent = version;
    $('#update-list').innerHTML = html || '<li>Aucune mise à jour.</li>';
    $('#update-notice').classList.remove('hidden');
    clearTimeout(showUpdateNotice._noticeTimer);
    showUpdateNotice._noticeTimer = setTimeout(() => {
      const n = $('#update-notice');
      if (n) n.classList.add('hidden');
    }, 8000);
    // Le badge compte uniquement les nouveautés non vues, jamais tout l'historique (règle 48).
    const latest = history.length ? (history[history.length - 1].notes || []).length : 0;
    const count = isNew ? devNotes.length + latest : 0;
    const badge = $('#update-count');
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.toggle('hidden', count === 0);
    localStorage.setItem('cr_seen_version', version);
    if (devNotes.length) {
      $('#dev-title').value = dev.title || '';
      $('#dev-notes').value = devNotes.join('\n');
    }
    if (isNew) {
      toast('✨ Nouveautés ' + version + ' disponibles');
      try { showUpdateCta(); } catch (e) {}
      if (window.CRSound) CRSound.update();
      const ov = $('#update-overlay');
      if (ov) {
        const t = $('#uo-title'), l = $('#uo-list');
        if (t) t.textContent = dev.title || ('Version ' + version);
        const lines = devNotes.length ? devNotes : ((history[history.length - 1] || {}).notes || []);
        if (l) l.innerHTML = lines.slice(0, 8).map(n => `<li>${esc(n)}</li>`).join('');
        ov.classList.remove('hidden');
        clearTimeout(showUpdateNotice._t);
        showUpdateNotice._t = setTimeout(() => ov.classList.add('hidden'), 8000);
      }
    }
  }

  function updateMaintEta(payload) {
    const active = !!(payload && payload.maintenance);
    const seconds = Number(payload && payload.eta_seconds || 0);
    const minutes = Math.ceil(seconds / 60);
    const text = seconds > 60 ? '≈ ' + minutes + ' min restantes' : (seconds > 0 ? '≈ bientôt terminé' : '≈ en cours');
    ['#maint-eta', '#maint-eta-lock'].forEach(sel => {
      const el = $(sel);
      if (!el) return;
      if (!active) { el.classList.add('hidden'); return; }
      el.textContent = text;
      el.classList.remove('hidden');
    });
  }

  // Le propriétaire conserve l'interface pendant la maintenance : seul le
  // bandeau s'affiche pour lui, l'écran de fermeture reste réservé aux autres.
  function isOwner() {
    return state.devRole === 'owner' || localStorage.getItem('cr_owner') === '1' ||
      !!(state.you && state.you.admin);
  }
  function applyMaintenance(payload) {
    const wasLocked = document.body.classList.contains('maintenance-lock');
    state.maintPayload = payload;
    const active = !!(payload && payload.maintenance);
    $('#maint-banner').classList.toggle('hidden', !active);
    const locked = !!(active && payload.full && !isOwner());
    $('#maintenance-full').classList.toggle('hidden', !locked);
    document.body.classList.toggle('maintenance-lock', locked);
    document.body.classList.toggle('maint-visible', active);
    if (locked && !wasLocked) {
      // Les membres restent sur la messagerie pendant la maintenance.
      setTimeout(() => {
        go('online');
        const chatTab = document.querySelector('.seg-btn[data-tab="chat"]');
        if (chatTab) chatTab.click();
      }, 0);
    }
    updateMaintEta(payload);
    if (active) {
      const message = payload.message || 'THE GOLDEN BEAST est en maintenance';
      const normalized = message.trim().toLowerCase();
      const isDefaultMessage = normalized === 'the golden beast est en maintenance' ||
        normalized === 'the golden beast is in maintenance';
      if (isDefaultMessage) {
        setHTML($('#maint-text'), '<span class="maint-brand">The Golden Beast</span> <span class="maint-live">est en maintenance</span>');
      } else if ($('#maint-text').textContent !== message) {
        // Un message personnalisé doit rester visible tel quel.
        setHTML($('#maint-text'), esc(message));
      }
    } else {
      state.maintPayload = { maintenance: false, full: false };
    }
    paintMaintenanceTiles();
  }
  async function checkMaintenance() {
    if (state.maintCheckInFlight) return state.maintCheckInFlight;
    state.lastMaintSync = Date.now();
    state.maintCheckInFlight = (async () => {
      try {
        const res = await fetch(serverBase().replace(/\/$/, '') + '/api/maintenance', { cache: 'no-store' });
        if (res.ok) applyMaintenance(await res.json());
      } catch (e) {
        /* serveur indisponible : on garde le dernier état connu */
      } finally {
        state.maintCheckInFlight = null;
      }
    })();
    return state.maintCheckInFlight;
  }
  // Le booléen renvoyé par /api/online/state est un indicateur rapide :
  // on ne réapplique jamais l'ancien payload, on demande la source de vérité.
  function scheduleMaintenanceSync() {
    if (state.maintCheckInFlight || Date.now() - state.lastMaintSync < 3000) return;
    checkMaintenance();
  }
  async function fetchVersionManifest() {
    try {
      const res = await fetch('https://api.github.com/repos/yousseftuto14/the-black-beast/releases/latest', { cache: 'no-store' });
      if (!res.ok) return null;
      const rel = await res.json();
      const tag = String(rel.tag_name || '');
      const m = tag.match(/v?(\d+)\.(\d+)\.(\d+)(?:-b(\d+))?/);
      if (!m) return null;
      let apkUrl = '';
      const assets = rel.assets || [];
      for (const a of assets) { if (/\.apk$/i.test(a.name || '')) { apkUrl = a.browser_download_url || ''; break; } }
      return { version: m[1] + '.' + m[2] + '.' + m[3], build: m[4] || '0', noticeId: tag, apkUrl: apkUrl, source: 'github' };
    } catch (e) { return null; }
  }
  // Une seule vérification de version, avec garde anti-chevauchement.
  // reasons : boot | periodic | focus | reconnect | manual | reset
  async function checkVersion(reason, opts) {
    const options = opts || {};
    if (state.versionCheckInFlight) return state.versionCheckInFlight;
    state.versionCheckInFlight = (async () => {
      try {
        const manifest = await fetchVersionManifest();
        if (!manifest) return null;
        const live = String(manifest.version || '');
        if (live) {
          state.config.version = live;
          const vb = $('#version-badge'); if (vb) vb.textContent = 'v' + live;
          const av = $('#about-version'); if (av) av.textContent = 'Version ' + live;
          const mv = $('#maint-version'); if (mv) mv.textContent = 'Version ' + live;
        }
        const notice = String(manifest.noticeId || '');
        const seenVersion = localStorage.getItem('cr_seen_version') || '';
        const seenNotice = localStorage.getItem('cr_seen_notice') || '';
        const changed = !!options.force || !seenVersion || !seenNotice ||
          (!!live && live !== seenVersion) || (!!notice && notice !== seenNotice);
        if (reason === 'boot' && manifest.serverUrl) {
          state.config.serverUrl = manifest.serverUrl;
          localStorage.setItem('cr_server', manifest.serverUrl);
          const input = $('#server-input');
          if (input) input.value = manifest.serverUrl;
        }
        showUpdateNotice(manifest, changed);
        try { refreshAboutUpdateStatus(manifest, changed); } catch (e) {}
        localStorage.setItem('cr_seen_version', live);
        localStorage.setItem('cr_seen_notice', notice);
        if (reason === 'boot') {
          const nativeCfg = native('getConfig');
          if (nativeCfg && nativeCfg.version && isGreaterVersion(manifest.version, nativeCfg.version)) {
            showUpdateCta();
            const panel = $('#update-panel');
            if (panel) showUpdatePanel();
          }
        }
        if (changed) {
          if (options.showCta !== false) showUpdateCta();
          if (options.autoRefresh !== false) startUpdateRefresh();
        }
        return { manifest, changed };
      } catch (e) {
        /* hors ligne : le prochain contrôle réessaiera */
        return null;
      } finally {
        state.versionCheckInFlight = null;
      }
    })();
    return state.versionCheckInFlight;
  }
  function retry() { location.reload(); }

  // Panneau de mise à jour : une action claire, états explicites, fallback propre (règles 131/133).
  let updateTimer = null;
  let updateInstallBusy = false;
  function clearUpdateBadge() {
    try { if (navigator && typeof navigator.clearAppBadge === 'function') navigator.clearAppBadge(); } catch (e) {}
  }
  function showUpdatePanel() {
    const panel = $('#update-panel');
    if (panel) panel.classList.remove('hidden');
    const bd = $('#update-backdrop');
    if (bd) bd.classList.remove('hidden');
  }
  function closeUpdatePanel() {
    clearUpdateBadge();
    var lb = $('#btn-update-left'); if (lb) lb.classList.add('hidden');
    const panel = $('#update-panel');
    if (panel) panel.classList.add('hidden');
    const box = $('#update-progress');
    if (box) box.classList.add('hidden');
    if (updateTimer) { clearInterval(updateTimer); updateTimer = null; }
    updateInstallBusy = false;
    const apply = $('#up-apply');
    if (apply) { apply.disabled = false; apply.textContent = '⬇ Télécharger en direct'; }
    const strict = $('#up-strict');
    if (strict) strict.classList.add('hidden');
    const bar = $('#up-bar'), count = $('#up-count');
    if (bar) bar.style.width = '0%';
    if (count) count.textContent = 'Nouvelle version détectée';
  }
  function setUpdState(text, pct) {
    const count = $('#up-count'), bar = $('#up-bar');
    if (count) count.textContent = text;
    if (bar) bar.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
  }
  function apkUrl() { return (state.config && state.config.apkUrl) || 'https://github.com/yousseftuto14/the-black-beast/releases/download/v2.3.1-b112/TheGoldenBeast-v2.3.1-b112.apk'; }
  function githubReleasesUrl() { return 'https://github.com/yousseftuto14/the-black-beast/releases/latest'; }
  function openExternalUrl(url) {
    if (window.AndroidBridge && typeof native === 'function') {
      try {
        const r = native('openExternal', { url: url });
        if (r && !r.error) return true;
        if (r && r.error) toast('Ouverture impossible : ' + r.error);
      } catch (e) {}
      // Dans la WebView native, window.open est un no-op silencieux : navigation directe.
      try { location.href = url; return true; } catch (e) {}
      return false;
    }
    try { const w = window.open(url, '_blank', 'noopener'); if (w) return true; } catch (e) {}
    try { location.href = url; return true; } catch (e) {}
    return false;
  }
  function openApkLink() { return openExternalUrl(apkUrl()); }
  /* Mise à jour web en un clic :-cache local vidé, une seule reload, aucun loop (règle 133). */
  function applyWebUpdateOnce() {
    try {
      if (sessionStorage.getItem('cr_update_applied_once')) return;
      sessionStorage.setItem('cr_update_applied_once', '1');
      localStorage.setItem('cr_seen_version', state.config.version || localStorage.getItem('cr_seen_version') || '');
    } catch (e) {}
    try { if (window.__swReg && window.__swReg.unregister) window.__swReg.unregister(); } catch (e) {}
    const reload = () => { try { location.reload(); } catch (e) {} };
    try {
      if (window.caches && caches.keys) {
        caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).then(reload, reload);
        return;
      }
    } catch (e) {}
    reload();
  }
  // Carte « Mises à jour automatiques » : état en temps réel inspiré de The Golden Clean (règle 148).
  function versionKey(v) {
    return String(v || '').replace(/^v/i, '').split(/[.\-+]/).map(function (n) {
      const x = parseInt(n, 10); return isFinite(x) ? x : 0;
    });
  }
  function isNewerVersion(a, b) {
    const x = versionKey(a), y = versionKey(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const p = x[i] || 0, q = y[i] || 0;
      if (p !== q) return p > q;
    }
    return false;
  }
  function setAboutUpdateStatus(text, note, pct) {
    const el = $('#about-update-status'); if (el) el.textContent = text;
    const n = $('#about-update-note'); if (n && note) n.textContent = note;
    const bar = $('#about-update-bar');
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
  }
  function refreshAboutUpdateStatus(manifest, changed) {
    const local = state.config.version || '';
    const remote = manifest && manifest.version ? String(manifest.version) : '';
    if (!remote) return setAboutUpdateStatus('Aucune nouvelle version (' + local + ').', 'Vérification automatique depuis la dernière release publique GitHub.', 0);
    if (changed || isNewerVersion(remote, local)) {
      return setAboutUpdateStatus('Nouvelle version ' + remote + ' disponible.', 'Installez-la depuis le panneau de mise à jour ou depuis GitHub.', 100);
    }
    return setAboutUpdateStatus('Aucune nouvelle version (' + local + ').', 'Tu es à jour — dernière release stable GitHub ' + remote + '.', 0);
  }
  const btnCheckUpdates = $('#btn-check-updates');
  if (btnCheckUpdates) btnCheckUpdates.addEventListener('click', async () => {
    if (btnCheckUpdates.disabled) return;
    btnCheckUpdates.disabled = true;
    btnCheckUpdates.textContent = '⏳ RECHERCHE EN COURS…';
    setAboutUpdateStatus('Recherche de mise à jour…', 'Connexion à la dernière release publique GitHub…', 15);
    try {
      const res = await checkVersion('manual', { force: true, showCta: false, autoRefresh: false });
      const manifest = res && res.manifest;
      const remote = manifest && manifest.version ? String(manifest.version) : '';
      if (remote && (res.changed || isNewerVersion(remote, state.config.version))) {
        setAboutUpdateStatus('Nouvelle version ' + remote + ' disponible.', 'Installez-la depuis le panneau de mise à jour ou depuis GitHub.', 100);
        const panel = $('#update-panel');
        if (panel) showUpdatePanel();
        showUpdateCta();
        try { if (window.CRSound && CRSound.updateDone) CRSound.updateDone(); } catch (e) {}
      } else {
        setAboutUpdateStatus('Aucune nouvelle version (' + (state.config.version || '') + ').', 'Tu es à jour — dernière release stable GitHub ' + remote + '.', 100);
        toast('Tu es à jour.');
      }
    } catch (e) {
      setAboutUpdateStatus('Vérification impossible.', 'Vérifiez la connexion puis réessayez.', 0);
    } finally {
      btnCheckUpdates.disabled = false;
      btnCheckUpdates.textContent = 'Vérifier les mises à jour';
    }
  });

  function showUpdateCta() {
    const pv = $('#update-panel-version');
    if (pv) pv.textContent = state.config.version ? '— v' + state.config.version : '';
    const apply = $('#up-apply');
    const strict = $('#up-strict');
    const nativeApp = !!window.AndroidBridge;
    if (strict) strict.classList.toggle('hidden', !nativeApp);
    if (apply && state.config.version) {
      apply.textContent = nativeApp ? '⬇ Télécharger en direct v' + state.config.version : '🐙 Ouvrir GitHub pour télécharger v' + state.config.version;
    }
    if (nativeApp) setUpdState('Mise à jour requise — installation native', 0);
    const panel = $('#update-panel');
    // Le logo de mise à jour doit apparaître immédiatement à l'ouverture native.
    if (panel) { showUpdatePanel();
    var lb = $('#btn-update-left'); if (lb) lb.classList.remove('hidden'); panel.setAttribute('aria-live', 'polite'); }
    try { if (navigator.setAppBadge) navigator.setAppBadge(1); } catch (e) {}
  }
  async function startNativeUpdate() {
    if (updateInstallBusy) return true;
    if (!window.AndroidBridge) {
      setUpdState('Lien APK ouvert dans le navigateur', 100);
      openApkLink();
      return true;
    }
    updateInstallBusy = true;
    const apply = $('#up-apply');
    if (apply) { apply.disabled = true; apply.textContent = 'Installation en cours…'; }
    setUpdState('Téléchargement 0 %', 0);
    try {
      const res = await fetch('https://api.github.com/repos/yousseftuto14/the-black-beast/releases/latest', { cache: 'no-store' });
      if (!res.ok) throw new Error('GitHub indisponible (' + res.status + ')');
      const rel = await res.json();
      const tag = String(rel.tag_name || '');
      const mm = tag.match(/v?(\d+)\.(\d+)\.(\d+)(?:-b(\d+))?/);
      const v = mm ? (mm[1] + '.' + mm[2] + '.' + mm[3]) : (state.config.version || '2.3.1');
      const b = mm && mm[4] ? mm[4] : (state.config.build || '112');
      let downloadUrl = (state.config && state.config.apkUrl) || '';
      const assets = rel.assets || [];
      for (const a of assets) { if (/\.apk$/i.test(a.name || '')) { downloadUrl = a.browser_download_url || downloadUrl; break; } }
      if (!downloadUrl) downloadUrl = 'https://github.com/yousseftuto14/the-black-beast/releases/download/v2.3.1-b112/TheGoldenBeast-v2.3.1-b112.apk';
      if (apply) apply.textContent = 'Installation v' + v + '…';
      const fileName = 'TheGoldenBeast-v' + v + '-b' + b + '.apk';
      const r = native('downloadUpdate', { url: downloadUrl, fileName });
      if (!r || r.error) throw new Error((r && r.error) || 'Téléchargement indisponible.');
      const started = Date.now();
      return await new Promise(resolve => {
        const timer = setInterval(() => {
          const s = native('downloadStatus', {}) || {};
          let pct = 0;
          if (s.total > 0) pct = Math.max(0, Math.min(100, Math.round(((s.done || 0) / s.total) * 100)));
          setUpdState('Téléchargement ' + pct + ' %', pct);
          const done = () => {
            clearInterval(timer);
            setUpdState('Prêt à installer', 100);
            const ins = native('installUpdate', {});
            if (ins && ins.error) {
              setUpdState('Installation impossible — ouverture de GitHub', 100);
              toast('Installation impossible : ' + ins.error + '. Ouverture de la release GitHub.');
              try { openExternalUrl(githubReleasesUrl()); } catch (e) {}
            } else {
              setUpdState('Installation lancée', 100);
              toast('Installation lancée dans l’application.');
              try { if (window.CRSound && CRSound.updateDone) CRSound.updateDone(); } catch (e) {}
            }
            updateInstallBusy = false;
            if (apply) { apply.disabled = false; apply.textContent = '✨ Réinstaller la mise à jour'; }
            resolve(true);
          };
          const fail = msg => {
            clearInterval(timer);
            setUpdState('Échec — ouverture de GitHub', 100);
            toast(msg + ' Ouverture de la release GitHub.');
            try { openExternalUrl(githubReleasesUrl()); } catch (e) {}
            updateInstallBusy = false;
            if (apply) { apply.disabled = false; apply.textContent = '✨ Réessayer l’installation'; }
            resolve(false);
          };
          if (s.status === 2) done();
          else if (s.status === -1) fail('Échec du téléchargement. Utilisez le lien APK.');
          else if (Date.now() - started > 90000) fail('Téléchargement trop long. Utilisez le lien APK.');
        }, 700);
      });
    } catch (e) {
      setUpdState('Erreur — ouverture de GitHub', 100);
      toast('Mise à jour impossible : ' + (e && e.message ? e.message : e) + '. Ouverture de la release GitHub.');
      try { openExternalUrl(githubReleasesUrl()); } catch (e2) {}
      updateInstallBusy = false;
      if (apply) { apply.disabled = false; apply.textContent = '✨ Réessayer l’installation'; }
      return false;
    }
  }
  const upClose = $('#up-close');
  if (upClose) upClose.addEventListener('click', closeUpdatePanel);

  const upApply = $('#up-apply');
  if (upApply) upApply.addEventListener('click', async () => { await startNativeUpdate(); });
  const upNow = $('#up-now');
  if (upNow) upNow.addEventListener('click', () => {
    setUpdState('Lien APK ouvert dans le navigateur', 100);
    openApkLink();
    toast('Lien APK ouvert. Validez le téléchargement puis l’installation.');
  });
  const upRefresh = $('#up-refresh');
  if (upRefresh) upRefresh.addEventListener('click', () => {
    setUpdState('Actualisation de l’affichage', 30);
    applyWebUpdateOnce();
  });
  const upGithub = $('#up-github');
  if (upGithub) upGithub.addEventListener('click', () => {
    setUpdState('Ouverture des téléchargements GitHub', 100);
    openExternalUrl(githubReleasesUrl());
    toast('Page GitHub des versions ouverte.');
  });
  const aboutAndroidInstall = $('#about-android-install');
  if (aboutAndroidInstall) aboutAndroidInstall.addEventListener('click', async () => {
    const panel = $('#update-panel');
    if (panel) showUpdatePanel();
    showUpdateCta();
    const strict = $('#up-strict');
    if (strict) strict.classList.remove('hidden');
    setUpdState('Mise à jour requise — installation native', 0);
    toast('Installation native lancée depuis les téléchargements du téléphone.');
    await startNativeUpdate();
  });
  const aboutAndroidGithub = $('#about-android-github');
  if (aboutAndroidGithub) aboutAndroidGithub.addEventListener('click', () => {
    setUpdState('Téléchargement GitHub ouvert', 100);
    openExternalUrl(githubReleasesUrl());
    toast('Page GitHub des versions ouverte.');
  });
  const aboutIosGithub = $('#about-ios-github');
  if (aboutIosGithub) aboutIosGithub.addEventListener('click', () => {
    openExternalUrl(githubReleasesUrl());
    toast('Page GitHub des versions ouverte pour iOS.');
  });
  const upCopy = $('#up-copy');
  if (upCopy) upCopy.addEventListener('click', async () => {
    const url = location.origin + '/download/app.apk';
    try { await navigator.clipboard.writeText(url); toast('Lien de l’APK copié.'); }
    catch (e) { window.prompt('Copiez le lien :', url); }
  });
  const upSettings = $('#up-settings');
  if (upSettings) upSettings.addEventListener('click', () => {
    const r = native('openAppSettings', {});
    if (r && r.error) toast('Ouvrez les réglages Android depuis le lanceur pour retirer un ancien doublon.');
    else toast('Réglages de l’application ouverts.');
  });
  const updateCta = $('#btn-update-cta');
  if (updateCta) updateCta.addEventListener('click', () => {
    const panel = $('#update-panel');
    if (panel) showUpdatePanel();
    showUpdateCta();
    toast('Mise à jour disponible — téléchargez-la depuis le panneau.');
  });
  function startUpdateRefresh() {
    if (updateTimer) { clearInterval(updateTimer); updateTimer = null; }
    setUpdState("Actualisation de l'affichage", 100);
    applyWebUpdateOnce();
  }

  function updateNet() {
    const up = networkUp();
    $('#net-dot').className = 'dot ' + (up ? 'online' : 'offline');
    $('#net-dot').title = up ? 'En ligne' : 'Hors ligne';
    const banner = $('#offline-banner');
    if (banner) banner.classList.toggle('hidden', up);
  }
  // Installation iPhone/Android ( écran d'accueil + hors ligne ).
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      window.__swReg = reg;
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    }).catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && window.__swReg) {
        window.__swReg.update().catch(() => {});
      }
    });
  }
  async function devSyncCheck() {
    const el = $('#dev-sync-status');
    if (!el) return;
    try {
      const base = serverBase().replace(/\/$/, '');
      const [remoteRes, fileRes] = await Promise.all([
        fetch(base + '/api/version', { cache: 'no-store' }),
        fetch('/beast/version.json', { cache: 'no-store' })
      ]);
      const remote = await remoteRes.json();
      const file = await fileRes.json();
      const ok = String(remote.version) === String(file.version) &&
        String(remote.build || '') === String(file.build || '');
      setHTML(el,
        '<b>Site en ligne :</b> v' + esc(remote.version) + ' (build ' + esc(remote.build || '—') + ')<br>' +
        '<b>Fichier de version :</b> v' + esc(file.version) + ' (build ' + esc(file.build || '—') + ')<br>' +
        '<b>Dernier changement :</b> ' + esc((file.releaseNotes || [])[0] || '—') + '<br>' +
        '<b>Maintenance :</b> ' + (remote.maintenance ? 'active' : 'inactive') + '<br>' +
        '<b>État :</b> ' + (ok ? '✅ synchronisé' : '⚠️ écart détecté'));
    } catch (e) { el.textContent = 'Vérification impossible : ' + e.message; }
  }
  devSyncCheck();
  const syncBtn = $('#dev-sync-check');
  if (syncBtn) syncBtn.addEventListener('click', devSyncCheck);
  const iosInstall = $('#btn-ios-install');
  if (iosInstall) iosInstall.addEventListener('click', () => {
    window.alert('Sur iPhone :\n1. Ouvrez ce lien dans Safari.\n2. Touchez Partager (carré avec flèche).\n3. Choisissez « Sur l’écran d’accueil ».\n4. L’icône The Golden Beast apparaît sur l’écran d’accueil.');
  });
  const offlineRetry = $('#offline-retry');
  if (offlineRetry) offlineRetry.addEventListener('click', () => {
    native('goOnline', {});
    setTimeout(() => location.reload(), 500);
  });

  /* ---------- Navigation ---------- */
  function go(name) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.dataset.screen === name));
    document.body.classList.toggle('on-decks', name === 'decks');
    const notice = $('#update-notice');
    if (notice) notice.classList.add('hidden');
    const overlay = $('#update-overlay');
    if (overlay) overlay.classList.add('hidden');
    $$('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.go === name));
    window.scrollTo(0, 0);
    if (name === 'online') startPolling();
    if (name === 'arena') loadArenas();
    if (name === 'tournaments') {
      if (state.tournamentView === 'finder') loadFinder(); else loadTournaments();
    }
  }
  $$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

  /* ---------- Accueil ---------- */
  function refreshHome() {
    const p = D.player || {};
    const b = E.analyzeBattles(D.battles || []);
    const show = !!state.analyzedTag;
    $('#home-trophies').textContent = show ? (p.trophies || 0).toLocaleString('fr-FR') : '—';
    $('#home-winrate').textContent = show && b.total ? Math.round(b.winrate) + '%' : '—';
    $('#home-cards').textContent = show ? (p.cards || []).length : '—';
    if (!show) {
      $('#meta-list').innerHTML = '<div class="card"><small>Analysez un tag pour afficher ses statistiques. Aucun compte n’est affiché par défaut.</small></div>';
      return;
    }
    const meta = b.matchups.length ? b.matchups : [
      { name: 'Hog Cycle', seen: 6, answers: ['Cannon', 'Musketeer'] },
      { name: 'Golem Beatdown', seen: 5, answers: ['Inferno Tower', 'Bats'] },
      { name: 'Miner Chip', seen: 4, answers: ['Barbarians', 'Valkyrie'] }
    ];
    const max = Math.max.apply(null, meta.map(m => m.seen)) || 1;
    $('#meta-list').innerHTML = meta.slice(0, 3).map((m, i) => `
      <div class="meta-item">
        <div class="meta-rank">${i + 1}</div>
        <div class="meta-info"><b>${esc((window.CR_FR || {})[m.key] || m.name)}</b><small>${m.seen} rencontre(s) · réponses : ${esc((m.answers || []).join(', ') || 'défense ciblée')}</small>
          <div class="meta-bar"><span style="width:${Math.round(100 * m.seen / max)}%"></span></div>
        </div>
      </div>`).join('');
  }

  /* ---------- Analyse ---------- */
  async function fetchApi(path) {
    // Le proxy du serveur communauté détient le token : aucun secret dans l'APK.
    const tag = normalizeTag($('#tag-input').value);
    $('#tag-input').value = tag;
    const encoded = encodeURIComponent(tag);
    const url = serverBase().replace(/\/$/, '') + '/api/cr/' + path.replace('{tag}', encoded);
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  async function doAnalyze() {
    const box = $('#analyze-results');
    box.innerHTML = '<div class="card"><span class="spinner"></span> Analyse en cours…</div>';
    try {
      let player, battles, source = 'API officielle', live = true;
      try {
        const [p, b] = await Promise.all([fetchApi('players/{tag}'), fetchApi('players/{tag}/battlelog')]);
        player = p; battles = Array.isArray(b) ? b : (b.items || []);
      } catch (_e) {
        player = D.player; battles = D.battles; source = 'snapshot local (serveur indisponible)';
        live = false;
      }
      if (live) state.analyzedTag = normalizeTag($('#tag-input').value);
      const profile = {
        name: player.name || 'Joueur', tag: player.tag || normalizeTag($('#tag-input').value),
        kingTowerLevel: player.kingTowerLevel || 0, trophies: player.trophies || 0,
        bestTrophies: player.bestTrophies || 0, expLevel: player.expLevel || player.playerLevel || 0,
        arena: (player.arena || {}).name || '', clan: (player.clan || {}).name || '',
        cards: player.cards || []
      };
      const tr = k => (window.CR_FR || {})[k] || String(k || '').replace(/_/g, ' ');
      const battleIcons = cards => cards.slice(0, 8).map(c => {
        const k = E.key(c && c.name);
        return `<div class="battle-icon"><img src="assets/cards/${k}.png" alt="${esc(tr(k))}"><span>${esc(tr(k))}</span></div>`;
      }).join('');
      const battleRows = (battles || []).slice(0, 30).map((b, i) => {
        const own = (b.team && b.team[0]) || {};
        const foe = (b.opponent && b.opponent[0]) || {};
        const ownCards = own.cards || own.deck || [];
        const foeCards = foe.cards || foe.deck || [];
        const foeWC = foeCards.filter(c => E.isWC(E.key(c.name))).slice(0, 2).map(c => tr(E.key(c.name))).join(', ') || 'aucune';
        const ownName = String(player.name || own.name || 'Vous').slice(0, 30);
        const foeName = String(foe.name || (foe.tag ? 'Joueur ' + foe.tag : 'Adversaire')).slice(0, 30);
        const when = String(b.battleTime || '').replace('T', ' ').slice(0, 16);
        let relative = '';
        if (b.battleTime) {
          const diff = Date.now() - new Date(b.battleTime).getTime();
          if (Number.isFinite(diff) && diff > 0) {
            const h = Math.floor(diff / 3600000);
            relative = h < 1 ? "à l'instant" : h < 24 ? 'il y a ' + h + ' h' : 'il y a ' + Math.floor(h / 24) + ' j';
          }
        }
        const outcome = b.result || ((own.crowns || 0) > (foe.crowns || 0) ? 'win'
          : (own.crowns || 0) < (foe.crowns || 0) ? 'loss' : 'draw');
        const result = outcome === 'win' ? 'Victoire' : outcome === 'loss' ? 'Défaite' : 'Nul';
        const mode = tr(E.key((b.gameMode || {}).name || 'combat'));
        const time = when;
        const note = outcome === 'win'
          ? `Victoire ${own.crowns || 0}-${foe.crowns || 0} : votre deck a mieux cyclé que ${esc(foeWC)}.`
          : `Défaite ${own.crowns || 0}-${foe.crowns || 0} : attention à la win condition adverse (${esc(foeWC)}).`;
        return `<div class="battle-card">
          <div class="battle-names"><b>${esc(ownName)}</b><span>vs</span><b>${esc(foeName)}</b></div>
          <div class="battle-head">
            <span class="result ${outcome}">${result}</span>
            <span class="battle-score">${own.crowns || 0} — ${foe.crowns || 0}</span>
            <span class="battle-mode">${esc(mode)}</span>
          </div>
          <div class="battle-time">${esc(time)}${relative ? ' · ' + esc(relative) : ''}</div>
          <div class="battle-decks">
            <div><small>${esc(ownName)}</small><div class="battle-icons">${battleIcons(ownCards)}</div></div>
            <div><small>${esc(foeName)}</small><div class="battle-icons">${battleIcons(foeCards)}</div></div>
          </div>
          <div class="battle-note">${note}</div>
        </div>`;
      }).join('') || '<div class="empty">Aucun combat disponible.</div>';
      const deck = E.analyzeDeck(player.currentDeck || [], profile);
      const battle = E.analyzeBattles(battles);
      const pills = arr => arr.map(x => `<span class="pill">${esc(x)}</span>`).join('');
      box.innerHTML = `
        <div class="score-hero">
          <div class="score-label">SCORE DU DECK</div>
          <div><span class="score-num">${deck.score}</span><span class="score-grade">${deck.grade}</span></div>
          <div class="score-label">/ 100</div>
        </div>
        <div class="card">
          <div class="section-title">PROFIL</div>
          <div class="metric"><span>Joueur</span><b>${esc(profile.name)} · ${esc(profile.tag)}</b></div>
          <div class="metric"><span>Source</span><b>${esc(source)}</b></div>
          <div class="metric"><span>Arène</span><b>${esc(profile.arena || '—')}</b></div>
          <div class="metric"><span>Trophées</span><b>${profile.trophies.toLocaleString('fr-FR')} (record ${profile.bestTrophies.toLocaleString('fr-FR')})</b></div>
          <div class="metric"><span>Niveau roi / joueur</span><b>${profile.kingTowerLevel} / ${profile.expLevel}</b></div>
          <div class="metric"><span>Clan</span><b>${esc(profile.clan || '—')}</b></div>
          <div class="metric"><span>Collection</span><b>${profile.cards.length} cartes</b></div>
          <div class="metric"><span>Coût moyen</span><b>${deck.avg.toFixed(2)} élixir</b></div>
          <div class="metric"><span>Attaque / Défense</span><b>${deck.attack} / ${deck.defense} (${esc(deck.balance)})</b></div>
          <div class="metric"><span>Cycle</span><b>${esc(deck.cycle)}</b></div>
          <div class="metric"><span>Courbe</span><b>${Object.entries(deck.curve).filter(x => x[1]).map(x => x[0] + ':' + x[1]).join(' · ')}</b></div>
        </div>
        <div class="card">
          <div class="section-title">COMPOSITION</div>
          <div>${pills(deck.wcs)}</div>
          <div>${pills(deck.spells)}</div>
          <div>${pills(deck.air.map(x => '✈ ' + x))}</div>
          ${deck.under.length ? `<div class="section-title">SOUS-ÉVOLUÉES</div>${pills(deck.under.map(x => x.name + ' ' + x.level + '/' + x.max))}` : ''}
        </div>
        <div class="card">
          <div class="section-title">FORCES</div>
          ${deck.strengths.map(x => `<div class="advice"><i class="pill green">+</i>${esc(x)}</div>`).join('') || '<div class="empty">Aucune force détectée.</div>'}
          <div class="section-title">FAIBLESSES</div>
          ${deck.weaknesses.map(x => `<div class="advice"><i class="pill red">!</i>${esc(x)}</div>`).join('') || '<div class="empty">Aucune faiblesse détectée.</div>'}
          <div class="section-title">RECOMMANDATIONS IA</div>
          ${deck.recs.map(x => `<div class="advice"><i>🧠</i>${esc(x)}</div>`).join('')}
        </div>
        <div class="card">
          <div class="section-title">COMBATS</div>
          <div class="metric"><span>Matchs analysés</span><b>${battle.total || 0}</b></div>
          <div class="metric"><span>Winrate</span><b>${battle.total ? battle.winrate.toFixed(1) + '%' : '—'}</b></div>
          <div class="metric"><span>Couronnes</span><b>${battle.total ? battle.crowns.toFixed(2) + ' / ' + battle.against.toFixed(2) : '—'}</b></div>
          <div class="metric"><span>Forme récente</span><b>${(battle.recent || []).join(' ')}</b></div>
          ${(battle.matchups || []).map(m => `<div class="advice"><i>⚔️</i><b>${esc(m.name)}</b> — ${m.losses} défaite(s) · réponses : ${esc(m.answers.join(', '))}</div>`).join('')}
          <div class="section-title">DERNIERS COMBATS</div>
          <div class="battle-grid">${battleRows}</div>
        </div>`;
    } catch (e) {
      box.innerHTML = `<div class="card"><div class="advice"><i class="pill red">!</i>${esc(e.message)}</div></div>`;
    }
  }
  $('#btn-analyze').addEventListener('click', doAnalyze);

  /* ---------- Decks ---------- */
  /* ---------- Sélecteur visuel de cartes ---------- */
  function cardMeta(key) {
    const cat = (D.catalog || []).find(c => E.key(c.name) === key) || {};
    const owned = ((D.player && D.player.cards) || []).find(c => E.key(c.name) === key) || {};
    return {
      elixir: E.elixir(key),
      level: owned.level || 0,
      id: cat.id || 0,
      rarity: cat.rarity || '',
      type: E.isSpell(key) ? 'spell' : E.isBuilding(key) ? 'building' : 'troop'
    };
  }
  function deckCardInfo(k) {
    const form = /_evo$/.test(k) ? 'Évolution' : /_hero$/.test(k) ? 'Héros' : 'Normal';
    const base = E.baseKey(k);
    const cat = (D.catalog || []).find(c => E.key(c.name) === base) || {};
    const fr = (window.CR_FR || {})[base] || cat.name || base;
    const prefix = form === 'Évolution' ? 'EVO' : form === 'Héros' ? 'HER' : 'CRD';
    return {
      k, base, form, cat,
      label: fr + (form === 'Normal' ? '' : ' ' + form),
      code: prefix + '-' + String(cat.id || '0000'),
      elixir: E.elixir(base),
      rarity: cat.rarity || '',
      roles: (E.rule(base).r || []).slice(),
      archetypes: (E.rule(base).a || []).slice()
    };
  }

  /* Assistant de deck : suggestions inspirées du Deck Wizard officiel, mais
     avec analyse complète, slots spéciaux et respect des règles (règle 69). */
  function wizardSpecialForms(keys) {
    const icons = window.CR_ICONS || [];
    const evoForms = [], heroForms = [];
    keys.forEach(k => {
      const ic = icons.find(x => x.key === k);
      if (ic && ic.evo) evoForms.push({ base: k, key: k + '_evo', form: 'Évolution' });
      if (ic && ic.hero) {
        const cat = (D.catalog || []).find(c => E.key(c.name) === k) || {};
        heroForms.push({ base: k, key: k + '_hero', form: 'Héros', champion: cat.rarity === 'champion' });
      }
    });
    heroForms.sort((a, b) => (a.champion ? 1 : 0) - (b.champion ? 1 : 0));
    let evo = 0, hero = 0, champion = 0;
    const chosen = [];
    evoForms.forEach(f => {
      if (evo < 2 && evo + hero < 3) { chosen.push(f); evo++; }
    });
    heroForms.forEach(f => {
      if (hero >= 2 || evo + hero >= 3) return;
      if (f.champion && champion >= 1) return;
      chosen.push(f); hero++;
      if (f.champion) champion++;
    });
    return chosen;
  }
  function renderAutoDecks() {
    const box = $('#auto-decks');
    if (!box) return;
    const locked = state.deckBuild || [];
    if (!locked.length) { box.innerHTML = ''; return; }
    const decks = state.wizard || [];
    box.innerHTML = '<div class="auto-head"><span>✨ Decks complets proposés — ' + locked.length + ' carte(s) verrouillée(s)</span><span>8 cartes</span></div>' +
      decks.map(d => {
        const link = deckLinkFor(d.cards);
        return `<div class="auto-deck">
          <div class="auto-deck-head"><b>${esc(d.name)}</b><small>${d.avg.toFixed(1)} el · ${d.score}/100</small></div>
          <div class="auto-cards">${d.cards.map(c => {
            const isLocked = locked.some(k => E.baseKey(k) === E.baseKey(c.key));
            return `<div class="auto-card"><img class="${isLocked ? 'locked-card' : ''}" src="assets/cards/${c.key}.png" alt="${esc(frName(c.key))}"><span>${esc(frName(c.key))}</span></div>`;
          }).join('')}</div>
          <a href="${link}" target="_blank" rel="noopener">Ouvrir ce deck dans Clash Royale</a>
        </div>`;
      }).join('');
  }
  function refreshDeckSuggestions() {
    renderPicker();
    renderDeckBuilder();
    if (state.deckBuild.length) { buildWizard(); renderAutoDecks(); }
    else { state.wizard = []; renderAutoDecks(); renderWizard(); }
  }

  function buildWizard() {
    const catalog = D.catalog || [];
    const owned = ((D.player && D.player.cards) || []);
    const excluded = new Set(Array.from(state.excluded).map(k => E.baseKey(k)));
    const locked = state.deckBuild.map(k => E.baseKey(k));
    const pool = catalog.map(c => {
      const k = E.key(c.name);
      const p = owned.find(x => E.key(x.name) === k) || {};
      const rule = E.rule(k);
      return {
        key: k, name: (window.CR_FR || {})[k] || c.name, id: c.id,
        elixir: E.elixir(k), level: p.level || c.maxLevel || 16,
        maxLevel: c.maxLevel || 16, roles: (rule.r || []).slice(),
        archs: (rule.a || []).slice(), syn: (rule.s || []).slice()
      };
    }).filter(c => !excluded.has(c.key));
    if (pool.length < 8) { state.wizard = []; toast('Pas assez de cartes disponibles.'); renderWizard(); return; }

    state.wizSeed = (state.wizSeed || 0) + 1;
    const byKey = {};
    pool.forEach(c => { byKey[c.key] = c; });
    const lockedCards = locked.map(k => byKey[k]).filter(Boolean);
    const wcs = pool.filter(c => E.isWC(c.key) && !locked.includes(c.key));

    /* Une win condition différente et un archétype distinct par suggestion. */
    const archs = [], archLabels = {};
    wcs.forEach(c => c.archs.forEach(a => {
      const label = E.archLabel(a);
      if (!(label in archLabels)) { archLabels[label] = a; archs.push(a); }
    }));
    const picked = [];
    const usedLabels = new Set();
    for (let i = 0; i < 3 && wcs.length; i++) {
      let wc = null;
      for (let d = 0; d < archs.length && !wc; d++) {
        const a = archs[(state.wizSeed + i + d) % archs.length];
        const label = E.archLabel(a);
        if (usedLabels.has(label)) continue;
        const candidates = wcs.filter(c => c.archs.indexOf(a) >= 0 && picked.indexOf(c) < 0);
        if (candidates.length) { wc = candidates[0]; usedLabels.add(label); }
      }
      if (!wc) wc = wcs.find(c => picked.indexOf(c) < 0 && !usedLabels.has(E.archLabel(c.archs[0] || '')));
      if (!wc) break;
      picked.push(wc);
    }

    state.wizard = picked.map((wc, wi) => {
      let seed = 7919 + state.wizSeed * 104729 + wi * 15485863;
      const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const chosen = {};
      const add = c => { if (c && !chosen[c.key] && Object.keys(chosen).length < 8) { chosen[c.key] = c; } };
      lockedCards.forEach(add);
      add(wc);
      /* Partenaires signature de la win condition, puis rôles manquants. */
      wc.syn.forEach(k => add(byKey[k]));
      const need = role => !Object.keys(chosen).some(k => chosen[k].roles.indexOf(role) >= 0);
      const score = c => {
        let s = (c.level / Math.max(1, c.maxLevel)) * 18 + rand() * 26;
        ['air_defense', 'defense', 'spell', 'support', 'cycle', 'splash'].forEach(r => {
          if (c.roles.indexOf(r) >= 0) s += need(r) ? 16 : 2;
        });
        if (c.archs.some(a => wc.archs.indexOf(a) >= 0)) s += 8;
        if (c.syn.some(k => chosen[k])) s += 10;
        if (E.isWC(c.key)) s -= 30;
        const avg = Object.keys(chosen).reduce((t, k) => t + chosen[k].elixir, 0) / Math.max(1, Object.keys(chosen).length);
        if (avg > 3.6 && c.elixir <= 3) s += 8;
        if (avg < 2.8 && c.elixir >= 4) s += 6;
        return s;
      };
      while (Object.keys(chosen).length < 8) {
        const candidates = pool.filter(c => !chosen[c.key] && !E.isWC(c.key));
        if (!candidates.length) break;
        candidates.sort((a, b) => score(b) - score(a));
        add(candidates[0]);
      }
      const cards = Object.keys(chosen).map(k => chosen[k]);
      const avg = cards.reduce((s, c) => s + c.elixir, 0) / cards.length;
      const pairs = E.synergyPairs(cards.map(c => c.key));
      const STRATS = ['Beatdown', 'Cycle rapide', 'Contrôle', 'Siège', 'Bridge spam', 'Miner chip'];
      const arch = wc.archs[0] || 'control';
      const strat = STRATS[(wi + state.wizSeed) % STRATS.length];
      return {
        name: strat + ' · ' + wc.name,
        cards: cards.map(c => ({ key: c.key, name: c.name })),
        avg, score: Math.max(40, Math.min(99, 62 + pairs.length * 6 + (avg >= 2.8 && avg <= 3.8 ? 12 : 0))),
        plan: strat + ' avec ' + wc.name + ' comme win condition. Défendez à bas coût, conservez vos sorts pour dégager les défenseurs, puis relancez ' + wc.name + '.'
      };
    });
    state.wizardIndex = 0;
    renderWizard();
  }
  function renderWizard() {
    const box = $('#wizard-suggestions');
    if (!box) return;
    if (!state.wizard.length) {
      box.innerHTML = '<div class="deck-empty">Aucune suggestion. Verrouillez quelques cartes puis réessayez.</div>';
      return;
    }
    const s = state.wizard[state.wizardIndex];
    const keys = s.cards.map(c => c.key);
    const special = wizardSpecialForms(keys);
    const finalKeys = keys.map(k => {
      const f = special.find(x => x.base === k);
      return f ? f.key : k;
    });
    const cardsHtml = finalKeys.map(k => {
      const info = deckCardInfo(k);
      return `<div class="wiz-tile" title="${esc(info.label)} — ${esc(info.code)}">
        <img src="assets/cards/${k}.png" alt="${esc(info.label)}" onerror="this.style.display='none'">
        <span>${esc(info.label)}</span></div>`;
    }).join('');
    box.innerHTML = `<div class="wiz-card">
      <div class="wiz-head"><b>${esc(s.name)}</b><span>${s.avg.toFixed(1)} el · ${s.score}/100</span></div>
      <div class="wiz-special">${special.length ? special.map(f => `<span>${f.form === 'Évolution' ? '🟣' : '🟡'} ${esc(deckCardInfo(f.key).label)}</span>`).join('') : '<span>Aucune forme spéciale</span>'}</div>
      <div class="wiz-cards">${cardsHtml}</div>
      <div class="wiz-plan">${esc(s.plan || 'Deck équilibré : cyclez vers votre win condition.')}</div>
      <div class="wiz-actions">
        <button data-wiz="prev">◀</button><span>${state.wizardIndex + 1} / ${state.wizard.length}</span><button data-wiz="next">▶</button>
        <button class="btn tiny primary" data-wiz="use">Utiliser ce deck</button>
      </div>
    </div>`;
    box.querySelectorAll('[data-wiz]').forEach(b => b.addEventListener('click', () => {
      const action = b.dataset.wiz;
      if (action === 'prev') state.wizardIndex = (state.wizardIndex - 1 + state.wizard.length) % state.wizard.length;
      else if (action === 'next') state.wizardIndex = (state.wizardIndex + 1) % state.wizard.length;
      else if (action === 'use') {
        state.deckBuild.slice().forEach(removeFromDeck);
        finalKeys.slice(0, 8).forEach(k => {
          state.deckBuild.push(k);
          state.locked.add(k);
        });
        refreshDeckSuggestions();
        syncPicks();
        toast('Deck chargé dans votre création — cases et surlignages synchronisés.');
      }
      renderWizard();
    }));
  }
  const wizBtn = $('#wiz-generate');
  if (wizBtn) wizBtn.addEventListener('click', buildWizard);
  buildWizard();

  function radarSvg(values, labels) {
    const cx = 70, cy = 64, R = 44, n = values.length;
    const pt = (i, r) => {
      const a = (-90 + i * 360 / n) * Math.PI / 180;
      return [(cx + Math.cos(a) * r).toFixed(1), (cy + Math.sin(a) * r).toFixed(1)];
    };
    const rings = [0.34, 0.67, 1].map(k =>
      `<polygon points="${values.map((_, i) => pt(i, R * k).join(',')).join(' ')}" fill="none" stroke="rgba(169,118,5,.28)" stroke-width="1"/>`).join('');
    const axes = values.map((_, i) => {
      const p = pt(i, R);
      return `<line x1="${cx}" y1="${cy}" x2="${p[0]}" y2="${p[1]}" stroke="rgba(169,118,5,.22)" stroke-width="1"/>`;
    }).join('');
    const shape = `<polygon points="${values.map((v, i) => pt(i, R * Math.max(0.06, v / 100)).join(',')).join(' ')}" fill="rgba(217,169,60,.30)" stroke="#a97605" stroke-width="2"/>`;
    const dots = values.map((v, i) => {
      const p = pt(i, R * Math.max(0.06, v / 100));
      return `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="#a97605"/>`;
    }).join('');
    const texts = labels.map((l, i) => {
      const p = pt(i, R + 15);
      return `<text x="${p[0]}" y="${p[1]}" font-size="8" fill="#5c7a99" text-anchor="middle">${esc(l)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 140 130" style="width:100%;max-width:190px;display:block;margin:0 auto">${rings}${axes}${shape}${dots}${texts}</svg>`;
  }

  function addToDeck(k) {
    if (state.deckBuild.indexOf(k) >= 0) return true;
    if (state.deckBuild.length >= 8) { toast('Deck complet : 8 cartes maximum.'); return false; }
    const evos = state.deckBuild.filter(x => /_evo$/.test(x)).length;
    const heroes = state.deckBuild.filter(x => /_hero$/.test(x)).length;
    if (/_evo$/.test(k) && evos >= 2) { toast('Maximum 2 évolutions par deck (règle officielle).'); return false; }
    if (/_hero$/.test(k) && heroes >= 2) { toast('Maximum 2 héros par deck (règle officielle).'); return false; }
    if ((/_evo$/.test(k) || /_hero$/.test(k)) && evos + heroes >= 3) {
      toast('Maximum 3 cartes spéciales par deck.'); return false;
    }
    state.deckBuild.push(k);
    return true;
  }
  /* Retirer une carte du tableau doit effacer immédiatement son surlignement jaune
     dans la grille : on nettoie deckBuild, locked et excluded puis on redessine tout. */
  function removeFromDeck(k) {
    const at = state.deckBuild.indexOf(k);
    if (at >= 0) state.deckBuild.splice(at, 1);
    state.locked.delete(k);
    state.excluded.delete(k);
  }

  function renderDeckBuilder() {
    const box = $('#deck-builder'), out = $('#deck-analysis');
    if (!box || !out) return;
    const cards = state.deckBuild.map(deckCardInfo);
    const limits = $('#deck-limits');
    if (limits) {
      const e = cards.filter(c => c.form === 'Évolution').length;
      const h = cards.filter(c => c.form === 'Héros').length;
      // Règle 130 : plus de « Spéciaux » dans le deck en cours, seulement
      // Évolution et Héros, chacun cliquable pour proposer un deck complet.
      limits.innerHTML = `<button type="button" class="limit-pill ${e >= 2 ? 'full' : ''}" data-form="evo" title="Avec la carte choisie, proposer un deck Évolution complet">Évolution ${e}/2</button>` +
        `<button type="button" class="limit-pill ${h >= 2 ? 'full' : ''}" data-form="hero" title="Avec la carte choisie, proposer un deck Héros complet">Héros ${h}/2</button>`;
    }
    const slots = [];
    for (let i = 0; i < 8; i++) slots.push(cards[i] || null);
    box.innerHTML = slots.map((c, i) => c ? `
      <div class="deck-cell" data-k="${esc(c.k)}" title="${esc(c.label)} — ${esc(c.code)} — cliquer pour remplacer">
        <img src="assets/cards/${c.k}.png" alt="${esc(c.label)}" onerror="this.style.display='none'">
        <b class="cell-name">${esc(c.label)}</b>
      </div>` : `<div class="deck-cell empty" title="Case vide"></div>`).join('');

    if (!cards.length) { out.innerHTML = ''; return; }
    if (cards.length === 1) {
      out.innerHTML = `<div class="deck-score"><span class="ds-grade">1</span><div><b>${esc(cards[0].label)}</b><br><small>Ajoutez une deuxième carte pour révéler les synergies et l'équilibre.</small></div></div>`;
      return;
    }
    const bases = cards.map(c => c.base);
    const pairs = E.synergyPairs(bases);
    const roles = new Set();
    cards.forEach(c => c.roles.forEach(r => roles.add(r)));
    const avg = cards.reduce((s, c) => s + c.elixir, 0) / cards.length;
    const attack = cards.filter(c => c.roles.some(r => ['win_condition', 'tank', 'chip', 'support'].indexOf(r) >= 0)).length;
    const defense = cards.filter(c => c.roles.some(r => ['defense', 'building', 'air_defense', 'spell'].indexOf(r) >= 0)).length;
    let score = 58 + Math.min(20, pairs.length * 9);
    if (roles.has('win_condition')) score += 9;
    if (roles.has('spell')) score += 6;
    if (roles.has('air_defense')) score += 6;
    if (roles.has('defense')) score += 4;
    score += avg <= 3.6 ? 7 : avg <= 4.2 ? 3 : -5;
    if (cards.some(c => c.form !== 'Normal')) score += 4;
    score = Math.max(0, Math.min(100, score));
    const grade = score >= 85 ? 'A' : score >= 72 ? 'B' : score >= 58 ? 'C' : 'D';
    const advice = [];
    if (!roles.has('win_condition')) advice.push('Ajoutez une win condition pour donner un objectif clair à ce deck.');
    if (!roles.has('spell')) advice.push('Un sort (Boule de feu, La bûche, Zap) sécurise vos échanges.');
    if (!roles.has('air_defense')) advice.push('Prévoyez une défense anti-air (Mousquetaire, Archers, Bats).');
    if (avg >= 4.3) advice.push('Courbe élevée : une carte à 1-2 élixir accélérera votre cycle.');
    if (!advice.length) advice.push('Association solide : les rôles se complètent et la courbe est fluide.');

    const syn = pairs.length ? pairs.map(([a, b]) => {
      const ca = deckCardInfo(a), cb = deckCardInfo(b);
      const shared = ca.archetypes.filter(x => cb.archetypes.indexOf(x) >= 0);
      const why = shared.length ? 'même archétype ' + E.archLabel(shared[0])
        : 'rôles complémentaires (' + (ca.roles[0] || 'soutien') + ' + ' + (cb.roles[0] || 'soutien') + ')';
      return `<div class="synergy-row">⚡ <b>${esc(ca.label)}</b> + <b>${esc(cb.label)}</b> — ${esc(why)}</div>`;
    }).join('') : '<div class="synergy-row">Aucune paire de synergie directe : complétez avec une carte de soutien.</div>';

    const curve = [1, 2, 3, 4, 5, 6, 7, 8].map(n => {
      const count = cards.filter(c => c.elixir === n).length;
      return `<div class="curve-col"><i style="height:${Math.min(100, count * 30)}%"></i><small>${n}</small></div>`;
    }).join('');

    const cheap = cards.filter(c => c.elixir <= 2).length;
    const mid = cards.filter(c => c.elixir >= 3 && c.elixir <= 4).length;
    const heavy = cards.filter(c => c.elixir >= 5).length;
    const ideal = avg >= 2.8 && avg <= 3.6 && cheap >= 2 && heavy <= 2;
    const curveNote = ideal
      ? 'Courbe idéale : assez de cartes légères pour tourner vite, avec un haut de courbe maîtrisé.'
      : cheap < 2
        ? 'Il manque des cartes à 1-2 élixir : ajoutez-en deux pour accélérer le cycle et défendre les petits pushes.'
        : heavy > 2
          ? 'Trop de cartes lourdes (5+ élixir) : retirez-en une pour éviter les moments de vide.'
          : avg > 3.6
            ? 'Coût moyen élevé : visez 3,0 à 3,5 élixir pour un deck fluide et réactif.'
            : 'Coût moyen bas : ajoutez une carte lourde pour conclure vos attaques.';
    advice.push(curveNote);

    const atk = Math.round(attack / cards.length * 100);
    const def = Math.round(defense / cards.length * 100);
    const cyc = Math.max(0, Math.min(100, Math.round((5 - avg) / 4 * 100)));
    const airPct = Math.round(cards.filter(c => c.roles.indexOf('air_defense') >= 0).length / cards.length * 100);
    const synPct = Math.min(100, Math.round(pairs.length / Math.max(1, cards.length * (cards.length - 1) / 2) * 220));
    const radar = radarSvg([atk, def, cyc, airPct, synPct], ['Attaque', 'Défense', 'Cycle', 'Anti-air', 'Synergie']);
    const forces = [], faiblesses = [];
    if (roles.has('win_condition')) forces.push('Objectif clair'); else faiblesses.push('Pas de win condition');
    if (roles.has('spell')) forces.push('Sort disponible'); else faiblesses.push('Aucun sort');
    if (roles.has('air_defense')) forces.push('Anti-air couvert'); else faiblesses.push('Anti-air absent');
    if (pairs.length) forces.push(`${pairs.length} synergie(s)`);
    if (avg <= 3.6) forces.push('Cycle fluide'); else faiblesses.push('Coût moyen élevé');
    const usage = cards.map(c => {
      const main = c.roles[0] || 'support';
      const when = main === 'win_condition' ? 'jouez pour prendre la tour'
        : main === 'defense' || main === 'building' ? 'gardez pour défendre'
        : main === 'spell' ? 'utilisez pour dégager les défenseurs'
        : main === 'air_defense' ? 'gardez contre les troupes aériennes'
        : 'jouez en soutien';
      const lvl = cardMeta(c.k).level || 16;
      return `<div class="advice"><i>🃏</i><b>${esc(c.label)}</b> · niv ${lvl}/16 — ${esc(when)} (${esc(c.code)})</div>`;
    }).join('');

    out.innerHTML = `
      <div class="deck-score"><span class="ds-grade grade-${grade}">${grade}</span>
        <div><b>Équilibre ${score >= 72 ? 'excellent' : score >= 58 ? 'bon' : 'à renforcer'} — ${score}/100</b><br>
        <small>${cards.length} cartes · ${avg.toFixed(2)} élixir en moyenne · ${attack} attaque / ${defense} défense</small></div></div>
      <div class="section-title">PROFIL DU DECK</div><div class="radar-wrap">${radar}</div>
      <div class="profile-list">${forces.map(f => `<span class="good">✓ ${esc(f)}</span>`).join('')}${faiblesses.map(f => `<span class="bad">! ${esc(f)}</span>`).join('')}</div>
      <div class="section-title">SYNERGIES</div>${syn}
      <div class="section-title">COURBE D'ÉLIXIR</div><div class="deck-curve">${curve}</div>
      <div class="curve-legend"><span>${cheap} légères (1-2)</span><span>${mid} cœur (3-4)</span><span>${heavy} lourdes (5+)</span></div>
      <div class="curve-note">${esc(curveNote)}</div>
      <div class="section-title">QUAND JOUER CHAQUE CARTE</div>${usage}
      <div class="section-title">POUR UN ÉQUILIBRE PARFAIT</div>
      ${advice.map(a => `<div class="advice"><i>✦</i>${esc(a)}</div>`).join('')}`;
  }

  function renderPicker() {
    const el = $('#card-picker');
    const icons = window.CR_ICONS || [];
    const tiles = [];
    icons.forEach(c => {
      const fr = (window.CR_FR || {})[c.key] || c.name;
      const meta = cardMeta(c.key);
      tiles.push({ k: c.key, label: fr, img: `${c.key}.png`, badge: '', meta });
      if (c.evo) tiles.push({ k: `${c.key}_evo`, label: `${fr} Évolution`, img: `${c.key}_evo.png`, badge: 'ÉVO', meta });
      if (c.hero) tiles.push({ k: `${c.key}_hero`, label: `${fr} Héros`, img: `${c.key}_hero.png`, badge: 'HÉROS', meta });
    });
    const filtered = tiles.filter(t => {
      const formOk = state.pickFilter === 'all' ||
        (state.pickFilter === 'evo' && t.badge === 'ÉVO') ||
        (state.pickFilter === 'hero' && t.badge === 'HÉROS');
      const typeOk = state.pickType === 'all' || t.meta.type === state.pickType;
      return formOk && typeOk;
    });
    const rarityOrder = { common: 0, rare: 1, epic: 2, legendary: 3, champion: 4 };
    const byName = (a, b) => a.label.localeCompare(b.label, 'fr');
    filtered.sort((a, b) => {
      switch (state.sortBy) {
        case 'elixir-asc': return a.meta.elixir - b.meta.elixir || byName(a, b);
        case 'elixir-desc': return b.meta.elixir - a.meta.elixir || byName(a, b);
        case 'level-desc': return b.meta.level - a.meta.level || byName(a, b);
        case 'rarity': return (rarityOrder[a.meta.rarity] ?? 9) - (rarityOrder[b.meta.rarity] ?? 9) || byName(a, b);
        default: return byName(a, b);
      }
    });
    el.innerHTML = filtered.map(t => {
      const order = state.deckBuild.indexOf(t.k);
      return `
      <div class="pick-card ${state.locked.has(t.k) ? 'locked' : ''} ${state.excluded.has(t.k) ? 'excluded' : ''} ${order >= 0 ? 'selected' : ''}"
           data-k="${t.k}" title="${esc(t.label)}${order >= 0 ? ' — Sélectionné n°' + (order + 1) : ''}">
        ${order >= 0 ? `<span class="pick-order">${order + 1}</span>` : ''}
        ${t.badge ? `<span class="variant ${t.badge === 'ÉVO' ? 'evo' : 'hero'}">${t.badge}</span>` : ''}
        <img src="assets/cards/${t.img}" alt="${esc(t.label)}" onerror="this.style.display='none'">
        <span>${esc(t.label)}</span>
        <small class="pick-meta">${t.meta.elixir} el · niv ${t.meta.level}</small>
      </div>`;
    }).join('');
    $('#pick-hint').textContent = state.pickMode === 'build'
      ? `Composer · ${state.deckBuild.length}/8 cartes — cliquez pour ajouter ou retirer`
      : state.pickMode === 'lock'
        ? `Conserver · ${state.locked.size} carte(s) choisie(s) — cliquez pour ajouter ou retirer`
        : `Écarter · ${state.excluded.size} carte(s) écartée(s) — cliquez pour ajouter ou retirer`;
  }
  function syncPicks() {
    $('#lock-input').value = Array.from(state.locked).join(', ');
    $('#exclude-input').value = Array.from(state.excluded).join(', ');
    renderPicker();
  }
  $$('#picker-filter .seg-btn').forEach(btn => btn.addEventListener('click', () => {
    state.pickFilter = btn.dataset.filter;
    $$('#picker-filter .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderPicker();
  }));
  $$('#picker-type .seg-btn').forEach(btn => btn.addEventListener('click', () => {
    state.pickType = btn.dataset.type;
    $$('#picker-type .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderPicker();
  }));
  $('#picker-sort').addEventListener('change', e => {
    state.sortBy = e.target.value;
    renderPicker();
  });
  $('#card-picker').addEventListener('click', e => {
    const card = e.target.closest('.pick-card');
    if (!card) return;
    const k = card.dataset.k;
    state.lastPickedKey = k;
    if (state.pickMode === 'build') {
      const at = state.deckBuild.indexOf(k);
      if (at >= 0) {
        removeFromDeck(k);
        refreshDeckSuggestions();
        syncPicks();
        return;
      }
      if (state.deckBuild.length >= 8) {
        const replaced = state.deckBuild[state.deckBuild.length - 1];
        removeFromDeck(replaced);
        addToDeck(k);
        refreshDeckSuggestions();
        syncPicks();
        toast('Remplacement : ' + deckCardInfo(replaced).label + ' → ' + deckCardInfo(k).label);
        return;
      }
      if (addToDeck(k)) refreshDeckSuggestions();
      syncPicks();
      return;
    }
    if (state.pickMode === 'lock') {
      state.excluded.delete(k);
      if (state.locked.has(k)) {
        /* Retirer verrouille aussi la case : plus aucun jaune persistant. */
        removeFromDeck(k);
      } else {
        state.locked.add(k);
        addToDeck(k);
      }
      refreshDeckSuggestions();
      syncPicks();
      return;
    } else {
      const wasExcluded = state.excluded.has(k);
      removeFromDeck(k);
      if (wasExcluded) state.excluded.delete(k);
      else state.excluded.add(k);
      refreshDeckSuggestions();
      syncPicks();
      return;
    }
  });
  $$('.seg-btn[data-pick]').forEach(btn => btn.addEventListener('click', () => {
    state.pickMode = btn.dataset.pick;
    $$('.seg-btn[data-pick]').forEach(b => b.classList.toggle('active', b === btn));
    renderPicker();
    renderDeckBuilder();
  }));
  const applyDeckLayout = () => {
    const box = $('#deck-builder');
    if (!box) return;
    const layout = localStorage.getItem('cr_deck_layout') || 'horizontal';
    box.classList.toggle('vertical', layout === 'vertical');
    $$('[data-deck-layout]').forEach(b => b.classList.toggle('active', b.dataset.deckLayout === layout));
  };
  $$('[data-deck-layout]').forEach(b => b.addEventListener('click', () => {
    localStorage.setItem('cr_deck_layout', b.dataset.deckLayout);
    applyDeckLayout();
  }));
  applyDeckLayout();

  $('#deck-builder').addEventListener('click', e => {
    const slot = e.target.closest('.deck-cell[data-k]');
    if (!slot) return;
    removeFromDeck(slot.dataset.k);
    refreshDeckSuggestions();
    syncPicks();
    toast('Carte retirée du deck — surlignage effacé.');
  });
  /* Synchronisation manuelle : dès qu'une carte n'est plus conservée ou est écartée,
     elle quitte le tableau et perd immédiatement son surlignement jaune. */
  const syncManualSelection = () => {
    const locks = new Set(splitList($('#lock-input').value));
    const excludes = new Set(splitList($('#exclude-input').value));
    state.deckBuild.slice().forEach(k => {
      if (!locks.has(k) || excludes.has(k)) removeFromDeck(k);
    });
    state.locked = locks;
    state.excluded = excludes;
    refreshDeckSuggestions();
    syncPicks();
  };
  $('#lock-input').addEventListener('change', syncManualSelection);
  $('#exclude-input').addEventListener('change', syncManualSelection);
  const deckClear = $('#deck-clear');
  if (deckClear) deckClear.addEventListener('click', () => {
    if (!state.deckBuild.length) { toast('Le deck est déjà vide.'); return; }
    state.deckBuild.slice().forEach(removeFromDeck);
    refreshDeckSuggestions();
    syncPicks();
    toast('Deck vidé : aucun surlignage jaune conservé.');
  });

  function linkForKeys(keys) {
    const ids = keys.map(k => (D.catalog || []).find(x => E.baseKey(E.key(x.name)) === E.baseKey(k)))
      .filter(Boolean).map(x => x.id);
    return 'https://link.clashroyale.com/deck/fr?deck=' + ids.join(';');
  }
  function updateStrategyHelp() {
    const el = $('#strategy-help');
    if (!el) return;
    const key = $('#strategy-select') ? $('#strategy-select').value : '';
    const guide = (window.STRATEGY_GUIDE || {})[key];
    el.innerHTML = guide
      ? `<b>${esc(guide.label)}</b>${esc(guide.principle)}`
      : `<b>Automatique</b>Le moteur choisit l'archétype le plus adapté à vos cartes et à vos contraintes.`;
  }
  function renderStrategyGuide() {
    const el = $('#strategy-guide');
    if (!el) return;
    const all = window.STRATEGY_GUIDE || {};
    const openKey = $('#strategy-select').value || 'cycle';
    const fr = k => {
      const base = E.baseKey(k);
      const name = (window.CR_FR || {})[k] || (window.CR_FR || {})[base] || base.replace(/_/g, ' ');
      if (/_evo$/.test(k)) return name + ' Évolution';
      if (/_hero$/.test(k)) return name + ' Héros';
      return name;
    };
    const icons = cards => cards.map(k =>
      `<div class="strat-icon"><img src="assets/cards/${k}.png" alt="${esc(fr(k))}" loading="lazy"><span>${esc(fr(k))}</span></div>`).join('');
    el.innerHTML = Object.entries(all).map(([key, g], idx) => `
      <details class="strat-item" ${key === openKey ? 'open' : ''}>
        <summary><span class="strat-num">${idx + 1}</span><b>${esc(g.label)}</b>
          <span class="strat-count">8 decks</span><span class="strat-chev">▾</span></summary>
        <div class="strat-body">
          <div class="strat-explain">
            <b>COMMENT SE JOUER CETTE STRATÉGIE</b>
            <p>${esc(g.principle)}</p>
            <p>${esc(g.why)}</p>
            <p><b>Synergie clé :</b> ${esc(g.synergy)}</p>
            <ol class="strat-steps">${(g.attack || '').split(/\(\d+\)\s*/).filter(Boolean).slice(0, 5).map(s => `<li>${esc(s.trim())}</li>`).join('')}</ol>
            ${g.meta ? `<span class="strat-meta">MÉTA · ${esc(g.meta)}</span>` : ''}
          </div>
          <div class="strat-decks">${(g.decks || [g.example]).map((d, i) => {
            const link = linkForKeys(d);
            return `
            <div class="strat-deck">
              <div class="strat-deck-head"><span>Deck ${i + 1}</span><small>${esc(d.map(fr).join(' · '))}</small></div>
              <div class="strat-icons">${icons(d)}</div>
              <div class="strat-deck-actions">
                <a href="${link}" target="_blank" rel="noopener">Ouvrir dans Clash Royale</a>
                <button data-copy-strat="${link}">Copier le lien</button>
              </div>
            </div>`;
          }).join('')}</div>
        </div>
      </details>`).join('');
  }
  $('#strategy-select').addEventListener('change', () => {
    updateStrategyHelp();
    renderStrategyGuide();
  });
  const stratGuide = $('#strategy-guide');
  if (stratGuide) stratGuide.addEventListener('click', async e => {
    const b = e.target.closest('[data-copy-strat]');
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copyStrat); toast('Lien du deck copié.'); }
    catch (err) { window.prompt('Copiez le lien :', b.dataset.copyStrat); }
  });

  function iconFor(c) {
    if (c.variant) return `${c.key}${c.variant}.png`;
    if (c.evo) return `${c.key}_evo.png`;
    if (c.hero) return `${c.key}_hero.png`;
    return `${c.key}.png`;
  }
  const frName = k => {
    const base = E.baseKey(k);
    const name = (window.CR_FR || {})[k] || (window.CR_FR || {})[base] ||
      String(base).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    if (/_evo$/.test(k)) return name + ' Évolution';
    if (/_hero$/.test(k)) return name + ' Héros';
    return name;
  };
  const cardLabel = c => frName((c.key || '') + (c.variant || ''));
  function deckLinkFor(cards) {
    const ids = cards.map(c => (D.catalog || []).find(x => E.baseKey(E.key(x.name)) === E.baseKey(c.key)))
      .filter(Boolean).map(x => x.id);
    return 'https://link.clashroyale.com/deck/fr?deck=' + ids.join(';');
  }
  function renderGenerated() {
    const box = $('#decks-results');
    if (!box) return;
    const decks = state.generated || [];
    if (!decks.length) { box.innerHTML = ''; return; }
    box.innerHTML = decks.map((d, i) => {
      const sorted = d.cards.slice().sort((a, b) => E.elixir(a.key) - E.elixir(b.key));
      const link = deckLinkFor(d.cards);
      const avg = d.cards.reduce((s, c) => s + E.elixir(c.key), 0) / d.cards.length;
      const curve = [1, 2, 3, 4, 5, 6, 7, 8].map(n =>
        `<span style="height:${Math.max(5, sorted.filter(x => E.elixir(x.key) === n).length * 20)}px"></span>`).join('');
      const guide = (window.STRATEGY_GUIDE || {})[d.arch] || {};
      return `<div class="deck-card pro">
        <div class="deck-hero">
          <div class="deck-rank">${i + 1}</div>
          <div class="deck-title"><b>${esc(d.name)}</b><small>${d.cards.length} cartes · ${avg.toFixed(2)} élixir moyen</small></div>
          <div class="deck-grade">${d.score}<small>/100</small></div>
          <button class="btn tiny danger" data-del-deck="${i}" title="Supprimer ce deck">✕</button>
        </div>
        <div class="deck-cards-grid">${sorted.map(c => `
          <div class="dc" data-swap="${i}|${d.cards.indexOf(c)}" title="Cliquer pour remplacer ${esc(cardLabel(c))}">
            <img src="assets/cards/${iconFor(c)}" alt="${esc(cardLabel(c))}" onerror="this.src='assets/cards/${c.key}.png';this.onerror=null">
            <span>${E.elixir(c.key)}</span><b>${esc(cardLabel(c))}</b></div>`).join('')}</div>
        <div class="deck-curve mini">${curve}</div>
        <p class="deck-plan">${esc(d.plan)}</p>
        <details class="deck-details"><summary>📋 Détails, synergies et conseils</summary>
          <div class="deck-section">COMMENT JOUER CETTE STRATÉGIE</div>
          <p class="deck-plan">${esc(guide.principle || d.skillNote || 'Défendez efficacement, conservez vos sorts pour les réponses adverses et concluez avec votre win condition.')}</p>
          <div class="deck-section">SYNERGIES</div>
          ${(d.synergies || []).map(s => `<div class="advice"><i class="pill green">+</i>${esc(s)}</div>`).join('')}
          <div class="deck-section">FAIBLESSES</div>
          ${(d.weaknesses || []).map(s => `<div class="advice"><i class="pill red">!</i>${esc(s)}</div>`).join('')}
          <div class="deck-section">JUSTIFICATION DES 8 CARTES</div>
          ${(d.detailed || []).map(s => `<div class="advice"><i>·</i>${esc(s)}</div>`).join('')}
        </details>
        <div class="deck-actions">
          <button class="btn tiny primary" data-deeplink="${link}">Ouvrir dans Clash Royale</button>
          <button class="btn tiny" data-copy-deck="${link}">Copier le lien</button>
          <img class="deck-qr" src="${serverBase()}/api/deck/qr?url=${encodeURIComponent(link)}" alt="QR code du deck">
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-del-deck]').forEach(b => b.addEventListener('click', () => {
      state.generated.splice(Number(b.dataset.delDeck), 1);
      renderGenerated();
      toast('Deck supprimé.');
    }));
    box.querySelectorAll('[data-deeplink]').forEach(b => b.addEventListener('click', () => window.open(b.dataset.deeplink, '_blank')));
    box.querySelectorAll('[data-copy-deck]').forEach(b => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copyDeck); toast('Lien du deck copié.'); }
      catch (e) { window.prompt('Copiez le lien :', b.dataset.copyDeck); }
    }));
    box.querySelectorAll('[data-swap]').forEach(b => b.addEventListener('click', () => {
      const parts = b.dataset.swap.split('|');
      openSwap(Number(parts[0]), Number(parts[1]));
    }));
  }
  function openSwap(di, ci) {
    const modal = $('#swap-modal');
    if (!modal) return;
    state.swapTarget = { di, ci };
    const list = $('#swap-list');
    const q = (($('#swap-search') || {}).value || '').trim().toLowerCase();
    const seen = new Set();
    const items = (D.catalog || []).filter(c => {
      const k = E.key(c.name);
      if (seen.has(k)) return false;
      seen.add(k);
      return !q || frName(k).toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
    }).slice(0, 200);
    if (list) list.innerHTML = items.map(c => {
      const k = E.key(c.name);
      return `<button data-pick-card="${k}"><img src="assets/cards/${k}.png" alt="" onerror="this.style.display='none'"><span>${esc(frName(k))}</span><small>${E.elixir(k)} el</small></button>`;
    }).join('') || '<div class="empty">Aucune carte trouvée.</div>';
    modal.classList.remove('hidden');
  }
  function closeSwap() {
    const modal = $('#swap-modal');
    if (modal) modal.classList.add('hidden');
    state.swapTarget = null;
    const search = $('#swap-search');
    if (search) search.value = '';
  }
  const swapClose = $('#swap-close');
  if (swapClose) swapClose.addEventListener('click', closeSwap);
  const swapModal = $('#swap-modal');
  if (swapModal) swapModal.addEventListener('click', e => { if (e.target === swapModal) closeSwap(); });
  const swapSearch = $('#swap-search');
  if (swapSearch) swapSearch.addEventListener('input', () => {
    if (state.swapTarget) openSwap(state.swapTarget.di, state.swapTarget.ci);
  });
  const swapList = $('#swap-list');
  if (swapList) swapList.addEventListener('click', e => {
    const b = e.target.closest('[data-pick-card]');
    if (!b || !state.swapTarget) return;
    const { di, ci } = state.swapTarget;
    const k = b.dataset.pickCard;
    const cat = (D.catalog || []).find(x => E.key(x.name) === k) || {};
    if (state.generated && state.generated[di]) {
      state.generated[di].cards[ci] = {
        key: k, name: frName(k), level: 16,
        evo: false, hero: false
      };
    }
    closeSwap();
    renderGenerated();
    toast('Carte remplacée : ' + frName(k));
  });

  /* Source des cartes pour la génération : collection réelle, catalogue complet
     ou cartes accessibles au niveau de tour du roi du joueur. */
  function officialDeckPool(sourceOverride) {
    const source = sourceOverride || ($('#gen-source') || {}).value || 'owned';
    const owned = (D.player && D.player.cards) || [];
    const catalog = D.catalog || [];
    if (source === 'all') {
      return catalog.map(c => ({
        name: c.name, id: c.id, level: c.maxLevel || 16,
        maxLevel: c.maxLevel || 16, evolutionLevel: c.maxEvolutionLevel || 0
      }));
    }
    if (source === 'level') {
      const king = Number((D.player || {}).kingTowerLevel || 0);
      if (king > 0) {
        const reachable = owned.filter(c =>
          Number(c.level || 1) <= Math.min(Number(c.maxLevel || 16), king + 1));
        if (reachable.length >= 8) return reachable;
      }
    }
    return owned;
  }

  /* Ajoute les formes Évolution/Héros uniquement quand la carte les possède
     dans les données du jeu, en respectant 2 EVO / 2 HÉROS / 1 champion / 3 spéciaux. */
  function applyOfficialForms(decks) {
    const icons = window.CR_ICONS || [];
    const iconByKey = {};
    icons.forEach(i => { iconByKey[i.key] = i; });
    const rarityOf = k => ((D.catalog || []).find(c => E.key(c.name) === k) || {}).rarity || '';
    (decks || []).forEach(d => {
      const list = (d.cards || []).slice(0, 8).map(c => ({ ...c }));
      list.forEach(c => {
        const base = E.baseKey(c.key || '');
        c.key = base;
        c.variant = '';
        c.evo = false;
        c.hero = false;
        c.champion = false;
        c.name = (window.CR_FR || {})[base] || c.name || base;
      });
      let evo = 0;
      list.forEach(c => {
        if (evo < 2 && iconByKey[c.key] && iconByKey[c.key].evo) {
          c.variant = '_evo';
          evo++;
        }
      });
      const heroes = list.filter(c => iconByKey[c.key] && iconByKey[c.key].hero && !c.variant);
      heroes.sort((a, b) => (rarityOf(a.key) === 'champion' ? 1 : 0) - (rarityOf(b.key) === 'champion' ? 1 : 0));
      let hero = 0, champion = 0;
      heroes.forEach(c => {
        if (hero >= 2 || evo + hero >= 3) return;
        const isChampion = rarityOf(c.key) === 'champion';
        if (isChampion && champion >= 1) return;
        c.variant = '_hero';
        hero++;
        if (isChampion) champion++;
      });
      d.cards = list;
    });
    return decks;
  }

  /* Règle 130 : garder la forme demandée sur la carte choisie sans dépasser
     les plafonds officiels (2 Évolutions, 2 Héros, 1 Champion, 3 spéciaux). */
  function focusFormOn(decks, base, form) {
    const icons = window.CR_ICONS || [];
    const icon = icons.find(i => i.key === base);
    const wanted = form === 'evo' ? '_evo' : '_hero';
    const supported = form === 'evo' ? !!(icon && icon.evo) : !!(icon && icon.hero);
    if (!base || !supported) return decks;
    const rarityOf = k => ((D.catalog || []).find(c => E.key(c.name) === E.baseKey(k)) || {}).rarity || '';
    (decks || []).forEach(d => {
      const list = d.cards || [];
      const target = list.find(c => E.baseKey(c.key || '') === E.baseKey(base));
      if (!target) return;
      const clear = c => { c.variant = ''; c.evo = false; c.hero = false; c.champion = false; };
      const evos = list.filter(c => c.variant === '_evo');
      const heroes = list.filter(c => c.variant === '_hero');
      if (target.variant !== wanted) {
        if (wanted === '_evo') {
          while (evos.length >= 2) clear(evos.shift());
        } else {
          if (heroes.length >= 2 || evos.filter(c => c !== target).length + heroes.filter(c => c !== target).length >= 3) {
            const victim = heroes.find(c => c !== target) || evos.find(c => c !== target);
            if (victim) clear(victim);
          }
          if (rarityOf(base) === 'champion') {
            const champ = heroes.find(c => c !== target && rarityOf(c.key) === 'champion');
            if (champ) clear(champ);
          }
        }
        clear(target);
        target.variant = wanted;
        target.evo = wanted === '_evo';
        target.hero = wanted === '_hero';
        target.champion = wanted === '_hero' && rarityOf(base) === 'champion';
      }
    });
    return decks;
  }

  function proposeAroundSelected(form) {
    let base = state.lastPickedKey || '';
    if (!base && state.deckBuild.length) base = E.baseKey(state.deckBuild[state.deckBuild.length - 1]);
    if (!base) { toast('Cliquez d’abord sur une carte dans la sélection.'); return; }
    try {
      const decks = focusFormOn(applyOfficialForms(E.generateDecks(officialDeckPool('all'), {
        lock: [base], exclude: [], strategy: $('#strategy-select').value || '', count: 5
      })), base, form);
      if (!decks.length) { toast('Aucun deck possible autour de cette carte.'); return; }
      state.generated = decks.concat(state.generated).slice(0, 40);
      renderGenerated();
      const box = $('#decks-results');
      if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Deck ' + (form === 'evo' ? 'Évolution' : 'Héros') + ' proposé autour de ' + cardLabel({ key: base }) + '.');
    } catch (e) { toast('Proposition impossible : ' + e.message); }
  }
  const limitsBox = $('#deck-limits');
  if (limitsBox) limitsBox.addEventListener('click', e => {
    const pill = e.target.closest('[data-form]');
    if (pill) proposeAroundSelected(pill.dataset.form);
  });

  /* Règle 129 : lots illimités de 5 decks, rotation du pool et signatures vues
     pour ne jamais revenir sur les mêmes decks. */
  const deckSig = d => (d.cards || []).map(c => E.baseKey(c.key || '')).sort().join('|');
  function rotatedPool(pool, shift) {
    const arr = Array.isArray(pool) ? pool.slice() : [];
    if (!arr.length) return arr;
    const s = Math.abs(shift) % arr.length;
    return arr.slice(s).concat(arr.slice(0, s));
  }
  function doGenerate() {
    const box = $('#decks-results');
    if (!box) return;
    if (!state.generated.length) box.innerHTML = '<div class="card"><span class="spinner"></span> Génération des decks…</div>';
    try {
      const source = ($('#gen-source') || {}).value || 'owned';
      const pool = officialDeckPool();
      const opts = {
        lock: splitList($('#lock-input').value),
        exclude: splitList($('#exclude-input').value),
        /* Filtre d'archétype rapide (lot 3) : « all » conserve la stratégie avancée. */
        strategy: (($('#gen-archetype') || {}).value && $('#gen-archetype').value !== 'all')
          ? $('#gen-archetype').value : $('#strategy-select').value,
        count: 5
      };
      const fresh = [];
      let attempts = 0;
      while (fresh.length < 5 && attempts < 14) {
        attempts++;
        const candidates = applyOfficialForms(E.generateDecks(rotatedPool(pool, state.genBatch * 7 + attempts * 3), opts));
        candidates.forEach(d => {
          const sig = deckSig(d);
          if (fresh.length < 5 && !state.seenDeckSigs.has(sig)) {
            state.seenDeckSigs.add(sig);
            fresh.push(d);
          }
        });
      }
      state.genBatch++;
      if (!fresh.length) { toast('Toutes les combinaisons disponibles ont déjà été générées.'); return; }
      state.generated = fresh.concat(state.generated).slice(0, 60);
      renderGenerated();
      const count = $('#gen-count');
      if (count) count.textContent = String(state.genBatch) + ' lot(s) · ' + state.generated.length + ' decks affichés';
      const btn = $('#btn-generate');
      if (btn) btn.textContent = '✨ Générer 5 autres decks';
      if (source === 'level') {
        const king = Number((D.player || {}).kingTowerLevel || 0);
        const note = $('#gen-note');
        if (note) note.textContent = `Génération adaptée au niveau de tour ${king} : seules les cartes atteignables sont utilisées. Lots illimités de 5 decks variés, 8 cartes, 2 évolutions maximum, 2 héros maximum (dont 1 champion) et 3 cartes spéciales maximum.`;
      }
    } catch (e) {
      if (!state.generated.length) box.innerHTML = `<div class="card"><div class="advice"><i class="pill red">!</i>${esc(e.message)}</div></div>`;
      else toast('Génération impossible : ' + e.message);
    }
  }
  $('#btn-generate').addEventListener('click', doGenerate);
  const genReset = $('#btn-generate-reset');
  if (genReset) genReset.addEventListener('click', () => {
    state.generated = [];
    state.seenDeckSigs.clear();
    state.genBatch = 0;
    const box = $('#decks-results');
    if (box) box.innerHTML = '';
    const count = $('#gen-count');
    if (count) count.textContent = '';
    const btn = $('#btn-generate');
    if (btn) btn.textContent = '✨ Générer 5 decks';
    toast('Génération réinitialisée.');
  });
  const genSource = $('#gen-source');
  if (genSource) genSource.addEventListener('change', () => {
    const labels = {
      owned: 'Mes cartes (niveau actuel)',
      all: 'Toutes les cartes du jeu',
      level: 'Selon mon niveau de roi'
    };
    toast('Source de génération : ' + (labels[genSource.value] || genSource.value));
  });

  /* ---------- Communauté ---------- */
  function serverBase() {
    // Une page web est toujours servie par le même serveur que ses API :
    // utiliser l'origine courante évite les anciennes adresses restées en mémoire
    // et les erreurs « Failed to fetch » (notamment sur DELETE).
    if (/^https?:$/i.test(location.protocol)) return location.origin;
    const stored = state.config.serverUrl || localStorage.getItem('cr_server') || '';
    if (stored && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(stored)) return stored.replace(/\/$/, '');
    return '';
  }
  async function api(path, options) {
    const opts = Object.assign({}, options || {});
    const headers = new Headers(opts.headers || {});
    const devToken = localStorage.getItem('cr_dev_token');
    if (devToken) headers.set('X-Admin-Token', devToken);
    if (state.memberToken) headers.set('X-Member-Token', state.memberToken);
    opts.headers = headers;
    const res = await fetch(serverBase().replace(/\/$/, '') + path, opts);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || ('Serveur HTTP ' + res.status));
    }
    return await res.json();
  }
  function paintMemberSession() {
    const box = $('#member-session');
    if (!box) return;
    box.classList.remove('hidden');
    const form = $('#member-auth-form');
    if (form) form.classList.toggle('hidden', !!(state.memberToken && state.nickname));
    if (state.memberToken && state.nickname) {
      box.innerHTML = `<span>✅ Connecté sous <b>${esc(state.nickname)}</b></span><button id="btn-logout">Se déconnecter</button>`;
      const b = $('#btn-logout');
      if (b) b.addEventListener('click', async () => {
        try {
          await fetch(serverBase().replace(/\/$/, '') + '/api/member/logout', {
            method: 'POST', headers: { 'X-Member-Token': state.memberToken }
          });
        } catch (e) {}
        state.memberToken = '';
        localStorage.removeItem('cr_member_token');
        paintMemberSession();
        toast('Déconnecté.');
      });
    } else {
      box.innerHTML = '<span>Connectez-vous ou créez un compte pour participer.</span>';
    }
  }

  async function memberAuth(mode) {
    const nick = $('#nick-input').value.trim();
    const password = $('#password-input').value;
    const email = ($('#email-input') || {}).value.trim();
    if (mode === 'login' && (!nick || !password)) return toast('Pseudo et mot de passe requis.');
    if (mode === 'register' && email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return toast('Adresse email invalide.');
    }
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/member/' + mode, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick, password, email })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erreur de connexion');
      state.memberToken = data.token;
      state.nickname = data.nick;
      localStorage.setItem('cr_member_token', data.token);
      localStorage.setItem('cr_nick', data.nick);
      if (data.generatedPassword) {
        localStorage.setItem('cr_member_password', data.generatedPassword);
        const passInput = $('#password-input');
        if (passInput) passInput.value = data.generatedPassword;
      }
      $('#nick-input').value = data.nick;
      native('saveNick', { nick: data.nick });
      paintMemberSession();
      toast(mode === 'register'
        ? (data.generatedPassword
            ? 'Compte créé automatiquement : votre pseudo et votre mot de passe sont enregistrés.'
            : (email ? 'Compte créé. Confirmez votre adresse avec le lien reçu.' : 'Compte créé. Bienvenue !'))
        : 'Connexion réussie.');
      poll();
    } catch (e) { toast(e.message); }
  }
  $('#btn-join').addEventListener('click', () => memberAuth('login'));
  $('#btn-register').addEventListener('click', () => memberAuth('register'));

  /* Mot de passe oublié : code à 6 chiffres, validé côté serveur. */
  const forgotBox = $('#forgot-box');
  const forgotBtn = $('#btn-forgot');
  if (forgotBtn && forgotBox) forgotBtn.addEventListener('click', () => forgotBox.classList.toggle('hidden'));
  const forgotSend = $('#btn-forgot-send');
  if (forgotSend) forgotSend.addEventListener('click', async () => {
    const nick = ($('#forgot-nick') || {}).value.trim();
    if (!nick) return toast('Entrez votre pseudo.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/member/forgot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick, deviceId: state.deviceId })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Envoi impossible');
      toast('Demande envoyée. En attente de l’accord du développeur.');
    } catch (e) { toast(e.message); }
  });
  const forgotConfirm = $('#btn-forgot-confirm');
  if (forgotConfirm) forgotConfirm.addEventListener('click', async () => {
    const nick = ($('#forgot-nick') || {}).value.trim();
    const code = ($('#forgot-code') || {}).value.trim();
    const password = ($('#forgot-pass') || {}).value;
    if (!nick || code.length !== 6 || password.length < 6) return toast('Pseudo, code à 6 chiffres et mot de passe requis.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/member/reset-confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick, code, password, deviceId: state.deviceId })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Code refusé');
      toast('Mot de passe réinitialisé. Connectez-vous.');
      forgotBox.classList.add('hidden');
      $('#forgot-code').value = ''; $('#forgot-pass').value = '';
    } catch (e) { toast(e.message); }
  });

  /* ---------- Antidote développeur : suppression effective des arènes ---------- */
  async function devArenaAction(path, body) {
    const out = $('#dev-arena-result');
    try {
      const r = await fetch(serverBase().replace(/\/$/, '') + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
        body: JSON.stringify(body)
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Action impossible');
      if (out) out.innerHTML = `<span class="pill green">${esc(d.message || 'Action effectuée')}</span>`;
      toast(d.message || 'Action effectuée');
      if ($('#arena-list')) loadArenas();
    } catch (e) {
      if (out) out.innerHTML = `<span class="pill">${esc(e.message)}</span>`;
      toast(e.message);
    }
  }
  const devArenaDelete = $('#dev-arena-delete');
  if (devArenaDelete) devArenaDelete.addEventListener('click', () => {
    const id = Number($('#dev-arena-id').value);
    if (!id) return toast('Indiquez le numéro de l’arène.');
    devArenaAction('/api/brackets/admin/delete', { id });
  });
  const devArenaLeave = $('#dev-arena-leave');
  if (devArenaLeave) devArenaLeave.addEventListener('click', () => {
    const id = Number($('#dev-arena-id').value), nick = $('#dev-arena-nick').value.trim();
    if (!id || !nick) return toast('Numéro de l’arène et pseudo requis.');
    devArenaAction('/api/brackets/admin/leave', { id, nick });
  });
  const devArenaClear = $('#dev-arena-clear');
  if (devArenaClear) devArenaClear.addEventListener('click', () => {
    if (!window.confirm('Supprimer toutes les arènes, inscriptions et résultats ?')) return;
    devArenaAction('/api/brackets/admin/clear-all', {});
  });
  const devArenaReset = $('#dev-arena-reset');
  if (devArenaReset) devArenaReset.addEventListener('click', () => {
    const id = Number($('#dev-arena-id').value);
    if (!id) return toast('Indiquez le numéro de l’arène.');
    devArenaAction('/api/brackets/' + id + '/reset', {});
  });

  /* ---------- Antidote développeur : AMR League ---------- */
  async function devAmrAction(path, body, message) {
    const out = $('#dev-amr-result');
    try {
      const r = await fetch(serverBase().replace(/\/$/, '') + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
        body: JSON.stringify(body)
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Action impossible');
      if (out) out.innerHTML = `<span class="pill green">${esc(message)}</span>`;
      toast(message);
      if (typeof renderAmrLeague === 'function') renderAmrLeague();
      if (typeof loadArenas === 'function') loadArenas();
    } catch (e) {
      if (out) out.innerHTML = `<span class="pill">${esc(e.message)}</span>`;
      toast(e.message);
    }
  }
  const devAmrRemove = $('#dev-amr-remove');
  if (devAmrRemove) devAmrRemove.addEventListener('click', () => {
    const nick = ($('#dev-amr-nick') || {}).value.trim();
    if (!nick) return toast('Indiquez le pseudo AMR à retirer.');
    if (!window.confirm('Retirer définitivement ' + nick + ' de l’AMR League ?')) return;
    devAmrAction('/api/amr/admin/remove', { nick }, 'Joueur AMR retiré et tableau reconstruit.');
  });
  const devAmrReset = $('#dev-amr-reset');
  if (devAmrReset) devAmrReset.addEventListener('click', () => {
    if (!window.confirm('Réinitialiser toute l’AMR League (inscriptions, scores et combats) ?')) return;
    devAmrAction('/api/amr/admin/reset', {}, 'AMR League réinitialisée.');
  });

  /* ---------- Connexion par email (lien magique) et Google (prêt à l'emploi) ---------- */
  let pendingResetTicket = '';
  async function presencePing() {
    if (!state.nickname) return;
    try {
      await fetch(serverBase().replace(/\/$/, '') + '/api/online/ping', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick: state.nickname })
      });
    } catch (e) { /* hors ligne : le prochain battement réessaiera */ }
  }
  function applyAuthSession(data, message) {
    state.memberToken = data.token;
    state.nickname = data.nick;
    localStorage.setItem('cr_member_token', data.token);
    localStorage.setItem('cr_nick', data.nick);
    const nickInput = $('#nick-input');
    if (nickInput) nickInput.value = data.nick;
    native('saveNick', { nick: data.nick });
    paintMemberSession();
    toast(message || 'Connexion réussie.');
    poll();
    presencePing();
  }

  async function loadAuthConfig() {
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/config', { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();
      // Connexion Gmail/email suspendue pour l'instant : aucun bouton ne s'affiche.
      ['#btn-email-login', '#btn-google-login', '#btn-forgot-email'].forEach(sel => {
        const el = $(sel);
        if (el) el.classList.add('hidden');
      });
      const hint = $('#auth-hint');
      if (hint) hint.textContent = 'Connexion par Gmail bientôt disponible — utilisez votre pseudo et votre mot de passe.';
    } catch (e) { /* serveur indisponible : on garde l'interface telle quelle */ }
  }

  async function requestEmailLink(purpose) {
    const email = ($('#email-input') || {}).value.trim() || ($('#forgot-nick') || {}).value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Entrez une adresse email valide.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/email/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, purpose, deviceId: state.deviceId })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Envoi impossible');
      if (d.devToken) {
        toast('Lien disponible pour le développeur.');
        handleAuthToken(d.devToken, purpose);
      } else if (d.sent) {
        toast('Lien envoyé dans votre boîte mail.');
      } else {
        toast(d.message || 'Demande enregistrée.');
      }
    } catch (e) { toast(e.message); }
  }

  async function handleAuthToken(token, purpose) {
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/email/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, purpose, deviceId: state.deviceId })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Lien invalide');
      if (purpose === 'verify') {
        toast('Adresse email confirmée. Vous pouvez maintenant demander un lien de connexion.');
      } else if (purpose === 'reset') {
        pendingResetTicket = d.resetTicket;
        const box = $('#reset-email-box');
        if (box) box.classList.remove('hidden');
        toast('Choisissez votre nouveau mot de passe.');
      } else {
        applyAuthSession(d, 'Connexion par email réussie.');
      }
    } catch (e) { toast(e.message); }
  }

  async function handleAuthQuery() {
    const params = new URLSearchParams(location.search);
    const token = params.get('auth_token');
    const purpose = params.get('purpose') || 'login';
    const googleTicket = params.get('google_ticket');
    if (params.get('auth_error')) toast('Connexion Google interrompue.');
    if (token) {
      history.replaceState({}, document.title, location.pathname);
      handleAuthToken(token, purpose);
    }
    if (googleTicket) {
      history.replaceState({}, document.title, location.pathname);
      try {
        const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/google/finish', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket: googleTicket })
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) return toast(d.error || 'Connexion Google impossible');
        applyAuthSession(d, 'Connexion avec Google réussie.');
      } catch (e) { toast(e.message); }
    }
  }

  const emailLoginBtn = $('#btn-email-login');
  if (emailLoginBtn) emailLoginBtn.addEventListener('click', () => requestEmailLink('login'));
  const forgotEmailBtn = $('#btn-forgot-email');
  if (forgotEmailBtn) forgotEmailBtn.addEventListener('click', () => requestEmailLink('reset'));
  const resetEmailConfirm = $('#btn-reset-email-confirm');
  if (resetEmailConfirm) resetEmailConfirm.addEventListener('click', async () => {
    const password = ($('#reset-email-pass') || {}).value;
    if (!pendingResetTicket) return toast('Ouvrez d’abord le lien reçu par email.');
    if (password.length < 6) return toast('Mot de passe : 6 caractères minimum.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/email/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: pendingResetTicket, password })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Réinitialisation impossible');
      pendingResetTicket = '';
      const box = $('#reset-email-box');
      if (box) box.classList.add('hidden');
      $('#reset-email-pass').value = '';
      toast('Mot de passe modifié. Connectez-vous.');
    } catch (e) { toast(e.message); }
  });
  const googleLoginBtn = $('#btn-google-login');
  if (googleLoginBtn) googleLoginBtn.addEventListener('click', async () => {
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/auth/google/url', { cache: 'no-store' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) return toast(d.error || 'Google non disponible');
      const opened = native('openExternal', { url: d.url });
      if (!opened || opened.error) window.open(d.url, '_blank', 'noopener');
      else toast('Terminez la connexion dans la fenêtre ouverte.');
    } catch (e) { toast(e.message); }
  });

  /* Fermeture naturelle des réglages : un clic hors du panneau suffit. */
  document.addEventListener('click', (e) => {
    const panel = $('#sound-panel');
    if (!panel || panel.classList.contains('hidden')) return;
    if (panel.contains(e.target) || e.target.closest('#btn-sound')) return;
    panel.classList.add('hidden');
  });

  const resetBtn = $('#dev-reset-btn');
  if (resetBtn) resetBtn.addEventListener('click', async () => {
    const nick = ($('#dev-reset-nick') || {}).value.trim();
    const password = ($('#dev-reset-pass') || {}).value;
    if (!nick || password.length < 6) return toast('Pseudo et mot de passe (6 caractères min).');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/member/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
        body: JSON.stringify({ nick, password, admin: state.nickname })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || 'Réinitialisation impossible');
      toast('Mot de passe réinitialisé pour ' + nick);
      $('#dev-reset-pass').value = '';
    } catch (e) { toast(e.message); }
  });
  const demoBtn = $('#dev-demo-toggle');
  if (demoBtn) demoBtn.addEventListener('click', async () => {
    const nick = ($('#dev-demo-nick') || {}).value.trim();
    if (!nick) return toast('Indiquez le pseudo du compte.');
    const demo = window.confirm('Marquer ce compte comme démo ? Annuler pour le rendre officiel.');
    try {
      const d = await api('/api/member/demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname || 'Youssef', nick, demo })
      });
      toast(demo ? 'Compte marqué DÉMO : ' + nick : 'Compte officiel : ' + nick);
      renderDevPresence(); poll();
    } catch (e) { toast(e.message); }
  });

  const demoPurgeBtn = $('#dev-demo-purge');
  if (demoPurgeBtn) demoPurgeBtn.addEventListener('click', async () => {
    if (!window.confirm('Supprimer définitivement tous les comptes démo/test ?')) return;
    try {
      const d = await api('/api/member/demo/purge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname || 'Youssef' })
      });
      toast(d.removed + ' compte(s) démo supprimé(s) — production 100 % officielle.');
      renderDevPresence(); poll();
    } catch (e) { toast(e.message); }
  });

  const sessionsResetBtn = $('#dev-sessions-reset');
  if (sessionsResetBtn) sessionsResetBtn.addEventListener('click', async () => {
    if (!window.confirm('Réinitialiser toutes les sessions et présences ? Tout le monde devra se reconnecter.')) return;
    try {
      const d = await api('/api/member/sessions/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname || 'Youssef' })
      });
      toast(d.message + ' (' + d.sessions + ' sessions, ' + d.presence + ' présences)');
      renderDevPresence(); poll();
    } catch (e) { toast(e.message); }
  });

  /* Actualisation manuelle (règle 59) : vérifie la version et rafraîchit
     la messagerie et la présence, ou lance la mise à jour si nécessaire. */
  async function refreshNow() {
    const btn = $('#btn-refresh');
    if (btn) btn.classList.add('spin');
    try {
      const result = await checkVersion('manual', { autoRefresh: false });
      if (!result) throw new Error('Serveur indisponible');
      checkMaintenance();
      if (result.changed) {
        startUpdateRefresh();
        toast('Mise à jour en cours…');
      } else {
        poll();
        toast('✅ Tout est à jour.');
      }
    } catch (e) {
      toast('Actualisation impossible : ' + e.message);
    } finally {
      if (btn) btn.classList.remove('spin');
    }
  }
  const refreshBtn = $('#btn-refresh');
  if (refreshBtn) refreshBtn.addEventListener('click', refreshNow);

  $$('.seg-btn[data-tab]').forEach(btn => btn.addEventListener('click', () => {
    state.onlineTab = btn.dataset.tab;
    $$('.seg-btn[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
    $('#online-members').classList.toggle('hidden', state.onlineTab !== 'members');
    $('#online-chat').classList.toggle('hidden', state.onlineTab !== 'chat');
  }));

  function renderChatMenu() {
    const el = $('#chat-admin-menu');
    if (!el) return;
    const L = state.level || 0;
    const parts = [
      '<div class="menu-cat">CONSULTATION</div>',
      '<button data-a="view-members">👥 Membres en ligne</button>',
      '<button data-a="view-chat">💬 Messages en direct</button>'
    ];
    if (L >= 2) parts.push('<div class="menu-cat">MODÉRATION</div>',
      '<button data-a="delete">🗑️ Supprimer un message</button>',
      '<button data-a="pin">📌 Épingler un message</button>');
    if (L >= 3) parts.push('<button data-a="archive">📦 Archiver un message</button>');
    if (L >= 5) parts.push('<div class="menu-cat">ADMINISTRATION</div>',
      '<button data-a="console">🛡️ Console admin complète</button>');
    setHTML(el, parts.join(''));
  }

  function renderDevRequests(requests) {
    const box = $('#dev-requests-box');
    const list = $('#dev-requests');
    if (!box || !list) return;
    if (requests.length > (state.devRequestCount || 0) && state.devRole === 'owner') {
      toast('🔑 Nouvelle demande d’accès développeur');
    }
    state.devRequestCount = requests.length;
    box.classList.toggle('hidden', state.devRole !== 'owner' || !requests.length);
    const sig = JSON.stringify(requests);
    if (list.dataset.sig === sig) return;
    list.dataset.sig = sig;
    list.innerHTML = requests.map(r => `
      <div class="admin-row"><div><b>${esc(r.nick)}</b><br><small>${esc(r.reason || '')} · ${esc(r.at || '')}</small></div>
        <button class="btn tiny primary" data-approve="${r.id}">Autoriser</button>
        <button class="btn tiny" data-reject="${r.id}">Refuser</button></div>`).join('');
    list.querySelectorAll('[data-approve]').forEach(b => b.addEventListener('click', async () => {
      try {
        await api('/api/dev/requests/' + b.dataset.approve + '/approve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, scopes: ['chat', 'clan'] })
        });
        toast('Accès limité accordé.'); poll();
      } catch (e) { toast(e.message); }
    }));
    list.querySelectorAll('[data-reject]').forEach(b => b.addEventListener('click', async () => {
      try {
        await api('/api/dev/requests/' + b.dataset.reject + '/reject', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname })
        });
        toast('Demande refusée.'); poll();
      } catch (e) { toast(e.message); }
    }));
  }

  async function renderShareRequests() {
    const box = $('#dev-share-requests');
    if (!box || state.devRole !== 'owner') return;
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/share/requests?admin=' + encodeURIComponent(state.nickname), {
        headers: { 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' }, cache: 'no-store'
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = data.requests || [];
      const sig = JSON.stringify(list);
      if (box.dataset.sig === sig) return;
      if (list.length && state.shareRequestCount !== undefined && list.length > state.shareRequestCount) {
        toast('🔗 Nouvelle demande de partage');
      }
      state.shareRequestCount = list.length;
      box.dataset.sig = sig;
      box.innerHTML = list.length ? list.map(r => `
        <div class="admin-row"><div><b>${esc(r.nick)}</b><br><small>${new Date(r.created_at * 1000).toLocaleString('fr-FR')}</small></div>
          <button class="btn tiny primary" data-share-approve="${r.id}">Accorder</button>
          <button class="btn tiny danger" data-share-deny="${r.id}">Refuser</button></div>`).join('')
        : '<small>Aucune demande en attente.</small>';
      box.querySelectorAll('[data-share-approve]').forEach(b => b.addEventListener('click', async () => {
        try {
          await fetch(serverBase().replace(/\/$/, '') + '/api/share/decide', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
            body: JSON.stringify({ id: Number(b.dataset.shareApprove), approve: true, admin: state.nickname })
          });
          toast('Partage autorisé.'); renderShareRequests();
        } catch (e) { toast(e.message); }
      }));
      box.querySelectorAll('[data-share-deny]').forEach(b => b.addEventListener('click', async () => {
        try {
          await fetch(serverBase().replace(/\/$/, '') + '/api/share/decide', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
            body: JSON.stringify({ id: Number(b.dataset.shareDeny), approve: false, admin: state.nickname })
          });
          toast('Partage refusé.'); renderShareRequests();
        } catch (e) { toast(e.message); }
      }));
    } catch (e) {}
  }

  const UI_I18N = {
    fr: { home: 'Accueil', analyze: 'Analyse', decks: 'Decks', arena: 'Arènes', tournaments: 'Tournois', online: 'En ligne', about: 'À propos' },
    en: { home: 'Home', analyze: 'Analyze', decks: 'Decks', arena: 'Arenas', tournaments: 'Tournaments', online: 'Online', about: 'About' },
    es: { home: 'Inicio', analyze: 'Analizar', decks: 'Mazos', arena: 'Arenas', tournaments: 'Torneos', online: 'En línea', about: 'Acerca de' },
    ar: { home: 'الرئيسية', analyze: 'تحليل', decks: 'مجموعات', arena: 'الساحات', tournaments: 'البطولات', online: 'متصلون', about: 'حول' },
    de: { home: 'Start', analyze: 'Analyse', decks: 'Decks', arena: 'Arenen', tournaments: 'Turniere', online: 'Online', about: 'Über' },
    it: { home: 'Home', analyze: 'Analisi', decks: 'Mazzi', arena: 'Arene', tournaments: 'Tornei', online: 'Online', about: 'Informazioni' },
    pt: { home: 'Início', analyze: 'Analisar', decks: 'Decks', arena: 'Arenas', tournaments: 'Torneios', online: 'Online', about: 'Sobre' }
  };
  const FULL_I18N = {
    en: {
      "Tableau de bord": "Dashboard", "Bienvenue, Commander": "Welcome, Commander",
      "Votre analyseur de compte et générateur de decks propulsé par un moteur de règles intelligent.": "Your account analyzer and deck generator powered by an intelligent rules engine.",
      "Analyser mon compte": "Analyze my account", "Générer un deck": "Generate a deck",
      "Trophées": "Trophies", "Cartes": "Cards", "META DU MOMENT": "TRENDING NOW",
      "Analysez un tag pour afficher ses statistiques. Aucun compte n’est affiché par défaut.": "Analyze a tag to see its stats. No account is shown by default.",
      "ACCÈS RAPIDE": "QUICK ACCESS", "Audit du deck": "Deck audit", "Decks IA": "AI decks",
      "Membres": "Members", "Installer": "Install", "À propos": "About",
      "Générateur intelligent": "Smart generator", "Cartes obligatoires": "Required cards",
      "Cartes exclues": "Excluded cards", "Stratégie": "Strategy", "SÉLECTION DES CARTES": "CARD SELECTION",
      "Verrouiller": "Lock", "Exclure": "Exclude", "Construire": "Build",
      "Toutes les formes": "All forms", "Évolutions": "Evolutions", "Héros": "Heroes",
      "Toutes les cartes": "All cards", "Troupes": "Troops", "Sorts": "Spells", "Bâtiments": "Buildings",
      "Trier par": "Sort by", "Nom (A-Z)": "Name (A-Z)", "Élixir croissant": "Elixir ascending",
      "Élixir décroissant": "Elixir descending", "Niveau (plus haut)": "Level (highest)", "Rareté": "Rarity",
      "MON DECK EN COURS": "MY CURRENT DECK", "Disposition": "Layout",
      "ASSISTANT DE DECK": "DECK ASSISTANT", "✨ Générer des decks intelligents": "✨ Generate smart decks",
      "À partir de vos cartes et de vos cartes verrouillées. Règles officielles respectées.": "From your cards and locked cards. Official rules respected.",
      "Communauté": "Community", "Membres connectés et messagerie en temps réel.": "Online members and real-time chat.",
      "Votre pseudo": "Your username", "Mot de passe": "Password", "Se connecter": "Log in",
      "Créer un compte": "Create account", "Messagerie": "Chat", "Salon": "Channel",
      "Créer une arène": "Create an arena", "Rejoindre": "Join", "Tournois Gratuits": "Free Tournaments",
      "Arènes 1v1 & 2v2": "1v1 & 2v2 Arenas", "Vous aimez l'application ?": "Do you like the app?",
      "Partager l'application": "Share the app", "Nouveautés": "What's new",
      "Fermer": "Close", "Mode développeur": "Developer mode", "Sons et musique": "Sounds and music",
      "Musique d'ambiance": "Background music", "Sons des touches": "Touch sounds",
      "Volume": "Volume", "Langue de l'application": "App language", "Musique du projet": "Project music", "Boucle continue · fichier local": "Continuous loop · local file",
      "TABLEAU DES DUELS": "DUEL BRACKET", "Barrages": "Play-offs", "Quarts de finale": "Quarter finals",
      "Demi-finales": "Semi finals", "Finale 👑": "Final 👑", "Je participe": "I'm joining",
      "Dernier changement": "Latest change", "Travail en cours": "Current work",
      "Tout est synchronisé": "Everything is in sync", "SITE LOCAL": "LOCAL SITE",
      "SITE PUBLIC": "PUBLIC SITE", "SYNERGIES": "SYNERGIES", "COURBE D'ÉLIXIR": "ELIXIR CURVE",
      "POUR UN ÉQUILIBRE PARFAIT": "FOR PERFECT BALANCE", "QUAND JOUER CHAQUE CARTE": "WHEN TO PLAY EACH CARD",
      "PROFIL DU DECK": "DECK PROFILE", "FORCES": "STRENGTHS", "FAIBLESSES": "WEAKNESSES"
    },
    es: {
      "Tableau de bord": "Panel", "Bienvenue, Commander": "Bienvenido, Commander",
      "Analyser mon compte": "Analizar mi cuenta", "Générer un deck": "Generar un mazo",
      "Trophées": "Trofeos", "Cartes": "Cartas", "META DU MOMENT": "META DEL MOMENTO",
      "ACCÈS RAPIDE": "ACCESO RÁPIDO", "Audit du deck": "Auditoría del mazo", "Decks IA": "Mazos IA",
      "Membres": "Miembros", "Installer": "Instalar", "À propos": "Acerca de",
      "Générateur intelligent": "Generador inteligente", "Cartes obligatoires": "Cartas obligatorias",
      "Cartes exclues": "Cartas excluidas", "Stratégie": "Estrategia", "SÉLECTION DES CARTES": "SELECCIÓN DE CARTAS",
      "Verrouiller": "Bloquear", "Exclure": "Excluir", "Construire": "Construir",
      "Toutes les formes": "Todas las formas", "Évolutions": "Evoluciones", "Héros": "Héroes",
      "Toutes les cartes": "Todas las cartas", "Troupes": "Tropas", "Sorts": "Hechizos", "Bâtiments": "Edificios",
      "Trier par": "Ordenar por", "MON DECK EN COURS": "MI MAZO ACTUAL", "Disposition": "Disposición",
      "ASSISTANT DE DECK": "ASISTENTE DE MAZO", "Communauté": "Comunidad", "Votre pseudo": "Tu apodo",
      "Mot de passe": "Contraseña", "Se connecter": "Iniciar sesión", "Créer un compte": "Crear cuenta",
      "Messagerie": "Mensajería", "Salon": "Canal", "Rejoindre": "Unirse",
      "Sons et musique": "Sonidos y música", "Musique d'ambiance": "Música ambiental",
      "Sons des touches": "Sonidos de pulsación", "Volume": "Volumen", "Langue de l'application": "Idioma de la app",
      "Barrages": "Eliminatorias", "Quarts de finale": "Cuartos de final", "Demi-finales": "Semifinales",
      "Finale 👑": "Final 👑", "Je participe": "Participo", "Tout est synchronisé": "Todo sincronizado"
    },
    ar: {
      "Tableau de bord": "لوحة التحكم", "Bienvenue, Commander": "مرحباً، قائد",
      "Analyser mon compte": "تحليل حسابي", "Générer un deck": "إنشاء مجموعة",
      "Trophées": "الكؤوس", "Cartes": "البطاقات", "META DU MOMENT": "الأكثر استخداماً",
      "ACCÈS RAPIDE": "وصول سريع", "Audit du deck": "تدقيق المجموعة", "Decks IA": "مجموعات ذكية",
      "Membres": "الأعضاء", "Installer": "تثبيت", "À propos": "حول",
      "Générateur intelligent": "مولّد ذكي", "Cartes obligatoires": "بطاقات إلزامية",
      "Cartes exclues": "بطاقات مستبعدة", "Stratégie": "الاستراتيجية", "SÉLECTION DES CARTES": "اختيار البطاقات",
      "Verrouiller": "قفل", "Exclure": "استبعاد", "Construire": "بناء",
      "Toutes les formes": "كل الأشكال", "Évolutions": "التطورات", "Héros": "الأبطال",
      "Toutes les cartes": "كل البطاقات", "Troupes": "القوات", "Sorts": "التعويذات", "Bâtiments": "المباني",
      "Trier par": "ترتيب حسب", "MON DECK EN COURS": "مجموعتي الحالية", "Disposition": "التخطيط",
      "ASSISTANT DE DECK": "مساعد المجموعة", "Communauté": "المجتمع", "Votre pseudo": "اسمك",
      "Mot de passe": "كلمة المرور", "Se connecter": "تسجيل الدخول", "Créer un compte": "إنشاء حساب",
      "Messagerie": "المحادثة", "Salon": "القناة", "Rejoindre": "انضمام",
      "Sons et musique": "الأصوات والموسيقى", "Musique d'ambiance": "موسيقى هادئة",
      "Sons des touches": "أصوات اللمس", "Volume": "مستوى الصوت", "Langue de l'application": "لغة التطبيق",
      "Barrages": "التصفيات", "Quarts de finale": "ربع النهائي", "Demi-finales": "نصف النهائي",
      "Finale 👑": "النهائي 👑", "Je participe": "أريد المشاركة", "Tout est synchronisé": "كل شيء متزامن"
    },
    de: {
      "Tableau de bord": "Übersicht", "Analyser mon compte": "Konto analysieren",
      "Générer un deck": "Deck erstellen", "Trophées": "Trophäen", "Cartes": "Karten",
      "Membres": "Mitglieder", "Installer": "Installieren", "À propos": "Über",
      "Mot de passe": "Passwort", "Se connecter": "Anmelden", "Volume": "Lautstärke",
      "Langue de l'application": "App-Sprache", "Tout est synchronisé": "Alles synchronisiert"
    },
    it: {
      "Tableau de bord": "Pannello", "Analyser mon compte": "Analizza il mio account",
      "Générer un deck": "Genera un mazzo", "Trophées": "Trofei", "Cartes": "Carte",
      "Membres": "Membri", "Installer": "Installa", "À propos": "Informazioni",
      "Mot de passe": "Password", "Se connecter": "Accedi", "Volume": "Volume",
      "Langue de l'application": "Lingua dell'app", "Tout est synchronisé": "Tutto sincronizzato"
    },
    pt: {
      "Tableau de bord": "Painel", "Analyser mon compte": "Analisar minha conta",
      "Générer un deck": "Gerar um deck", "Trophées": "Troféus", "Cartes": "Cartas",
      "Membres": "Membros", "Installer": "Instalar", "À propos": "Sobre",
      "Mot de passe": "Senha", "Se connecter": "Entrar", "Volume": "Volume",
      "Langue de l'application": "Idioma do app", "Tout est synchronisé": "Tudo sincronizado"
    }
  };
  const domOriginals = new WeakMap();
  function translateDom(lang) {
    const dict = FULL_I18N[lang] || {};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = n.parentElement;
        if (!p || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') return NodeFilter.FILTER_REJECT;
        if (p.closest('[data-no-i18n]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      const raw = n.nodeValue.trim();
      if (!raw) continue;
      if (!domOriginals.has(n)) domOriginals.set(n, raw);
      const original = domOriginals.get(n);
      if (lang === 'fr') { n.nodeValue = n.nodeValue.replace(raw, original); continue; }
      const t = dict[original] || dict[raw];
      n.nodeValue = n.nodeValue.replace(raw, t || original);
    }
  }

  function applyUiLanguage() {
    const d = UI_I18N[state.lang] || UI_I18N.fr;
    translateDom(state.lang);
    $$('.bottom-nav button[data-go]').forEach(b => {
      if (d[b.dataset.go] && b.lastChild && b.lastChild.nodeType === 3) b.lastChild.textContent = d[b.dataset.go];
    });
    Object.keys(d).forEach(k => {
      const h = document.querySelector('[data-screen="' + k + '"] .page-head h2');
      if (h) h.textContent = d[k];
    });
  }
  async function translateMessages(msgs) {
    const todo = (msgs || []).filter(m => m.type === 'text' && m.text &&
      !state.translations.has(m.id + '|' + state.lang));
    if (!todo.length) return;
    await Promise.all(todo.slice(0, 20).map(async m => {
      try {
        const res = await fetch(serverBase().replace(/\/$/, '') + '/api/translate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: m.text, target: state.lang })
        });
        if (!res.ok) return;
        const d = await res.json();
        state.translations.set(m.id + '|' + state.lang, { translated: d.translated || '', source: d.source || '' });
      } catch (e) {}
    }));
    renderChat();
  }

  function renderLiveJoins() {
    const box = $('#dev-live-joins');
    if (!box || (state.devRole !== 'owner' && !(state.you && state.you.admin))) return;
    box.innerHTML = state.liveJoins.length ? state.liveJoins.map(j => {
      const self = String(j.nick || '').toLowerCase() === String(state.nickname || '').toLowerCase();
      return `<div class="admin-row"><div><span class="presence-dot online"></span><b>${esc(j.nick)}</b>
        ${j.demo ? '<span class="badge">DÉMO</span>' : ''}
        <br><small>${new Date(j.at).toLocaleTimeString('fr-FR')}${j.ip ? ' · IP ' + esc(j.ip) : ''}</small></div>
        ${self ? '<span class="badge green">Votre session — retrait désactivé</span>' : `
        <button class="btn tiny" data-lj="approve" data-n="${esc(j.nick)}">✅ Accepter</button>
        <button class="btn tiny" data-lj="mute" data-n="${esc(j.nick)}">Mute</button>
        <button class="btn tiny" data-lj="kick" data-n="${esc(j.nick)}">🚪 Faire sortir</button>
        <button class="btn tiny danger" data-lj="ban" data-n="${esc(j.nick)}">Ban</button>`}</div>`;
    }).join('')
      : '<small>En attente de connexions…</small>';
    box.querySelectorAll('[data-lj]').forEach(b => b.addEventListener('click', async () => {
      if (String(b.dataset.n || '').toLowerCase() === String(state.nickname || '').toLowerCase()) {
        return toast('Vous ne pouvez pas agir sur votre propre session.');
      }
      try {
        if (b.dataset.lj === 'approve') {
          const d = await api('/api/member/approve', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: state.nickname, nick: b.dataset.n })
          });
          toast('Membre accepté : ' + (d.nick || b.dataset.n));
        } else {
          await api('/api/online/admin/' + b.dataset.lj, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: state.nickname, target: b.dataset.n, minutes: 60 })
          });
          toast('Action effectuée : ' + b.dataset.lj + ' · ' + b.dataset.n);
        }
        renderLiveJoins(); poll();
      } catch (e) { toast(e.message); }
    }));
  }

  /* ---------- Présence en direct (contrôle développeur + antidote) ---------- */
  async function renderDevPresence() {
    const box = $('#dev-presence-list');
    if (!box) return;
    if (!(state.devRole === 'owner' || (state.you && state.you.admin))) {
      box.innerHTML = '<small>Réservé au développeur.</small>';
      return;
    }
    try {
      const d = await api('/api/online/admin/presence/refresh', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname })
      });
      box.innerHTML = d.count ? d.members.map(m => `
        <span class="dev-presence-item"><span class="presence-dot online"></span>${esc(m.nick)}
          ${m.demo ? '<b class="dev-demo-flag">DÉMO</b>' : ''}
          <small>${esc(m.connected_date || '')} ${esc(m.connected_at || '')}${m.ip ? ' · IP ' + esc(m.ip) : ''}</small></span>`).join('')
        : '<small>Aucun membre en ligne.</small>';
    } catch (e) { box.textContent = e.message; }
  }
  const btnPresRefresh = $('#dev-presence-refresh');
  if (btnPresRefresh) btnPresRefresh.addEventListener('click', () => { renderDevPresence(); toast('Présence actualisée.'); });
  const btnPresReset = $('#dev-presence-reset');
  if (btnPresReset) btnPresReset.addEventListener('click', async () => {
    try {
      const d = await api('/api/online/admin/presence/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname })
      });
      toast('Présence réinitialisée : ' + d.removed + ' entrée(s) périmée(s).');
      renderDevPresence();
    } catch (e) { toast(e.message); }
  });
  const btnPresRemove = $('#dev-presence-remove');
  if (btnPresRemove) btnPresRemove.addEventListener('click', async () => {
    const target = ($('#dev-presence-nick') || {}).value.trim();
    if (!target) return toast('Indiquez le pseudo à retirer.');
    if (target.toLowerCase() === String(state.nickname || '').toLowerCase()) {
      return toast('Vous ne pouvez pas retirer votre propre session.');
    }
    try {
      await api('/api/online/admin/kick', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname, target })
      });
      toast('Membre retiré : ' + target);
      $('#dev-presence-nick').value = '';
      renderDevPresence(); poll();
    } catch (e) { toast(e.message); }
  });

  async function renderResetRequests() {
    const box = $('#dev-reset-requests');
    if (!box || (state.devRole !== 'owner' && !(state.you && state.you.admin))) return;
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/member/reset/list?admin=' + encodeURIComponent(state.nickname), {
        headers: { 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' }, cache: 'no-store'
      });
      if (!res.ok) return;
      const d = await res.json();
      const list = d.requests || [];
      const pending = list.filter(r => r.status === 'pending').length;
      if (pending > (state.resetPendingCount || 0)) toast('🔑 Nouvelle demande de réinitialisation');
      state.resetPendingCount = pending;
      const badge = $('#dev-reset-badge');
      if (badge) { badge.textContent = pending; badge.classList.toggle('hidden', pending === 0); }
      box.innerHTML = list.length ? list.map(r => {
        const label = r.status === 'pending' ? '⏳ En attente' : r.status === 'approved' ? '✅ Approuvée' : '❌ Refusée';
        return `<div class="admin-row"><div><b>${esc(r.nick)}</b><br><small>${esc(r.email || '')} · ${label}</small></div>
          <b style="letter-spacing:2px;color:var(--gold)">${esc(r.code)}</b>
          ${r.status === 'pending' ? `<button class="btn tiny primary" data-reset-ok="${r.id}">Approuver</button>
          <button class="btn tiny danger" data-reset-no="${r.id}">Refuser</button>` : ''}</div>`;
      }).join('') : '<small>Aucune demande en attente.</small>';
      box.querySelectorAll('[data-reset-ok],[data-reset-no]').forEach(b => b.addEventListener('click', async () => {
        const approve = !!b.dataset.resetOk;
        try {
          const r = await fetch(serverBase().replace(/\/$/, '') + '/api/member/reset-decide', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
            body: JSON.stringify({ id: Number(approve ? b.dataset.resetOk : b.dataset.resetNo), approve, admin: state.nickname })
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) return toast(j.error || 'Erreur');
          toast(approve ? 'Demande approuvée.' : 'Demande refusée.');
          renderResetRequests();
        } catch (e) { toast(e.message); }
      }));
    } catch (e) {}
  }

  async function poll() {
    const viewingOnline = !!document.querySelector('.screen.active[data-screen="online"]');
    if (!state.nickname && !viewingOnline) return;
    // Une poll lente ne doit jamais se superposer à la suivante.
    if (state.pollingInFlight) return;
    state.pollingInFlight = true;
    try {
      const channel = encodeURIComponent($('#chat-channel').value || 'général');
      const nickParam = state.nickname ? '&nick=' + encodeURIComponent(state.nickname) : '';
      const data = await api('/api/online/state?after=' + state.lastMessageId + '&channel=' + channel + nickParam);
      state.members = data.members || [];
      const onlineNow = new Set(state.members
        .filter(m => m.online && m.nick && m.nick.toLowerCase() !== (state.nickname || '').toLowerCase())
        .map(m => m.nick.toLowerCase()));
      if (state.seenOnline === null) state.seenOnline = onlineNow;
      else {
        const joined = Array.from(onlineNow).filter(n => !state.seenOnline.has(n));
        if (joined.length && (state.devRole === 'owner' || (state.you && state.you.admin))) {
          if (window.CRSound) CRSound.memberJoin();
          toast('👥 Connexion : ' + joined.join(', '));
          joined.forEach(n => {
            if (state.liveJoins.some(j => String(j.nick || '').toLowerCase() === n)) return;
            const m = (data.members || []).find(x => String(x.nick || '').toLowerCase() === n);
            state.liveJoins.unshift({ nick: n, at: Date.now(), ip: m && m.ip ? m.ip : '', demo: !!(m && m.demo) });
          });
          state.liveJoins = state.liveJoins.slice(0, 8);
          renderLiveJoins();
        }
      }
      state.seenOnline = onlineNow;
      // Suppressions admin : retrait effectif et définitif côté client (site et APK).
      if (data.purgeAt && data.purgeAt > (state.lastPurgeAt || 0)) {
        state.lastPurgeAt = data.purgeAt;
        state.messages = [];
        state.lastMessageId = 0;
      }
      if (data.deletedIds && data.deletedIds.length) {
        const gone = new Set(data.deletedIds.map(Number));
        state.messages = state.messages.filter(m => !gone.has(Number(m.id)));
      }
      if ((data.deletedIds && data.deletedIds.length) || (data.purgeAt && data.purgeAt > (state.lastPurgeAt || 0))) renderChat();
      const msgs = data.messages || [];
      if (msgs.length) {
        const fresh = msgs.filter(m => m.nick && m.nick.toLowerCase() !== (state.nickname || '').toLowerCase());
        msgs.forEach(m => {
          if (m.id > state.lastMessageId) state.lastMessageId = m.id;
          if (!state.messages.some(x => x.id === m.id)) state.messages.push(m);
        });
        renderChat();
        if (document.hidden && fresh.length && window.AndroidBridge) {
          const last = fresh[fresh.length - 1];
          native('notify', {
            title: 'The Golden Beast — ' + (last.channel || 'général'),
            text: (last.nick || 'Membre') + ' : ' + String(last.text || '').slice(0, 120)
          });
        }
      }
      translateMessages(msgs);
      state.you = data.you || {};
      state.level = state.you.level || 0;
      state.devRole = state.you.devRole || 'none';
      localStorage.setItem('cr_owner', state.devRole === 'owner' ? '1' : '0');
      // /api/online/state embarque désormais la payload maintenance complète :
      // on l'applique directement. Le booléen seul reste un signal de repli.
      const cachedMaint = !!(state.maintPayload && state.maintPayload.maintenance);
      if (data.maintenanceState && typeof data.maintenanceState === 'object') {
        applyMaintenance(data.maintenanceState);
      } else if ((data.maintenance === true) !== cachedMaint) {
        scheduleMaintenanceSync();
      }
      updateDevButton();
      $('#dev-owner-tools').classList.toggle('hidden', state.devRole !== 'owner');
      $('#dev-guest-tools').classList.toggle('hidden', state.devRole !== 'guest');
      $('#btn-dev-request').classList.toggle('hidden', state.devRole !== 'none');
      renderDevRequests(data.devRequests || []);
      renderShareRequests();
      renderResetRequests();
      renderAmrLeague();
      if (Date.now() - (state.presenceChecked || 0) > 8000) {
        state.presenceChecked = Date.now();
        renderDevPresence();
      }
      state.maintenance = !!data.maintenance;
      const adminMenu = $('#chat-admin');
      if (adminMenu) adminMenu.classList.remove('hidden');
      renderChatMenu();
      const finderTab = document.querySelector('#finder-tabs button[data-view="finder"]');
      if (finderTab) finderTab.classList.toggle('hidden', state.level < 5);
      if (state.level < 5 && state.tournamentView === 'finder') {
        state.tournamentView = 'community';
        $$('#finder-tabs .seg-btn').forEach(x => x.classList.toggle('active', x.dataset.view === 'community'));
        $('#finder-panel').classList.add('hidden');
        $('#community-panel').classList.remove('hidden');
      }
      renderMembers();
      renderAdmin();
      renderChefPermissions();
      const perms = state.you.chefPerms || {};
      const isOwner = !!(state.you.admin || state.devRole === 'owner');
      const fileBtn = $('#btn-file'), voiceBtn = $('#btn-voice');
      if (fileBtn) fileBtn.classList.toggle('hidden', !(isOwner || perms.file));
      if (voiceBtn) voiceBtn.classList.toggle('hidden', !(isOwner || perms.voice));
      try {
        localStorage.setItem('cr_cached_state', JSON.stringify({
          members: state.members, messages: state.messages.slice(-60),
          maintenance: cachedMaint, version: state.config.version,
          serverTime: data.serverTime || Date.now() / 1000, at: Date.now()
        }));
      } catch (err) {}
      state.offlineNotified = false;
      $('#net-dot').className = 'dot online';
      const offlineBanner = $('#offline-banner');
      if (offlineBanner) offlineBanner.classList.add('hidden');
    } catch (e) {
      try {
        const cached = JSON.parse(localStorage.getItem('cr_cached_state') || 'null');
        if (cached && cached.members) {
          state.members = cached.members;
          state.messages = cached.messages || [];
          renderChat();
          renderMembers();
          if (!state.offlineNotified) {
            toast('Hors ligne — dernières données enregistrées affichées.');
            state.offlineNotified = true;
          }
        }
      } catch (err) {}
      $('#net-dot').className = 'dot offline';
      updateNet();
    } finally {
      state.pollingInFlight = false;
    }
  }
  function startPolling() {
    if (state.polling) { poll(); return; }
    state.polling = setInterval(poll, 2500);
    poll();
  }
  function renderMembers() {
    const el = $('#online-members');
    const uniqueMembers = [];
    const seenMembers = new Set();
    for (const m of (state.members || [])) {
      const k = String(m.nick || '').toLowerCase();
      if (!k || seenMembers.has(k)) continue;
      seenMembers.add(k);
      uniqueMembers.push(m);
    }
    state.members = uniqueMembers;
    const hiddenNicks = new Set((state.hidden || []).filter(h => h.indexOf('member:') === 0)
      .map(h => h.slice(7).toLowerCase()));
    const onlineNow = uniqueMembers.filter(m => m.online && m.nick &&
      !hiddenNicks.has(String(m.nick).toLowerCase()));
    const countEl = $('#online-count-text');
    if (countEl) countEl.textContent = onlineNow.length === 1
      ? '1 membre en ligne' : onlineNow.length + ' membres en ligne';
    const namesEl = $('#presence-names');
    if (namesEl) {
      const chips = onlineNow.slice(0, 8).map(m =>
        `<span class="presence-chip"><i class="presence-dot online"></i>${esc(m.nick || 'Membre')}</span>`);
      if (onlineNow.length > 8) chips.push(`<span class="presence-chip more">+${onlineNow.length - 8}</span>`);
      namesEl.innerHTML = chips.join('') || '<span class="presence-chip">Aucun membre connecté</span>';
    }
    if (!state.members.length) { setHTML(el, '<div class="empty">Aucun membre connecté pour le moment.</div>'); return; }
    const dev = !!(state.you && state.you.admin) || state.devRole === 'owner';
    const list = state.members.filter(m => state.showHidden || state.hidden.indexOf('member:' + m.nick) < 0);
    setHTML(el, list.map(m => `
      <div class="member"><div class="avatar">${esc((m.nick || '?').charAt(0).toUpperCase())}<span class="presence ${esc(m.status || 'offline')}" title="${esc(m.status || 'offline')}"></span></div>
        <div><b>${esc(m.nick)} ${m.admin ? '<span class="badge">ADMIN</span>' : ''} ${m.level === 5 && state.maintenance ? '<span class="badge green">● En maintenance</span>' : ''} ${m.muted ? '<span class="badge muted">MUTE</span>' : ''}</b>
          <small>${m.online
            ? `● En ligne depuis ${fmtDuration(m.online_seconds)} — connecté le ${esc(m.connected_date || '')} à ${esc(m.connected_at)}`
            : `○ Absent depuis ${fmtDuration(m.away_seconds)} — dernière connexion le ${esc(m.connected_date || '')} à ${esc(m.connected_at)}`}</small></div>
        ${dev ? `<div class="member-actions"><button class="hide-btn" data-hide-member="${esc(m.nick)}">Masquer</button></div>` : ''}
      </div>`).join(''));
  }

  const membersBox = $('#online-members');
  if (membersBox) membersBox.addEventListener('click', e => {
    const b = e.target.closest('[data-hide-member]');
    if (!b) return;
    const key = 'member:' + b.dataset.hideMember;
    if (state.hidden.indexOf(key) < 0) state.hidden.push(key);
    localStorage.setItem('cr_hidden', JSON.stringify(state.hidden));
    renderMembers();
    toast('Entrée masquée sur cet appareil.');
  });

  /* ---------- Administration (réservée à Youssef / aux admins) ---------- */
  function renderAdmin() {
    const panel = $('#admin-panel');
    if (!state.you || !state.you.admin) { panel.classList.add('hidden'); return; }
    showUpdatePanel();
    const rows = state.members.filter(m => !m.admin).map(m => {
      const lv = Number(m.level || 0);
      return `<div class="admin-row"><b>${esc(m.nick)} <span class="pill">${rankLabel(lv)}</span></b><span class="spacer"></span>
        <button class="btn tiny" data-a="mute" data-n="${esc(m.nick)}">Mute 1h</button>
        <button class="btn tiny" data-a="unmute" data-n="${esc(m.nick)}">Unmute</button>
        <button class="btn tiny danger" data-a="ban" data-n="${esc(m.nick)}">Ban</button>
        <button class="btn tiny" data-a="approve" data-n="${esc(m.nick)}">✅ Accepter</button>
        <button class="btn tiny outline" data-a="kick" data-n="${esc(m.nick)}">🚪 Faire sortir</button>
        <button class="btn tiny danger" data-a="delete-member" data-n="${esc(m.nick)}">🗑 Supprimer membre</button>
        ${lv < 4 ? `<button class="btn tiny" data-a="promote" data-n="${esc(m.nick)}">→ ${rankLabel(lv + 1)}</button>` : ''}
        ${lv > 0 ? `<button class="btn tiny outline" data-a="demote" data-n="${esc(m.nick)}">−1 grade</button>` : ''}
      </div>`;
    }).join('');
    setHTML($('#admin-actions'), `<div class="section-title">GÉRER LES MEMBRES</div>` +
      (rows || '<div class="empty">Aucun membre à gérer.</div>'));
  }
  async function adminAction(action, target) {
    try {
      if (action === 'approve') {
        const r = await api('/api/member/approve', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, nick: target })
        });
        toast(r.error || ('Membre accepté : ' + target));
      } else if (action === 'kick') {
        const r = await api('/api/member/kick', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, nick: target })
        });
        toast(r.error || ('Membre fait sortir : ' + target));
      } else if (action === 'delete-member') {
        if (!window.confirm('Supprimer définitivement le membre ' + target + ' et ses messages ?')) return;
        const r = await api('/api/member/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, nick: target, confirm: true })
        });
        toast(r.error || ('Membre supprimé : ' + target + ' (' + r.messages + ' message(s))'));
      } else {
        const r = await api('/api/online/admin/' + action, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, target, minutes: 60 })
        });
        toast(r.error || `${action} : ${target}`);
      }
      poll();
    } catch (e) { toast(e.message); }
  }
  $('#admin-actions').addEventListener('click', e => {
    const b = e.target.closest('button[data-a]');
    if (b) adminAction(b.dataset.a, b.dataset.n);
  });
  function renderChat() {
    const el = $('#chat-messages');
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    const visible = state.messages.slice(-60).filter(m => state.showHidden || state.hidden.indexOf('msg:' + m.id) < 0);
    const isDev = !!(state.you && state.you.admin) || state.devRole === 'owner';
    setHTML(el, visible.map(m => {
      let body = '';
      if (m.type === 'image') body = `<img src="${serverBase()}/uploads/${m.file}" alt="image">`;
      else if (m.type === 'video') body = `<video src="${serverBase()}/uploads/${m.file}" controls></video>`;
      else if (m.type === 'voice') {
        const src = serverBase() + '/uploads/' + encodeURIComponent(m.file || '');
        body = `<div class="voice-player" data-voice="${esc(m.file || '')}">
          <button class="voice-play" type="button" aria-label="Lire la note vocale">▶</button>
          <div class="voice-track"><i></i></div>
          <span class="voice-time">0:00</span>
          <audio src="${src}" preload="metadata"></audio>
        </div>`;
      }
      else if (m.type === 'file') body = `📎 <a href="${serverBase()}/uploads/${m.file}" target="_blank">${esc(m.text || 'Fichier')}</a>`;
      else {
        body = esc(m.text || '');
        const tr = state.translations.get(m.id + '|' + state.lang);
        if (tr && tr.translated && tr.source && tr.source !== state.lang && tr.translated !== m.text) {
          body += `<div class="msg-translation" dir="auto"><span class="tr-badge">🌐 ${esc(tr.source)} → ${esc(state.lang)}</span>${esc(tr.translated)}</div>`;
        }
      }
      const mine = m.nick === state.nickname;
      const time = m.created_at ? new Date(m.created_at * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      const actions = isDev ? `<div class="msg-actions">
        <button class="msg-del" data-del-msg="${m.id}" title="Supprimer définitivement pour tous les membres et les APK">🗑 Supprimer</button>
        <button data-hide-msg="${m.id}" title="Masquer seulement sur cet appareil">Masquer</button>
      </div>` : '';
      return `<div class="msg ${mine ? 'mine' : 'theirs'} ${m.type === 'voice' ? 'voice-msg' : ''}"><span class="msg-author">${esc(m.nick)}</span>${body}${actions}<span class="msg-time">${esc(time)}</span></div>`;
    }).join('') || '<div class="empty">Aucun message. Dites bonjour !</div>');
    bindVoicePlayers(el);
    if (nearBottom) el.scrollTop = el.scrollHeight;
    const top = $('#chat-scroll-top');
    if (top) top.classList.toggle('hidden', el.scrollTop < 120);
    const badge = $('#btn-show-hidden');
    if (badge) {
      badge.classList.toggle('hidden', !isDev);
      badge.textContent = '👁 Éléments masqués (' + state.hidden.length + ')';
    }
  }
  function isGreaterVersion(a, b) {
    const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] || 0, y = pb[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  function fmtVoiceTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '0:00';
    const s = Math.floor(seconds);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function bindVoicePlayers(container) {
    if (!container) return;
    container.querySelectorAll('.voice-player').forEach(box => {
      if (box.dataset.bound === '1') return;
      box.dataset.bound = '1';
      const audio = box.querySelector('audio');
      const btn = box.querySelector('.voice-play');
      const bar = box.querySelector('.voice-track i');
      const label = box.querySelector('.voice-time');
      if (!audio || !btn || !bar || !label) return;
      audio.addEventListener('loadedmetadata', () => { label.textContent = fmtVoiceTime(audio.duration); });
      audio.addEventListener('timeupdate', () => {
        const pct = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
        bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
        label.textContent = fmtVoiceTime(audio.currentTime) + ' / ' + fmtVoiceTime(audio.duration);
      });
      audio.addEventListener('ended', () => {
        btn.textContent = '▶';
        bar.style.width = '0%';
        label.textContent = fmtVoiceTime(audio.duration);
      });
      btn.addEventListener('click', async () => {
        if (audio.paused) {
          try { await audio.play(); btn.textContent = '❚❚'; }
          catch (e) { toast('Lecture audio indisponible.'); }
        } else {
          audio.pause();
          btn.textContent = '▶';
        }
      });
    });
  }

  async function send(payload) {
    try {
      await api('/api/online/message', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({
          nick: state.nickname, channel: $('#chat-channel').value || 'général'
        }, payload))
      });
      poll();
      return true;
    } catch (e) { toast('Envoi impossible : ' + e.message); return false; }
  }
  $('#btn-send').addEventListener('click', () => {
    const text = $('#chat-input').value.trim();
    if (!text) return;
    send({ type: 'text', text });
    $('#chat-input').value = '';
  });
  $('#chat-input').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btn-send').click(); });

  const chatBox = $('#chat-messages');
  if (chatBox) chatBox.addEventListener('scroll', () => {
    const top = $('#chat-scroll-top');
    if (top) top.classList.toggle('hidden', chatBox.scrollTop < 120);
  });
  const scrollTopBtn = $('#chat-scroll-top');
  if (scrollTopBtn) scrollTopBtn.addEventListener('click', () => {
    chatBox.scrollTo({ top: 0, behavior: 'smooth' });
  });
  const showHiddenBtn = $('#btn-show-hidden');
  if (showHiddenBtn) showHiddenBtn.addEventListener('click', () => {
    state.showHidden = !state.showHidden;
    renderChat(); renderMembers();
    toast(state.showHidden ? 'Éléments masqués affichés.' : 'Éléments masqués cachés.');
  });
  if (chatBox) chatBox.addEventListener('click', async e => {
    const hide = e.target.closest('[data-hide-msg]');
    const del = e.target.closest('[data-del-msg]');
    if (hide) {
      const key = 'msg:' + hide.dataset.hideMsg;
      if (state.hidden.indexOf(key) < 0) state.hidden.push(key);
      localStorage.setItem('cr_hidden', JSON.stringify(state.hidden));
      renderChat(); toast('Message masqué sur cet appareil.');
    } else if (del) {
      if (!window.confirm('Supprimer définitivement ce message ?')) return;
      try {
        const r = await api('/api/online/admin/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: Number(del.dataset.delMsg), admin: state.nickname })
        });
        if (r.ok) {
          const id = Number(del.dataset.delMsg);
          state.messages = state.messages.filter(m => Number(m.id) !== id);
          renderChat();
          toast('Message supprimé pour tous.');
        } else {
          toast(r.error || 'Erreur');
        }
        poll();
      } catch (err) { toast(err.message); }
    }
  });

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }
  async function sendFile(file, type) {
    if (!state.nickname) return toast('Connectez-vous d’abord.');
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) return toast('Fichier trop volumineux (12 Mo max).');
    toast('Envoi en cours…');
    const data = await readAsDataURL(file);
    await send({ type, data, mime: file.type, name: file.name });
    toast('Envoyé !');
  }
  $('#btn-image').addEventListener('click', () => $('#image-input').click());
  $('#btn-video').addEventListener('click', () => $('#video-input').click());
  $('#image-input').addEventListener('change', e => sendFile(e.target.files[0], 'image'));
  $('#video-input').addEventListener('change', e => sendFile(e.target.files[0], 'video'));
  $('#btn-file').addEventListener('click', () => $('#file-input').click());
  $('#file-input').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file || !state.nickname) return;
    if (file.size > 12 * 1024 * 1024) return toast('Fichier trop volumineux (12 Mo max).');
    toast('Envoi du fichier…');
    const data = await readAsDataURL(file);
    await send({ type: 'file', data, mime: file.type, name: file.name, text: file.name });
    toast('Fichier envoyé !');
  });

  function voiceMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/3gpp', 'audio/ogg;codecs=opus', 'audio/ogg'];
    if (!window.MediaRecorder) return { mime: '', ext: '.webm' };
    if (typeof MediaRecorder.isTypeSupported === 'function') {
      for (const c of candidates) {
        if (MediaRecorder.isTypeSupported(c)) {
          const ext = c.indexOf('mp4') >= 0 ? '.mp4' : c.indexOf('3gpp') >= 0 ? '.3gp' : c.indexOf('ogg') >= 0 ? '.ogg' : '.webm';
          return { mime: c, ext: ext };
        }
      }
    }
    return { mime: '', ext: '.webm' };
  }
  function voiceErrorLabel(err) {
    const n = String((err && err.name) || '');
    if (n === 'NotAllowedError' || n === 'PermissionDeniedError') return 'Micro refusé : autorisez le micro dans les réglages Android.';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'Aucun micro détecté sur cet appareil.';
    if (n === 'NotReadableError') return 'Micro occupé par une autre application.';
    return 'Micro indisponible : ' + ((err && err.message) || 'erreur inconnue');
  }
  function voiceExtension(mime) {
    const s = String(mime || '');
    if (s.indexOf('mp4') >= 0) return '.mp4';
    if (s.indexOf('3gpp') >= 0) return '.3gp';
    if (s.indexOf('ogg') >= 0) return '.ogg';
    return '.webm';
  }
  async function toggleVoice() {
    if (state.recorder && state.recorder.state === 'recording') {
      state.recorder.stop();
      return;
    }
    const hint = $('#voice-hint');
    try {
      if (!state.memberToken) return toast('Connectez-vous avant d’envoyer une note vocale.');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('Micro indisponible sur cet appareil.');
      if (!window.MediaRecorder) return toast('Enregistrement audio non pris en charge par ce navigateur.');
      const selected = voiceMimeType();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }
      });
      state.chunks = [];
      state.recorder = selected.mime ? new MediaRecorder(stream, { mimeType: selected.mime }) : new MediaRecorder(stream);
      const finalMime = state.recorder.mimeType || selected.mime || 'audio/webm';
      const ext = voiceExtension(finalMime);
      state.recorder.ondataavailable = e => { if (e.data && e.data.size) state.chunks.push(e.data); };
      state.recorder.onerror = e => {
        toast('Erreur enregistrement : ' + ((e.error && e.error.message) || 'inconnue'));
        $('#voice-overlay').classList.add('hidden');
        if (hint) hint.classList.add('hidden');
      };
      state.recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        $('#voice-overlay').classList.add('hidden');
        if (hint) hint.classList.add('hidden');
        if (!state.chunks.length) return toast('Aucun son capturé. Réessayez.');
        try {
          const blob = new Blob(state.chunks, { type: finalMime });
          let base64 = '';
          if (typeof blob.arrayBuffer === 'function') {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let bin = '';
            for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
            base64 = btoa(bin);
          } else {
            base64 = await readAsDataURL(blob);
          }
          const ok = await send({ type: 'voice', data: base64, mime: finalMime, name: 'voice' + ext });
          if (ok) toast('Note vocale envoyée !');
        } catch (e) { toast('Envoi de la note vocale impossible : ' + e.message); }
      };
      state.recorder.start(250);
      $('#voice-overlay').classList.remove('hidden');
      if (hint) { hint.textContent = 'Enregistrement : appuyez sur Arrêter et envoyer'; hint.classList.remove('hidden'); }
    } catch (e) {
      toast(voiceErrorLabel(e));
      $('#voice-overlay').classList.add('hidden');
      if (hint) hint.classList.add('hidden');
    }
  }
  $('#btn-voice').addEventListener('click', toggleVoice);
  $('#btn-stop-voice').addEventListener('click', () => {
    if (state.recorder && state.recorder.state === 'recording') state.recorder.stop();
    else toast('Aucun enregistrement en cours.');
  });

  /* ---------- Finder mondial des tournois ---------- */
  /* ---------- Arènes : arbre 1v1 / 2v2 ---------- */
  function playApplause() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      for (let i = 0; i < 22; i++) {
        const dur = 0.05, buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
        const chan = buf.getChannelData(0);
        for (let j = 0; j < chan.length; j++) chan[j] = (Math.random() * 2 - 1) * (1 - j / chan.length);
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        src.buffer = buf; gain.gain.value = 0.16;
        src.connect(gain).connect(ctx.destination);
        src.start(ctx.currentTime + i * 0.075);
      }
    } catch (e) { /* audio non disponible */ }
  }
  async function loadArenas() {
    if ($('#arena-nick') && state.nickname) $('#arena-nick').value = state.nickname;
    try {
      const list = await api('/api/brackets');
      $('#arena-list').innerHTML = list.length ? list.map(b => {
        const bySlot = new Map((b.entries || []).map(e => [Number(e.slot), e]));
        const slots = Array.from({ length: 8 }, (_, i) => {
          const e = bySlot.get(i + 1);
          return e
            ? `<div class="arena-slot ${e.locked ? 'locked' : ''}" title="${esc(e.nick)}"><b>${esc(e.nick)}</b><small>${e.locked ? '? pr?t' : 'en attente'}</small></div>`
            : `<div class="arena-slot empty"><b>?</b><small>libre</small></div>`;
        }).join('');
        const badge = b.fighting
          ? '<span class="combat-live"><i class="combat-dot"></i> COMBAT EN DIRECT</span>' : '';
        return `<div class="tournament">
          <h3>?? ${esc(b.title)} ${badge}</h3>
          <div class="meta-line"><span class="pill green">${esc(b.mode)}</span>
            <span class="pill">${b.players}/8 inscrits</span>
            <span class="pill">${b.locked || 0} pr?t(s)</span>
            ${b.winner ? `<span class="pill gold">?? ${esc(b.winner)}</span>` : ''}</div>
          <div class="arena-slots">${slots}</div>
          <div class="tag-row"><button class="btn tiny" data-arena="${b.id}">Voir l'arbre</button>
            <button class="btn tiny primary" data-arena-join="${b.id}">Rejoindre</button>
            <button class="btn tiny" data-arena-lock="${b.id}">? Bloquer ma place</button>
            <button class="btn tiny outline" data-arena-leave="${b.id}">?? Quitter</button></div>
        </div>`;
      }).join('') : '<div class="empty">Aucune ar?ne. Cr?ez la v?tre !</div>';
      $$('#arena-list [data-arena]').forEach(b => b.addEventListener('click', () => openArena(b.dataset.arena)));
      $$('#arena-list [data-arena-join]').forEach(b => b.addEventListener('click', async () => {
        const nick = $('#arena-nick').value.trim();
        if (!nick) return toast('Entrez un pseudo avant de rejoindre.');
        try {
          const r = await api('/api/brackets/' + b.dataset.arenaJoin + '/join', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nick, partner: $('#arena-partner').value.trim(), slot: $('#arena-slot').value })
          });
          toast('Inscrit en case ' + r.slot); loadArenas();
        } catch (e) { toast(e.message); }
      }));
      const arenaAction = (selector, path, label) => {
        $$('#arena-list [' + selector + ']').forEach(b => b.addEventListener('click', async () => {
          const nick = $('#arena-nick').value.trim();
          if (!nick) return toast('Entrez votre pseudo.');
          try {
            const r = await api('/api/brackets/' + b.getAttribute(selector) + '/' + path, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nick })
            });
            toast(label + (r.fighting ? ' — combat en direct !' : ''));
            loadArenas();
          } catch (e) { toast(e.message); }
        }));
      };
      arenaAction('data-arena-lock', 'lock', 'Place bloqu?e');
      arenaAction('data-arena-leave', 'leave', 'Place lib?r?e');
    } catch (e) { $('#arena-list').textContent = e.message; }
  }
  $('#btn-arena-join').addEventListener('click', () => {
    const first = document.querySelector('#arena-list [data-arena-join]');
    if (first) first.click(); else toast('Cr?ez d?abord une ar?ne.');
  });
  $('#btn-arena-lock').addEventListener('click', () => {
    const b = document.querySelector('#arena-list [data-arena-lock]');
    if (b) b.click(); else toast('Rejoignez d?abord une ar?ne.');
  });
  $('#btn-arena-quit').addEventListener('click', () => {
    const b = document.querySelector('#arena-list [data-arena-leave]');
    if (b) b.click(); else toast('Aucune ar?ne ? quitter.');
  });
  setInterval(() => { if (document.querySelector('.screen.active[data-screen="arena"]')) loadArenas(); }, 2500);

  /* AMR League Royal — state serveur, résultats en direct et liaisons visuelles. */
  async function renderAmrLeague() {
    const bracket = $('#amr-bracket'), standings = $('#amr-standings');
    if (!bracket || !standings) return;
    let state;
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/amr/state', { cache: 'no-store' });
      if (!res.ok) return;
      state = await res.json();
    } catch (e) { return; }
    const players = state.players || [];
    const matches = (state.matches && state.matches.length) ? state.matches : [
      { id: 'b1', round: 'Barrages', a: '', b: '', winner: '', score: '' },
      { id: 'q1', round: 'Quarts', a: '', b: '', winner: '', score: '' },
      { id: 'q2', round: 'Quarts', a: '', b: '', winner: '', score: '' },
      { id: 'q3', round: 'Quarts', a: '', b: '', winner: '', score: '' },
      { id: 'q4', round: 'Quarts', a: '', b: '', winner: '', score: '' },
      { id: 's1', round: 'Demi-finales', a: '', b: '', winner: '', score: '' },
      { id: 's2', round: 'Demi-finales', a: '', b: '', winner: '', score: '' },
      { id: 'f1', round: 'Finale 👑', a: '', b: '', winner: '', score: '' }
    ];
    standings.innerHTML = players.length
      ? players.map((p, i) => `<span class="amr-chip">${i + 1}. ${esc(p.nick)} · ${p.points || 0} pts${p.tag ? ' · ' + esc(p.tag) : ''}</span>`).join('')
      : '<small>Aucun joueur inscrit pour le moment.</small>';
    const rounds = {};
    matches.forEach(m => { (rounds[m.round] = rounds[m.round] || []).push(m); });
    const isDev = !!(state.devRole === 'owner' || (state.you && state.you.admin));
    bracket.innerHTML = Object.entries(rounds).map(([label, list]) => `
      <div class="amr-round"><b>${esc(label)}</b>
        ${list.map(m => `
          <div class="amr-match ${m.winner ? 'done' : ''}">
            <span class="${m.winner === m.a ? 'winner' : ''}">${esc(m.a || 'À déterminer')}</span>
            <i>${m.score ? esc(m.score) : 'vs'}</i>
            <span class="${m.winner === m.b ? 'winner' : ''}">${esc(m.b || 'À déterminer')}</span>
            ${isDev ? `<div class="amr-actions"><button data-amr-win="${esc(m.id)}" data-n="${esc(m.a)}">A gagne</button><button data-amr-win="${esc(m.id)}" data-n="${esc(m.b)}">B gagne</button></div>` : ''}
          </div>`).join('')}
      </div>`).join('');
    bracket.querySelectorAll('[data-amr-win]').forEach(b => b.addEventListener('click', async () => {
      const score = window.prompt('Score du combat (ex. 3-0, 3-2, 2-3) :', '3-2');
      if (!score) return;
      try {
        await fetch(serverBase().replace(/\/$/, '') + '/api/amr/result', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': localStorage.getItem('cr_dev_token') || '' },
          body: JSON.stringify({ matchId: b.dataset.amrWin, winner: b.dataset.n, score, admin: state.nickname || 'Youssef' })
        });
        toast('Résultat enregistré.'); renderAmrLeague();
      } catch (e) { toast(e.message); }
    }));
  }
  const amrJoin = $('#amr-join');
  if (amrJoin) amrJoin.addEventListener('click', async () => {
    const nick = $('#amr-nick').value.trim();
    if (!nick) return toast('Entrez votre pseudo.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/amr/join', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick })
      });
      const d = await res.json();
      if (!res.ok) return toast(d.error || 'Inscription impossible');
      $('#amr-nick').value = '';
      toast('Inscription enregistrée : ' + nick);
      renderAmrLeague();
    } catch (e) { toast(e.message); }
  });
  renderAmrLeague();

  /* Avis simple sur l'application (règle 68). */
  async function loadRatings() {
    try {
      const r = await fetch(serverBase().replace(/\/$/, '') + '/api/ratings', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      const l = $('#rate-likes'), x = $('#rate-dislikes');
      if (l) l.textContent = d.likes;
      if (x) x.textContent = d.dislikes;
    } catch (e) {}
  }
  async function sendRating(kind) {
    try {
      const r = await fetch(serverBase().replace(/\/$/, '') + '/api/ratings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind })
      });
      if (!r.ok) return;
      const d = await r.json();
      if ($('#rate-likes')) $('#rate-likes').textContent = d.likes;
      if ($('#rate-dislikes')) $('#rate-dislikes').textContent = d.dislikes;
      toast('Merci pour votre avis !');
    } catch (e) { toast(e.message); }
  }
  const rateLike = $('#rate-like'), rateDislike = $('#rate-dislike');
  if (rateLike) rateLike.addEventListener('click', () => sendRating('like'));
  if (rateDislike) rateDislike.addEventListener('click', () => sendRating('dislike'));
  const doShare = async () => {
    const url = 'https://github.com/yousseftuto14/the-black-beast/releases/latest';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'The Golden Beast', text: 'The Golden Beast — Clash Royale API', url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        toast('Lien copié — partagez-le !');
      } else {
        window.prompt('Copiez ce lien :', url);
      }
    } catch (e) { if (e.name !== 'AbortError') toast('Partage indisponible'); }
  };
  const shareBtn = $('#rate-share');
  if (shareBtn) shareBtn.addEventListener('click', async () => {
    if (!state.memberToken) return toast('Connectez-vous pour demander le partage.');
    try {
      const res = await fetch(serverBase().replace(/\/$/, '') + '/api/share/request', {
        method: 'POST', headers: { 'X-Member-Token': state.memberToken }
      });
      const d = await res.json().catch(() => ({}));
      if (d.status === 'approved') return doShare();
      if (d.status === 'denied') return toast('Autorisation de partage refusée.');
      toast('Demande envoyée au développeur.');
    } catch (e) { toast(e.message); }
  });
  loadRatings();

  async function openArena(id) {
    try {
      const b = await api('/api/brackets/' + id);
      const rounds = [['qualifications', 'Qualifications'], ['quart', 'Quarts de finale'],
                      ['demi', 'Demi-finales'], ['finale', 'Finale 👑']];
      const entries = b.entries || [];
      const results = b.results || [];
      $('#arena-detail').innerHTML = `<div class="card"><h3>${esc(b.title)} — ${esc(b.mode)}</h3>
        <div class="arena-tree">` + rounds.map(([key, label]) => `
          <div class="arena-round"><h4>${label}</h4>` +
            (key === 'qualifications'
              ? entries.map(e => `<div class="arena-slot">${esc(e.nick)}${e.partner ? ' + ' + esc(e.partner) : ''}</div>`).join('')
              : [1, 2, 4, 8][rounds.findIndex(r => r[0] === key)].toString().split('').map(() => '').map((_, i) => {
                  const res = results.find(r => r.round === key && r.match_index === i);
                  return `<div class="arena-slot ${res ? 'winner' : ''}">${res ? '👑 ' + esc(res.winner) : '— vs —'}</div>`;
                }).join('')) +
          `</div>`).join('') +
        `</div>
        <div class="input-row"><input id="arena-round" placeholder="round (quart/demi/finale)">
          <input id="arena-winner" placeholder="Gagnant">
          <button class="btn primary" id="btn-arena-result">Valider</button></div>
        ${b.winner ? `<div class="arena-crown">👑 ${esc(b.winner)}</div>` : ''}
      </div>`;
      $('#btn-arena-result').addEventListener('click', async () => {
        try {
          const r = await api('/api/brackets/' + id + '/result', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              nick: $('#arena-nick').value.trim(),
              round: $('#arena-round').value.trim(),
              match_index: 0, winner: $('#arena-winner').value.trim()
            })
          });
          if (r.applause) { playApplause(); toast('👑 Couronne décernée à ' + r.winner + ' !'); }
          openArena(id);
        } catch (e) { toast(e.message); }
      });
    } catch (e) { $('#arena-detail').textContent = e.message; }
  }
  $('#btn-arena-create').addEventListener('click', async () => {
    try {
      await api('/api/brackets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: $('#arena-title').value.trim(), mode: $('#arena-mode').value, nick: $('#arena-nick').value.trim() })
      });
      $('#arena-title').value = ''; toast('Arène créée !'); loadArenas();
    } catch (e) { toast(e.message); }
  });

  async function loadFinder() {
    const el = $('#finder-list');
    el.innerHTML = '<div class="card"><span class="spinner"></span> Recherche du tournoi spécial Blackbeast…</div>';
    try {
      const r = await api('/api/tournaments/finder?admin=' + encodeURIComponent(state.nickname || ''));
      const regionOf = name => {
        const n = String(name || '').toLowerCase();
        if (/france|franç|tournoi|belgique|suisse|québec|paris|lyon/.test(n)) return '🇫🇷 France / francophone';
        if (/españa|espana|torneo|mexico|méxico|argentina|colombia|peru/.test(n)) return '🇪🇸 Espagnol';
        if (/brasil|brasil|portugal|torneio|são paulo/.test(n)) return '🇧🇷 Portugais';
        if (/italia|italie|torneo/.test(n)) return '🇮🇹 Italien';
        if (/deutsch|germany|turnier|österreich/.test(n)) return '🇩🇪 Allemand';
        if (/بطولة|العربية|مصر|saudi|maroc/.test(n)) return '🌙 Arabe';
        if (/russia|россия|турнир/.test(n)) return '🇷🇺 Russe';
        if (/turkey|türkiye|turnuva/.test(n)) return '🇹🇷 Turc';
        return '🌍 International';
      };
      const groups = {};
      r.items.forEach(t => { const reg = regionOf(t.name); (groups[reg] = groups[reg] || []).push(t); });
      el.innerHTML = `<div class="card"><b>${r.count} tournoi(s) ouvert(s)</b> · détectés ${r.cached ? '(cache 2 min)' : 'à l’instant'} · classés par pays/langue (indicatif)</div>` +
        (r.count ? Object.entries(groups).map(([region, list]) => `
          <div class="section-title">${region} · ${list.length} tournoi(s)</div>
          ` + list.map(t => `
          <div class="tournament">
            <h3>${esc(t.name)}</h3>
            <div class="meta-line">
              <span class="pill green">${t.status === 'inProgress' ? 'En cours' : 'En préparation'}</span>
              <span class="pill green">Gratuit · 0 gemme</span>
              <span class="pill">Niveau max ${t.levelCap || '—'}</span>
            </div>
            <div class="meta-line">${t.capacity} / ${t.maxCapacity} joueurs · ${esc(t.tag)}</div>
            <div class="meta-bar"><span style="width:${Math.round(100 * t.capacity / (t.maxCapacity || 1))}%"></span></div>
            <div class="tag-row"><code class="tournament-tag">${esc(t.tag)}</code>
              <button class="btn tiny" data-ftag="${esc(t.tag)}">Copier le tag</button>
              <button class="btn tiny outline" data-fwa="${esc(t.tag)}">WhatsApp</button>
            </div>
          </div>`).join('')).join('') : '<div class="empty">Aucun tournoi ouvert détecté.</div>');
      el.querySelectorAll('[data-ftag]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.ftag)));
      el.querySelectorAll('[data-fwa]').forEach(b => b.addEventListener('click', () => {
        window.open('https://wa.me/?text=' + encodeURIComponent(
          `Tournoi Clash Royale gratuit : ${b.dataset.fwa} — colle ce tag dans Clash Royale > Tournois > Rejoindre.`), '_blank');
      }));
    } catch (e) {
      el.innerHTML = `<div class="card">${esc(e.message)}</div>`;
    }
  }
  $$('#finder-tabs .seg-btn').forEach(b => b.addEventListener('click', () => {
    state.tournamentView = b.dataset.view;
    $$('#finder-tabs .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    $('#finder-panel').classList.toggle('hidden', state.tournamentView !== 'finder');
    $('#community-panel').classList.toggle('hidden', state.tournamentView !== 'community');
    if (state.tournamentView === 'finder') loadFinder(); else loadTournaments();
  }));
  $('#btn-finder-refresh').addEventListener('click', loadFinder);

  async function loadDual() {
    const box = $('#dual-results');
    box.innerHTML = '<div class="card"><span class="spinner"></span> Comparaison…</div>';
    const tags = [$('#dual-a').value.trim(), $('#dual-b').value.trim()].filter(Boolean);
    if (tags.length < 2) { box.innerHTML = '<div class="empty">Saisissez les deux tags.</div>'; return; }
    try {
      const players = await Promise.all(tags.map(async tag => {
        const t = tag.startsWith('#') ? tag : '#' + tag;
        return api('/api/cr/players/' + encodeURIComponent(t));
      }));
      box.innerHTML = players.map(p => `
        <div class="dual-card">
          <h4>${esc(p.name || '—')}</h4>
          <div class="metric"><span>Tag</span><b>${esc(p.tag || '')}</b></div>
          <div class="metric"><span>Trophées</span><b>${p.trophies || 0}</b></div>
          <div class="metric"><span>Niveau roi</span><b>${p.kingTowerLevel || 0}</b></div>
          <div class="metric"><span>Arène</span><b>${esc((p.arena || {}).name || '—')}</b></div>
          <div class="metric"><span>Cartes</span><b>${(p.cards || []).length}</b></div>
          <div class="dual-icons">${(p.currentDeck || []).slice(0, 8).map(c => {
            const k = E.key(c.name);
            return `<div class="compare-card"><img src="assets/cards/${k}.png" alt="${esc(frName(k))}"><span>${esc(frName(k))}</span></div>`;
          }).join('')}</div>
        </div>`).join('');
    } catch (e) { box.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
  }
  $('#btn-dual').addEventListener('click', loadDual);

  $('#btn-meta-info').addEventListener('click', () => {
    $('#meta-explain').classList.toggle('hidden');
  });

  /* ---------- Champ token verrouillé + menu admin du chat ---------- */
  function showTokenNotice() {
    const notice = $('#token-notice');
    if (!notice) return;
    notice.classList.remove('hidden');
    toast('The Golden Beast');
    clearTimeout(showTokenNotice._t);
    showTokenNotice._t = setTimeout(() => notice.classList.add('hidden'), 2200);
  }
  const tokenField = $('#token-input');
  if (tokenField) {
    tokenField.addEventListener('click', showTokenNotice);
    tokenField.addEventListener('focus', showTokenNotice);
  }
  $('#btn-dev-request').addEventListener('click', async () => {
    const reason = window.prompt('Pourquoi demandez-vous un accès développeur ?');
    if (reason === null) return;
    try {
      await api('/api/dev/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick: state.nickname || '', reason: reason.trim() })
      });
      toast('Demande envoyée au développeur.');
    } catch (e) { toast(e.message); }
  });
  $('#dev-clan-send').addEventListener('click', async () => {
    try {
      await api('/api/dev/clan-message', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick: state.nickname || '', text: $('#dev-clan-text').value.trim() })
      });
      toast('Message publié pour la communauté.'); $('#dev-clan-text').value = ''; poll();
    } catch (e) { toast(e.message); }
  });
  var __bell = $('#btn-updates'); if (__bell) __bell.addEventListener('click', () => {
    var __un = $('#update-notice'); if (__un) __un.classList.toggle('hidden');
    const badge = $('#update-count');
    if (badge) badge.classList.add('hidden');
  });
  const updateOverlay = $('#update-overlay');
  if (updateOverlay) updateOverlay.addEventListener('click', () => updateOverlay.classList.add('hidden'));
    const updateClose = $('#update-close');
  if (updateClose) updateClose.addEventListener('click', () => {
    const notice = $('#update-notice');
    if (notice) notice.classList.add('hidden');
  });

  /* Sons : clic doux à la navigation, musique calme activable (règle 55). */
  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('button, a, .quick-card, .nav-item') : null;
    if (el && window.CRSound) CRSound.uiClick(el);
  });
  const soundBtn = $('#btn-sound');
  const soundPanel = $('#sound-panel');
  if (soundBtn && window.CRSound) {
    const paint = () => {
      const on = CRSound.isMusicOn();
      soundBtn.textContent = on ? '🎶' : '🎵';
      soundBtn.classList.toggle('off', !on);
    };
    const fill = () => {
      const v = Math.round(CRSound.getVolume() * 100);
      const music = $('#sp-music'), clicks = $('#sp-clicks'), vol = $('#sp-volume');
      if (music) music.checked = CRSound.isMusicOn();
      if (clicks) clicks.checked = CRSound.isSfxOn();
      if (vol) { vol.value = v; vol.style.setProperty('--vol', v + '%'); }
      const label = $('#sp-vol-val');
      if (label) label.textContent = v + ' %';
    };
    paint();
    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (soundPanel) { soundPanel.classList.toggle('hidden'); fill(); }
    });
    const close = $('#sp-close');
    if (close) close.addEventListener('click', () => soundPanel.classList.add('hidden'));
    const music = $('#sp-music');
    if (music) music.addEventListener('change', () => { CRSound.setMusic(music.checked); paint(); });
    const clicks = $('#sp-clicks');
    if (clicks) clicks.addEventListener('change', () => CRSound.setSfx(clicks.checked));
    const vol = $('#sp-volume');
    if (vol) vol.addEventListener('input', () => {
      CRSound.setVolume(vol.value / 100);
      vol.style.setProperty('--vol', vol.value + '%');
      const label = $('#sp-vol-val');
      if (label) label.textContent = vol.value + ' %';
    });
    const langSel = $('#sp-language');
    if (langSel) {
      langSel.value = state.lang;
      langSel.addEventListener('change', () => {
        state.lang = langSel.value;
        localStorage.setItem('cr_lang', state.lang);
        applyUiLanguage();
        renderChat();
        toast('Langue : ' + langSel.options[langSel.selectedIndex].textContent);
      });
    }
    applyUiLanguage();
    CRSound.startMusicIfWanted();
  }
  function renderChefPermissions() {
    const box = $('#dev-permissions');
    if (!box) return;
    const chefs = (state.members || []).filter(m => !m.admin && Number(m.level || 0) >= 1 && Number(m.level || 0) <= 4);
    if (!chefs.length) {
      setHTML(box, '<small>Aucun chef pour le moment. Promouvez un membre au grade Chef I à IV.</small>');
      return;
    }
    setHTML(box, chefs.map(m => {
      const p = m.chefPerms || {};
      const nick = esc(m.nick);
      return `<div class="perm-row"><b>${nick}</b> <small>${rankLabel(m.level)}</small>` +
        `<label class="dev-check"><input type="checkbox" data-perm="file" data-nick="${nick}" ${p.file ? 'checked' : ''}> Envoyer un fichier</label>` +
        `<label class="dev-check"><input type="checkbox" data-perm="voice" data-nick="${nick}" ${p.voice ? 'checked' : ''}> Note vocale</label></div>`;
    }).join(''));
  }

  function isDevSurface() {
    return !!(localStorage.getItem('cr_dev_token') || isOwner());
  }
  function syncFeedToggle() {
    const btn = $('#btn-dev-feed-toggle');
    if (btn) btn.setAttribute('aria-expanded', String(state.devFeedOpen));
  }
  function openDevFeed() {
    if (!isDevSurface()) return;
    state.devFeedOpen = true;
    const feed = $('#dev-feed'), back = $('#dev-feed-backdrop');
    if (feed) feed.classList.remove('hidden');
    if (back) back.classList.remove('hidden');
    syncFeedToggle();
  }
  let devFeedLatestData = null, devFeedPolling = false, devFeedLastOk = 0, devFeedWatchdog = null;
  const FEED_DELETED_KEY = 'cr_feed_deleted';
  const FEED_ARCHIVE_KEY = 'cr_feed_archive';
  function feedList(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function feedSave(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(-100))); } catch (e) {}
  }
  function feedId(data, text, index) {
    const raw = String(data.tache || data.titre || '') + '#' + String(text) + '#' + index;
    let h = 5381;
    for (let i = 0; i < raw.length; i++) h = ((h << 5) + h + raw.charCodeAt(i)) | 0;
    return 'df' + (h >>> 0).toString(36);
  }
  function feedVisibleSteps(data) {
    const deleted = new Set(feedList(FEED_DELETED_KEY));
    return (Array.isArray(data.steps) ? data.steps : [])
      .map((text, i) => ({ id: feedId(data, text, i), text: String(text) }))
      .filter(x => !deleted.has(x.id));
  }
  function feedPercent(text, running) {
    const s = String(text);
    const explicit = s.match(/(\d{1,3})\s*%/);
    if (explicit) return Math.max(0, Math.min(100, Number(explicit[1])));
    if (/termin[eé]|done|✓/i.test(s)) return 100;
    if (/en cours|running|active/i.test(s)) return 50;
    if (/en attente|pending|à faire/i.test(s)) return 0;
    return running ? 50 : 100;
  }
  function feedArchiveItem(entry, task) {
    const archived = feedList(FEED_ARCHIVE_KEY);
    if (!archived.some(x => x.id === entry.id)) {
      archived.push({ id: entry.id, task: String(task || ''), text: entry.text, at: new Date().toLocaleTimeString('fr-FR', { hour12: false }) });
      feedSave(FEED_ARCHIVE_KEY, archived);
    }
    const deleted = feedList(FEED_DELETED_KEY);
    if (!deleted.includes(entry.id)) { deleted.push(entry.id); feedSave(FEED_DELETED_KEY, deleted); }
  }
  function feedArchiveAll() {
    if (!devFeedLatestData) return;
    const items = feedVisibleSteps(devFeedLatestData);
    const task = devFeedLatestData.tache || devFeedLatestData.titre || '';
    items.forEach(x => feedArchiveItem(x, task));
    renderDevFeed(devFeedLatestData);
    toast(items.length ? `${items.length} entrée(s) archivée(s), aucune restée active.` : 'Aucune entrée active à archiver.');
  }
  function renderFeedArchive() {
    const list = $('#dev-feed-archive-list'), empty = $('.df-archive-empty');
    const items = feedList(FEED_ARCHIVE_KEY);
    if (list) list.innerHTML = items.slice().reverse().map(x =>
      `<li data-archive-id="${esc(x.id)}"><b>${esc(x.task || '')} · ${esc(x.at || '')}</b>${esc(x.text || '')}` +
      `<span class="df-archive-actions"><button type="button" class="df-action" data-archive-action="keep" aria-label="Garder et remettre dans le flux">Garder</button>` +
      `<button type="button" class="df-action" data-archive-action="delete" aria-label="Supprimer définitivement de l'archive">Supprimer</button></span></li>`).join('');
    if (empty) empty.classList.toggle('hidden', items.length > 0);
  }
  function openFeedArchive() {
    const box = $('#dev-feed-archive');
    if (!box) return;
    box.classList.remove('hidden');
    const steps = $('#dev-feed-steps');
    if (steps) steps.classList.add('hidden');
    renderFeedArchive();
  }
  function closeFeedArchive() {
    const box = $('#dev-feed-archive');
    if (!box) return;
    box.classList.add('hidden');
    const steps = $('#dev-feed-steps');
    if (steps) steps.classList.remove('hidden');
  }
  function closeDevFeed() {
    state.devFeedOpen = false;
    state.devFeedDismissed = true;
    closeFeedArchive();
    const feed = $('#dev-feed'), back = $('#dev-feed-backdrop');
    if (feed) feed.classList.add('hidden');
    if (back) back.classList.add('hidden');
    syncFeedToggle();
  }
  function toggleDevFeed() {
    if (!isDevSurface()) return;
    if (state.devFeedOpen) closeDevFeed();
    else { state.devFeedDismissed = false; openDevFeed(); pollDevFeed(); }
  }
  function renderDevFeed(data) {
    if (!data) return;
    devFeedLatestData = data;
    const feed = $('#dev-feed');
    const task = $('#dev-feed-task'), detail = $('#dev-feed-detail'), steps = $('#dev-feed-steps');
    const status = $('#dev-feed-status'), time = $('#dev-feed-time'), bar = $('#dev-feed-bar');
    const running = /en_cours|en cours/i.test(String(data.statut || ''));
    if (feed) feed.classList.toggle('idle', !running);
    if (status) {
      status.textContent = running ? '● EN COURS' : '';
      status.classList.toggle('done', !running);
    }
    if (time) time.textContent = running ? 'MAJ ' + new Date().toLocaleTimeString('fr-FR', { hour12: false }) : '';
    if (task) task.textContent = running ? (data.tache || data.titre || '') : '';
    if (detail) detail.textContent = running ? (data.detail || (Array.isArray(data.details) ? data.details[0] : '') || '') : '';
    if (steps) {
      const items = running ? feedVisibleSteps(data) : [];
      const isDone = s => /termin[eé]|done|✓/i.test(String(s));
      const doneCount = items.filter(x => isDone(x.text)).length;
      let activePlaced = false;
      setHTML(steps, running ? (items.map(x => {
        const done = isDone(x.text);
        const active = !done && !activePlaced && (running || doneCount === items.length - 1);
        if (active) activePlaced = true;
        const pct = feedPercent(x.text, running);
        return `<li class="${done ? 'done' : active ? 'active' : ''}" data-feed-id="${x.id}">` +
          `<span class="df-step-text">${esc(x.text)}</span>` +
          `<span class="df-actions"><button type="button" class="df-action" data-feed-action="archive" aria-label="Archiver cette entrée">Archiver</button>` +
          `<button type="button" class="df-action" data-feed-action="delete" aria-label="Supprimer cette entrée">Supprimer</button></span>` +
          `<span class="df-step-bar"><span class="track"><i style="width:${pct}%"></i></span><b>${pct}%</b></span></li>`;
      }).join('') || '<li class="df-empty">Aucune étape active dans le flux.</li>') : '<li class="df-empty">Aucune tâche en cours.</li>');
      if (bar) bar.style.width = (running && items.length ? Math.round(doneCount / items.length * 100) : 0) + '%';
    }
    renderFeedArchive();
    const key = String(data.tache || data.titre || '') + '|' + String(data.detail || '') + '|' + String(data.statut || '');
    if (key !== state.devFeedSeenTask) {
      state.devFeedSeenTask = key;
      state.devFeedDismissed = false;
    }
    if (running && isDevSurface() && !state.devFeedDismissed) openDevFeed();
  }
  async function pollDevFeed() {
    if (!isDevSurface()) { closeDevFeed(); return; }
    if (devFeedPolling) return;
    devFeedPolling = true;
    try {
      const res = await fetch('travail_live.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      devFeedLastOk = Date.now();
      renderDevFeed(data);
    } catch (e) { /* le watchdog et le prochain cycle réessaient */ }
    finally { devFeedPolling = false; }
  }
  function startDevFeed() {
    if (state.devFeedPoll) return;
    pollDevFeed();
    state.devFeedPoll = setInterval(pollDevFeed, 1500);
    if (!devFeedWatchdog) devFeedWatchdog = setInterval(() => {
      if (!isDevSurface() || devFeedPolling) return;
      const running = /en_cours|en cours/i.test(String((devFeedLatestData && devFeedLatestData.statut) || ''));
      if (Date.now() - devFeedLastOk > (running ? 4000 : 8000)) pollDevFeed();
    }, 2000);
    window.addEventListener('cr-feed-update', () => pollDevFeed());
    window.addEventListener('focus', () => pollDevFeed());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pollDevFeed(); });
  }
  function updateDevButton() {
    const btn = $('#btn-dev');
    if (!btn) return;
    const on = !!localStorage.getItem('cr_dev_token');
    btn.classList.toggle('hidden', !on);
    btn.textContent = on ? '🛠️ Mode développeur' : '🔒 Mode développeur';
    const feedToggle = $('#btn-dev-feed-toggle');
    if (feedToggle) feedToggle.classList.toggle('hidden', !on);
    document.body.classList.toggle('dev-visible', on);
    if (!on) {
      closeDevFeed();
      const rectPanel = $('#rect-panel');
      if (rectPanel) rectPanel.classList.add('hidden');
      if (rectMode) cancelRectSelect();
    }
  }

  // Outil développeur : tracé à la souris style Windows + coordonnées exactes.
  function rectSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    let s = String(el.tagName || '').toLowerCase();
    if (!s) return '';
    if (el.id) s += '#' + el.id;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) s += '.' + cls.join('.');
    return s;
  }
  function rectElementsIn(x1, y1, x2, y2) {
    const left = Math.min(x1, x2), top = Math.min(y1, y2);
    const right = Math.max(x1, x2), bottom = Math.max(y1, y2);
    const xs = [left + 1, (left + right) / 2, right - 1];
    const ys = [top + 1, (top + bottom) / 2, bottom - 1];
    const found = [], seen = new Set();
    for (const px of xs) {
      for (const py of ys) {
        const stack = document.elementsFromPoint(px, py) || [];
        for (const el of stack) {
          if (!el || el === rectOverlay || el === rectBox) continue;
          if (el.closest && (el.closest('#rect-panel') || el.closest('#dev-feed') || el.closest('#dev-panel') || el.closest('#update-panel'))) continue;
          const sel = rectSelector(el);
          if (sel && !seen.has(sel)) { seen.add(sel); found.push(sel); }
          if (found.length >= 12) break;
        }
        if (found.length >= 12) break;
      }
      if (found.length >= 12) break;
    }
    return found;
  }
  function ensureRectOverlay() {
    if (rectOverlay) return rectOverlay;
    rectOverlay = document.createElement('div');
    rectOverlay.id = 'rect-overlay';
    rectOverlay.className = 'rect-overlay hidden';
    rectOverlay.innerHTML = '<div id="rect-box" class="rect-box"></div>';
    document.body.appendChild(rectOverlay);
    rectBox = rectOverlay.querySelector('#rect-box');
    rectOverlay.addEventListener('pointerdown', onRectDown);
    rectOverlay.addEventListener('pointermove', onRectMove);
    rectOverlay.addEventListener('pointerup', onRectUp);
    rectOverlay.addEventListener('pointercancel', cancelRectSelect);
    rectOverlay.addEventListener('wheel', e => { if (rectMode) e.preventDefault(); }, { passive: false });
    return rectOverlay;
  }
  function paintRect(e) {
    if (!rectStart || !rectBox) return;
    const clientLeft = Math.min(rectStart.clientX, e.clientX);
    const clientTop = Math.min(rectStart.clientY, e.clientY);
    const w = Math.abs(e.clientX - rectStart.clientX);
    const h = Math.abs(e.clientY - rectStart.clientY);
    const pageX = e.clientX + window.scrollX;
    const pageY = e.clientY + window.scrollY;
    rectBox.style.left = clientLeft + 'px';
    rectBox.style.top = clientTop + 'px';
    rectBox.style.width = w + 'px';
    rectBox.style.height = h + 'px';
    rectCurrent = {
      client: { x: clientLeft, y: clientTop, width: w, height: h },
      page: {
        x: Math.min(rectStart.pageX, pageX),
        y: Math.min(rectStart.pageY, pageY),
        width: Math.abs(pageX - rectStart.pageX),
        height: Math.abs(pageY - rectStart.pageY)
      }
    };
  }
  function startRectSelect() {
    if (!isDevSurface()) { toast('Sélection réservée au développeur.'); return; }
    if (rectMode) { cancelRectSelect(); return; }
    rectMode = true;
    rectStart = null;
    rectCurrent = null;
    const ov = ensureRectOverlay();
    ov.classList.remove('hidden');
    if (rectBox) rectBox.style.cssText = '';
    document.body.classList.add('rect-selecting');
    const btn = $('#dev-select-rect');
    if (btn) btn.setAttribute('aria-pressed', 'true');
    toast('Sélection active : tracez un rectangle. Échap pour annuler.');
  }
  function cancelRectSelect() {
    rectMode = false;
    rectStart = null;
    rectCurrent = null;
    if (rectOverlay) rectOverlay.classList.add('hidden');
    if (rectBox) rectBox.style.cssText = '';
    document.body.classList.remove('rect-selecting');
    const btn = $('#dev-select-rect');
    if (btn) btn.setAttribute('aria-pressed', 'false');
  }
  function onRectDown(e) {
    if (!rectMode || e.button !== 0) return;
    e.preventDefault();
    rectStart = { clientX: e.clientX, clientY: e.clientY, pageX: e.clientX + window.scrollX, pageY: e.clientY + window.scrollY };
    try { rectOverlay.setPointerCapture(e.pointerId); } catch (err) {}
    paintRect(e);
  }
  function onRectMove(e) {
    if (!rectMode || !rectStart) return;
    e.preventDefault();
    paintRect(e);
  }
  function onRectUp(e) {
    if (!rectMode || !rectStart) return;
    e.preventDefault();
    paintRect(e);
    try { rectOverlay.releasePointerCapture(e.pointerId); } catch (err) {}
    const r = rectCurrent;
    if (!r || r.client.width < 3 || r.client.height < 3) { cancelRectSelect(); return; }
    const c = r.client, p = r.page;
    const payload = {
      at: new Date().toISOString(),
      page: { x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height), right: Math.round(p.x + p.width), bottom: Math.round(p.y + p.height) },
      client: { x: Math.round(c.x), y: Math.round(c.y), width: Math.round(c.width), height: Math.round(c.height) },
      scroll: { x: Math.round(window.scrollX), y: Math.round(window.scrollY) },
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      elements: rectElementsIn(c.x, c.y, c.x + c.width, c.y + c.height)
    };
    const text = JSON.stringify(payload, null, 2);
    try { localStorage.setItem(RECT_STORAGE_KEY, text); } catch (err) {}
    const pre = $('#rect-coords');
    if (pre) pre.textContent = text;
    const panel = $('#rect-panel');
    if (panel) showUpdatePanel();
    cancelRectSelect();
    toast(`Zone capturée : ${payload.page.width}×${payload.page.height} px à x=${payload.page.x}, y=${payload.page.y}.`);
  }
  function setDevSession(res) {
    localStorage.setItem('cr_dev_token', res.token);
    localStorage.setItem('cr_dev_expiry', String(Date.now() + Number(res.expiresIn || 86400) * 1000));
    if (res.deviceId) localStorage.setItem('cr_dev_device', res.deviceId);
    updateDevButton();
    devSessionInfo();
  }
  function devSessionInfo() {
    const el = $('#dev-session');
    if (!el) return;
    const token = localStorage.getItem('cr_dev_token');
    if (!token) { el.textContent = 'Session verrouillée — accès réservé à l\'appareil du développeur.'; return; }
    const expiry = Number(localStorage.getItem('cr_dev_expiry') || 0);
    const minutes = Math.max(0, Math.round((expiry - Date.now()) / 60000));
    el.textContent = 'Session vérifiée par le serveur. Jeton valable encore ' +
      (minutes > 60 ? Math.ceil(minutes / 60) + ' heure(s)' : minutes + ' minute(s)') + '.';
  }
  async function autoUnlockDev() {
    const device = localStorage.getItem('cr_dev_device');
    if (!device || localStorage.getItem('cr_dev_token')) { updateDevButton(); devSessionInfo(); return; }
    try {
      const res = await api('/api/dev/auto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: device })
      });
      setDevSession(res);
    } catch (e) {
      localStorage.removeItem('cr_dev_device');
      updateDevButton(); devSessionInfo();
    }
  }
  autoUnlockDev();
  // Ordinateur et téléphone ont des entrées différentes : on ne mélange pas.
  const isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
  // Geste tactile réservé au téléphone pour le premier enregistrement.
  let badgeTaps = 0, badgeTimer = null;
  const badge = $('#version-badge');
  if (badge && isTouch) badge.addEventListener('click', () => {
    badgeTaps++;
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => { badgeTaps = 0; }, 3000);
    if (badgeTaps >= 5) { badgeTaps = 0; unlockDev(); }
  });
  if (localStorage.getItem('cr_dev_large') === '1') {
    document.body.classList.add('dev-large');
    const lg = $('#dev-large-text'); if (lg) lg.checked = true;
    paintToggle('#dev-large-text', !!(lg && lg.checked));
  }
  const newTab = $('#dev-new-tab');
  if (newTab) {
    newTab.checked = localStorage.getItem('cr_dev_newtab') !== '0';
    paintToggle('#dev-new-tab', newTab.checked);
    newTab.addEventListener('change', e => {
      localStorage.setItem('cr_dev_newtab', e.target.checked ? '1' : '0');
      paintToggle('#dev-new-tab', e.target.checked);
    });
  }
  const large = $('#dev-large-text');
  if (large) large.addEventListener('change', e => {
    document.body.classList.toggle('dev-large', e.target.checked);
    localStorage.setItem('cr_dev_large', e.target.checked ? '1' : '0');
    paintToggle('#dev-large-text', e.target.checked);
  });
  if (!isTouch) document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault();
      unlockDev();
    }
  });

  // Ouverture : appareil enregistré = silencieuse ; sinon code demandé une seule fois.
  async function unlockDev() {
    if (localStorage.getItem('cr_dev_token')) {
      $('#dev-panel').classList.toggle('hidden');
      return;
    }
    const device = localStorage.getItem('cr_dev_device');
    if (device) {
      try {
        const res = await api('/api/dev/auto', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: device })
        });
        setDevSession(res);
        $('#dev-panel').classList.remove('hidden');
        return;
      } catch (e) { localStorage.removeItem('cr_dev_device'); }
    }
    const code = window.prompt('Code développeur :');
    if (code === null) return;
    try {
      const res = await api('/api/dev/unlock', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
      setDevSession(res);
      $('#dev-panel').classList.remove('hidden');
      toast('Mode développeur déverrouillé.');
    } catch (e) { toast(e.message); }
  }
  $('#btn-dev').addEventListener('click', unlockDev);
  let devIdleTimer = null;
  let autoMaintActive = false;
  function devSetMaintenance(enabled, full) {
    return api('/api/maintenance', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        admin: state.nickname || 'Youssef', maintenance: enabled, full: !!full,
        message: 'THE GOLDEN BEAST est en maintenance'
      })
    });
  }
  async function setAutoMaintenance(on) {
    if (on === autoMaintActive) return;
    autoMaintActive = on;
    try { await devSetMaintenance(on, false); }
    catch (e) { autoMaintActive = !on; }
  }
  function armDevIdle() {
    clearTimeout(devIdleTimer);
    if (!$('#dev-auto-maint').checked) return;
    const minutes = Number($('#dev-idle-delay').value || 5);
    devIdleTimer = setTimeout(async () => {
      await setAutoMaintenance(false);
      toast('Maintenance éteinte après inactivité.');
    }, minutes * 60 * 1000);
  }
  function onDevActivity() {
    if (!$('#dev-auto-maint').checked) return;
    setAutoMaintenance(true);
    armDevIdle();
  }
  if (localStorage.getItem('cr_dev_auto_maint') === '1') {
    $('#dev-auto-maint').checked = true;
    paintToggle('#dev-auto-maint', true);
    onDevActivity();
  }
  $('#dev-idle-delay').addEventListener('change', () => { if ($('#dev-auto-maint').checked) armDevIdle(); });
  $('#dev-auto-maint').addEventListener('change', e => {
    localStorage.setItem('cr_dev_auto_maint', e.target.checked ? '1' : '0');
    paintToggle('#dev-auto-maint', e.target.checked);
    if (e.target.checked) { onDevActivity(); toast('Maintenance automatique activée.'); }
    else { clearTimeout(devIdleTimer); setAutoMaintenance(false); toast('Maintenance automatique désactivée.'); }
  });
  ['click', 'keydown', 'mousemove', 'touchstart'].forEach(evt =>
    document.addEventListener(evt, onDevActivity, { passive: true }));
  $('#dev-task-add').addEventListener('click', async () => {
    const task = $('#dev-task').value.trim();
    const minutes = Number($('#dev-task-min').value || 15);
    if (!task) return toast('Décrivez le travail en cours.');
    try {
      await devSetMaintenance(true, false);
      await api('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || 'Youssef', maintenance: true, full: false,
          message: 'THE GOLDEN BEAST est en maintenance', task, minutes
        })
      });
      $('#dev-task').value = '';
      toast('Temps ajouté : ' + minutes + ' min.');
      checkMaintenance();
    } catch (e) { toast(e.message); }
  });
  $('#dev-close').addEventListener('click', () => $('#dev-panel').classList.add('hidden'));
  $('#dev-quit').addEventListener('click', () => {
    localStorage.removeItem('cr_dev_token');
    localStorage.removeItem('cr_dev_expiry');
    $('#dev-panel').classList.add('hidden');
    updateDevButton();
    devSessionInfo();
    toast('Mode développeur verrouillé.');
  });
  const feedBtn = $('#btn-dev-feed');
  if (feedBtn) feedBtn.addEventListener('click', toggleDevFeed);
  const headerFeedToggle = $('#btn-dev-feed-toggle');
  if (headerFeedToggle) headerFeedToggle.addEventListener('click', toggleDevFeed);
  const feedClose = $('#dev-feed-close');
  if (feedClose) feedClose.addEventListener('click', closeDevFeed);
  const feedBackdrop = $('#dev-feed-backdrop');
  if (feedBackdrop) feedBackdrop.addEventListener('click', closeDevFeed);
  const archiveAll = $('#dev-feed-archive-all');
  if (archiveAll) archiveAll.addEventListener('click', () => { if (isDevSurface()) feedArchiveAll(); });
  const archiveOpen = $('#dev-feed-archive-open');
  if (archiveOpen) archiveOpen.addEventListener('click', openFeedArchive);
  const archiveClose = $('#dev-feed-archive-close');
  if (archiveClose) archiveClose.addEventListener('click', closeFeedArchive);
  const archiveList = $('#dev-feed-archive-list');
  if (archiveList) archiveList.addEventListener('click', e => {
    if (!isDevSurface()) return;
    const btn = e.target.closest('[data-archive-action]');
    const li = btn && btn.closest('li[data-archive-id]');
    if (!btn || !li) return;
    const id = li.getAttribute('data-archive-id');
    const archived = feedList(FEED_ARCHIVE_KEY);
    if (!archived.some(x => x.id === id)) return;
    if (btn.getAttribute('data-archive-action') === 'delete') {
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirmer ?';
        btn.classList.add('confirm');
        return;
      }
      feedSave(FEED_ARCHIVE_KEY, archived.filter(x => x.id !== id));
      toast('Entrée supprimée définitivement de l’archive.');
    } else {
      feedSave(FEED_ARCHIVE_KEY, archived.filter(x => x.id !== id));
      feedSave(FEED_DELETED_KEY, feedList(FEED_DELETED_KEY).filter(x => x !== id));
      toast('Entrée gardée et remise dans le flux actif.');
    }
    renderFeedArchive();
    if (devFeedLatestData) renderDevFeed(devFeedLatestData);
  });
  const stepsBox = $('#dev-feed-steps');
  if (stepsBox) stepsBox.addEventListener('click', e => {
    if (!isDevSurface() || !devFeedLatestData) return;
    const btn = e.target.closest('[data-feed-action]');
    const li = btn && btn.closest('li[data-feed-id]');
    if (!btn || !li) return;
    const id = li.getAttribute('data-feed-id');
    const entry = feedVisibleSteps(devFeedLatestData).find(x => x.id === id);
    if (!entry) return;
    if (btn.getAttribute('data-feed-action') === 'delete') {
      if (btn.dataset.confirm !== '1') {
        btn.dataset.confirm = '1';
        btn.textContent = 'Confirmer ?';
        btn.classList.add('confirm');
        return;
      }
      const deleted = feedList(FEED_DELETED_KEY);
      if (!deleted.includes(id)) deleted.push(id);
      feedSave(FEED_DELETED_KEY, deleted);
      toast('Entrée supprimée du flux local.');
    } else {
      const archived = feedList(FEED_ARCHIVE_KEY);
      archived.push({ id, task: devFeedLatestData.tache || devFeedLatestData.titre || '', text: entry.text, at: new Date().toLocaleTimeString('fr-FR', { hour12: false }) });
      feedSave(FEED_ARCHIVE_KEY, archived);
      const deleted = feedList(FEED_DELETED_KEY);
      if (!deleted.includes(id)) deleted.push(id);
      feedSave(FEED_DELETED_KEY, deleted);
      toast('Entrée archivée dans l’historique local.');
    }
    renderDevFeed(devFeedLatestData);
  });
  // Une seule touche Échap ferme proprement toutes les surfaces ouvrables.
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (rectMode) { cancelRectSelect(); e.preventDefault(); return; }
    const rectPanel = $('#rect-panel');
    if (rectPanel && !rectPanel.classList.contains('hidden')) { rectPanel.classList.add('hidden'); e.preventDefault(); return; }
    if (!$('#swap-modal').classList.contains('hidden')) closeSwap();
    if (!$('#update-panel').classList.contains('hidden')) closeUpdatePanel();
    const archiveBox = $('#dev-feed-archive');
    if (archiveBox && !archiveBox.classList.contains('hidden')) closeFeedArchive();
    else if (state.devFeedOpen) closeDevFeed();
    ['#dev-panel', '#sound-panel', '#chat-admin-menu', '#bot-panel', '#update-notice', '#update-overlay']
      .forEach(sel => { const el = $(sel); if (el && !el.classList.contains('hidden')) el.classList.add('hidden'); });
  });
  $('#dev-console').addEventListener('click', () => {
    const url = location.origin + '/admin/';
    if (localStorage.getItem('cr_dev_newtab') !== '0') window.open(url, '_blank');
    else location.href = url;
  });
  $('#dev-copy-console').addEventListener('click', async () => {
    const url = location.origin + '/admin/';
    try {
      await navigator.clipboard.writeText(url);
      toast('Lien de la console copié.');
    } catch (e) { toast('Lien : ' + url); }
  });
  $('#dev-open-site').addEventListener('click', () => window.open(location.origin + '/beast/index.html', '_blank'));
  $('#dev-reload').addEventListener('click', () => location.reload());
  const rectBtn = $('#dev-select-rect');
  if (rectBtn) rectBtn.addEventListener('click', startRectSelect);
  const rectClose = $('#rect-close');
  if (rectClose) rectClose.addEventListener('click', () => {
    const panel = $('#rect-panel');
    if (panel) panel.classList.add('hidden');
  });
  const rectCopy = $('#rect-copy');
  if (rectCopy) rectCopy.addEventListener('click', async () => {
    const text = ($('#rect-coords') && $('#rect-coords').textContent) || '';
    try { await navigator.clipboard.writeText(text); toast('Coordonnées copiées.'); }
    catch (e) { toast('Coordonnées affichées dans le panneau.'); }
  });

  $('#dev-permissions').addEventListener('change', async e => {
    const input = e.target.closest('input[data-perm]');
    if (!input) return;
    try {
      await api('/api/dev/permissions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: input.dataset.nick, scope: input.dataset.perm, allowed: input.checked })
      });
      toast('Autorisation mise à jour.');
    } catch (err) { toast(err.message); input.checked = !input.checked; }
  });
  $('#dev-save').addEventListener('click', async () => {
    try {
      await api('/api/developer/notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || '', title: $('#dev-title').value.trim(),
          notes: $('#dev-notes').value.split('\n').map(x => x.trim()).filter(Boolean)
        })
      });
      toast('Message enregistré pour tous les membres.');
      location.reload();
    } catch (e) { toast(e.message); }
  });
  $('#dev-clear-notes').addEventListener('click', async () => {
    try {
      await api('/api/developer/notes?admin=' + encodeURIComponent(state.nickname || ''), { method: 'DELETE' });
      toast('Message développeur effacé.'); location.reload();
    } catch (e) { toast(e.message); }
  });
  $('#dev-clear-notifs').addEventListener('click', async () => {
    try {
      await api('/api/notifications/clear', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname || '' })
      });
      toast('Notifications effacées.'); location.reload();
    } catch (e) { toast(e.message); }
  });
  $('#dev-maint').addEventListener('click', async () => {
    try {
      const active = !!(state.maintPayload && state.maintPayload.maintenance);
      const d = await api('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || 'Youssef', maintenance: !active, full: false,
          message: 'THE GOLDEN BEAST est en maintenance'
        })
      });
      if (d) applyMaintenance(d);
      toast(active ? 'Maintenance désactivée.' : 'Maintenance activée.');
    } catch (e) { toast(e.message); }
  });
  $('#dev-full').addEventListener('click', async () => {
    try {
      const d = await api('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || 'Youssef', maintenance: true, full: true,
          message: 'THE GOLDEN BEAST est en maintenance'
        })
      });
      if (d) applyMaintenance(d);
      toast('Verrouillage total activé.');
    } catch (e) { toast(e.message); }
  });

  /* ---------- Outils spéciaux commande ---------- */
  function cmdResult(text) {
    const out = $('#cmd-result');
    if (out) out.innerHTML = `<span class="pill green">${esc(text)}</span>`;
  }
  async function cmdSetMaintenance(enabled, full, message, label) {
    try {
      const d = await api('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || 'Youssef', maintenance: !!enabled, full: !!full,
          message: message || 'THE GOLDEN BEAST est en maintenance'
        })
      });
      cmdResult(label);
      if (d) applyMaintenance(d);
      toast(label + (d && d.eta_seconds ? ' · ETA ' + d.eta_seconds + ' s' : ''));
    } catch (e) { cmdResult(e.message); toast(e.message); }
  }
  const cmdAlert = $('#cmd-update-alert');
  if (cmdAlert) cmdAlert.addEventListener('click', () => {
    showUpdateCta(); cmdResult('Avertissement de mise à jour affiché.');
    toast('Avertissement de mise à jour affiché.');
  });
  const cmdBlockOff = $('#cmd-block-off');
  if (cmdBlockOff) cmdBlockOff.addEventListener('click', () => {
    cmdSetMaintenance(false, false, null, 'Blocage majeur désactivé.');
  });
  const cmdMaintMessage = $('#cmd-maint-message');
  if (cmdMaintMessage) cmdMaintMessage.addEventListener('click', async () => {
    const text = ($('#dev-maint-message-text') || {}).value.trim() || 'THE GOLDEN BEAST est en maintenance';
    try {
      const current = await api('/api/maintenance');
      const d = await api('/api/maintenance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin: state.nickname || 'Youssef', maintenance: !!current.maintenance,
          full: !!current.full, message: text
        })
      });
      cmdResult('Message appliqué : ' + text);
      toast('Message de maintenance appliqué.');
      if (d) applyMaintenance(d);
    } catch (e) { cmdResult(e.message); toast(e.message); }
  });
  const cmdVersionCheck = $('#cmd-version-check');
  if (cmdVersionCheck) cmdVersionCheck.addEventListener('click', async () => {
    const result = await checkVersion('manual', { autoRefresh: false });
    if (!result) { cmdResult('Serveur indisponible'); toast('Serveur indisponible'); return; }
    const v = 'v' + String(result.manifest.version || '');
    if (result.changed) cmdResult('Nouvelle version détectée : ' + v);
    else { cmdResult('Tout est à jour — ' + v); toast('Tout est à jour — ' + v); }
  });
  const cmdAlertReset = $('#cmd-alert-reset');
  if (cmdAlertReset) cmdAlertReset.addEventListener('click', async () => {
    localStorage.removeItem('cr_seen_version');
    localStorage.removeItem('cr_seen_notice');
    const result = await checkVersion('reset', {
      force: true, autoRefresh: false, showCta: false
    });
    if (!result) { cmdResult('Serveur indisponible'); toast('Serveur indisponible'); return; }
    cmdResult('Avertissement réinitialisé — v' + String(result.manifest.version || ''));
    toast('Avertissement réinitialisé.');
  });

  $('#btn-chat-admin').addEventListener('click', () => {
    $('#chat-admin-menu').classList.toggle('hidden');
  });
  document.addEventListener('click', e => {
    const menu = $('#chat-admin-menu'), wrap = $('#chat-admin');
    if (menu && wrap && !menu.classList.contains('hidden') && !wrap.contains(e.target)) {
      menu.classList.add('hidden');
    }
  });
  $('#chat-admin-menu').addEventListener('click', async e => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const action = b.dataset.a;
    $('#chat-admin-menu').classList.add('hidden');
    if (action === 'view-members' || action === 'view-chat') {
      const tab = action === 'view-members' ? 'members' : 'chat';
      const btn = document.querySelector('.seg-btn[data-tab="' + tab + '"]');
      if (btn) btn.click();
      return;
    }
    if (action === 'console') { window.open('/admin/', '_blank'); return; }
    const id = window.prompt('ID du message :');
    if (!id) return;
    try {
      if (action === 'delete') {
        await api('/api/admin/messages/' + id, {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname })
        });
      } else if (action === 'archive') {
        await api('/api/admin/messages/' + id + '/archive', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname })
        });
      } else {
        await api('/api/online/pin', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ admin: state.nickname, id: Number(id) })
        });
      }
      toast('Action effectuée'); loadMessagesAdmin();
    } catch (err) { toast(err.message); }
  });
  async function loadMessagesAdmin() { /* rafraîchit le flux via la prochaine polle */ }

  /* ---------- Master Class : tournois & bot guide ---------- */
  function copyText(text) {
    const done = () => toast('Tag copié : ' + text);
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); done(); }
      catch (_e) { toast('Copiez manuellement : ' + text); }
      document.body.removeChild(area);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  }
  const purgeBtn = $('#btn-purge-examples');
  if (purgeBtn) purgeBtn.addEventListener('click', async () => {
    if (!window.confirm('Supprimer définitivement tous les tournois d’exemple ?')) return;
    try {
      const r = await api('/api/admin/tournaments/purge-examples', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin: state.nickname })
      });
      toast(r.ok ? r.deleted + ' tournoi(s) d’exemple supprimé(s).' : (r.error || 'Erreur'));
      loadTournaments();
    } catch (e) { toast(e.message); }
  });

  async function loadTournaments() {
    const el = $('#tournament-list');
    el.innerHTML = '<div class="card"><span class="spinner"></span> Chargement des tournois…</div>';
    try {
      const mode = (document.querySelector('#tournament-filter .seg-btn.active') || {}).dataset?.mode || 'all';
      const list = await api('/api/tournaments?mode=' + encodeURIComponent(mode));
      el.innerHTML = list.length ? list.map(t => `
        <div class="tournament ${t.pinned ? 'pinned' : ''}">
          <h3>${t.pinned ? '📌 ' : ''}${esc(t.title)}</h3>
          <div class="meta-line">
            <span class="pill green">${esc(t.mode || '1v1')}</span>
            <span class="pill green">Gratuit · 0 gemme</span>
            ${t.password ? '<span class="pill red">🔒 Protégé</span>' : '<span class="pill green">✅ Libre d’accès</span>'}
            ${t.winner ? `<span class="pill">🏆 Gagnant : ${esc(t.winner)}</span>` : ''}
          </div>
          <div class="meta-line">Capacité ${t.capacity} · ${(t.participants || '').split(',').filter(Boolean).length} inscrit(s) · par ${esc(t.author)}</div>
          <div class="tag-row"><code class="tournament-tag">${esc(t.tag)}</code>
            <button class="btn tiny" data-tag="${esc(t.tag)}">Copier le tag court</button>
            <button class="btn tiny primary" data-join="${t.id}">Rejoindre</button>
            <button class="btn tiny outline" data-wa="${esc(t.tag)}">WhatsApp</button>
            ${state.you && state.you.admin ? `<button class="btn tiny" data-win="${t.id}">🏆 Gagnant</button>` : ''}
            ${((state.you && state.you.admin) || state.level >= 5 || (state.nickname && t.author && t.author.toLowerCase() === state.nickname.toLowerCase()))
              ? `<button class="btn tiny danger" data-del="${t.id}">🗑️ Supprimer</button>` : ''}
          </div>
        </div>`).join('') : '<div class="empty">Aucun tournoi publié pour le moment.</div>';
      el.querySelectorAll('[data-tag]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.tag)));
      el.querySelectorAll('[data-wa]').forEach(b => b.addEventListener('click', () => {
        const message = `Rejoins mon tournoi Clash Royale gratuit (0 gemme). Dans le jeu : Tournois → Rejoindre → colle ce tag : ${b.dataset.wa}`;
        window.open('https://wa.me/?text=' + encodeURIComponent(message), '_blank');
      }));
      el.querySelectorAll('[data-win]').forEach(b => b.addEventListener('click', async () => {
        const winner = window.prompt('Nom du gagnant du tournoi :');
        if (!winner) return;
        try {
          await api('/api/tournaments/' + b.dataset.win + '/result', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ admin: state.nickname || 'Youssef', winner })
          });
          toast('Gagnant enregistré : ' + winner);
          loadTournaments();
        } catch (e) { toast(e.message); }
      }));
      el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        try {
          await api('/api/tournaments/' + b.dataset.del, {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nick: state.nickname || '' })
          });
          toast('Tournoi supprimé.');
          loadTournaments();
        } catch (e) { toast(e.message); }
      }));
      el.querySelectorAll('[data-join]').forEach(b => b.addEventListener('click', async () => {
        try {
          const r = await api('/api/tournaments/' + b.dataset.join + '/join', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nick: state.nickname || 'Membre' })
          });
          copyText(r.tag);
          toast('Tag du tournoi copié : ' + r.tag + ' — collez-le dans Clash Royale.');
          loadTournaments();
        } catch (e) { toast(e.message); }
      }));
    } catch (e) {
      el.innerHTML = `<div class="card">${esc(e.message)}</div>`;
    }
  }
  $$('#tournament-filter .seg-btn').forEach(b => b.addEventListener('click', () => {
    $$('#tournament-filter .seg-btn').forEach(x => x.classList.toggle('active', x === b));
    loadTournaments();
  }));
  $('#btn-create-t').addEventListener('click', async () => {
    const title = $('#t-title').value.trim(), tag = $('#t-tag').value.trim();
    if (!title || !tag) return toast('Titre et tag requis.');
    const cleanTag = tag.startsWith('#') ? tag : '#' + tag;
    $('#t-tag').value = cleanTag;
    try {
      await api('/api/tournaments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: state.nickname || 'The Golden Beast', title, tag: cleanTag,
          password: $('#t-password').value.trim(),
          mode: $('#t-mode').value,
          capacity: Number($('#t-capacity').value) || 50
        })
      });
      $('#t-title').value = ''; $('#t-tag').value = '';
      toast('Tournoi gratuit publié !'); loadTournaments();
    } catch (e) { toast(e.message); }
  });
  $('#btn-sync').addEventListener('click', async () => {
    const tag = $('#sync-tag').value.trim();
    if (!tag) return toast('Saisissez un tag.');
    const box = $('#sync-result');
    box.innerHTML = '<div class="advice"><span class="spinner"></span> Vérification du battlelog…</div>';
    try {
      const r = await api('/api/tournaments/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag })
      });
      box.innerHTML = r.newBattles.length
        ? r.newBattles.map(b => `<div class="battle-row"><span>${b.mode}</span><b class="${b.result === 'win' ? 'win' : 'loss'}">${b.result === 'win' ? 'Victoire' : 'Défaite'}</b><small>${b.crowns}</small></div>`).join('')
        : '<div class="empty">Aucun nouveau combat détecté.</div>';
    } catch (e) { box.innerHTML = `<div class="advice">${esc(e.message)}</div>`; }
  });

  $('#bot-fab').addEventListener('click', async () => {
    $('#bot-panel').classList.remove('hidden');
    if (!$('#bot-content').innerHTML) {
      try {
        const manual = await api('/api/bot/manual');
        $('#bot-content').innerHTML = '<b>MANUEL EN 5 CHAPITRES</b>' +
          manual.map(m => `<br><br><b>${m.id}. ${esc(m.title)}</b><br>${esc(m.text)}`).join('');
      } catch (e) { $('#bot-content').textContent = e.message; }
    }
  });
  $('#bot-close').addEventListener('click', () => $('#bot-panel').classList.add('hidden'));

  /* Navigation rapide depuis l'assistant, et fermeture en cliquant ailleurs. */
  $$('[data-bot-go]').forEach(btn => btn.addEventListener('click', () => {
    const nav = $$('[data-go]').find(b => b.dataset.go === btn.dataset.botGo);
    if (nav) nav.click();
    $('#bot-panel').classList.add('hidden');
  }));
  document.addEventListener('click', (e) => {
    const panel = $('#bot-panel');
    if (!panel || panel.classList.contains('hidden')) return;
    if (panel.contains(e.target) || e.target.closest('#bot-fab')) return;
    panel.classList.add('hidden');
  });
  $('#bot-send').addEventListener('click', async () => {
    const command = $('#bot-input').value.trim();
    if (!command) return;
    try {
      const r = await api('/api/bot/command', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nick: state.nickname || 'Membre', command })
      });
      $('#bot-content').innerHTML += `<br><br><b>Toi :</b> ${esc(command)}<br><b>Guide :</b> ${esc(r.reply)}`;
      $('#bot-input').value = '';
      $('#bot-content').scrollTop = $('#bot-content').scrollHeight;
    } catch (e) { toast(e.message); }
  });

  /* Confort de défilement : masquer musique et cadre 8 cartes à la descente,
     sans toucher à leur géométrie (seule l'opacité change). */
  let lastScrollY = window.scrollY || 0;
  window.addEventListener('scroll', () => {
    const y = window.scrollY || 0;
    const down = y > lastScrollY + 4;
    document.body.classList.toggle('scrolled-down', down && y > 24);
    lastScrollY = y;
  }, { passive: true });
  window.addEventListener('touchstart', () => document.body.classList.remove('scrolled-down'), { passive: true });

  /* Pont en lecture seule pour les modules complémentaires (préférences, decks,
     arènes, outils développeur). Aucune règle métier n'est déplacée ici. */
  window.App = {
    retry, go,
    getGeneratedDecks: () => state.generated,
    getDeckBuild: () => state.deckBuild.slice(),
    renderGeneratedDecks: () => renderGenerated(),
    deckLink: cards => deckLinkFor(cards),
    replaceDeckCard: (oldKey, newKey) => {
      if (!oldKey || !newKey) return false;
      const at = state.deckBuild.indexOf(oldKey);
      if (at < 0) return false;
      removeFromDeck(oldKey);
      if (!addToDeck(newKey)) { refreshDeckSuggestions(); syncPicks(); return false; }
      refreshDeckSuggestions();
      syncPicks();
      return true;
    },
    removeDeckCard: key => {
      if (!key || state.deckBuild.indexOf(key) < 0) return false;
      removeFromDeck(key);
      refreshDeckSuggestions();
      syncPicks();
      return true;
    },
    notify: msg => toast(msg)
  };
  document.addEventListener('DOMContentLoaded', boot);
})();
