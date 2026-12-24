'use strict';
const $ = id => document.getElementById(id);

const PRESETS = {
  sprint:  { focus: 15, short: 3,  long: 10 },
  classic: { focus: 25, short: 5,  long: 15 },
  deep:    { focus: 50, short: 10, long: 20 },
  exam:    { focus: 90, short: 15, long: 30 }
};
const DEFAULTS = {
  focus: 25, short: 5, long: 15, every: 4,
  goalMin: 100, goalSess: 4,
  autoBreak: false, autoFocus: false, sound: true, notify: true,
  ambientType: 'rain', ambientVol: 35, theme: 'dark', preset: 'classic', range: 7
};

let data = load();
function load() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem('focusforge') || '{}'); } catch (e) { raw = {}; }
  const settings = Object.assign({}, DEFAULTS, raw.settings || {});
  if (!raw.settings && localStorage.getItem('ff-theme') === 'light') settings.theme = 'light';
  return {
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    settings
  };
}
const save = () => localStorage.setItem('focusforge', JSON.stringify(data));
const S = () => data.settings;

let mode = 'focus';
let total = S().focus * 60;
let left = total;
let timer = null;
let running = false;
let endAt = 0;
let cycleDone = 0;
let currentTaskId = null;

const clamp = (v, lo, hi, fallback) => {
  v = Number(v);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
};
const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.max(0, s) % 60).padStart(2, '0');
const dayKey = d => { const x = new Date(d); return x.getFullYear() + '-' + x.getMonth() + '-' + x.getDate(); };
function escapeHtml(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
function minutesOn(date) {
  const k = dayKey(date);
  return data.sessions.filter(s => dayKey(s.at) === k).reduce((a, s) => a + (s.minutes || 0), 0);
}
function sessionsOn(date) {
  const k = dayKey(date);
  return data.sessions.filter(s => dayKey(s.at) === k).length;
}

/* ---------- render ---------- */
function render() {
  $('clock').textContent = fmt(left);
  $('prog').style.strokeDashoffset = total > 0 ? 553 * (1 - left / total) : 0;
  document.title = (running ? fmt(left) + ' - ' : '') + 'FocusForge';

  const todayMin = minutesOn(new Date());
  const todaySess = sessionsOn(new Date());
  $('todayMin').textContent = todayMin;
  $('totalSessions').textContent = data.sessions.length;

  let streak = 0;
  const d = new Date();
  if (sessionsOn(d) === 0) d.setDate(d.getDate() - 1);
  while (sessionsOn(d) > 0) { streak++; d.setDate(d.getDate() - 1); }
  $('streak').textContent = streak;

  const goalMin = Math.max(1, S().goalMin);
  const pct = Math.min(100, Math.round(todayMin / goalMin * 100));
  $('goalPct').textContent = pct + '%';
  $('goalText').textContent = todayMin + ' of ' + goalMin + ' min';
  $('goalBar').style.width = pct + '%';
  $('goalBarWrap').setAttribute('aria-valuenow', pct);
  const sessPct = Math.min(100, Math.round(todaySess / Math.max(1, S().goalSess) * 100));
  $('goalSessionsText').textContent = todaySess + ' of ' + S().goalSess + ' sessions';
  $('goalSessBar').style.width = sessPct + '%';
  $('goalSessWrap').setAttribute('aria-valuenow', sessPct);
  $('goalMsg').textContent =
    pct >= 100 ? 'Goal reached. Excellent work.' :
    pct >= 50 ? 'Halfway there, keep going.' :
    todayMin > 0 ? 'Good start, next session builds it.' :
    'First session sets the pace.';

  renderCycle();
  renderChart();
  renderHistory();
  renderTasks();
}

function renderCycle() {
  const every = Math.max(2, S().every);
  $('cycle').innerHTML = Array.from({ length: every }, (_, i) =>
    '<i class="' + (i < cycleDone % every || (cycleDone > 0 && cycleDone % every === 0 && mode === 'long') ? 'done' : '') + '"></i>'
  ).join('');
  $('cycle').setAttribute('aria-label', (cycleDone % every) + ' of ' + every + ' sessions in this cycle');
}

function renderChart() {
  const range = S().range;
  const days = [];
  for (let i = range - 1; i >= 0; i--) {
    const day = new Date(); day.setDate(day.getDate() - i);
    days.push({ day, mins: minutesOn(day), today: i === 0 });
  }
  const max = Math.max(S().goalMin, ...days.map(x => x.mins), 10);
  const week = $('week');
  week.style.gridTemplateColumns = 'repeat(' + range + ',1fr)';
  week.innerHTML = days.map(x => {
    const h = Math.max(2, Math.round(x.mins / max * 100));
    const goalH = Math.round(S().goalMin / max * 100);
    const label = x.day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const showVal = range <= 14 || x.mins > 0;
    return '<div class="day" title="' + label + ': ' + x.mins + ' min">' +
      '<b>' + (showVal ? x.mins + 'm' : '') + '</b>' +
      '<div class="bar-wrap"><span class="goal-line" style="bottom:' + goalH + '%"></span>' +
      '<div class="bar' + (x.today ? ' today' : '') + '" style="height:' + h + '%"></div></div>' +
      '<span>' + (range <= 14 ? x.day.toLocaleDateString(undefined, { weekday: 'short' }) : x.day.getDate()) + '</span></div>';
  }).join('');
  const totalMins = days.reduce((a, x) => a + x.mins, 0);
  const active = days.filter(x => x.mins > 0).length;
  const best = Math.max(0, ...days.map(x => x.mins));
  $('chartMeta').innerHTML =
    '<span>Total <b>' + totalMins + ' min</b></span>' +
    '<span>Daily average <b>' + Math.round(totalMins / range) + ' min</b></span>' +
    '<span>Active days <b>' + active + ' of ' + range + '</b></span>' +
    '<span>Best day <b>' + best + ' min</b></span>' +
    '<span>Dashed line is your daily goal</span>';
}

function renderHistory() {
  const items = data.sessions.slice(-10).reverse();
  $('history').innerHTML = items.length ? items.map(s => {
    const idx = data.sessions.indexOf(s);
    return '<li><span>' + escapeHtml(s.task || 'Focus session') + ' - ' + s.minutes + ' min, ' +
      new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' +
      new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '</span>' +
      '<button class="h-del" data-del="' + idx + '" aria-label="Delete this session">Delete</button></li>';
  }).join('') : '<li>No sessions yet. Your first one starts above.</li>';
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    data.sessions.splice(Number(b.dataset.del), 1); save(); render();
  });
}

function renderTasks() {
  const open = data.tasks.filter(t => !t.done).length;
  $('taskCount').textContent = data.tasks.length ? open + ' open, ' + (data.tasks.length - open) + ' done' : '';
  $('tasks').innerHTML = data.tasks.length ? data.tasks.map(t =>
    '<li class="' + (t.done ? 'done' : '') + (t.id === currentTaskId ? ' current' : '') + '">' +
    '<input type="checkbox" data-check="' + t.id + '"' + (t.done ? ' checked' : '') + ' aria-label="Mark task done">' +
    '<button class="t-name" data-pick="' + t.id + '" title="Use as current task">' + escapeHtml(t.name) + '</button>' +
    '<span class="t-meta">' + (t.doneSessions || 0) + '/' + (t.est || 1) + ' sessions</span>' +
    '<button class="t-del" data-task-del="' + t.id + '" aria-label="Delete task">Delete</button></li>'
  ).join('') : '<li class="note" style="border:none;padding:4px 0">No tasks yet. Add your next study task above.</li>';

  document.querySelectorAll('[data-check]').forEach(c => c.onchange = () => {
    const t = data.tasks.find(x => x.id === c.dataset.check);
    if (t) { t.done = c.checked; save(); renderTasks(); }
  });
  document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
    const t = data.tasks.find(x => x.id === b.dataset.pick);
    if (!t) return;
    currentTaskId = t.id;
    $('task').value = t.name;
    $('phase').textContent = 'Current task: ' + t.name;
    renderTasks();
    $('task').focus();
  });
  document.querySelectorAll('[data-task-del]').forEach(b => b.onclick = () => {
    data.tasks = data.tasks.filter(x => x.id !== b.dataset.taskDel);
    if (currentTaskId === b.dataset.taskDel) currentTaskId = null;
    save(); renderTasks();
  });
}

/* ---------- timer ---------- */
function modeSeconds(m) {
  return (m === 'focus' ? S().focus : m === 'short' ? S().short : S().long) * 60;
}
function setMode(m, keepPhase) {
  mode = m;
  clearInterval(timer); running = false;
  total = left = modeSeconds(m);
  document.querySelectorAll('[data-mode]').forEach(x => {
    const on = x.dataset.mode === m;
    x.classList.toggle('active', on);
    x.setAttribute('aria-selected', on);
  });
  $('start').textContent = m === 'focus' ? 'Start focus' : 'Start break';
  if (!keepPhase) $('phase').textContent = 'Ready when you are';
  render();
}
function tick() {
  left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
  render();
  if (left <= 0) finish();
}
function startTimer() {
  if (S().notify && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
  running = true;
  endAt = Date.now() + left * 1000;
  $('start').textContent = 'Pause';
  $('phase').textContent = mode === 'focus'
    ? 'Focusing: ' + ($('task').value.trim() || 'one task')
    : 'Rest. Look away from the screen.';
  clearInterval(timer);
  timer = setInterval(tick, 250);
  render();
}
function pauseTimer() {
  clearInterval(timer); running = false;
  left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
  $('start').textContent = 'Resume';
  $('phase').textContent = 'Paused';
  render();
}
function toggle() { running ? pauseTimer() : startTimer(); }

function finish() {
  clearInterval(timer); running = false;
  const finishedMode = mode;
  beep();
  if (finishedMode === 'focus') {
    const taskName = $('task').value.trim();
    data.sessions.push({ task: taskName, minutes: Math.round(total / 60), at: Date.now() });
    cycleDone++;
    const t = data.tasks.find(x => x.id === currentTaskId) ||
      data.tasks.find(x => !x.done && x.name.toLowerCase() === taskName.toLowerCase());
    if (t) {
      t.doneSessions = (t.doneSessions || 0) + 1;
      if (t.doneSessions >= (t.est || 1)) t.done = true;
    }
    save();
  }
  if (S().notify && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('FocusForge', {
        body: finishedMode === 'focus' ? 'Focus session complete. Take a break.' : 'Break complete. Ready for the next one?',
        icon: 'icon.svg'
      });
    } catch (e) { /* notifications are optional */ }
  }
  const next = finishedMode === 'focus'
    ? (cycleDone % Math.max(2, S().every) === 0 ? 'long' : 'short')
    : 'focus';
  setMode(next, true);
  $('phase').textContent = finishedMode === 'focus'
    ? 'Session saved. ' + (next === 'long' ? 'Long break earned.' : 'Take a break.')
    : 'Break over. Ready for the next one?';
  render();
  if ((next !== 'focus' && S().autoBreak) || (next === 'focus' && S().autoFocus)) startTimer();
}

function beep() {
  if (!S().sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880, 990].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.25 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.24);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.25);
      o.stop(ctx.currentTime + i * 0.25 + 0.26);
    });
  } catch (e) { /* sound is optional */ }
}

/* ---------- ambient sound, generated with WebAudio ---------- */
let audio = null;
function noiseBuffer(ctx, brown) {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * white) / 1.02; ch[i] = last * 3.2; }
    else ch[i] = white;
  }
  return buf;
}
function startAmbient() {
  stopAmbient(true);
  const type = S().ambientType;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = (S().ambientVol / 100) * 0.5;
  master.connect(ctx.destination);
  const nodes = [master];
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, type === 'brown' || type === 'ocean' || type === 'fire');
  src.loop = true;
  nodes.push(src);

  if (type === 'rain') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
    src.connect(hp); hp.connect(lp); lp.connect(master); nodes.push(lp, hp);
  } else if (type === 'ocean') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const swell = ctx.createGain(); swell.gain.value = 0.55;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.4;
    lfo.connect(lfoGain); lfoGain.connect(swell.gain);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.07;
    const lfo2Gain = ctx.createGain(); lfo2Gain.gain.value = 220;
    lfo2.connect(lfo2Gain); lfo2Gain.connect(lp.frequency);
    src.connect(lp); lp.connect(swell); swell.connect(master);
    lfo.start(); lfo2.start(); nodes.push(lp, swell, lfo, lfo2);
  } else if (type === 'fire') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    src.connect(lp); lp.connect(master); nodes.push(lp);
    const crackle = setInterval(() => {
      if (!audio || audio.ctx !== ctx) { clearInterval(crackle); return; }
      if (Math.random() < 0.75) {
        const o = ctx.createBufferSource(); o.buffer = noiseBuffer(ctx, false);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = 900 + Math.random() * 1800;
        const g = ctx.createGain();
        const t = ctx.currentTime;
        g.gain.setValueAtTime(0.25 + Math.random() * 0.4, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.08);
        o.connect(bp); bp.connect(g); g.connect(master);
        o.start(t, Math.random() * 3); o.stop(t + 0.2);
      }
    }, 140);
    nodes.push({ stop: () => clearInterval(crackle) });
  } else if (type === 'white') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    src.connect(lp); lp.connect(master); nodes.push(lp);
  } else {
    src.connect(master);
  }
  src.start();
  audio = { ctx, master, nodes };
  $('ambientBtn').textContent = 'Stop';
  $('ambientBtn').setAttribute('aria-pressed', 'true');
}
function stopAmbient(silent) {
  if (audio) {
    audio.nodes.forEach(n => { try { n.stop && n.stop(); } catch (e) {} try { n.disconnect && n.disconnect(); } catch (e) {} });
    audio.ctx.close().catch(() => {});
    audio = null;
  }
  if (!silent) {
    $('ambientBtn').textContent = 'Play';
    $('ambientBtn').setAttribute('aria-pressed', 'false');
  }
}
function toggleAmbient() { audio ? stopAmbient() : startAmbient(); }

/* ---------- settings and presets ---------- */
function syncSettingsInputs() {
  $('setFocus').value = S().focus;
  $('setShort').value = S().short;
  $('setLong').value = S().long;
  $('setEvery').value = S().every;
  $('setGoalMin').value = S().goalMin;
  $('setGoalSess').value = S().goalSess;
  $('setAutoBreak').checked = S().autoBreak;
  $('setAutoFocus').checked = S().autoFocus;
  $('setSound').checked = S().sound;
  $('setNotify').checked = S().notify;
  $('ambientType').value = S().ambientType;
  $('ambientVol').value = S().ambientVol;
  document.querySelectorAll('[data-preset]').forEach(b =>
    b.classList.toggle('active', b.dataset.preset === S().preset));
  document.querySelectorAll('[data-range]').forEach(b =>
    b.classList.toggle('active', Number(b.dataset.range) === S().range));
  document.body.classList.toggle('light', S().theme === 'light');
}
function applySettingsFromInputs() {
  S().focus = clamp($('setFocus').value, 1, 180, 25);
  S().short = clamp($('setShort').value, 1, 60, 5);
  S().long = clamp($('setLong').value, 1, 90, 15);
  S().every = clamp($('setEvery').value, 2, 8, 4);
  S().goalMin = clamp($('setGoalMin').value, 10, 720, 100);
  S().goalSess = clamp($('setGoalSess').value, 1, 24, 4);
  S().autoBreak = $('setAutoBreak').checked;
  S().autoFocus = $('setAutoFocus').checked;
  S().sound = $('setSound').checked;
  S().notify = $('setNotify').checked;
  const match = Object.keys(PRESETS).find(k =>
    PRESETS[k].focus === S().focus && PRESETS[k].short === S().short && PRESETS[k].long === S().long);
  S().preset = match || 'custom';
  save(); syncSettingsInputs();
  if (!running) { total = left = modeSeconds(mode); }
  render();
}
['setFocus','setShort','setLong','setEvery','setGoalMin','setGoalSess',
 'setAutoBreak','setAutoFocus','setSound','setNotify'].forEach(id =>
  $(id).addEventListener('change', applySettingsFromInputs));

document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
  const p = PRESETS[b.dataset.preset];
  Object.assign(S(), p, { preset: b.dataset.preset });
  save(); syncSettingsInputs(); setMode('focus');
  $('phase').textContent = b.textContent.trim() + ' preset ready.';
});
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.querySelectorAll('[data-range]').forEach(b => b.onclick = () => {
  S().range = Number(b.dataset.range); save(); syncSettingsInputs(); renderChart();
});

/* ---------- controls ---------- */
$('start').onclick = toggle;
$('reset').onclick = () => setMode(mode);
$('skip').onclick = () => {
  const wasFocus = mode === 'focus';
  const next = wasFocus ? (cycleDone % Math.max(2, S().every) === 0 && cycleDone > 0 ? 'long' : 'short') : 'focus';
  setMode(next, true);
  $('phase').textContent = wasFocus ? 'Skipped. Break time.' : 'Skipped. Back to focus.';
};
$('plusOne').onclick = () => {
  left += 60; total += 60;
  if (running) endAt += 60000;
  render();
};
$('ambientBtn').onclick = toggleAmbient;
$('ambientType').onchange = () => {
  S().ambientType = $('ambientType').value; save();
  if (audio) startAmbient();
};
$('ambientVol').oninput = () => {
  S().ambientVol = clamp($('ambientVol').value, 0, 100, 35); save();
  if (audio) audio.master.gain.value = (S().ambientVol / 100) * 0.5;
};
$('theme').onclick = () => {
  S().theme = S().theme === 'light' ? 'dark' : 'light';
  save(); syncSettingsInputs();
};
$('task').addEventListener('input', () => {
  const t = data.tasks.find(x => x.name.toLowerCase() === $('task').value.trim().toLowerCase());
  currentTaskId = t ? t.id : null;
  renderTasks();
});

/* ---------- tasks ---------- */
$('taskForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('newTask').value.trim();
  if (!name) return;
  data.tasks.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name, est: clamp($('newTaskEst').value, 1, 12, 1),
    doneSessions: 0, done: false, at: Date.now()
  });
  $('newTask').value = '';
  save(); renderTasks();
});
$('clearDone').onclick = () => {
  data.tasks = data.tasks.filter(t => !t.done);
  save(); renderTasks();
};

/* ---------- export, import, clear ---------- */
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const csvCell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
$('exportCsv').onclick = () => {
  if (!data.sessions.length) { alert('No sessions to export yet.'); return; }
  const rows = [['date', 'time', 'task', 'minutes']].concat(data.sessions.map(s => {
    const d = new Date(s.at);
    return [d.toISOString().slice(0, 10),
      d.toLocaleTimeString(undefined, { hour12: false }),
      s.task || 'Focus session', s.minutes];
  }));
  download('focusforge-sessions.csv', rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
};
$('exportJson').onclick = () =>
  download('focusforge-backup.json', JSON.stringify(data, null, 2), 'application/json');
$('importJson').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  file.text().then(text => {
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.sessions)) throw new Error('bad file');
    if (!confirm('Replace current FocusForge data with this backup?')) return;
    data = {
      sessions: parsed.sessions,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      settings: Object.assign({}, DEFAULTS, parsed.settings || {})
    };
    save(); syncSettingsInputs(); setMode('focus');
  }).catch(() => alert('That file is not a valid FocusForge backup.'));
  e.target.value = '';
};
$('clear').onclick = () => {
  if (confirm('Clear all FocusForge data on this browser?')) {
    data = { sessions: [], tasks: [], settings: Object.assign({}, DEFAULTS, { theme: S().theme }) };
    cycleDone = 0; currentTaskId = null;
    save(); syncSettingsInputs(); setMode('focus');
  }
};

/* ---------- help and shortcuts ---------- */
const help = $('help');
$('helpBtn').onclick = () => help.showModal();
$('helpClose').onclick = () => help.close();
document.addEventListener('keydown', e => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || help.open) return;
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.key === '?') help.showModal();
  else if (e.key === 'r' || e.key === 'R') setMode(mode);
  else if (e.key === 's' || e.key === 'S') $('skip').click();
  else if (e.key === '1') setMode('focus');
  else if (e.key === '2') setMode('short');
  else if (e.key === '3') setMode('long');
  else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); $('newTask').focus(); }
  else if (e.key === 'a' || e.key === 'A') toggleAmbient();
  else if (e.key === 't' || e.key === 'T') $('theme').click();
});

/* ---------- PWA ---------- */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  $('install').hidden = false;
});
$('install').onclick = () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  installPrompt.userChoice.finally(() => { installPrompt = null; $('install').hidden = true; });
};
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ---------- init ---------- */
syncSettingsInputs();
setMode('focus');
