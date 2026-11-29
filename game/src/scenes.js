// Crashworks scenes and challenges: the statics that make the yard, the
// three showcase builds (tower, bridge, pyramid) and the three goal
// challenges. One job: fill a world with something worth knocking down.

import { makeBody } from './physics.js';
import { PARTS } from './parts.js';

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const FLOOR_Y = 660;

export function addStatic(world, x, y, w, h, style, angle = 0) {
  const body = makeBody({
    kind: 'box', x, y, w, h, angle, isStatic: true, part: 'static', friction: 0.8, restitution: 0,
  });
  body.style = style;
  world.bodies.push(body);
  return body;
}

export function addPart(world, partName, x, y, opts = {}) {
  const def = PARTS[partName];
  const body = makeBody({
    kind: def.kind,
    x, y,
    w: def.w, h: def.h, r: def.r,
    angle: opts.angle || 0,
    vx: opts.vx || 0, vy: opts.vy || 0, va: opts.va || 0,
    density: def.density, friction: def.friction, restitution: def.restitution,
    part: partName,
  });
  world.bodies.push(body);
  return body;
}

export function baseYard(world) {
  addStatic(world, WORLD_W / 2, FLOOR_Y + 30, WORLD_W, 60, 'ground');
}

// A seven-storey tower on a stone pedestal, gold crate on the roof,
// one TNT tucked at its foot for anyone feeling destructive.
export function towerScene(world) {
  baseYard(world);
  addStatic(world, 800, 596, 340, 128, 'platform'); // pedestal top at y=532
  // built row by row: every part in a row shares the row's base line
  const rows = [
    [['crate', 748], ['crate', 800], ['crate', 852]],
    [['plank', 800]],
    [['post', 745], ['post', 855]],
    [['plank', 800]],
    [['crate', 800]],
    [['plank', 800]],
    [['gold', 800]],
  ];
  const heights = { crate: 46, plank: 18, post: 116, gold: 40 };
  let base = 532;
  for (const row of rows) {
    const rowHeight = Math.max(...row.map(([part]) => heights[part]));
    for (const [part, x] of row) {
      addPart(world, part, x, base - heights[part] / 2);
    }
    base -= rowHeight;
  }
  addPart(world, 'tnt', 556, FLOOR_Y - 22);
  addPart(world, 'ball', 330, FLOOR_Y - 20);
  addPart(world, 'boulder', 180, FLOOR_Y - 31);
}

// Two cliffs, a plank bridge over the pit, and the gold crate parked
// mid-span daring you to drop it in.
export function bridgeScene(world) {
  addStatic(world, 250, 565, 500, 310, 'cliff'); // top at y=410, spans x 0..500
  addStatic(world, 1030, 565, 500, 310, 'cliff'); // spans x 780..1280
  baseYard(world);
  // one long beam resting on both cliff edges, its middle over the pit
  addPart(world, 'beam', 640, 399);
  addPart(world, 'crate', 640, 365);
  const gold = addPart(world, 'gold', 640, 322);
  addPart(world, 'wheel', 120, 385);
  addPart(world, 'wheel', 190, 385);
  addPart(world, 'plank', 155, 351);
  addPart(world, 'crate', 155, 319);
  return { gold };
}

// A neat pyramid of crates with the prize on top and a ramp beside it.
export function pyramidScene(world) {
  baseYard(world);
  const base = FLOOR_Y;
  const rows = [5, 4, 3, 2, 1];
  rows.forEach((count, row) => {
    const y = base - 23 - row * 46;
    for (let i = 0; i < count; i++) {
      addPart(world, 'crate', 560 + (i - (count - 1) / 2) * 47, y);
    }
  });
  addPart(world, 'gold', 560, base - 23 - 5 * 46 - 20 + 23);
  addStatic(world, 985, 622, 240, 16, 'ramp', 0.42);
  addPart(world, 'boulder', 1080, FLOOR_Y - 31);
  addPart(world, 'ball', 250, FLOOR_Y - 20);
  addPart(world, 'tnt', 330, FLOOR_Y - 22);
}

export function emptyYard(world) {
  baseYard(world);
  addStatic(world, 240, 622, 260, 16, 'ramp', -0.35);
  addPart(world, 'crate', 640, FLOOR_Y - 23);
  addPart(world, 'crate', 687, FLOOR_Y - 23);
  addPart(world, 'plank', 663, FLOOR_Y - 46 - 9);
  addPart(world, 'gold', 663, FLOOR_Y - 55 - 20);
}

export const SCENES = {
  tower: { name: 'Tower', build: towerScene },
  bridge: { name: 'Bridge', build: bridgeScene },
  pyramid: { name: 'Pyramid', build: pyramidScene },
  yard: { name: 'Empty yard', build: emptyYard },
};

// --- challenges: a scene, one plain goal, one honest check ------------------

export const CHALLENGES = {
  topple: {
    name: 'Topple the Tower',
    goal: 'Knock the gold crate off the tower and onto the yard floor.',
    build(world) {
      towerScene(world);
      const gold = world.bodies.find((b) => b.part === 'gold');
      return { gold };
    },
    check(refs) {
      return refs.gold && refs.gold.y > FLOOR_Y - 26;
    },
  },
  basket: {
    name: 'Basket Shot',
    goal: 'Get the ball into the crate bin on the right.',
    build(world) {
      baseYard(world);
      addStatic(world, 1062, 640, 150, 40, 'platform');
      addStatic(world, 994, 596, 14, 128, 'platform');
      addStatic(world, 1130, 596, 14, 128, 'platform');
      addStatic(world, 300, 470, 300, 18, 'platform'); // high shelf, top at 461
      const ball = addPart(world, 'ball', 240, 461 - 20);
      addStatic(world, 610, 606, 230, 16, 'ramp', 0.38); // a ramp bouncing it bin-ward
      addPart(world, 'crate', 840, FLOOR_Y - 23);
      addPart(world, 'crate', 840, FLOOR_Y - 69);
      return { ball };
    },
    check(refs) {
      const b = refs.ball;
      return b && b.x > 1001 && b.x < 1123 && b.y > 540 && b.y < FLOOR_Y;
    },
  },
  drop: {
    name: 'Bridge Drop',
    goal: 'Drop the gold crate off the bridge into the pit.',
    build(world) {
      const refs = bridgeScene(world);
      return refs;
    },
    check(refs) {
      const g = refs.gold;
      return g && g.y > 560 && g.x > 430 && g.x < 850;
    },
  },
};
