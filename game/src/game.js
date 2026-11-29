// Crashworks — Physics Sandbox Yard.
// The app: canvas rendering, the build/spawn toolbar, scenes, challenges,
// tools (spawn, drag, bomb, erase), explosions, dust and motion trails.
// Physics lives in physics.js, parts in parts.js, scenes in scenes.js;
// this file runs the yard and talks to the player.

import { makeBody, stepWorld, wake, collide } from './physics.js';
import { PARTS, PART_ORDER, drawPart, hash01 } from './parts.js';
import { WORLD_W, WORLD_H, FLOOR_Y, SCENES, CHALLENGES, addPart } from './scenes.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const world = { bodies: [], gravityScale: 1 };
let particles = [];
let trails = new Map();
let explosions = []; // {x, y, delay}

const state = {
  tool: 'spawn', // 'spawn' | 'drag' | 'bomb' | 'erase'
  part: 'crate',
  scene: 'tower',
  challenge: null, // challenge id while a challenge runs
  challengeRefs: null,
  won: false,
  paused: false,
  mouse: { x: 0, y: 0, down: false },
  dragBody: null,
  dragPrev: null,
  message: 'Pick a part, click the yard to build. Then drop something heavy on it.',
  flash: 0,
};

// --- layout -----------------------------------------------------------------

function viewTransform() {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  const scale = Math.min(cw / WORLD_W, ch / WORLD_H);
  return { scale, ox: (cw - WORLD_W * scale) / 2, oy: (ch - WORLD_H * scale) / 2 };
}

function toWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const { scale, ox, oy } = viewTransform();
  return { x: (clientX - rect.left - ox) / scale, y: (clientY - rect.top - oy) / scale };
}

// --- toolbar geometry ---------------------------------------------------------

const BAR_H = 58;
const BAR2_Y = BAR_H + 6;
const buttons = [];

function buildButtons() {
  buttons.length = 0;
  let x = 150;
  for (const part of PART_ORDER) {
    buttons.push({ id: 'part:' + part, x, y: 8, w: 76, h: 42, label: PARTS[part].name.split(' ')[0] });
    x += 82;
  }
  const tools = [['drag', 'Drag'], ['bomb', 'Bomb'], ['erase', 'Erase']];
  x = WORLD_W - 3 * 76 - 130;
  for (const [id, label] of tools) {
    buttons.push({ id: 'tool:' + id, x, y: 8, w: 70, h: 42, label });
    x += 76;
  }
  buttons.push({ id: 'pause', x: WORLD_W - 124, y: 8, w: 56, h: 42, label: 'Pause' });
  buttons.push({ id: 'gravity', x: WORLD_W - 62, y: 8, w: 56, h: 42, label: 'Flip G' });
  let sx = 150;
  for (const id of Object.keys(SCENES)) {
    buttons.push({ id: 'scene:' + id, x: sx, y: BAR2_Y, w: 92, h: 34, label: SCENES[id].name });
    sx += 98;
  }
  sx = 620;
  for (const id of Object.keys(CHALLENGES)) {
    buttons.push({ id: 'challenge:' + id, x: sx, y: BAR2_Y, w: 148, h: 34, label: CHALLENGES[id].name });
    sx += 154;
  }
  buttons.push({ id: 'clear', x: WORLD_W - 110, y: BAR2_Y, w: 104, h: 34, label: 'Clear parts' });
}
buildButtons();

function buttonAt(x, y) {
  for (const b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

function buttonSelected(b) {
  if (b.id.startsWith('part:')) return state.tool === 'spawn' && state.part === b.id.slice(5);
  if (b.id.startsWith('tool:')) return state.tool === b.id.slice(5);
  if (b.id.startsWith('scene:')) return !state.challenge && state.scene === b.id.slice(6);
  if (b.id.startsWith('challenge:')) return state.challenge === b.id.slice(10);
  if (b.id === 'pause') return state.paused;
  return false;
}

// --- scene / challenge control ----------------------------------------------

function loadScene(id) {
  world.bodies = [];
  particles = [];
  trails = new Map();
  explosions = [];
  state.challenge = null;
  state.challengeRefs = null;
  state.won = false;
  state.scene = id;
  SCENES[id].build(world);
  state.message = SCENES[id].name + ' yard. Build on it, break it, make it yours.';
}

function loadChallenge(id) {
  world.bodies = [];
  particles = [];
  trails = new Map();
  explosions = [];
  state.won = false;
  state.challenge = id;
  state.challengeRefs = CHALLENGES[id].build(world);
  state.message = CHALLENGES[id].goal;
}

function clearParts() {
  world.bodies = world.bodies.filter((b) => b.isStatic);
  state.challenge = null;
  state.message = 'Yard cleared. A blank canvas of grass and possibility.';
}

// --- explosions ---------------------------------------------------------------

function explode(x, y, power = 1) {
  state.flash = 1;
  const radius = 210 * power;
  for (const body of world.bodies) {
    if (body.isStatic) continue;
    const dx = body.x - x, dy = body.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius) continue;
    wake(body);
    const fall = 1 - d / radius;
    const push = 950 * fall * power + 120;
    const nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
    body.vx += nx * push;
    body.vy += ny * push - 260 * fall * power;
    body.va += (hash01(body.id * 13 + Math.floor(x)) - 0.5) * 9 * fall;
    if (body.part === 'tnt') explosions.push({ x: body.x, y: body.y, delay: 6, body });
  }
  for (let i = 0; i < 42 * power; i++) {
    const a = hash01(i * 7 + Math.floor(x) + particles.length) * Math.PI * 2;
    const sp = 90 + hash01(i * 17 + Math.floor(y)) * 520;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
      life: 0.7 + hash01(i * 23) * 0.7, maxLife: 1.4,
      size: 2 + hash01(i * 29) * 5,
      color: i % 3 === 0 ? '#f2a541' : i % 3 === 1 ? '#d96b27' : '#8d8378',
      grav: 500,
    });
  }
}

function detonateTnt(body) {
  world.bodies = world.bodies.filter((b) => b !== body);
  explode(body.x, body.y, 1);
}

function checkTntImpacts() {
  const tnts = world.bodies.filter((b) => b.part === 'tnt');
  if (tnts.length === 0) return;
  for (const tnt of tnts) {
    for (const other of world.bodies) {
      if (other === tnt) continue;
      const rel = Math.hypot(other.vx - tnt.vx, other.vy - tnt.vy);
      if (rel > 330 && collide(tnt, other).length > 0) {
        detonateTnt(tnt);
        return;
      }
    }
  }
}

// --- input --------------------------------------------------------------------

function pressButton(b) {
  const [kind, arg] = b.id.split(':');
  if (kind === 'part') { state.part = arg; state.tool = 'spawn'; }
  else if (kind === 'tool') state.tool = arg;
  else if (kind === 'scene') loadScene(arg);
  else if (kind === 'challenge') loadChallenge(arg);
  else if (b.id === 'pause') state.paused = !state.paused;
  else if (b.id === 'gravity') {
    world.gravityScale *= -1;
    for (const body of world.bodies) wake(body);
    state.message = world.gravityScale < 0 ? 'Gravity flipped. The sky is now the floor.' : 'Gravity back to normal. Boring, but safe.';
  } else if (b.id === 'clear') clearParts();
  statusEl.textContent = state.message;
}

canvas.addEventListener('pointerdown', (ev) => {
  const p = toWorld(ev.clientX, ev.clientY);
  state.mouse = { x: p.x, y: p.y, down: true };
  const b = buttonAt(p.x, p.y);
  if (b) { pressButton(b); return; }
  if (p.y < BAR2_Y + 40) return;
  if (state.tool === 'spawn') {
    const body = addPart(world, state.part, p.x, p.y);
    wake(body);
    state.message = PARTS[state.part].name + ' dropped in. ' + PARTS[state.part].blurb + '.';
  } else if (state.tool === 'bomb') {
    explode(p.x, p.y, 1);
  } else if (state.tool === 'erase') {
    const hit = [...world.bodies].reverse().find((bd) => !bd.isStatic && Math.hypot(bd.x - p.x, bd.y - p.y) < 46);
    if (hit) world.bodies = world.bodies.filter((bd) => bd !== hit);
  } else if (state.tool === 'drag') {
    const hit = [...world.bodies].reverse().find((bd) => !bd.isStatic && Math.hypot(bd.x - p.x, bd.y - p.y) < 52);
    if (hit) { state.dragBody = hit; wake(hit); state.dragPrev = p; }
  }
});

canvas.addEventListener('pointermove', (ev) => {
  const p = toWorld(ev.clientX, ev.clientY);
  state.mouse.x = p.x; state.mouse.y = p.y;
  if (state.dragBody && state.dragPrev) {
    const body = state.dragBody;
    body.vx = (p.x - state.dragPrev.x) * 14;
    body.vy = (p.y - state.dragPrev.y) * 14;
    body.x = p.x; body.y = p.y;
    body.va = 0;
    state.dragPrev = p;
  }
});

canvas.addEventListener('pointerup', () => {
  state.mouse.down = false;
  state.dragBody = null;
  state.dragPrev = null;
});

canvas.addEventListener('keydown', (ev) => {
  if (ev.code === 'Space') { state.paused = !state.paused; ev.preventDefault(); }
  if (ev.key === 'g' || ev.key === 'G') pressButton({ id: 'gravity' });
});

// --- drawing ------------------------------------------------------------------

function drawSky() {
  const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  grad.addColorStop(0, '#8ec9e8');
  grad.addColorStop(0.62, '#cfe8f5');
  grad.addColorStop(0.63, '#a8c68f');
  grad.addColorStop(1, '#7fa463');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = '#f7d774';
  ctx.beginPath();
  ctx.arc(1150, 120, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [[220, 110, 1], [560, 80, 0.7], [880, 150, 0.85]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 24 * s, cy + 4 * s, 20 * s, 0, Math.PI * 2);
    ctx.arc(cx - 25 * s, cy + 5 * s, 18 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#8fb573';
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  for (let x = 0; x <= WORLD_W; x += 160) {
    ctx.lineTo(x + 80, FLOOR_Y - 60 - hash01(x) * 50);
    ctx.lineTo(x + 160, FLOOR_Y);
  }
  ctx.lineTo(WORLD_W, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
}

function drawStatic(body) {
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  const w = body.w, h = body.h;
  if (body.style === 'ground') {
    ctx.fillStyle = '#6d4c2f';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5da24a';
    ctx.fillRect(-w / 2, -h / 2, w, 14);
    ctx.fillStyle = '#4c8a3d';
    for (let x = -w / 2 + 8; x < w / 2; x += 26) ctx.fillRect(x, -h / 2 + 14, 3, 5);
  } else if (body.style === 'cliff') {
    ctx.fillStyle = '#8a7f72';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5da24a';
    ctx.fillRect(-w / 2, -h / 2, w, 12);
    ctx.strokeStyle = 'rgba(60,50,40,0.35)';
    ctx.lineWidth = 2;
    for (let y = -h / 2 + 42; y < h / 2; y += 44) {
      ctx.beginPath();
      ctx.moveTo(-w / 2, y);
      ctx.lineTo(w / 2, y + 6);
      ctx.stroke();
    }
  } else if (body.style === 'ramp') {
    ctx.fillStyle = '#a4743c';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = '#7d5527';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  } else {
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#7e8894';
    for (let x = -w / 2 + 14; x < w / 2 - 6; x += 34) ctx.fillRect(x, -h / 2 + 4, 3, h - 8);
    ctx.strokeStyle = '#5f6871';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  }
  ctx.restore();
}

function drawToolbar() {
  ctx.fillStyle = 'rgba(24,29,38,0.92)';
  ctx.fillRect(0, 0, WORLD_W, BAR_H);
  ctx.fillRect(0, BAR2_Y, WORLD_W, 42);
  ctx.fillStyle = '#f2a541';
  ctx.font = 'bold 21px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CRASH', 14, 20);
  ctx.fillStyle = '#f5f2ea';
  ctx.fillText('WORKS', 14, 42);
  ctx.font = 'bold 12.5px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  for (const b of buttons) {
    const sel = buttonSelected(b);
    ctx.fillStyle = sel ? '#f2a541' : '#39424f';
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 7);
    ctx.fill();
    ctx.fillStyle = sel ? '#23272e' : '#e8e4da';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
  }
  ctx.font = '12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#c8cfd6';
  ctx.textAlign = 'left';
  ctx.fillText('Scenes:', 14, BAR2_Y + 21);
  ctx.fillText('Goals:', 566, BAR2_Y + 21);
}

function drawBanner() {
  if (state.challenge && !state.won) {
    ctx.fillStyle = 'rgba(24,29,38,0.85)';
    ctx.beginPath();
    ctx.roundRect(WORLD_W / 2 - 330, 116, 660, 40, 9);
    ctx.fill();
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 17px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL: ' + CHALLENGES[state.challenge].goal, WORLD_W / 2, 137);
  }
  if (state.won) {
    ctx.fillStyle = 'rgba(24,29,38,0.88)';
    ctx.beginPath();
    ctx.roundRect(WORLD_W / 2 - 260, 116, 520, 52, 10);
    ctx.fill();
    ctx.fillStyle = '#7ee787';
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHALLENGE COMPLETE!', WORLD_W / 2, 143);
  }
  ctx.font = '14.5px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(24,29,38,0.75)';
  const wText = Math.min(880, 20 + ctx.measureText(state.message).width + 18);
  ctx.beginPath();
  ctx.roundRect(10, WORLD_H - 34, wText, 26, 7);
  ctx.fill();
  ctx.fillStyle = '#f5f2ea';
  ctx.fillText(state.message, 20, WORLD_H - 20);
  const count = world.bodies.filter((b) => !b.isStatic).length;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(24,29,38,0.75)';
  ctx.beginPath();
  ctx.roundRect(WORLD_W - 128, WORLD_H - 34, 118, 26, 7);
  ctx.fill();
  ctx.fillStyle = '#f5f2ea';
  ctx.fillText(count + ' parts in play', WORLD_W - 20, WORLD_H - 20);
}

function drawGhost() {
  if (state.tool !== 'spawn' || state.mouse.y < BAR2_Y + 44) return;
  const def = PARTS[state.part];
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.translate(state.mouse.x, state.mouse.y);
  ctx.strokeStyle = '#23272e';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 2;
  if (def.kind === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, def.r, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeRect(-def.w / 2, -def.h / 2, def.w, def.h);
  }
  ctx.restore();
}

function render() {
  const dpr = window.devicePixelRatio || 1;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const { scale, ox, oy } = viewTransform();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1c2129';
  ctx.fillRect(0, 0, cw, ch);
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  drawSky();
  for (const body of world.bodies) if (body.isStatic) drawStatic(body);
  // motion trails under the bodies
  for (const [id, pts] of trails) {
    if (pts.length < 2) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    void id;
  }
  for (const body of world.bodies) if (!body.isStatic) drawPart(ctx, body);
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255,190,80,' + (state.flash * 0.35) + ')';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }
  drawGhost();
  drawToolbar();
  drawBanner();
}

// --- simulation ---------------------------------------------------------------

function simulate(dt) {
  if (!state.paused) {
    stepWorld(world, dt);
    checkTntImpacts();
    for (const ex of explosions) {
      ex.delay -= 1;
      if (ex.delay <= 0 && ex.body) {
        world.bodies = world.bodies.filter((b) => b !== ex.body);
        explode(ex.x, ex.y, 0.9);
        ex.body = null;
      }
    }
    explosions = explosions.filter((e) => e.body);
    for (const body of world.bodies) {
      const speed = Math.hypot(body.vx, body.vy);
      if (speed > 430 && !body.isStatic) {
        const pts = trails.get(body.id) || [];
        pts.push({ x: body.x, y: body.y });
        if (pts.length > 12) pts.shift();
        trails.set(body.id, pts);
      } else if (trails.has(body.id)) {
        const pts = trails.get(body.id);
        pts.shift();
        if (pts.length === 0) trails.delete(body.id);
      }
    }
    if (state.challenge && !state.won && state.challengeRefs) {
      if (CHALLENGES[state.challenge].check(state.challengeRefs)) {
        state.won = true;
        state.message = 'Goal reached: ' + CHALLENGES[state.challenge].goal;
        for (let i = 0; i < 36; i++) {
          particles.push({
            x: WORLD_W / 2 + (hash01(i * 3) - 0.5) * 420, y: 190,
            vx: (hash01(i * 5) - 0.5) * 160, vy: -60 - hash01(i * 7) * 120,
            life: 1.2, maxLife: 1.2, size: 3.4,
            color: ['#7ee787', '#ffd97a', '#f2a541'][i % 3], grav: 300,
          });
        }
      }
    }
  }
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.grav || 0) * dt;
    p.life -= dt;
  }
  particles = particles.filter((p) => p.life > 0);
  state.flash = Math.max(0, state.flash - dt * 3);
}

// --- screenshot scenes: fixed-step stills the maker captures ------------------

function settle(steps) {
  for (let i = 0; i < steps; i++) stepWorld(world, 1 / 60);
}

function setupShot(kind) {
  if (kind === 'collapse') {
    loadSceneShots('pyramid');
    const boulder = addPart(world, 'boulder', 905, 540, { vx: -390, vy: -40 });
    wake(boulder);
    settle(52);
    state.message = 'The boulder met the pyramid. Gravity did the rest.';
  } else if (kind === 'flight') {
    loadSceneShots('bridge');
    const ball = addPart(world, 'ball', 150, 240, { vx: 700, vy: -240 });
    wake(ball);
    for (let i = 0; i < 26; i++) {
      stepWorld(world, 1 / 60);
      const pts = trails.get(ball.id) || [];
      pts.push({ x: ball.x, y: ball.y });
      trails.set(ball.id, pts);
    }
    state.message = 'A ball, mid-flight over the bridge. Where it lands is physics.';
  } else if (kind === 'challenge') {
    loadChallenge('basket');
    const ball = state.challengeRefs.ball;
    ball.vx = 200;
    wake(ball);
    settle(128);
    state.message = CHALLENGES.basket.goal;
  } else {
    loadSceneShots('tower');
    settle(110);
    state.part = 'plank';
    state.tool = 'spawn';
    state.mouse = { x: 430, y: 330, down: false };
    state.message = 'The tower stands. For now. Pick a part and click to build.';
  }
}

function loadSceneShots(id) {
  world.bodies = [];
  particles = [];
  state.challenge = null;
  state.challengeRefs = null;
  state.won = false;
  state.scene = id;
  SCENES[id].build(world);
}

// --- boot -----------------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  setupShot(shot);
  render();
} else {
  loadScene('tower');
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc > 1 / 60) {
      simulate(1 / 60);
      acc -= 1 / 60;
    }
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
