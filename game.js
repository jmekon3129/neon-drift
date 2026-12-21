const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayMessage = document.getElementById("overlayMessage");
const startButton = document.getElementById("startButton");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const speedText = document.getElementById("speedText");
const statusText = document.getElementById("statusText");
const soundButton = document.getElementById("soundButton");

let w = 0;
let h = 0;
let dpr = 1;
let running = false;
let soundOn = true;
let lastTime = 0;
let elapsed = 0;
let score = 0;
let best = Number(localStorage.getItem("neonDriftBest") || 0);
let spawnTimer = 0;
let coreTimer = 0;
let shake = 0;
let flash = 0;
let audioCtx = null;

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
  reset();
  running = true;
  lastTime = performance.now();
  overlay.classList.remove("active");
  statusText.textContent = "LIVE";
  tone(220, 0.06, "sine", 0.03);
}

function endGame() {
  running = false;
  if (score > best) {
    best = Math.floor(score);
    localStorage.setItem("neonDriftBest", String(best));
  }
  bestEl.textContent = formatScore(best);
  overlayTitle.innerHTML = "RUN<br />OVER";
  overlayMessage.innerHTML = `Score ${formatScore(score)} · Best ${formatScore(best)}<br />The void remembers.`;
  startButton.innerHTML = "RUN AGAIN <span>↗</span>";
  overlay.classList.add("active");
  statusText.textContent = "DOWN";
  tone(70, 0.24, "sawtooth", 0.035);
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

function spawnEnemy() {
  const difficulty = Math.min(elapsed / 28, 1);
  const side = Math.floor(Math.random() * 4);
  let x, y;
  if (side === 0) { x = Math.random() * w; y = -30; }
  if (side === 1) { x = w + 30; y = Math.random() * h; }
  if (side === 2) { x = Math.random() * w; y = h + 30; }
  if (side === 3) { x = -30; y = Math.random() * h; }

  const angle = Math.atan2(player.y - y, player.x - x);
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
  elapsed += dt;
  const difficulty = Math.min(elapsed / 45, 1);
  const speedMultiplier = 1 + difficulty * 0.8;
  speedText.textContent = `${speedMultiplier.toFixed(1)}X`;
  score += dt * (10 + difficulty * 20);
  updateHud();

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
    enemy.life += dt;
    enemy.angle += enemy.spin * dt;
    enemy.x += enemy.vx * dt * (1 + difficulty * 0.12);
    enemy.y += enemy.vy * dt * (1 + difficulty * 0.12);
    if (enemy.x < -100 || enemy.x > w + 100 || enemy.y < -100 || enemy.y > h + 100) {
      enemies.splice(i, 1);
      continue;
    }
    const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (dist < player.r + enemy.r && player.invulnerable <= 0) {
      shake = 12;
      flash = 0.6;
      burst(player.x, player.y, "#ff3158", 28);
      endGame();
      return;
    }
  }

  for (let i = cores.length - 1; i >= 0; i--) {
    const core = cores[i];
    core.life += dt;
    core.pulse += dt * 4;
    const dist = Math.hypot(player.x - core.x, player.y - core.y);
    if (dist < player.r + core.r + 4) {
      score += 150;
      burst(core.x, core.y, "#52d7ff", 18);
      cores.splice(i, 1);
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
}

function loop(time) {
  const dt = Math.min((time - lastTime) / 1000, 0.033);
  lastTime = time;
  if (running) update(dt);
  draw();
  requestAnimationFrame(loop);
}

window.addEventListener("resize", resize);
window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "shift"].includes(key)) event.preventDefault();
  keys.add(key);
  if ((key === "shift" || key === " ") && running) activateDash();
  if (key === "enter" && !running) startGame();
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
soundButton.addEventListener("click", () => {
  soundOn = !soundOn;
  soundButton.textContent = soundOn ? "SOUND ON" : "SOUND OFF";
});

resize();
window.addEventListener("load", resize);
requestAnimationFrame(loop);
