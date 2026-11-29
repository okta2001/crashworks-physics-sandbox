// Crashworks part catalog: every buildable piece, its physics numbers and
// how it is drawn. One job: know what a crate, plank, ball, boulder, wheel,
// TNT block and the golden prize crate are, and paint them with texture.

export const PARTS = {
  crate: {
    name: 'Crate', kind: 'box', w: 46, h: 46, density: 1.0, friction: 0.62, restitution: 0.05,
    blurb: 'the honest building block',
  },
  plank: {
    name: 'Plank', kind: 'box', w: 138, h: 18, density: 0.8, friction: 0.58, restitution: 0.04,
    blurb: 'bridges, roofs, ramps',
  },
  beam: {
    name: 'Beam', kind: 'box', w: 320, h: 22, density: 0.8, friction: 0.58, restitution: 0.04,
    blurb: 'the long span: decks, bridges, roofs',
  },
  post: {
    name: 'Post', kind: 'box', w: 18, h: 116, density: 0.85, friction: 0.58, restitution: 0.04,
    blurb: 'a leg for whatever you dream up',
  },
  ball: {
    name: 'Ball', kind: 'circle', r: 20, density: 0.75, friction: 0.35, restitution: 0.48,
    blurb: 'bouncy, round, trouble',
  },
  wheel: {
    name: 'Wheel', kind: 'circle', r: 25, density: 1.1, friction: 0.3, restitution: 0.12,
    blurb: 'put two under a plank: a car',
  },
  boulder: {
    name: 'Boulder', kind: 'circle', r: 31, density: 2.3, friction: 0.5, restitution: 0.02,
    blurb: 'heavy. drops arguments',
  },
  tnt: {
    name: 'TNT', kind: 'box', w: 44, h: 44, density: 0.9, friction: 0.5, restitution: 0.05,
    blurb: 'explodes on a hard knock',
  },
  gold: {
    name: 'Gold crate', kind: 'box', w: 40, h: 40, density: 1.4, friction: 0.6, restitution: 0.05,
    blurb: 'the prize every challenge guards',
  },
};

export const PART_ORDER = ['crate', 'plank', 'beam', 'post', 'ball', 'wheel', 'boulder', 'tnt', 'gold'];

// small deterministic hash so a body's grain and speckles never shimmer
export function hash01(n) {
  let x = (n * 2654435761) % 4294967296;
  x = (x ^ (x >> 13)) * 1274126177 % 4294967296;
  return ((x ^ (x >> 16)) >>> 0) / 4294967296;
}

function woodGrain(ctx, body, base, dark) {
  ctx.fillStyle = base;
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.strokeRect(-body.w / 2 + 1, -body.h / 2 + 1, body.w - 2, body.h - 2);
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.35;
  const lines = Math.max(2, Math.floor(body.h / 12));
  for (let i = 1; i <= lines; i++) {
    const y = -body.h / 2 + (body.h * i) / (lines + 1) + (hash01(body.id * 7 + i) - 0.5) * 3;
    ctx.beginPath();
    ctx.moveTo(-body.w / 2 + 3, y);
    ctx.bezierCurveTo(-body.w / 6, y + 2, body.w / 6, y - 2, body.w / 2 - 3, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawCrate(ctx, body) {
  woodGrain(ctx, body, '#b9834a', '#7d5527');
  ctx.strokeStyle = '#7d5527';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-body.w / 2 + 2, -body.h / 2 + 2);
  ctx.lineTo(body.w / 2 - 2, body.h / 2 - 2);
  ctx.moveTo(body.w / 2 - 2, -body.h / 2 + 2);
  ctx.lineTo(-body.w / 2 + 2, body.h / 2 - 2);
  ctx.stroke();
}

function drawPlank(ctx, body) {
  woodGrain(ctx, body, '#c99a5b', '#8a6535');
  ctx.fillStyle = '#8a6535';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sx * (body.w / 2 - 8), 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTnt(ctx, body) {
  ctx.fillStyle = '#c33b2e';
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.fillStyle = '#e8e0cd';
  ctx.fillRect(-body.w / 2, -9, body.w, 18);
  ctx.fillStyle = '#8f1f16';
  ctx.font = 'bold 13px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TNT', 0, 1);
  ctx.strokeStyle = '#7c1a12';
  ctx.lineWidth = 2;
  ctx.strokeRect(-body.w / 2 + 1, -body.h / 2 + 1, body.w - 2, body.h - 2);
}

function drawGold(ctx, body) {
  const grad = ctx.createLinearGradient(-body.w / 2, -body.h / 2, body.w / 2, body.h / 2);
  grad.addColorStop(0, '#f6cf5e');
  grad.addColorStop(0.5, '#e3a81f');
  grad.addColorStop(1, '#b97e0e');
  ctx.fillStyle = grad;
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = '#8a5f08';
  ctx.lineWidth = 3;
  ctx.strokeRect(-body.w / 2 + 1.5, -body.h / 2 + 1.5, body.w - 3, body.h - 3);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  const r = 7;
  ctx.moveTo(0, -r);
  for (let i = 1; i < 10; i++) {
    const ang = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
  }
  ctx.closePath();
  ctx.fill();
}

function drawBall(ctx, body) {
  ctx.fillStyle = '#e8762c';
  ctx.beginPath();
  ctx.arc(0, 0, body.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b3541a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, body.r - 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, body.r * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-body.r, 0);
  ctx.lineTo(body.r, 0);
  ctx.stroke();
}

function drawWheel(ctx, body) {
  ctx.fillStyle = '#33383f';
  ctx.beginPath();
  ctx.arc(0, 0, body.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#191d22';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, body.r - 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#9aa3ad';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * (body.r - 4), Math.sin(a) * (body.r - 4));
    ctx.stroke();
  }
  ctx.fillStyle = '#c8cfd6';
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoulder(ctx, body) {
  ctx.fillStyle = '#7d838c';
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const rr = body.r * (0.88 + hash01(body.id * 31 + i) * 0.16);
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#565c64';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#9aa0a8';
  for (let i = 0; i < 5; i++) {
    const a = hash01(body.id * 57 + i) * Math.PI * 2;
    const d = hash01(body.id * 91 + i) * body.r * 0.55;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

const DRAWERS = {
  crate: drawCrate, plank: drawPlank, beam: drawPlank, post: drawPlank, ball: drawBall,
  wheel: drawWheel, boulder: drawBoulder, tnt: drawTnt, gold: drawGold,
};

export function drawPart(ctx, body) {
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  const draw = DRAWERS[body.part] || drawCrate;
  draw(ctx, body);
  ctx.restore();
}
