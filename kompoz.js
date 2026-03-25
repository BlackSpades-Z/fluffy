/* ═══════════════════════════════════════════════
   KOMPOZ — kompoz.js
   All application logic: auth, audio engine,
   beat lab, arrange, layer, export, autosave
═══════════════════════════════════════════════ */


/* ══════════════════════════════════════
   AUTH
══════════════════════════════════════ */

const AVATARS = ['🎧','🎸','🥁','🎹','🎤','🎺','🎻','🪗','🎷','🪘'];

let currentMode = 'login';
let currentUser = null;
let selectedAvatar = AVATARS[0];

// Build avatar picker
const avPick = document.getElementById('avatarPick');
AVATARS.forEach(em => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'av-opt' + (em === selectedAvatar ? ' sel' : '');
  b.textContent = em;
  b.onclick = () => {
    selectedAvatar = em;
    avPick.querySelectorAll('.av-opt').forEach(x => x.classList.remove('sel'));
    b.classList.add('sel');
  };
  avPick.appendChild(b);
});

// Auth art grid animation
const artGrid = document.getElementById('authArtGrid');
const artCells = [];
for (let i = 0; i < 64; i++) {
  const c = document.createElement('div');
  c.className = 'auth-art-cell';
  artGrid.appendChild(c);
  artCells.push(c);
}

function animArt() {
  const active = new Set();
  while (active.size < 14) active.add(Math.floor(Math.random() * 64));
  artCells.forEach((c, i) => c.classList.toggle('lit', active.has(i)));
}

animArt();
setInterval(animArt, 800);

function authMode(mode, btn) {
  currentMode = mode;
  document.querySelectorAll('.auth-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('auth-login-fields').style.display  = mode === 'login'  ? 'block' : 'none';
  document.getElementById('auth-signup-fields').style.display = mode === 'signup' ? 'block' : 'none';
  document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'Sign In →' : 'Create Account →';
  document.getElementById('authErr').textContent = '';
}

function handleAuth() {
  const err = document.getElementById('authErr');
  err.textContent = '';

  if (currentMode === 'login') {
    const u = document.getElementById('li-user').value.trim();
    const p = document.getElementById('li-pass').value;
    if (!u || !p) { err.textContent = 'Enter username and password.'; return; }
    const accounts = JSON.parse(localStorage.getItem('kz_accounts') || '{}');
    if (!accounts[u]) { err.textContent = 'Username not found.'; return; }
    if (accounts[u].password !== btoa(p)) { err.textContent = 'Wrong password.'; return; }
    loginUser(u, accounts[u]);

  } else {
    const u    = document.getElementById('su-user').value.trim().toLowerCase().replace(/\s+/g, '');
    const name = document.getElementById('su-name').value.trim();
    const p    = document.getElementById('su-pass').value;
    if (!u)        { err.textContent = 'Choose a username.'; return; }
    if (u.length < 3) { err.textContent = 'Username must be 3+ characters.'; return; }
    if (!name)     { err.textContent = 'Enter your display name.'; return; }
    if (p.length < 4) { err.textContent = 'Password must be 4+ characters.'; return; }
    const accounts = JSON.parse(localStorage.getItem('kz_accounts') || '{}');
    if (accounts[u]) { err.textContent = 'Username already taken.'; return; }
    const profile = { password: btoa(p), displayName: name, avatar: selectedAvatar, isNew: true };
    accounts[u] = profile;
    localStorage.setItem('kz_accounts', JSON.stringify(accounts));
    loginUser(u, profile);
  }
}

function loginUser(username, profile) {
  currentUser = {
    username,
    displayName: profile.displayName,
    avatar: profile.avatar,
    isNew: profile.isNew || false
  };
  localStorage.setItem('kz_session', JSON.stringify({ username }));

  // clear new flag
  const accounts = JSON.parse(localStorage.getItem('kz_accounts') || '{}');
  if (accounts[username]) {
    accounts[username].isNew = false;
    localStorage.setItem('kz_accounts', JSON.stringify(accounts));
  }

  setupStudioNav();
  if (currentUser.isNew) {
    showScreen('onboard');
  } else {
    initStudio();
    showScreen('studio');
  }
}

function logout() {
  if (playing) togglePlay();
  localStorage.removeItem('kz_session');
  currentUser = null;
  showScreen('auth');
  document.getElementById('authErr').textContent = '';
  document.getElementById('li-user').value = '';
  document.getElementById('li-pass').value = '';
}

function checkSession() {
  const s = localStorage.getItem('kz_session');
  if (!s) return;
  const { username } = JSON.parse(s);
  const accounts = JSON.parse(localStorage.getItem('kz_accounts') || '{}');
  if (accounts[username]) loginUser(username, accounts[username]);
}

function setupStudioNav() {
  document.getElementById('navAvatarEmoji').textContent = currentUser.avatar;
  document.getElementById('menuDispName').textContent   = currentUser.displayName;
  document.getElementById('menuUsername').textContent   = '@' + currentUser.username;
  document.getElementById('onboardName').textContent    = currentUser.displayName;
}

function toggleAvatarMenu() {
  document.getElementById('avatarMenu').classList.toggle('open');
}

document.addEventListener('click', e => {
  if (!document.getElementById('navAvatar').contains(e.target)) {
    document.getElementById('avatarMenu').classList.remove('open');
  }
});

// Enter key on auth inputs
['li-user','li-pass','su-user','su-name','su-pass'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') handleAuth(); });
});


/* ══════════════════════════════════════
   SCREEN NAVIGATION
══════════════════════════════════════ */

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + name).classList.add('active');
  document.getElementById('status').style.display = name === 'studio' ? 'block' : 'none';
}

function enterStudio() { initStudio(); showScreen('studio'); }
function goOnboard()   { showScreen('onboard'); }


/* ══════════════════════════════════════
   AUDIO ENGINE
══════════════════════════════════════ */

let AC = null, master = null;
const chG = {}, chV = {}, chM = {};
const CHS    = ['kick','snare','hihat','clap','piano','guitar','chords','synth','bass'];
const DEF_V  = { kick:.88, snare:.72, hihat:.48, clap:.62, piano:.72, guitar:.68, chords:.55, synth:.62, bass:.7 };

function initAC() {
  if (AC) return;
  AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain();
  master.gain.value = 0.82;
  master.connect(AC.destination);
  CHS.forEach(c => {
    chG[c] = AC.createGain();
    chG[c].connect(master);
    chV[c] = DEF_V[c];
    chG[c].gain.value = DEF_V[c];
    chM[c] = false;
  });
}

function setVol(c, v) {
  chV[c] = parseFloat(v);
  if (!chM[c]) chG[c].gain.value = chV[c];
}

function toggleMute(c, btn) {
  chM[c] = !chM[c];
  btn.classList.toggle('on');
  chG[c].gain.value = chM[c] ? 0 : chV[c];
}

// ── Drum synthesis ──
function playKick(t) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.connect(g); g.connect(chG.kick);
  o.frequency.setValueAtTime(200, t);
  o.frequency.exponentialRampToValueAtTime(40, t + .2);
  g.gain.setValueAtTime(1.2, t);
  g.gain.exponentialRampToValueAtTime(.001, t + .45);
  o.start(t); o.stop(t + .5);
}

function playSnare(t) {
  const o = AC.createOscillator(), og = AC.createGain();
  o.type = 'triangle'; o.frequency.value = 200;
  o.connect(og); og.connect(chG.snare);
  og.gain.setValueAtTime(.5, t);
  og.gain.exponentialRampToValueAtTime(.001, t + .12);
  o.start(t); o.stop(t + .15);
  const buf = AC.createBuffer(1, AC.sampleRate * .25, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = AC.createBufferSource(), ng = AC.createGain(), f = AC.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 3500; f.Q.value = .5;
  s.buffer = buf; s.connect(f); f.connect(ng); ng.connect(chG.snare);
  ng.gain.setValueAtTime(1, t);
  ng.gain.exponentialRampToValueAtTime(.001, t + .22);
  s.start(t); s.stop(t + .25);
}

function playHihat(t) {
  const buf = AC.createBuffer(1, AC.sampleRate * .06, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = 10000;
  s.buffer = buf; s.connect(f); f.connect(g); g.connect(chG.hihat);
  g.gain.setValueAtTime(1, t);
  g.gain.exponentialRampToValueAtTime(.001, t + .05);
  s.start(t); s.stop(t + .07);
}

function playClap(t) {
  for (let i = 0; i < 3; i++) {
    const buf = AC.createBuffer(1, AC.sampleRate * .035, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let j = 0; j < d.length; j++) d[j] = Math.random() * 2 - 1;
    const s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = .7;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(chG.clap);
    g.gain.setValueAtTime(.65, t + i * .014);
    g.gain.exponentialRampToValueAtTime(.001, t + i * .014 + .06);
    s.start(t + i * .014); s.stop(t + i * .014 + .07);
  }
}

// ── Instrument synthesis ──
function playPiano(hz, t) {
  const H = [1,2,3,4,5,6,7], A = [1,.6,.35,.2,.1,.05,.025], D = [1.8,1.2,.8,.5,.3,.18,.1];
  H.forEach((h, i) => {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.value = hz * h;
    o.detune.value = (Math.random() - .5) * 4;
    o.connect(g); g.connect(chG.piano);
    g.gain.setValueAtTime(A[i] * .8, t);
    g.gain.exponentialRampToValueAtTime(.001, t + D[i]);
    o.start(t); o.stop(t + D[i] + .05);
  });
}

function playGuitar(hz, t) {
  const N = Math.max(Math.round(AC.sampleRate / hz), 1);
  const buf = AC.createBuffer(1, N, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < N; i++) d[i] = Math.random() * 2 - 1;
  const src = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 2200;
  src.buffer = buf; src.loop = true;
  src.connect(f); f.connect(g); g.connect(chG.guitar);
  g.gain.setValueAtTime(1, t);
  g.gain.exponentialRampToValueAtTime(.001, t + 2.2);
  src.start(t); src.stop(t + 2.3);
}

function playSynth(hz, t) {
  [0, 7].forEach(det => {
    const o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det;
    f.type = 'lowpass'; f.frequency.value = 1800;
    o.connect(f); f.connect(g); g.connect(chG.synth);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.45, t + .08);
    g.gain.exponentialRampToValueAtTime(.001, t + .88);
    o.start(t); o.stop(t + .95);
  });
}

function playBass(hz, t) {
  const o = AC.createOscillator(), o2 = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = hz;
  o2.type = 'sine';    o2.frequency.value = hz;
  f.type = 'lowpass';  f.frequency.value = 600; f.Q.value = 2;
  o.connect(f); o2.connect(f); f.connect(g); g.connect(chG.bass);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(1, t + .015);
  g.gain.exponentialRampToValueAtTime(.001, t + .55);
  o.start(t); o.stop(t + .6);
  o2.start(t); o2.stop(t + .6);
}

function playChord(freqs, t) {
  freqs.forEach(hz => {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.value = hz;
    o.detune.value = (Math.random() - .5) * 6;
    o.connect(g); g.connect(chG.chords);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.28 / freqs.length, t + .08);
    g.gain.exponentialRampToValueAtTime(.001, t + 1.6);
    o.start(t); o.stop(t + 1.7);
  });
}

// ── FX one-shots ──
const FX_DEFS = [
  { id:'impact', icon:'💥', name:'Impact', color:'#d43030' },
  { id:'ting',   icon:'✨', name:'Ting',   color:'#b87200' },
  { id:'riser',  icon:'📈', name:'Riser',  color:'#287a42' },
  { id:'sweep',  icon:'💨', name:'Sweep',  color:'#1e5cbf' },
  { id:'vinyl',  icon:'📀', name:'Vinyl',  color:'#5838a8' },
  { id:'zap',    icon:'⚡', name:'Zap',    color:'#187868' },
  { id:'bell',   icon:'🔔', name:'Bell',   color:'#b87200' },
  { id:'drop',   icon:'🔽', name:'Drop',   color:'#d43030' },
];

function playFxSound(id, t) {
  const g = AC.createGain();
  g.connect(master);

  if (id === 'impact') {
    const o = AC.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(20, t + .4);
    o.connect(g); g.gain.setValueAtTime(1.5, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .4);
    o.start(t); o.stop(t + .45);

  } else if (id === 'ting') {
    [1,3,5].forEach((h, i) => {
      const o = AC.createOscillator(), og = AC.createGain();
      o.type = 'sine'; o.frequency.value = 1200 * h;
      o.connect(og); og.connect(g);
      og.gain.setValueAtTime(.5 / (i + 1), t);
      og.gain.exponentialRampToValueAtTime(.001, t + .8 / (i + 1));
      o.start(t); o.stop(t + .85);
    });
    g.gain.value = 1;

  } else if (id === 'riser') {
    const o = AC.createOscillator(), f = AC.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(1200, t + 1.5);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + 1.5);
    o.connect(f); f.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(.6, t + 1.4);
    g.gain.exponentialRampToValueAtTime(.001, t + 1.5);
    o.start(t); o.stop(t + 1.6);

  } else if (id === 'sweep') {
    const buf = AC.createBuffer(1, AC.sampleRate * .8, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = AC.createBufferSource(), f = AC.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(4000, t);
    f.frequency.exponentialRampToValueAtTime(200, t + .8);
    f.Q.value = 2;
    s.buffer = buf; s.connect(f); f.connect(g);
    g.gain.setValueAtTime(.7, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .8);
    s.start(t); s.stop(t + .85);

  } else if (id === 'vinyl') {
    const buf = AC.createBuffer(1, AC.sampleRate * .3, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (AC.sampleRate * .05));
    const s = AC.createBufferSource(), f = AC.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 3000;
    s.buffer = buf; s.connect(f); f.connect(g);
    g.gain.value = .5;
    s.start(t); s.stop(t + .35);

  } else if (id === 'zap') {
    const o = AC.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(800, t);
    o.frequency.exponentialRampToValueAtTime(50, t + .15);
    o.connect(g);
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .15);
    o.start(t); o.stop(t + .18);

  } else if (id === 'bell') {
    [1, 2.756, 5.404].forEach((h, i) => {
      const o = AC.createOscillator(), og = AC.createGain();
      o.type = 'sine'; o.frequency.value = 440 * h;
      o.connect(og); og.connect(g);
      og.gain.setValueAtTime(.6 / (i + 1), t);
      og.gain.exponentialRampToValueAtTime(.001, t + 2 / (i + 1));
      o.start(t); o.stop(t + 2.1);
    });
    g.gain.value = 1;

  } else if (id === 'drop') {
    const o = AC.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(600, t);
    o.frequency.exponentialRampToValueAtTime(30, t + .6);
    o.connect(g);
    g.gain.setValueAtTime(1.2, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .6);
    o.start(t); o.stop(t + .65);
  }
}


/* ══════════════════════════════════════
   NOTE / INSTRUMENT SYSTEM
══════════════════════════════════════ */

const BASE = {
  C:261.63, D:293.66, E:329.63, F:349.23, G:392, A:440, B:493.88,
  'C#':277.18, Eb:311.13, 'F#':369.99, Ab:415.3, Bb:466.16
};
function getHz(n, oct) { return BASE[n] * Math.pow(2, oct - 4); }

const INST_DEF = {
  piano: {
    color: 'piano-on', defaultOct: 4,
    rows: [
      {note:'C',label:'C',sub:'Do'},{note:'D',label:'D',sub:'Re'},{note:'E',label:'E',sub:'Mi'},
      {note:'F',label:'F',sub:'Fa'},{note:'G',label:'G',sub:'Sol'},{note:'A',label:'A',sub:'La'},
      {note:'B',label:'B',sub:'Si'},{note:'C#',label:'C#',sub:''},{note:'Eb',label:'Eb',sub:''},
      {note:'F#',label:'F#',sub:''},{note:'Ab',label:'Ab',sub:''},{note:'Bb',label:'Bb',sub:''}
    ],
    playFn: (n, oct, t) => playPiano(getHz(n, oct), t)
  },
  guitar: {
    color: 'guitar-on', defaultOct: 3,
    rows: [
      {note:'E',label:'E',sub:'Low E'},{note:'A',label:'A',sub:''},{note:'D',label:'D',sub:''},
      {note:'G',label:'G',sub:''},{note:'B',label:'B',sub:''},{note:'C',label:'C',sub:''},
      {note:'F',label:'F',sub:''},{note:'F#',label:'F#',sub:''}
    ],
    playFn: (n, oct, t) => playGuitar(getHz(n, oct), t)
  },
  synth: {
    color: 'synth-on', defaultOct: 4,
    rows: [
      {note:'C',label:'C',sub:''},{note:'D',label:'D',sub:''},{note:'E',label:'E',sub:''},
      {note:'F',label:'F',sub:''},{note:'G',label:'G',sub:''},{note:'A',label:'A',sub:''},
      {note:'B',label:'B',sub:''},{note:'C#',label:'C#',sub:''}
    ],
    playFn: (n, oct, t) => playSynth(getHz(n, oct), t)
  },
  bass: {
    color: 'bass-on', defaultOct: 2,
    rows: [
      {note:'C',label:'C',sub:''},{note:'E',label:'E',sub:''},{note:'G',label:'G',sub:''},
      {note:'A',label:'A',sub:''},{note:'Bb',label:'Bb',sub:''},{note:'D',label:'D',sub:''},
      {note:'F',label:'F',sub:''},{note:'B',label:'B',sub:''}
    ],
    playFn: (n, oct, t) => playBass(getHz(n, oct), t)
  }
};

const CHORDS = [
  {n:'C',     vibe:'Happy',  feel:'bright & uplifting',   notes:['C','E','G']},
  {n:'Am',    vibe:'Sad',    feel:'emotional & deep',     notes:['A','C','E']},
  {n:'F',     vibe:'Warm',   feel:'smooth & full',        notes:['F','A','C']},
  {n:'G',     vibe:'Hopeful',feel:'building tension',     notes:['G','B','D']},
  {n:'Em',    vibe:'Dark',   feel:'mysterious & moody',   notes:['E','G','B']},
  {n:'Dm',    vibe:'Tense',  feel:'anxious & dramatic',   notes:['D','F','A']},
  {n:'Cmaj7', vibe:'Dreamy', feel:'soft & floating',      notes:['C','E','G','B']},
  {n:'Am7',   vibe:'Chill',  feel:'relaxed & easy',       notes:['A','C','E','G']},
  {n:'Fmaj7', vibe:'Sweet',  feel:'gentle & romantic',    notes:['F','A','C','E']},
  {n:'G7',    vibe:'Groovy', feel:'funky & moving',       notes:['G','B','D','F']},
  {n:'Dm7',   vibe:'Jazzy',  feel:'sophisticated',        notes:['D','F','A','C']},
  {n:'Em7',   vibe:'Float',  feel:'airy & open',          notes:['E','G','B','D']}
];

const STEPS = 16;
let noteSeq  = { piano:{}, guitar:{}, synth:{}, bass:{} };
let chordSeq = new Array(STEPS).fill(-1);
let instOct  = { piano:4, guitar:3, synth:4, bass:2 };
let selectedChord = -1;

function buildNoteGrid(ch) {
  const def  = INST_DEF[ch];
  const wrap = document.getElementById(ch + '-wrap');
  wrap.innerHTML = '';

  // octave + action row
  const octWrap = document.createElement('div');
  octWrap.className = 'row oct-row';
  octWrap.style.marginBottom = '10px';
  const octLabel = document.createElement('span');
  octLabel.className = 'lbl';
  octLabel.style.marginRight = '4px';
  octLabel.textContent = 'Octave';
  octWrap.appendChild(octLabel);

  [1,2,3,4,5].forEach(o => {
    const b = document.createElement('button');
    b.className = 'oct-btn' + (o === def.defaultOct ? ' active' : '');
    b.textContent = 'Oct ' + o;
    b.onclick = () => {
      instOct[ch] = o;
      octWrap.querySelectorAll('.oct-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      autoSave();
    };
    octWrap.appendChild(b);
  });

  const prev = document.createElement('button');
  prev.className = 'btn';
  prev.style.marginLeft = 'auto';
  prev.textContent = '▶ Preview';
  prev.onclick = () => previewInst(ch);
  octWrap.appendChild(prev);

  const clr = document.createElement('button');
  clr.className = 'btn danger';
  clr.textContent = '✕ Clear';
  clr.onclick = () => clearInst(ch);
  octWrap.appendChild(clr);

  wrap.appendChild(octWrap);

  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.style.margin = '0 0 10px';
  hint.textContent = 'Click a note name to hear it. Click squares to place notes. Press Play to hear the loop.';
  wrap.appendChild(hint);

  // grid
  const grid = document.createElement('div');
  grid.className = 'note-grid';
  grid.id = ch + '-grid';

  // header row (beat numbers)
  const hdr = document.createElement('div');
  hdr.className = 'note-row';
  const sp = document.createElement('div');
  sp.style.cssText = 'width:52px;flex-shrink:0;';
  hdr.appendChild(sp);

  for (let i = 0; i < STEPS; i++) {
    if (i > 0 && i % 4 === 0) {
      const gp = document.createElement('div');
      gp.className = 'g4';
      hdr.appendChild(gp);
    }
    const lbl = document.createElement('div');
    lbl.style.cssText = 'flex:1;text-align:center;font-size:8px;color:var(--muted);';
    lbl.textContent = i + 1;
    hdr.appendChild(lbl);
  }
  grid.appendChild(hdr);

  // note rows
  def.rows.forEach((row, ri) => {
    noteSeq[ch][ri] = new Array(STEPS).fill(false);
    const rowEl = document.createElement('div');
    rowEl.className = 'note-row';

    const lbl = document.createElement('div');
    lbl.className = 'note-lbl';
    lbl.innerHTML = `<span class="nn">${row.label}</span>${row.sub ? `<span class="nh">${row.sub}</span>` : ''}`;
    lbl.onclick = () => { AC.resume(); def.playFn(row.note, instOct[ch], AC.currentTime); };
    rowEl.appendChild(lbl);

    for (let si = 0; si < STEPS; si++) {
      if (si > 0 && si % 4 === 0) {
        const gp = document.createElement('div');
        gp.className = 'g4';
        rowEl.appendChild(gp);
      }
      const btn = document.createElement('button');
      btn.className = 'nstep';
      btn.dataset.r = ri;
      btn.dataset.s = si;
      btn.onclick = () => {
        AC.resume();
        noteSeq[ch][ri][si] = !noteSeq[ch][ri][si];
        btn.classList.toggle('on');
        if (noteSeq[ch][ri][si]) {
          btn.classList.add(def.color);
          def.playFn(row.note, instOct[ch], AC.currentTime);
        } else {
          btn.classList.remove(def.color);
        }
        autoSave();
      };
      rowEl.appendChild(btn);
    }
    grid.appendChild(rowEl);
  });

  wrap.appendChild(grid);
}

function buildChordsUI() {
  const wrap = document.getElementById('chords-wrap');
  wrap.innerHTML = '';

  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.style.marginBottom = '12px';
  hint.textContent = 'Click a chord to hear it and select it. Then click beat numbers below to place it.';
  wrap.appendChild(hint);

  const grid = document.createElement('div');
  grid.className = 'chord-grid';

  CHORDS.forEach((c, ci) => {
    const btn = document.createElement('button');
    btn.className = 'chord-btn';
    btn.id = 'chord-btn-' + ci;
    btn.innerHTML = `<span class="cn">${c.n}</span><span class="cv">${c.vibe}</span><span class="ce">${c.feel}</span>`;
    btn.onclick = () => {
      AC.resume();
      playChord(c.notes.map(n => getHz(n, 3)), AC.currentTime);
      document.querySelectorAll('.chord-btn').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      selectedChord = ci;
      setStatus('"' + c.n + '" selected — click beat numbers below to place it');
    };
    grid.appendChild(btn);
  });

  wrap.appendChild(grid);

  const pl = document.createElement('p');
  pl.className = 'lbl';
  pl.style.margin = '12px 0 8px';
  pl.textContent = 'Place on beats →';
  wrap.appendChild(pl);

  const beatRow = document.createElement('div');
  beatRow.className = 'beat-sel-row';
  beatRow.id = 'chord-beat-row';

  for (let i = 0; i < STEPS; i++) {
    const b = document.createElement('button');
    b.className = 'beat-btn';
    b.dataset.s = i;
    b.textContent = i + 1;
    b.onclick = () => {
      if (selectedChord < 0) { setStatus('Pick a chord first'); return; }
      if (chordSeq[i] === selectedChord) {
        chordSeq[i] = -1;
        b.classList.remove('sel');
        b.textContent = i + 1;
      } else {
        chordSeq[i] = selectedChord;
        b.classList.add('sel');
        b.textContent = CHORDS[selectedChord].n;
      }
      autoSave();
    };
    beatRow.appendChild(b);
  }

  wrap.appendChild(beatRow);

  const clr = document.createElement('button');
  clr.className = 'btn danger';
  clr.style.marginTop = '8px';
  clr.textContent = '✕ Clear chords';
  clr.onclick = () => {
    chordSeq.fill(-1);
    document.querySelectorAll('#chord-beat-row .beat-btn').forEach((b, i) => {
      b.classList.remove('sel');
      b.textContent = i + 1;
    });
    autoSave();
  };
  wrap.appendChild(clr);
}

function clearInst(ch) {
  INST_DEF[ch].rows.forEach((_, ri) => { noteSeq[ch][ri] = new Array(STEPS).fill(false); });
  document.querySelectorAll('#' + ch + '-grid .nstep').forEach(b => b.classList.remove('on', INST_DEF[ch].color));
}

function previewInst(ch) {
  AC.resume();
  const def = INST_DEF[ch];
  let delay = 0;
  def.rows.forEach((row, ri) => {
    noteSeq[ch][ri].forEach((on, si) => {
      if (on) {
        setTimeout(() => def.playFn(row.note, instOct[ch], AC.currentTime), delay);
        delay += 180;
      }
    });
  });
}

function clearAllNotes() {
  ['piano','guitar','synth','bass'].forEach(clearInst);
  chordSeq.fill(-1);
  Object.keys(drumSeq).forEach(ch => {
    drumSeq[ch] = new Array(STEPS).fill(false);
    document.querySelectorAll('#seq-' + ch + ' .dstep').forEach(b => b.classList.remove('on'));
  });
  setStatus('all notes cleared');
  autoSave();
}


/* ══════════════════════════════════════
   DRUMS
══════════════════════════════════════ */

let drumSeq = {
  kick:  new Array(STEPS).fill(false),
  snare: new Array(STEPS).fill(false),
  hihat: new Array(STEPS).fill(false),
  clap:  new Array(STEPS).fill(false)
};

function buildDrumSeq(ch) {
  const wrap = document.getElementById('seq-' + ch);
  wrap.innerHTML = '';
  for (let i = 0; i < STEPS; i++) {
    if (i > 0 && i % 4 === 0) {
      const g = document.createElement('div');
      g.className = 'g4';
      wrap.appendChild(g);
    }
    const b = document.createElement('button');
    b.className = 'dstep';
    b.dataset.i = i;
    b.onclick = () => {
      drumSeq[ch][i] = !drumSeq[ch][i];
      b.classList.toggle('on');
      autoSave();
    };
    wrap.appendChild(b);
  }
}


/* ══════════════════════════════════════
   PLAYBACK ENGINE
══════════════════════════════════════ */

let playing = false, curStep = 0, bpm = 90, nextT = 0, timerId = null;
let dotsEl;
const LOOK = .1, INTV = 25;

function setBpm(v) {
  bpm = parseInt(v);
  document.getElementById('bpmVal').textContent = v;
  autoSave();
}

function sDur()    { return 60 / bpm / 4; }
function loopDur() { return sDur() * STEPS; }

function schedStep(s, t) {
  if (drumSeq.kick[s])  playKick(t);
  if (drumSeq.snare[s]) playSnare(t);
  if (drumSeq.hihat[s]) playHihat(t);
  if (drumSeq.clap[s])  playClap(t);

  ['piano','guitar','synth','bass'].forEach(ch => {
    INST_DEF[ch].rows.forEach((row, ri) => {
      if (noteSeq[ch][ri] && noteSeq[ch][ri][s]) INST_DEF[ch].playFn(row.note, instOct[ch], t);
    });
  });

  if (chordSeq[s] >= 0) playChord(CHORDS[chordSeq[s]].notes.map(n => getHz(n, 3)), t);

  const delay = Math.max(0, (t - AC.currentTime) * 1000);
  setTimeout(() => {
    if (dotsEl) dotsEl.querySelectorAll('.sdot').forEach((d, i) => d.classList.toggle('lit', i === s));
    document.querySelectorAll('.dstep').forEach(el => el.classList.remove('now'));
    document.querySelectorAll('.dstep[data-i="' + s + '"]').forEach(el => el.classList.add('now'));
    document.querySelectorAll('.nstep').forEach(el => el.classList.remove('now'));
    document.querySelectorAll('.nstep[data-s="' + s + '"]').forEach(el => el.classList.add('now'));
    document.querySelectorAll('#chord-beat-row .beat-btn').forEach((b, i) => b.classList.toggle('now', i === s));
  }, delay);
}

function tick() {
  while (nextT < AC.currentTime + LOOK) {
    schedStep(curStep, nextT);
    nextT += sDur();
    curStep = (curStep + 1) % STEPS;
  }
  timerId = setTimeout(tick, INTV);
}

function togglePlay() {
  initAC();
  AC.resume().then(() => {
    playing = !playing;
    if (playing) {
      curStep = 0;
      nextT = AC.currentTime + .05;
      document.getElementById('playIcon').style.display  = 'none';
      document.getElementById('pauseBar1').style.display = '';
      document.getElementById('pauseBar2').style.display = '';
      setStatus('playing — click squares to add notes live');
      tick();
    } else {
      clearTimeout(timerId);
      playing = false;
      document.getElementById('playIcon').style.display  = '';
      document.getElementById('pauseBar1').style.display = 'none';
      document.getElementById('pauseBar2').style.display = 'none';
      setStatus('stopped');
      if (dotsEl) dotsEl.querySelectorAll('.sdot').forEach(d => d.classList.remove('lit'));
    }
  });
}


/* ══════════════════════════════════════
   SAVE / LOAD LOOPS (Beat Lab)
══════════════════════════════════════ */

let savedTracks = [];
const TRACK_COLORS = ['#1e5cbf','#287a42','#b87200','#5838a8','#b83818','#187868','#804818','#603080'];

function captureCurrentState() {
  return {
    drumSeq:  JSON.parse(JSON.stringify(drumSeq)),
    noteSeq:  JSON.parse(JSON.stringify(noteSeq)),
    chordSeq: [...chordSeq],
    instOct:  { ...instOct },
    bpm
  };
}

function saveTrack() {
  const name = document.getElementById('trackNameInput').value.trim();
  if (!name) { setStatus('enter a loop name first'); document.getElementById('trackNameInput').focus(); return; }
  const track = {
    id: Date.now(),
    name,
    state: captureCurrentState(),
    color: TRACK_COLORS[savedTracks.length % TRACK_COLORS.length]
  };
  savedTracks.push(track);
  document.getElementById('trackNameInput').value = '';
  renderSavedLoops();
  renderLoopsSidebar();
  autoSave();
  setStatus('"' + name + '" saved! Head to Arrange to place it in your song.');
}

function renderSavedLoops() {
  const list = document.getElementById('savedLoopsList');
  list.innerHTML = '';
  savedTracks.forEach((t, ti) => {
    const item = document.createElement('div');
    item.className = 'saved-loop-item';
    item.style.borderLeftColor = t.color;
    item.innerHTML = `
      <div class="sli-name">${t.name}</div>
      <div class="sli-meta">BPM ${t.state.bpm}</div>
      <button class="btn" onclick="loadTrack(${ti})" style="font-size:9px;padding:4px 10px">Load</button>
      <button class="btn danger" onclick="deleteTrack(${ti})" style="font-size:9px;padding:4px 8px">✕</button>
    `;
    list.appendChild(item);
  });
}

function loadTrack(ti) {
  const t = savedTracks[ti];

  Object.keys(t.state.drumSeq).forEach(ch => {
    t.state.drumSeq[ch].forEach((on, i) => {
      drumSeq[ch][i] = on;
      const btn = document.querySelector('#seq-' + ch + ' .dstep[data-i="' + i + '"]');
      if (btn) btn.classList.toggle('on', on);
    });
  });

  Object.keys(t.state.noteSeq).forEach(ch => {
    Object.keys(t.state.noteSeq[ch]).forEach(ri => {
      t.state.noteSeq[ch][ri].forEach((on, si) => {
        noteSeq[ch][ri][si] = on;
        const btn = document.querySelector('#' + ch + '-grid .nstep[data-r="' + ri + '"][data-s="' + si + '"]');
        if (btn) {
          btn.classList.toggle('on', on);
          if (on) btn.classList.add(INST_DEF[ch].color);
          else    btn.classList.remove(INST_DEF[ch].color);
        }
      });
    });
  });

  t.state.chordSeq.forEach((ci, si) => {
    chordSeq[si] = ci;
    const btn = document.querySelector('#chord-beat-row .beat-btn[data-s="' + si + '"]');
    if (btn) {
      if (ci >= 0) { btn.classList.add('sel'); btn.textContent = CHORDS[ci].n; }
      else         { btn.classList.remove('sel'); btn.textContent = si + 1; }
    }
  });

  Object.keys(t.state.instOct).forEach(ch => { instOct[ch] = t.state.instOct[ch]; });
  bpm = t.state.bpm;
  document.getElementById('bpmSlider').value   = bpm;
  document.getElementById('bpmVal').textContent = bpm;
  setStatus('"' + t.name + '" loaded into Beat Lab');
}

function deleteTrack(ti) {
  savedTracks.splice(ti, 1);
  renderSavedLoops();
  renderLoopsSidebar();
  renderArrSections();
  autoSave();
  setStatus('loop deleted');
}


/* ══════════════════════════════════════
   STAGE 2 — ARRANGE
══════════════════════════════════════ */

let arrSections   = [];   // [{name, loops:[trackIdx], fx:[{id,label,icon,color}], reps:1}]
let selectedLoopIdx = -1;
let selectedFxId    = null;

function renderLoopsSidebar() {
  const sb    = document.getElementById('loopsSidebar');
  const noMsg = document.getElementById('noLoopsMsg');
  if (savedTracks.length === 0) { if (noMsg) noMsg.style.display = 'block'; return; }
  if (noMsg) noMsg.style.display = 'none';
  Array.from(sb.children).forEach(el => { if (el.id !== 'noLoopsMsg') el.remove(); });

  savedTracks.forEach((t, ti) => {
    const chip = document.createElement('div');
    chip.className = 'loop-chip' + (ti === selectedLoopIdx ? ' active-chip' : '');
    chip.style.borderLeftColor = t.color;
    chip.innerHTML = `<div class="lc-name">${t.name}</div><div class="lc-meta">BPM ${t.state.bpm}</div>`;
    chip.onclick = () => {
      selectedLoopIdx = ti;
      document.querySelectorAll('.loop-chip').forEach(c => c.classList.remove('active-chip'));
      chip.classList.add('active-chip');
      setStatus('"' + t.name + '" selected — click "+ Add Loop" on a section');
    };
    sb.appendChild(chip);
  });
}

function buildFxSelector() {
  const sel = document.getElementById('fxSelector');
  sel.innerHTML = '';
  FX_DEFS.forEach(fx => {
    const p = document.createElement('button');
    p.className = 'fx-pill' + (selectedFxId === fx.id ? ' sel' : '');
    p.textContent = fx.icon + ' ' + fx.name;
    p.type = 'button';
    p.onclick = () => {
      initAC(); AC.resume();
      playFxSound(fx.id, AC.currentTime);
      selectedFxId = fx.id;
      document.querySelectorAll('.fx-pill').forEach(x => x.classList.remove('sel'));
      p.classList.add('sel');
      setStatus('"' + fx.name + '" selected — click "+ FX" on any section to place it');
    };
    sel.appendChild(p);
  });
}

function addArrSection() {
  const presets = ['Intro','Verse','Chorus','Pre-Chorus','Bridge','Outro','Drop','Hook','Breakdown','Coda'];
  const used    = arrSections.map(s => s.name);
  let   name    = 'Section ' + (arrSections.length + 1);
  for (const n of presets) { if (!used.includes(n)) { name = n; break; } }
  arrSections.push({ name, loops: [], fx: [], reps: 1 });
  renderArrSections();
  autoSave();
}

function renderArrSections() {
  const cont = document.getElementById('arrSections');
  cont.innerHTML = '';

  arrSections.forEach((sec, si) => {
    const el = document.createElement('div');
    el.className = 'arr-section';

    // ── header ──
    const hdr = document.createElement('div');
    hdr.className = 'arr-section-header';

    const nameIn = document.createElement('input');
    nameIn.className = 'arr-section-name';
    nameIn.value = sec.name;
    nameIn.oninput = () => { sec.name = nameIn.value; autoSave(); };

    const repsWrap = document.createElement('div');
    repsWrap.className = 'arr-reps';
    const rLabel  = document.createElement('span');
    rLabel.textContent = '×';
    const repIn   = document.createElement('input');
    repIn.type = 'number'; repIn.min = 1; repIn.max = 16; repIn.value = sec.reps;
    repIn.oninput = () => { sec.reps = Math.max(1, parseInt(repIn.value) || 1); autoSave(); };
    const rWord   = document.createElement('span');
    rWord.style.fontSize = '9px';
    rWord.textContent = 'loops';
    repsWrap.appendChild(rLabel);
    repsWrap.appendChild(repIn);
    repsWrap.appendChild(rWord);

    const addBtn = document.createElement('button');
    addBtn.className = 'btn';
    addBtn.style.cssText = 'font-size:9px;padding:3px 10px;';
    addBtn.textContent = '+ Add Loop';
    addBtn.onclick = () => {
      if (selectedLoopIdx < 0) { setStatus('Select a loop from the left first'); return; }
      sec.loops.push(selectedLoopIdx);
      renderArrSections();
      autoSave();
      setStatus('"' + savedTracks[selectedLoopIdx].name + '" added to ' + sec.name);
    };

    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.style.cssText = 'font-size:9px;padding:3px 8px;';
    delBtn.textContent = '✕';
    delBtn.onclick = () => { arrSections.splice(si, 1); renderArrSections(); autoSave(); };

    hdr.appendChild(nameIn);
    hdr.appendChild(repsWrap);
    hdr.appendChild(addBtn);
    hdr.appendChild(delBtn);

    // ── body ──
    const body   = document.createElement('div');
    body.className = 'arr-section-body';

    const blocks = document.createElement('div');
    blocks.className = 'arr-blocks';

    if (sec.loops.length === 0) {
      const ph = document.createElement('div');
      ph.className = 'arr-drop-hint';
      ph.textContent = 'select a loop → click "+ Add Loop"';
      blocks.appendChild(ph);
    }

    sec.loops.forEach((li, bi) => {
      const t = savedTracks[li];
      if (!t) return;
      const block = document.createElement('div');
      block.className = 'arr-block';
      block.style.background = t.color;
      const xBtn = document.createElement('span');
      xBtn.className = 'ab-x';
      xBtn.title = 'remove';
      xBtn.textContent = '×';
      xBtn.onclick = e => {
        e.stopPropagation();
        sec.loops.splice(bi, 1);
        renderArrSections();
        autoSave();
      };
      block.textContent = t.name;
      block.appendChild(xBtn);
      blocks.appendChild(block);
    });

    // ── fx bar ──
    const fxBar = document.createElement('div');
    fxBar.className = 'arr-fx-bar';

    const fxAddBtn = document.createElement('button');
    fxAddBtn.type = 'button';
    fxAddBtn.style.cssText = 'font-size:9px;font-family:inherit;border:1px dashed var(--border);border-radius:20px;padding:3px 10px;background:none;color:var(--muted);cursor:pointer;';
    fxAddBtn.textContent = '+ FX';
    fxAddBtn.onclick = () => {
      if (!selectedFxId) { setStatus('Select an FX sound from the bar above first'); return; }
      const fxDef = FX_DEFS.find(f => f.id === selectedFxId);
      if (!fxDef) return;
      sec.fx.push({ id: fxDef.id, label: fxDef.name, icon: fxDef.icon, color: fxDef.color });
      renderArrSections();
      autoSave();
      initAC(); AC.resume();
      playFxSound(selectedFxId, AC.currentTime);
    };
    fxBar.appendChild(fxAddBtn);

    sec.fx.forEach((fx, fi) => {
      const chip = document.createElement('div');
      chip.className = 'arr-fx-chip';
      chip.title = 'click to remove';
      const dot = document.createElement('span');
      dot.className = 'arr-fx-dot';
      dot.style.background = fx.color;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(fx.icon + ' ' + fx.label));
      chip.onclick = () => { sec.fx.splice(fi, 1); renderArrSections(); autoSave(); };
      fxBar.appendChild(chip);
    });

    body.appendChild(blocks);
    body.appendChild(fxBar);
    el.appendChild(hdr);
    el.appendChild(body);
    cont.appendChild(el);
  });
}

let arrPlaying = false, arrPlayTimers = [];

function arrPlay() {
  if (arrSections.length === 0) { setStatus('Add sections in Arrange first'); return; }
  initAC(); AC.resume();
  arrPlaying = true;
  arrPlayTimers.forEach(clearTimeout);
  arrPlayTimers = [];
  let offset = 0;

  arrSections.forEach(sec => {
    for (let r = 0; r < sec.reps; r++) {
      sec.loops.forEach(li => {
        const t = savedTracks[li];
        if (!t) return;
        const tid = setTimeout(() => {
          if (!arrPlaying) return;
          loadTrack(li);
          if (!playing) togglePlay();
          setStatus('▶ ' + sec.name + ': ' + t.name);
        }, offset * 1000);
        arrPlayTimers.push(tid);
        offset += loopDur();
      });
      sec.fx.forEach(fx => {
        const ftid = setTimeout(() => {
          if (!arrPlaying) return;
          initAC(); AC.resume();
          playFxSound(fx.id, AC.currentTime);
        }, offset * 500);
        arrPlayTimers.push(ftid);
      });
    }
  });
}

function arrStop() {
  arrPlaying = false;
  arrPlayTimers.forEach(clearTimeout);
  arrPlayTimers = [];
  if (playing) togglePlay();
  setStatus('arrangement stopped');
}


/* ══════════════════════════════════════
   STAGE 3 — LAYER (Vocals + Import)
══════════════════════════════════════ */

let vocalRecording = false, vocalRecorder = null, vocalChunks = [];
let vocalTakes     = [], recInterval = null, recSecs = 0;
let importedAudio  = [];

async function toggleVocalRec() {
  initAC();
  const btn = document.getElementById('vocalRecBtn');

  if (!vocalRecording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      vocalChunks  = [];
      vocalRecorder = new MediaRecorder(stream);
      vocalRecorder.ondataavailable = e => vocalChunks.push(e.data);
      vocalRecorder.onstop = () => {
        const blob = new Blob(vocalChunks, { type: 'audio/webm' });
        const url  = URL.createObjectURL(blob);
        vocalTakes.push({ url, blob, name: 'Take ' + (vocalTakes.length + 1), time: new Date().toLocaleTimeString() });
        renderVocalTakes();
        stream.getTracks().forEach(t => t.stop());
        btn.className   = 'rec-btn';
        btn.textContent = '● Record';
        clearInterval(recInterval);
        document.getElementById('recTimer').textContent = '';
        setStatus('take saved — press ▶ to listen back');
      };
      vocalRecorder.start();
      vocalRecording  = true;
      btn.className   = 'rec-btn recording';
      btn.textContent = '■ Stop';
      recSecs = 0;
      recInterval = setInterval(() => {
        recSecs++;
        document.getElementById('recTimer').textContent = recSecs + 's';
      }, 1000);
      if (!playing) togglePlay();
      setStatus('recording — sing, rap, hum. press ■ Stop when done');
    } catch (e) {
      setStatus('mic access denied — allow microphone in browser settings');
    }
  } else {
    vocalRecorder.stop();
    vocalRecording = false;
  }
}

function renderVocalTakes() {
  const list = document.getElementById('vocalTracks');
  list.innerHTML = '';
  if (vocalTakes.length === 0) {
    list.innerHTML = '<p style="font-size:10px;color:var(--muted);text-align:center;padding:16px">No takes yet</p>';
    return;
  }
  vocalTakes.forEach((take, ti) => {
    const row  = document.createElement('div');
    row.className = 'vocal-track';
    const wave = Array(40).fill(0).map(() =>
      '<div class="vt-bar" style="height:' + Math.round(Math.random() * 28 + 4) + 'px"></div>'
    ).join('');
    row.innerHTML = `
      <div class="vt-name">${take.name}<br><span style="font-size:9px;color:var(--muted)">${take.time}</span></div>
      <div class="vt-wave">${wave}</div>
      <button class="btn" onclick="playTake(${ti})">▶</button>
      <button class="btn danger" onclick="deleteTake(${ti})">✕</button>
    `;
    list.appendChild(row);
  });
}

function playTake(ti)   { initAC(); AC.resume(); new Audio(vocalTakes[ti].url).play(); setStatus('playing: ' + vocalTakes[ti].name); }
function deleteTake(ti) { vocalTakes.splice(ti, 1); renderVocalTakes(); }
function playVocals()   { if (vocalTakes.length === 0) { setStatus('no takes yet'); return; } playTake(0); }
function clearVocals()  { vocalTakes = []; renderVocalTakes(); }

function handleImport(input) {
  Array.from(input.files).forEach(file => {
    const url = URL.createObjectURL(file);
    importedAudio.push({ name: file.name.replace(/\.[^.]+$/, ''), url });
    renderImported();
    setStatus('"' + file.name + '" imported');
  });
  input.value = '';
}

function renderImported() {
  const list = document.getElementById('importedList');
  list.innerHTML = '';
  importedAudio.forEach((s, si) => {
    const item = document.createElement('div');
    item.className = 'imported-item';
    item.innerHTML = `
      <span style="font-size:16px">🎵</span>
      <span class="ii-name">${s.name}</span>
      <button class="btn" onclick="playImported(${si})" style="font-size:9px;padding:4px 10px">▶</button>
      <button class="btn danger" onclick="removeImported(${si})" style="font-size:9px;padding:4px 8px">✕</button>
    `;
    list.appendChild(item);
  });
}

function playImported(si)   { new Audio(importedAudio[si].url).play(); }
function removeImported(si) { importedAudio.splice(si, 1); renderImported(); }


/* ══════════════════════════════════════
   STAGE 4 — EXPORT
══════════════════════════════════════ */

let exportType = 'beat';

function selExport(type, card) {
  exportType = type;
  document.querySelectorAll('.export-card').forEach(c => c.classList.remove('sel'));
  card.classList.add('sel');
}

function startExport() {
  initAC();
  const prog = document.getElementById('exportProgress');
  const bar  = document.getElementById('exportBar');
  const log  = document.getElementById('exportLog');

  prog.style.display = 'block';
  bar.style.width    = '0';
  log.textContent    = 'Setting up…';

  const dest     = AC.createMediaStreamDestination();
  master.connect(dest);
  const recorder = new MediaRecorder(dest.stream);
  const chunks   = [];

  recorder.ondataavailable = e => chunks.push(e.data);
  recorder.onstop = () => {
    master.disconnect(dest);
    const blob = new Blob(chunks, { type: 'audio/webm' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    const names = { beat:'beat-loop', arr:'arrangement', full:'full-song', vocals:'vocals' };
    a.download = 'kompoz-' + names[exportType] + '-' + Date.now() + '.webm';
    a.click();
    URL.revokeObjectURL(url);
    bar.style.width  = '100%';
    log.textContent  = 'Download started ✓';
    setStatus('export complete — check your downloads folder');
    setTimeout(() => { prog.style.display = 'none'; }, 3000);
  };

  recorder.start();
  log.textContent = 'Recording…';

  let duration = 4;
  if (exportType === 'arr' || exportType === 'full') {
    let total = 0;
    arrSections.forEach(sec => { total += (sec.loops.length || 1) * loopDur() * sec.reps; });
    duration = Math.max(4, Math.min(total, 120));
  }

  if (exportType === 'vocals' && vocalTakes.length > 0) {
    vocalTakes.forEach(t => new Audio(t.url).play());
    duration = 10;
  } else {
    if (exportType === 'beat' || exportType === 'arr' || exportType === 'full') {
      if (!playing) togglePlay();
    }
    if (exportType === 'full' && vocalTakes.length > 0) {
      setTimeout(() => vocalTakes.forEach(t => new Audio(t.url).play()), 500);
    }
  }

  let elapsed = 0;
  const interval = setInterval(() => {
    elapsed += 0.2;
    bar.style.width  = Math.min(elapsed / duration * 100, 95) + '%';
    log.textContent  = 'Recording… ' + Math.round(elapsed) + 's / ' + Math.round(duration) + 's';
  }, 200);

  setTimeout(() => {
    clearInterval(interval);
    if (playing) togglePlay();
    recorder.stop();
  }, duration * 1000);
}


/* ══════════════════════════════════════
   AUTOSAVE (localStorage per user)
══════════════════════════════════════ */

let saveTimer = null;

function autoSave() {
  if (!currentUser) return;
  const dot = document.getElementById('saveDot');
  dot.classList.add('saving');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = {
      savedTracks,
      arrSections,
      lyrics:     document.getElementById('lyricsBox').value,
      bpm,
      drumSeq:    JSON.parse(JSON.stringify(drumSeq)),
      noteSeq:    JSON.parse(JSON.stringify(noteSeq)),
      chordSeq:   [...chordSeq],
      instOct:    { ...instOct },
      exportType
    };
    localStorage.setItem('kz_session_data_' + currentUser.username, JSON.stringify(data));
    dot.classList.remove('saving');
  }, 600);
}

function loadSavedSession() {
  if (!currentUser) return;
  const raw = localStorage.getItem('kz_session_data_' + currentUser.username);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    if (data.savedTracks) savedTracks = data.savedTracks;
    if (data.arrSections) arrSections = data.arrSections;
    if (data.lyrics)      document.getElementById('lyricsBox').value = data.lyrics;
    if (data.bpm) {
      bpm = data.bpm;
      document.getElementById('bpmSlider').value   = bpm;
      document.getElementById('bpmVal').textContent = bpm;
    }
    if (data.instOct) Object.assign(instOct, data.instOct);
    if (data.drumSeq) {
      Object.keys(data.drumSeq).forEach(ch => {
        drumSeq[ch] = data.drumSeq[ch];
        data.drumSeq[ch].forEach((on, i) => {
          const btn = document.querySelector('#seq-' + ch + ' .dstep[data-i="' + i + '"]');
          if (btn) btn.classList.toggle('on', on);
        });
      });
    }
    if (data.noteSeq) {
      Object.keys(data.noteSeq).forEach(ch => {
        Object.keys(data.noteSeq[ch]).forEach(ri => {
          noteSeq[ch][ri] = data.noteSeq[ch][ri];
          data.noteSeq[ch][ri].forEach((on, si) => {
            const btn = document.querySelector('#' + ch + '-grid .nstep[data-r="' + ri + '"][data-s="' + si + '"]');
            if (btn) {
              btn.classList.toggle('on', on);
              if (on) btn.classList.add(INST_DEF[ch].color);
            }
          });
        });
      });
    }
    if (data.chordSeq) {
      data.chordSeq.forEach((ci, si) => {
        chordSeq[si] = ci;
        const btn = document.querySelector('#chord-beat-row .beat-btn[data-s="' + si + '"]');
        if (btn) {
          if (ci >= 0) { btn.classList.add('sel'); btn.textContent = CHORDS[ci].n; }
          else         { btn.classList.remove('sel'); btn.textContent = si + 1; }
        }
      });
    }
    if (data.exportType) exportType = data.exportType;
    renderSavedLoops();
    renderLoopsSidebar();
    renderArrSections();
    setStatus('session restored ✓');
  } catch (e) {
    console.warn('session restore failed', e);
  }
}


/* ══════════════════════════════════════
   UI HELPERS
══════════════════════════════════════ */

function switchStage(name, btn) {
  document.querySelectorAll('.stage').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-stage').forEach(b => b.classList.remove('active'));
  document.getElementById('stage-' + name).classList.add('active');
  btn.classList.add('active');
  renderLoopsSidebar();
  renderArrSections();
  renderSavedLoops();
}

function showInstTab(name, btn) {
  ['drums','piano','guitar','chords','synth','bass'].forEach(t => {
    document.getElementById('itab-' + t).style.display = t === name ? 'block' : 'none';
  });
  document.querySelectorAll('.itab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function setStatus(m) {
  const s = document.getElementById('status');
  if (s) s.textContent = m;
}


/* ══════════════════════════════════════
   INIT
══════════════════════════════════════ */

let studioInitialized = false;

function initStudio() {
  if (studioInitialized) return;
  studioInitialized = true;
  initAC();

  // step dots
  dotsEl = document.getElementById('stepDots');
  for (let i = 0; i < 16; i++) {
    const d = document.createElement('div');
    d.className = 'sdot' + (i % 4 === 0 ? ' beat' : '');
    dotsEl.appendChild(d);
  }

  // drum sequencers
  ['kick','snare','hihat','clap'].forEach(buildDrumSeq);

  // default drum pattern
  const defaults = {
    kick:  [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
    snare: [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    hihat: [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,1],
    clap:  [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,1]
  };
  Object.entries(defaults).forEach(([ch, arr]) => {
    arr.forEach((on, i) => {
      if (on) {
        drumSeq[ch][i] = true;
        const b = document.querySelector('#seq-' + ch + ' .dstep[data-i="' + i + '"]');
        if (b) b.classList.add('on');
      }
    });
  });

  // note grids
  ['piano','guitar','synth','bass'].forEach(buildNoteGrid);
  buildChordsUI();

  // mixer
  const mixEl     = document.getElementById('mixerEl');
  const mixLabels = { kick:'Kick', snare:'Snare', hihat:'Hi-Hat', clap:'Clap', piano:'Piano', guitar:'Guitar', chords:'Chords', synth:'Synth', bass:'Bass' };
  CHS.forEach((ch, ci) => {
    if (ci === 4) {
      const dv = document.createElement('div');
      dv.className = 'mix-divider';
      mixEl.appendChild(dv);
    }
    const d = document.createElement('div');
    d.className = 'mix-ch';
    d.innerHTML = `
      <span class="lbl">${mixLabels[ch]}</span>
      <input type="range" min="0" max="1" step="0.01" value="${chV[ch]}"
        oninput="setVol('${ch}',this.value);this.nextElementSibling.textContent=Math.round(this.value*100)">
      <div class="mix-vol">${Math.round(chV[ch] * 100)}</div>
      <button class="mute-btn" onclick="toggleMute('${ch}',this)">M</button>
    `;
    mixEl.appendChild(d);
  });

  // fx selector in Arrange
  buildFxSelector();

  // restore previous session
  loadSavedSession();
  setStatus('session loaded — start in Beat Lab 🎛️');
}

// ── Boot ──
checkSession();
