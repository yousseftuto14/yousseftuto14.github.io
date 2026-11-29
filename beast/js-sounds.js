/* Sons de The Golden Beast : musique locale en boucle continue et clics de jeu.
   La piste audio est un fichier du projet (test local). Les clics sont générés
   par Web Audio API afin de rester légers, distincts et sans téléchargement. */
(function () {
  const KEY = 'cr_sound_prefs';
  const TRACK = 'audio/golden-beast-ambient.weba';
  const END_TRACK = 'audio/update-complete.wav'; /* son court de fin de mise à jour, embarqué localement */
  const TRACK_LEVEL = 0.62;          /* la musique reste douce derrière les clics */
  const RAMP_MS = 180;               /* montée/descente de volume fluide */
  let ctx = null, master = null;
  let sfxOn = true, musicOn = true, volume = 0.7;
  let ambient = null, endAudio = null, ambientRaf = 0, musicGen = 0, lastClickAt = 0;
  let prefs = {};

  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    prefs = p && typeof p === 'object' ? p : {};
    sfxOn = p.sfx !== false;
    musicOn = p.music !== false;
    volume = typeof p.volume === 'number' ? Math.max(0, Math.min(1, p.volume)) : 0.7;
    /* Les anciennes ambiances (zen/douceur/eveil) sont ignorées : une seule piste locale. */
  } catch (e) {}

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.assign({}, prefs, {
        sfx: sfxOn, music: musicOn, volume, ambiance: 'golden'
      })));
    } catch (e) {}
  }

  function ensure() {
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) ctx = new Ctx();
    }
    if (ctx && !master) {
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function note(freq, duration, when, type, vol, attack) {
    const c = ensure();
    if (!c || !sfxOn) return;
    const t = when || c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    const a = attack || 0.006;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol || 0.05, t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(master || c.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    osc.onended = () => { try { gain.disconnect(); osc.disconnect(); } catch (e) {} };
  }

  /* Cinq clics distincts, volontairement courts et non chevauchants. */
  function clickSoft() {                 /* pop doux, navigation courante */
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    note(660, 0.05, t, 'sine', 0.032);
    note(990, 0.035, t + 0.01, 'sine', 0.012);
  }
  function clickTap() {                  /* tap net, éléments de navigation */
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    note(1180, 0.028, c.currentTime, 'triangle', 0.045);
    note(1560, 0.022, c.currentTime + 0.008, 'sine', 0.018);
  }
  function clickChime() {                /* carillon subtil, cartes rapides */
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    note(1318, 0.10, t, 'sine', 0.042, 0.004);
    note(1760, 0.14, t + 0.055, 'sine', 0.034, 0.004);
    note(2093, 0.18, t + 0.11, 'sine', 0.018, 0.004);
  }
  function clickTick() {                 /* tic de sélection très court */
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    note(2100, 0.018, c.currentTime, 'square', 0.022, 0.002);
    note(1500, 0.016, c.currentTime + 0.012, 'triangle', 0.014, 0.002);
  }
  function clickToggle() {               /* bascule / action : deux notes montantes */
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    note(784, 0.06, t, 'triangle', 0.036);
    note(1175, 0.08, t + 0.055, 'triangle', 0.030);
  }

  /* Répartit les clics selon le type d'élément, avec un garde-fou anti-chevauchement. */
  function uiClick(el) {
    if (!sfxOn) return;
    const now = performance.now ? performance.now() : Date.now();
    if (now - lastClickAt < 45) return;
    lastClickAt = now;
    const id = el && el.id ? String(el.id) : '';
    const cls = el && typeof el.className === 'string' ? el.className : '';
    if (/nav-item/.test(cls)) return clickTap();
    if (/quick-card/.test(cls)) return clickChime();
    if (/(toggle|dev|feed|archive|sound|music|close|sp-)/i.test(id + ' ' + cls)) return clickToggle();
    if (/^btn-/.test(id) || /^up-/.test(id) || /seg-btn/.test(cls)) return clickTick();
    clickSoft();
  }

  /* Petit motif de suspense : une mise à jour arrive, on attire l'attention. */
  function suspense() {
    const c = ensure(); if (!c || !sfxOn) return;
    const t = c.currentTime;
    note(392, 0.22, t, 'triangle', 0.05);
    note(466, 0.22, t + 0.16, 'triangle', 0.05);
    note(554, 0.28, t + 0.32, 'triangle', 0.05);
  }
  function update() {
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    suspense();
    const t = c.currentTime + 0.5;
    note(1318, 0.14, t, 'sine', 0.09);
    note(1760, 0.22, t + 0.085, 'sine', 0.085);
    note(2093, 0.30, t + 0.17, 'triangle', 0.03);
  }
  /* Son de fin court et local : rien n'est téléchargé, aucun réglage n'est modifié. */
  function playUpdateEnd() {
    const AudioCtor = window.Audio || window.HTMLAudioElement;
    if (!AudioCtor) return false;
    try {
      if (!endAudio) {
        endAudio = new AudioCtor(END_TRACK);
        endAudio.preload = 'auto';
        try { endAudio.setAttribute('playsinline', ''); } catch (e) {}
      }
      endAudio.volume = Math.max(0, Math.min(1, volume * 0.75));
      const p = endAudio.play();
      if (p && p.catch) p.catch(() => {});
      return true;
    } catch (e) { return false; }
  }
  function safeVibrate(pattern) {
    try {
      if (!navigator.vibrate) return;
      const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
      if (active) navigator.vibrate(pattern);
    } catch (e) {}
  }
  function updateDone() {
    if (!sfxOn) return;
    if (playUpdateEnd()) {
      safeVibrate([200, 120, 200, 120, 320]);
      return;
    }
    const c = ensure(); if (!c) return;
    suspense();
    const base = c.currentTime + 0.5;
    for (let i = 0; i < 3; i++) {
      const t = base + i * 0.62;
      note(1318, 0.13, t, 'sine', 0.085);
      note(1760, 0.20, t + 0.08, 'sine', 0.08);
      note(2093, 0.26, t + 0.16, 'triangle', 0.028);
    }
    safeVibrate([200, 120, 200, 120, 320]);
  }
  function memberJoin() {
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    const t = c.currentTime;
    note(880, 0.10, t, 'square', 0.035);
    note(659, 0.10, t + 0.11, 'square', 0.035);
    note(523, 0.14, t + 0.22, 'triangle', 0.055);
    note(784, 0.22, t + 0.38, 'sine', 0.07);
  }

  /* Piste audio locale, unique et en boucle. */
  function makeAmbient() {
    if (!ambient) {
      const AudioCtor = window.Audio || window.HTMLAudioElement;
      if (!AudioCtor) return null;
      ambient = new AudioCtor(TRACK);
      ambient.loop = true;
      ambient.preload = 'auto';
      ambient.volume = musicOn ? volume * TRACK_LEVEL : 0;
      try { ambient.setAttribute('playsinline', ''); } catch (e) {}
      ambient.addEventListener('error', () => { /* la piste reste locale : on réessaiera plus tard */ });
    }
    return ambient;
  }
  function rampAmbient(target, ms) {
    const a = makeAmbient();
    if (!a) return;
    if (ambientRaf) cancelAnimationFrame(ambientRaf);
    const from = a.volume;
    const duration = ms === 0 ? 0 : Math.max(1, ms || RAMP_MS);
    const t0 = performance.now ? performance.now() : Date.now();
    function step(now) {
      const p = duration ? Math.min(1, (now - t0) / duration) : 1;
      a.volume = Math.max(0, Math.min(1, from + (target - from) * p));
      if (p < 1) ambientRaf = requestAnimationFrame(step);
      else ambientRaf = 0;
    }
    ambientRaf = requestAnimationFrame(step);
  }
  function applyAmbientVolume(ms) {
    rampAmbient(musicOn ? volume * TRACK_LEVEL : 0, ms);
  }
  function startMusic() {
    if (!musicOn) return;
    const a = makeAmbient();
    if (!a) return;
    musicGen++;
    applyAmbientVolume();
    try { const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }
  function stopMusic() {
    musicGen++;
    const gen = musicGen;
    rampAmbient(0, RAMP_MS);
    setTimeout(() => { if (gen === musicGen && !musicOn && ambient) ambient.pause(); }, RAMP_MS + 40);
  }

  function setSfx(on) { sfxOn = !!on; save(); if (sfxOn) clickToggle(); return sfxOn; }
  function setMusic(on) {
    musicOn = !!on; save();
    if (musicOn) startMusic(); else stopMusic();
    return musicOn;
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (master && ctx && master.gain.setTargetAtTime) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.035);
    else if (master) master.gain.value = volume;
    save();
    applyAmbientVolume();
    return volume;
  }
  /* Anciennes ambiances conservées comme API neutre pour ne rien casser. */
  function setAmbiance() { save(); return 'golden'; }
  function toggleSfx() { return setSfx(!sfxOn); }
  function toggleMusic() { return setMusic(!musicOn); }

  window.CRSound = {
    init: ensure,
    click: clickSoft, clickSoft, clickTap, clickChime, clickTick, clickToggle, uiClick,
    update, updateDone, memberJoin, toggleSfx, toggleMusic,
    setSfx, setMusic, setVolume, setAmbiance,
    isMusicOn: () => musicOn, isSfxOn: () => sfxOn, getVolume: () => volume,
    getAmbiance: () => 'golden', getTrack: () => TRACK, getEndTrack: () => END_TRACK,
    getAudioState: () => {
      const a = makeAmbient();
      if (!a) return null;
      return { paused: a.paused, loop: a.loop, volume: a.volume, currentTime: a.currentTime, src: a.getAttribute('src') || a.src };
    },
    startMusicIfWanted: () => { if (musicOn) startMusic(); }
  };

  /* Les navigateurs n'autorisent le son qu'après une interaction. */
  function unlock() {
    ensure();
    if (musicOn) startMusic();
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  }
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && musicOn) startMusic();
  });
})();
