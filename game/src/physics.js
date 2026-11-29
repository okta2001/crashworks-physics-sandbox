// Crashworks rigid-body engine: boxes and circles with gravity, stacking,
// friction, restitution, sleeping and distance-free impulse solving.
// One job: given a world of bodies, advance it one fixed step at a time.

export const GRAVITY = 1500; // px per second^2, downward

let nextBodyId = 1;

export function makeBody(spec) {
  const isStatic = spec.isStatic === true;
  const body = {
    id: nextBodyId++,
    kind: spec.kind, // 'box' | 'circle'
    x: spec.x, y: spec.y,
    w: spec.w || 0, h: spec.h || 0, r: spec.r || 0,
    angle: spec.angle || 0,
    vx: spec.vx || 0, vy: spec.vy || 0, va: spec.va || 0,
    friction: spec.friction !== undefined ? spec.friction : 0.55,
    restitution: spec.restitution !== undefined ? spec.restitution : 0.08,
    isStatic,
    part: spec.part || 'crate',
    label: spec.label || '',
    sleepy: 0, asleep: false,
    bornAt: spec.bornAt || 0,
  };
  if (isStatic) {
    body.invMass = 0; body.invInertia = 0;
  } else if (body.kind === 'circle') {
    const mass = (spec.density || 1) * Math.PI * body.r * body.r / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (0.5 * mass * body.r * body.r);
  } else {
    const mass = (spec.density || 1) * body.w * body.h / 1000;
    body.invMass = 1 / mass;
    body.invInertia = 1 / (mass * (body.w * body.w + body.h * body.h) / 12);
  }
  return body;
}

export function wake(body) {
  body.asleep = false;
  body.sleepy = 0;
}

export function pointVelocity(body, px, py) {
  const rx = px - body.x, ry = py - body.y;
  return { x: body.vx - body.va * ry, y: body.vy + body.va * rx };
}

function applyImpulse(body, ix, iy, px, py) {
  if (body.invMass === 0) return;
  // a sleeping body treats small loads as if it were static; only a real
  // knock (a big velocity change) wakes it and lets the impulse through
  const dv = Math.hypot(ix, iy) * body.invMass;
  if (body.asleep) {
    if (dv <= 40) return;
    wake(body);
  }
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x, ry = py - body.y;
  body.va += (rx * iy - ry * ix) * body.invInertia;
}

// --- geometry helpers -------------------------------------------------------

export function boxCorners(body) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  const hw = body.w / 2, hh = body.h / 2;
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    pts.push({ x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c });
  }
  return pts;
}

function toLocal(body, px, py) {
  const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
  const dx = px - body.x, dy = py - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

function toWorld(body, lx, ly) {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function pointInBox(body, px, py) {
  const l = toLocal(body, px, py);
  return Math.abs(l.x) <= body.w / 2 && Math.abs(l.y) <= body.h / 2;
}

// --- narrow phase: each returns a list of contacts {nx, ny, depth, px, py} --

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return [];
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  return [{ nx, ny, depth: rr - d, px: a.x + nx * a.r, py: a.y + ny * a.r }];
}

function collideCircleBox(circle, box) {
  const l = toLocal(box, circle.x, circle.y);
  const hw = box.w / 2, hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, l.x));
  const cy = Math.max(-hh, Math.min(hh, l.y));
  if (cx === l.x && cy === l.y) {
    // circle centre inside the box: push out along the shallowest face
    const dxOut = hw - Math.abs(l.x), dyOut = hh - Math.abs(l.y);
    let nl;
    if (dxOut < dyOut) nl = { x: l.x >= 0 ? 1 : -1, y: 0, depth: dxOut + circle.r };
    else nl = { x: 0, y: l.y >= 0 ? 1 : -1, depth: dyOut + circle.r };
    const c = Math.cos(box.angle), s = Math.sin(box.angle);
    return [{
      nx: nl.x * c - nl.y * s, ny: nl.x * s + nl.y * c, depth: nl.depth,
      px: circle.x, py: circle.y,
    }];
  }
  const w = toWorld(box, cx, cy);
  const dx = circle.x - w.x, dy = circle.y - w.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= circle.r * circle.r) return [];
  const d = Math.sqrt(d2) || 0.0001;
  return [{ nx: dx / d, ny: dy / d, depth: circle.r - d, px: w.x, py: w.y }];
}

// Box-box via reference-face clipping (the Box2D-lite method): the face of
// one box becomes the reference, the other's facing edge is clipped to it,
// and the surviving points are the contacts. Stacks rest on two honest
// points instead of whichever corners happen to fall inside.
function collideBoxBox(a, b) {
  const axesOf = (body) => {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  };
  const axesA = axesOf(a), axesB = axesOf(b);
  const halfA = [a.w / 2, a.h / 2], halfB = [b.w / 2, b.h / 2];
  const extent = (axes, half, nx, ny) =>
    half[0] * Math.abs(nx * axes[0].x + ny * axes[0].y) +
    half[1] * Math.abs(nx * axes[1].x + ny * axes[1].y);

  // the axis of least penetration over both boxes' face axes
  let best = null;
  const candidates = [
    { owner: a, other: b, axes: axesA, otherAxes: axesB, half: halfA, otherHalf: halfB, idx: 0 },
    { owner: a, other: b, axes: axesA, otherAxes: axesB, half: halfA, otherHalf: halfB, idx: 1 },
    { owner: b, other: a, axes: axesB, otherAxes: axesA, half: halfB, otherHalf: halfA, idx: 0 },
    { owner: b, other: a, axes: axesB, otherAxes: axesA, half: halfB, otherHalf: halfA, idx: 1 },
  ];
  for (const cand of candidates) {
    let nx = cand.axes[cand.idx].x, ny = cand.axes[cand.idx].y;
    const ddx = cand.other.x - cand.owner.x, ddy = cand.other.y - cand.owner.y;
    if (ddx * nx + ddy * ny < 0) { nx = -nx; ny = -ny; }
    const dist = Math.abs(ddx * nx + ddy * ny);
    const sep = dist - cand.half[cand.idx] - extent(cand.otherAxes, cand.otherHalf, nx, ny);
    if (sep > 0) return [];
    if (!best || sep > best.sep) best = { ...cand, nx, ny, sep };
  }

  // reference face: centre, tangent and tangent half-extent
  const ref = best.owner, inc = best.other;
  const refAxes = ref === a ? axesA : axesB;
  const incAxes = inc === a ? axesA : axesB;
  const refHalf = ref === a ? halfA : halfB;
  const incHalf = inc === a ? halfA : halfB;
  const refCenter = {
    x: ref.x + best.nx * refHalf[best.idx],
    y: ref.y + best.ny * refHalf[best.idx],
  };
  const tangent = refAxes[1 - best.idx];
  const tangentHalf = refHalf[1 - best.idx];

  // incident face: box axes are unsigned, so test all four signed faces
  // and take the one whose outward normal points back at the reference
  let incIdx = 0, incSign = 1, mostOpposed = Infinity;
  for (let j = 0; j < 2; j++) {
    for (const s of [1, -1]) {
      const d = best.nx * incAxes[j].x * s + best.ny * incAxes[j].y * s;
      if (d < mostOpposed) { mostOpposed = d; incIdx = j; incSign = s; }
    }
  }
  const incCenter = {
    x: inc.x + incAxes[incIdx].x * incSign * incHalf[incIdx],
    y: inc.y + incAxes[incIdx].y * incSign * incHalf[incIdx],
  };
  const incTangent = incAxes[1 - incIdx];
  let seg = [
    { x: incCenter.x - incTangent.x * incHalf[1 - incIdx], y: incCenter.y - incTangent.y * incHalf[1 - incIdx] },
    { x: incCenter.x + incTangent.x * incHalf[1 - incIdx], y: incCenter.y + incTangent.y * incHalf[1 - incIdx] },
  ];
  // clip the segment to the reference face's span along its tangent
  for (const side of [-1, 1]) {
    if (seg.length === 0) break;
    const planePoint = {
      x: refCenter.x + tangent.x * tangentHalf * side,
      y: refCenter.y + tangent.y * tangentHalf * side,
    };
    const d0 = (seg[0].x - planePoint.x) * tangent.x * side + (seg[0].y - planePoint.y) * tangent.y * side;
    const d1 = (seg[1].x - planePoint.x) * tangent.x * side + (seg[1].y - planePoint.y) * tangent.y * side;
    // inside is d <= 0: both out discards the segment, both in keeps it whole
    if (d0 > 0 && d1 > 0) { seg = []; break; }
    if (d0 <= 0 && d1 <= 0) continue;
    const t = d0 / (d0 - d1);
    const mid = {
      x: seg[0].x + (seg[1].x - seg[0].x) * t,
      y: seg[0].y + (seg[1].y - seg[0].y) * t,
    };
    seg = d0 > 0 ? [mid, seg[1]] : [seg[0], mid];
  }
  // the contact normal must point from a to b regardless of who referenced
  let nx = best.nx, ny = best.ny;
  if (ref === b) { nx = -nx; ny = -ny; }
  const contacts = [];
  for (const p of seg) {
    const sepP = (p.x - refCenter.x) * best.nx + (p.y - refCenter.y) * best.ny;
    if (sepP <= 0.6) contacts.push({ nx, ny, depth: Math.max(0, -sepP), px: p.x, py: p.y });
  }
  if (contacts.length === 0) {
    contacts.push({ nx, ny, depth: Math.max(0, -best.sep), px: (a.x + b.x) / 2, py: (a.y + b.y) / 2 });
  }
  return contacts;
}

export function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return collideCircleCircle(a, b);
  // collideCircleBox reports its normal box -> circle; the solver's
  // convention is a -> b, so flip only when the circle is a.
  if (a.kind === 'circle' && b.kind === 'box') {
    return collideCircleBox(a, b).map((ct) => ({ nx: -ct.nx, ny: -ct.ny, depth: ct.depth, px: ct.px, py: ct.py }));
  }
  if (a.kind === 'box' && b.kind === 'circle') return collideCircleBox(b, a);
  return collideBoxBox(a, b);
}

// --- solver -----------------------------------------------------------------

// Velocity solve, Jacobi style: within one iteration every contact's
// impulse is computed from the same velocity snapshot, then all are
// applied together. Solving contacts one after another in a fixed order
// biases stacks — the first corner solved always pushes harder than the
// second, and a resting tower walks itself over.
function computeImpulse(a, b, ct) {
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) { ct.jn = 0; ct.jt = 0; return; }
  const rv = pointVelocity(b, ct.px, ct.py);
  const lv = pointVelocity(a, ct.px, ct.py);
  const relX = rv.x - lv.x, relY = rv.y - lv.y;
  const velAlongNormal = relX * ct.nx + relY * ct.ny;
  const ra = { x: ct.px - a.x, y: ct.py - a.y };
  const rb = { x: ct.px - b.x, y: ct.py - b.y };
  const raCrossN = ra.x * ct.ny - ra.y * ct.nx;
  const rbCrossN = rb.x * ct.ny - rb.y * ct.nx;
  const denom = totalInv + raCrossN * raCrossN * a.invInertia + rbCrossN * rbCrossN * b.invInertia;
  const restitution = velAlongNormal < -200 ? Math.max(a.restitution, b.restitution) : 0;
  ct.jn = velAlongNormal < 0 ? -(1 + restitution) * velAlongNormal / denom : 0;

  // friction from the same snapshot, clamped by the normal impulse
  let tx = relX - velAlongNormal * ct.nx;
  let ty = relY - velAlongNormal * ct.ny;
  const tLen = Math.hypot(tx, ty);
  ct.jt = 0;
  ct.tx = 0; ct.ty = 0;
  if (tLen > 0.0001) {
    const ux = tx / tLen, uy = ty / tLen;
    const raCrossT = ra.x * uy - ra.y * ux;
    const rbCrossT = rb.x * uy - rb.y * ux;
    const denomT = totalInv + raCrossT * raCrossT * a.invInertia + rbCrossT * rbCrossT * b.invInertia;
    let jt = -tLen / denomT;
    const maxFriction = Math.abs(ct.jn) * Math.sqrt(a.friction * b.friction);
    ct.jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
    ct.tx = ux; ct.ty = uy;
  }
}

function applyContact(a, b, ct) {
  if (ct.jn) {
    applyImpulse(a, -ct.jn * ct.nx, -ct.jn * ct.ny, ct.px, ct.py);
    applyImpulse(b, ct.jn * ct.nx, ct.jn * ct.ny, ct.px, ct.py);
  }
  if (ct.jt) {
    applyImpulse(a, -ct.jt * ct.tx, -ct.jt * ct.ty, ct.px, ct.py);
    applyImpulse(b, ct.jt * ct.tx, ct.jt * ct.ty, ct.px, ct.py);
  }
}

// Positional correction runs ONCE per step on freshly measured contacts:
// correcting inside every solver iteration compounds the same depth over
// and over and stacks jitter themselves apart.
function correctPositions(a, b) {
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return;
  const hits = collide(a, b);
  if (hits.length === 0) return;
  const share = 1 / hits.length;
  const slop = 0.5, percent = 0.6;
  for (const ct of hits) {
    const corr = Math.max(ct.depth - slop, 0) * percent * share / totalInv;
    if (!a.asleep) { a.x -= ct.nx * corr * a.invMass; a.y -= ct.ny * corr * a.invMass; }
    if (!b.asleep) { b.x += ct.nx * corr * b.invMass; b.y += ct.ny * corr * b.invMass; }
  }
}

export function stepWorld(world, dt) {
  const bodies = world.bodies;
  for (const body of bodies) {
    if (body.invMass === 0 || body.asleep) continue;
    body.vy += GRAVITY * world.gravityScale * dt;
    body.vx *= (1 - 0.02 * dt);
    // hard caps: a sandbox stays readable, nothing teleports or spins away
    const speed = Math.hypot(body.vx, body.vy);
    if (speed > 1500) { body.vx = body.vx / speed * 1500; body.vy = body.vy / speed * 1500; }
    body.va = Math.max(-14, Math.min(14, body.va));
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.va * dt;
    body.va *= (1 - 0.4 * dt);
  }
  // gather contacts once, then iterate the solver over them
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (a.invMass === 0 && b.invMass === 0) continue;
      if (a.asleep && b.asleep) continue;
      const hits = collide(a, b);
      for (const ct of hits) contacts.push({ a, b, ct });
    }
  }
  for (let iter = 0; iter < 10; iter++) {
    for (const { a, b, ct } of contacts) computeImpulse(a, b, ct);
    for (const { a, b, ct } of contacts) applyContact(a, b, ct);
  }
  const corrected = new Set();
  for (const { a, b } of contacts) {
    const key = a.id < b.id ? a.id * 100000 + b.id : b.id * 100000 + a.id;
    if (corrected.has(key)) continue;
    corrected.add(key);
    correctPositions(a, b);
  }
  // sleeping: calm bodies settle so towers stand still until disturbed.
  // The bar is deliberately generous — a body moving slower than ~45 px/s
  // is visually at rest, and freezing it early stops stacks creeping.
  for (const body of bodies) {
    if (body.invMass === 0 || body.asleep) continue;
    const speed2 = body.vx * body.vx + body.vy * body.vy;
    if (speed2 < 45 * 45 && Math.abs(body.va) < 0.5) {
      body.vx *= 0.88;
      body.vy *= 0.88;
      body.va *= 0.88;
      body.sleepy += dt;
      if (body.sleepy > 0.35) {
        body.asleep = true;
        body.vx = 0; body.vy = 0; body.va = 0;
      }
    } else {
      body.sleepy = 0;
    }
  }
  // safety net: nothing falls out of the world
  world.bodies = bodies.filter((body) => body.y < 4000 && body.x > -2000 && body.x < 4000);
}
