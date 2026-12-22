const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");
const startButton = document.getElementById("startButton");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const healthEl = document.getElementById("health");
const heartOne = document.getElementById("heartOne");
const heartTwo = document.getElementById("heartTwo");
const speedText = document.getElementById("speedText");
const statusText = document.getElementById("statusText");
const soundButton = document.getElementById("soundButton");
const createRoomButton = document.getElementById("createRoomButton");
const roomCodeInput = document.getElementById("roomCodeInput");
const joinRoomButton = document.getElementById("joinRoomButton");
const roomPanel = document.getElementById("roomPanel");
const roomCodeDisplay = document.getElementById("roomCodeDisplay");
const roomStatus = document.getElementById("roomStatus");
const copyRoomButton = document.getElementById("copyRoomButton");
const startRoomButton = document.getElementById("startRoomButton");

let w = 0;
let h = 0;
let dpr = 1;
let running = false;
let soundOn = true;
let lastTime = 0;
let elapsed = 0;
let score = 0;
let lives = 2;
let best = Number(localStorage.getItem("neonDriftBest") || 0);
let spawnTimer = 0;
let coreTimer = 0;
let shake = 0;
let flash = 0;
let audioCtx = null;
let musicInterval = null;
let musicStep = 0;
let snareNoise = null;
const multiplayer = {
  socket: null,
  room: null,
  playerId: null,
  role: null,
  remotePlayers: {},
  remoteArena: null,
  sawRemotePlayerAlive: false,
  lastSend: 0
};

const keys = new Set();
const pointer = { active: false, x: 0, y: 0 };
const enemies = [];
const cores = [];
const particles = [];
const trails = [];

const player = {
  x: 0, y: 0, r: 9,
  vx: 0, vy: 0,
  dash: 0, dashCooldown: 0,
  invulnerable: 0
};

bestEl.textContent = formatScore(best);

function resize() {
  const rect = stage.getBoundingCanvasRect?.() || stage.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = rect.width;
  h = rect.height;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!running) {
    player.x = w / 2;
    player.y = h * 0.68;
  }
}

function formatScore(value) {
  return Math.floor(value).toString().padStart(6, "0");
}

function reset() {
  elapsed = 0;
  score = 0;
  lives = 2;
  spawnTimer = 0.5;
  coreTimer = 1.2;
  shake = 0;
  flash = 0;
  enemies.length = 0;
  cores.length = 0;
  particles.length = 0;
  trails.length = 0;
  player.x = w / 2;
  player.y = h * 0.68;
  player.vx = 0;
  player.vy = 0;
  player.dash = 0;
  player.dashCooldown = 0;
  player.invulnerable = 0;
  updateHud();
}

function startGame() {
  if (multiplayer.room) {
    roomStatus.textContent = "The host starts the shared run.";
    return;
  }
  startSoloRun();
}

function startSoloRun() {
  clearMultiplayer();
  reset();
  running = true;
  lastTime = performance.now();
  overlay.classList.remove("active");
  statusText.textContent = "LIVE";
  tone(220, 0.06, "sine", 0.03);
  startMusic();
}

function endGame() {
  running = false;
  stopMusic();
  sendPlayerState();
  if (score > best) {
    best = Math.floor(score);
    localStorage.setItem("neonDriftBest", String(best));
  }
  bestEl.textContent = formatScore(best);
  overlayTitle.innerHTML = "RUN<br />OVER";
  overlayMessage.innerHTML = `Score ${formatScore(score)} · Best ${formatScore(best)}<br />Good try, wanna try again?<br /><span class="retry-arrow" aria-hidden="true">↓</span>`;
  startButton.innerHTML = "RUN AGAIN <span>↗</span>";
  overlay.classList.add("active");
  statusText.textContent = "DOWN";
  playGameOverSound();
}

function tone(frequency, duration, type = "sine", volume = 0.02) {
  if (!soundOn) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (_) {}
}

function playMusicStep() {
  if (!soundOn || !running || !audioCtx) return;

  const notes = [392, 392, 587, 784, 659, 587, 523, 659, 440, 440, 659, 880, 784, 659, 587, 784];
  const now = audioCtx.currentTime;
  const frequency = notes[musicStep % notes.length];
  const oscillator = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.012, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
  oscillator.connect(gain).connect(audioCtx.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.18);

  if (musicStep % 2 === 0) {
    const bassNotes = [98, 98, 73.42, 73.42, 110, 110, 82.41, 82.41];
    const bass = audioCtx.createOscillator();
    const bassGain = audioCtx.createGain();
    bass.type = "square";
    bass.frequency.setValueAtTime(bassNotes[Math.floor(musicStep / 2) % bassNotes.length], now);
    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.exponentialRampToValueAtTime(0.018, now + 0.01);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    bass.connect(bassGain).connect(audioCtx.destination);
    bass.start(now);
    bass.stop(now + 0.19);
    playKick(now);
  }

  if ([2, 6].includes(musicStep % 8)) playSnare(now);
  musicStep++;
}

function playKick(now) {
  const kick = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  kick.type = "sine";
  kick.frequency.setValueAtTime(145, now);
  kick.frequency.exponentialRampToValueAtTime(48, now + 0.13);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
  kick.connect(gain).connect(audioCtx.destination);
  kick.start(now);
  kick.stop(now + 0.16);
}

function playSnare(now) {
  if (!snareNoise) {
    const length = Math.floor(audioCtx.sampleRate * 0.12);
    snareNoise = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const samples = snareNoise.getChannelData(0);
    for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const snare = audioCtx.createBufferSource();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();
  snare.buffer = snareNoise;
  filter.type = "highpass";
  filter.frequency.setValueAtTime(1400, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.024, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
  snare.connect(filter).connect(gain).connect(audioCtx.destination);
  snare.start(now);
  snare.stop(now + 0.12);
}

function startMusic() {
  if (!soundOn || !running || musicInterval) return;
  if (!audioCtx) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return;
    audioCtx = new AudioContextConstructor();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  musicStep = 0;
  playMusicStep();
  musicInterval = window.setInterval(playMusicStep, 190);
}

function stopMusic() {
  if (musicInterval) {
    window.clearInterval(musicInterval);
    musicInterval = null;
  }
}

function playGameOverSound() {
  if (!soundOn) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const notes = [
      { frequency: 392, start: 0, duration: 0.16 },
      { frequency: 330, start: 0.2, duration: 0.16 },
      { frequency: 220, start: 0.44, duration: 0.42 }
    ];
    notes.forEach(note => {
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = now + note.start;
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(note.frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.035, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
      oscillator.connect(gain).connect(audioCtx.destination);
      oscillator.start(start);
      oscillator.stop(start + note.duration + 0.02);
    });
  } catch (_) {}
}

function spawnEnemy() {
  const difficulty = Math.min(elapsed / 28, 1);
  const side = Math.floor(Math.random() * 4);
  let x, y;
  if (side === 0) { x = Math.random() * w; y = -30; }
  if (side === 1) { x = w + 30; y = Math.random() * h; }
  if (side === 2) { x = Math.random() * w; y = h + 30; }
  if (side === 3) { x = -30; y = Math.random() * h; }

  const targets = [
    { x: player.x, y: player.y },
    ...Object.values(multiplayer.remotePlayers)
      .filter(remote => remote.alive)
      .map(remote => ({ x: remote.x * w, y: remote.y * h }))
  ];
  const target = targets[Math.floor(Math.random() * targets.length)];
  const angle = Math.atan2(target.y - y, target.x - x);
  const r = 7 + Math.random() * 8;
  const speed = 85 + difficulty * 115 + Math.random() * 45;
  enemies.push({
    x, y, r,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    angle,
    spin: (Math.random() - 0.5) * 3,
    life: 0
  });
}

function spawnCore() {
  const margin = 40;
  cores.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    x: margin + Math.random() * (w - margin * 2),
    y: margin + Math.random() * (h - margin * 2),
    r: 7,
    life: 0,
    pulse: Math.random() * Math.PI * 2
  });
}

function burst(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 160;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.35 + Math.random() * 0.55,
      maxLife: 0.9,
      color,
      r: 1 + Math.random() * 2
    });
  }
}

function update(dt) {
  const sharedArena = multiplayer.role === "guest" && multiplayer.remoteArena;
  if (sharedArena) {
    elapsed = multiplayer.remoteArena.elapsed;
    enemies.splice(0, enemies.length, ...multiplayer.remoteArena.enemies.map(enemy => ({
      ...enemy,
      x: enemy.x * w,
      y: enemy.y * h,
      r: enemy.r * Math.min(w, h),
      vx: enemy.vx * w,
      vy: enemy.vy * h
    })));
    cores.splice(0, cores.length, ...multiplayer.remoteArena.cores.map(core => ({
      ...core,
      x: core.x * w,
      y: core.y * h,
      r: core.r * Math.min(w, h)
    })));
  } else {
    elapsed += dt;
  }
  const difficulty = Math.min(elapsed / 45, 1);
  const speedMultiplier = 1 + difficulty * 0.8;
  speedText.textContent = `${speedMultiplier.toFixed(1)}X`;
  score += dt * (10 + difficulty * 20);
  updateHud();
  if (performance.now() - multiplayer.lastSend > 70) sendPlayerState();

  const remotePlayers = Object.values(multiplayer.remotePlayers);
  if (remotePlayers.some(remote => remote.alive)) multiplayer.sawRemotePlayerAlive = true;
  else if (multiplayer.sawRemotePlayerAlive) {
    endGame();
    return;
  }

  if (!sharedArena) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEnemy();
      spawnTimer = Math.max(0.23, 0.72 - difficulty * 0.38) * (0.72 + Math.random() * 0.55);
    }

    coreTimer -= dt;
    if (coreTimer <= 0) {
      if (cores.length < 3) spawnCore();
      coreTimer = 2.2 + Math.random() * 2.2;
    }
  }

  let ax = 0;
  let ay = 0;
  if (keys.has("arrowleft") || keys.has("a")) ax--;
  if (keys.has("arrowright") || keys.has("d")) ax++;
  if (keys.has("arrowup") || keys.has("w")) ay--;
  if (keys.has("arrowdown") || keys.has("s")) ay++;

  if (pointer.active) {
    const dx = pointer.x - player.x;
    const dy = pointer.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 8) {
      ax += dx / dist;
      ay += dy / dist;
    }
  }

  if (player.dash > 0) {
    player.dash -= dt;
  } else {
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  }
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  const len = Math.hypot(ax, ay);
  if (len > 0) {
    ax /= len;
    ay /= len;
  }
  const moveSpeed = player.dash > 0 ? 610 : 230;
  player.vx += (ax * moveSpeed - player.vx) * Math.min(1, dt * 11);
  player.vy += (ay * moveSpeed - player.vy) * Math.min(1, dt * 11);

  if (len === 0) {
    player.vx *= Math.pow(0.05, dt);
    player.vy *= Math.pow(0.05, dt);
  }

  player.x = Math.max(player.r + 8, Math.min(w - player.r - 8, player.x + player.vx * dt));
  player.y = Math.max(player.r + 8, Math.min(h - player.r - 8, player.y + player.vy * dt));

  if (Math.hypot(player.vx, player.vy) > 30) {
    trails.push({ x: player.x, y: player.y, life: 0.25, maxLife: 0.25 });
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    if (!sharedArena) {
      enemy.life += dt;
      enemy.angle += enemy.spin * dt;
      enemy.x += enemy.vx * dt * (1 + difficulty * 0.12);
      enemy.y += enemy.vy * dt * (1 + difficulty * 0.12);
    }
    if (enemy.x < -100 || enemy.x > w + 100 || enemy.y < -100 || enemy.y > h + 100) {
      enemies.splice(i, 1);
      continue;
    }
    const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (dist < player.r + enemy.r && player.invulnerable <= 0) {
      shake = 12;
      flash = 0.6;
      burst(player.x, player.y, "#ff3158", 28);
      lives--;
      player.invulnerable = 1.1;
      updateHud();
      tone(110, 0.12, "sawtooth", 0.025);
      if (lives <= 0) {
        endGame();
        return;
      }
    }
  }

  for (let i = cores.length - 1; i >= 0; i--) {
    const core = cores[i];
    if (!sharedArena) {
      core.life += dt;
      core.pulse += dt * 4;
    }
    const dist = Math.hypot(player.x - core.x, player.y - core.y);
    if (dist < player.r + core.r + 4) {
      score += 150;
      burst(core.x, core.y, "#52d7ff", 18);
      cores.splice(i, 1);
      sendCollect(core.id);
      tone(680 + Math.random() * 180, 0.08, "sine", 0.025);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.08, dt);
    p.vy *= Math.pow(0.08, dt);
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = trails.length - 1; i >= 0; i--) {
    trails[i].life -= dt;
    if (trails[i].life <= 0) trails.splice(i, 1);
  }
  shake *= Math.pow(0.01, dt);
  flash = Math.max(0, flash - dt * 2.5);
}

function drawGrid() {
  ctx.fillStyle = "#080a12";
  ctx.fillRect(0, 0, w, h);

  const offset = (elapsed * 18) % 48;
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(92, 139, 172, 0.055)";
  ctx.beginPath();
  for (let x = -w % 48 + offset; x < w; x += 48) {
    ctx.moveTo(x, 0); ctx.lineTo(x, h);
  }
  for (let y = -h % 48 + offset; y < h; y += 48) {
    ctx.moveTo(0, y); ctx.lineTo(w, y);
  }
  ctx.stroke();

  const gradient = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * .65);
  gradient.addColorStop(0, "rgba(20, 42, 66, 0)");
  gradient.addColorStop(1, "rgba(0, 0, 0, .38)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function draw() {
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  drawGrid();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  trails.forEach(t => {
    ctx.globalAlpha = t.life / t.maxLife * 0.18;
    ctx.fillStyle = "#52d7ff";
    ctx.beginPath();
    ctx.arc(t.x, t.y, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  cores.forEach(core => {
    const pulse = 1 + Math.sin(core.pulse) * 0.14;
    ctx.save();
    ctx.translate(core.x, core.y);
    ctx.rotate(elapsed * 1.8);
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#52d7ff";
    ctx.strokeStyle = "#52d7ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2;
      const x = Math.cos(angle) * core.r * pulse;
      const y = Math.sin(angle) * core.r * pulse;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  });

  enemies.forEach(enemy => {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.angle);
    ctx.shadowBlur = 15;
    ctx.shadowColor = "#ff3158";
    ctx.fillStyle = "#ff3158";
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(enemy.r * 1.25, 0);
    ctx.lineTo(-enemy.r * .7, enemy.r * .78);
    ctx.lineTo(-enemy.r * .38, 0);
    ctx.lineTo(-enemy.r * .7, -enemy.r * .78);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  Object.values(multiplayer.remotePlayers).forEach(remote => {
    if (remote.alive === false || !Number.isFinite(remote.x) || !Number.isFinite(remote.y)) return;
    const x = remote.x * w;
    const y = remote.y * h;
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.translate(x, y);
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#b36bff";
    ctx.fillStyle = "#e8d2ff";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-8, 7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, -7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#caa1ff";
    ctx.font = "700 10px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(remote.name || "PILOT 2", x, y - 16);
  });

  ctx.save();
  ctx.translate(player.x, player.y);
  if (player.dash > 0) ctx.rotate(Math.atan2(player.vy, player.vx));
  ctx.shadowBlur = 22;
  ctx.shadowColor = "#52d7ff";
  ctx.fillStyle = "#dff8ff";
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-8, 7);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, -7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r);
  });
  ctx.globalAlpha = 1;

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,49,88,${flash * .18})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function updateHud() {
  scoreEl.textContent = formatScore(score);
  heartOne.classList.toggle("is-lost", lives < 1);
  heartTwo.classList.toggle("is-lost", lives < 2);
  healthEl.setAttribute("aria-label", `${lives} ${lives === 1 ? "heart" : "hearts"} remaining`);
}

function loop(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.033);
  lastTime = time;
  if (running) update(dt);
  draw();
  requestAnimationFrame(loop);
}

function connectRoom(action, code = "") {
  if (multiplayer.socket) {
    multiplayer.socket.close();
  }
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(`${scheme}//${location.host}`);
  multiplayer.socket = socket;
  multiplayer.role = action === "create" ? "host" : "guest";
  roomStatus.textContent = "Connecting…";
  roomPanel.hidden = false;
  createRoomButton.hidden = true;
  document.querySelector(".join-row").hidden = true;

  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({
      type: action,
      code,
      name: action === "create" ? "HOST" : "GUEST"
    }));
  });

  socket.addEventListener("message", event => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      roomStatus.textContent = "Received an invalid room update.";
      return;
    }
    if (message.type === "room") {
      multiplayer.room = message.code;
      multiplayer.playerId = message.playerId;
      multiplayer.remotePlayers = message.players || {};
      if (message.arena) multiplayer.remoteArena = message.arena;
      roomCodeDisplay.textContent = message.code;
      copyRoomButton.disabled = false;
      roomStatus.textContent = Object.keys(multiplayer.remotePlayers).length
        ? "Pilot connected. Host can start."
        : "Waiting for another pilot…";
      startRoomButton.disabled = multiplayer.role !== "host" || Object.keys(multiplayer.remotePlayers).length === 0;
      if (message.started) beginRoomRun();
    } else if (message.type === "players") {
      multiplayer.remotePlayers = message.players || {};
      if (message.arena) multiplayer.remoteArena = message.arena;
      const count = Object.keys(multiplayer.remotePlayers).length + 1;
      roomStatus.textContent = count > 1 ? "Pilot connected. Host can start." : "Pilot left. Waiting…";
      startRoomButton.disabled = multiplayer.role !== "host" || count < 2;
    } else if (message.type === "collect") {
      const index = cores.findIndex(core => core.id === message.id);
      if (index >= 0) {
        const [core] = cores.splice(index, 1);
        score += 150;
        burst(core.x, core.y, "#52d7ff", 18);
        updateHud();
      }
    } else if (message.type === "start") {
      beginRoomRun();
    } else if (message.type === "error") {
      roomStatus.textContent = message.message;
      multiplayer.room = null;
      roomPanel.hidden = true;
      socket.close();
      createRoomButton.hidden = false;
      document.querySelector(".join-row").hidden = false;
    }
  });

  socket.addEventListener("close", () => {
    if (multiplayer.socket !== socket) return;
    if (multiplayer.room && !running) roomStatus.textContent = "Connection lost. Try again.";
  });
  socket.addEventListener("error", () => {
    roomStatus.textContent = "Cannot connect to the game server.";
    roomPanel.hidden = true;
    createRoomButton.hidden = false;
    document.querySelector(".join-row").hidden = false;
  });
}

function beginRoomRun() {
  reset();
  multiplayer.sawRemotePlayerAlive = false;
  running = true;
  lastTime = performance.now();
  overlay.classList.remove("active");
  statusText.textContent = "ROOM LIVE";
  tone(220, 0.06, "sine", 0.03);
  startMusic();
}

function sendPlayerState() {
  const socket = multiplayer.socket;
  if (!socket || socket.readyState !== WebSocket.OPEN || !multiplayer.room) return;
  multiplayer.lastSend = performance.now();
  socket.send(JSON.stringify({
    type: "state",
    x: w ? player.x / w : 0.5,
    y: h ? player.y / h : 0.68,
    score: Math.floor(score),
    alive: running,
    arena: multiplayer.role === "host" ? {
      elapsed,
      enemies: enemies.map(enemy => ({
        x: enemy.x / w,
        y: enemy.y / h,
        r: enemy.r / Math.min(w, h),
        vx: enemy.vx / w,
        vy: enemy.vy / h,
        angle: enemy.angle,
        spin: enemy.spin,
        life: enemy.life
      })),
      cores: cores.map(core => ({
        id: core.id,
        x: core.x / w,
        y: core.y / h,
        r: core.r / Math.min(w, h),
        life: core.life,
        pulse: core.pulse
      }))
    } : undefined
  }));
}

function sendCollect(id) {
  const socket = multiplayer.socket;
  if (socket?.readyState === WebSocket.OPEN && id) {
    socket.send(JSON.stringify({ type: "collect", id }));
  }
}

function clearMultiplayer() {
  if (multiplayer.socket) {
    multiplayer.socket.close();
    multiplayer.socket = null;
  }
  multiplayer.room = null;
  multiplayer.playerId = null;
  multiplayer.remotePlayers = {};
  multiplayer.remoteArena = null;
  multiplayer.sawRemotePlayerAlive = false;
  multiplayer.role = null;
  roomPanel.hidden = true;
  createRoomButton.hidden = false;
  document.querySelector(".join-row").hidden = false;
  startRoomButton.disabled = true;
  copyRoomButton.disabled = true;
}

window.addEventListener("resize", resize);
window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "shift"].includes(key)) event.preventDefault();
  keys.add(key);
  if ((key === "shift" || key === " ") && running) activateDash();
  if (key === "enter" && !running && !multiplayer.room) startGame();
});
window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));

function activateDash() {
  if (player.dashCooldown > 0) return;
  let dx = 0, dy = 0;
  if (keys.has("arrowleft") || keys.has("a")) dx--;
  if (keys.has("arrowright") || keys.has("d")) dx++;
  if (keys.has("arrowup") || keys.has("w")) dy--;
  if (keys.has("arrowdown") || keys.has("s")) dy++;
  if (dx === 0 && dy === 0) {
    dx = player.vx >= 0 ? 1 : -1;
  }
  const len = Math.hypot(dx, dy) || 1;
  player.vx = dx / len * 610;
  player.vy = dy / len * 610;
  player.dash = 0.18;
  player.dashCooldown = 1.15;
  player.invulnerable = 0.32;
  burst(player.x, player.y, "#52d7ff", 8);
  tone(330, 0.05, "triangle", 0.018);
}

stage.addEventListener("pointerdown", event => {
  pointer.active = true;
  const rect = canvas.getBoundingClientRect();
  pointer.x = event.clientX - rect.left;
  pointer.y = event.clientY - rect.top;
  if (event.pointerType === "touch") activateDash();
});
stage.addEventListener("pointermove", event => {
  if (!pointer.active) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = event.clientX - rect.left;
  pointer.y = event.clientY - rect.top;
});
window.addEventListener("pointerup", () => pointer.active = false);

startButton.addEventListener("click", startGame);
createRoomButton.addEventListener("click", () => connectRoom("create"));
joinRoomButton.addEventListener("click", () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    roomCodeInput.setCustomValidity("Enter a 5-character room code.");
    roomCodeInput.reportValidity();
    return;
  }
  roomCodeInput.setCustomValidity("");
  connectRoom("join", code);
});
roomCodeInput.addEventListener("input", () => {
  roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  roomCodeInput.setCustomValidity("");
});
startRoomButton.addEventListener("click", () => {
  if (multiplayer.role !== "host" || !multiplayer.room) return;
  multiplayer.socket.send(JSON.stringify({ type: "start" }));
});
copyRoomButton.addEventListener("click", async () => {
  const invite = new URL(location.href);
  invite.searchParams.set("room", multiplayer.room);
  try {
    await navigator.clipboard.writeText(invite.toString());
    copyRoomButton.textContent = "LINK COPIED";
    setTimeout(() => copyRoomButton.textContent = "COPY INVITE LINK", 1500);
  } catch {
    roomStatus.textContent = `Share code ${multiplayer.room} with your friend.`;
  }
});
soundButton.addEventListener("click", () => {
  soundOn = !soundOn;
  soundButton.textContent = soundOn ? "SOUND ON" : "SOUND OFF";
  if (soundOn && running) startMusic();
  else stopMusic();
});

resize();
window.addEventListener("load", resize);
const inviteCode = new URLSearchParams(location.search).get("room");
if (inviteCode && /^[A-Z0-9]{5}$/i.test(inviteCode)) {
  roomCodeInput.value = inviteCode.toUpperCase();
  setTimeout(() => joinRoomButton.click(), 0);
}
requestAnimationFrame(loop);
