import { COLS, ROWS, getAction, getTile } from './simulation.js';

const SIZE = 32;
const CARDINAL = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const ENTRY_ORDER = [2, 1, 3, 0];
const FRAME_TIME = 50;
const bases = new WeakMap();
const COLOR = {
  grass: ['#71874c', '#748a4f', '#788c51', '#778953', '#7b9154'],
  grassDark: '#647c48',
  grassLight: '#8d9d5c',
  dryGrass: '#9b9b58',
  sand: '#9b9d60',
  shore: '#708d68',
  shallow: '#587e73',
  bankShadow: '#467076',
  water: ['#346574', '#376a78', '#386b78', '#396c79'],
  waterLight: '#487b84',
  waterDark: '#305e6f',
  waterSpark: '#599090',
  movingWater: ['#8cb5ac36', '#8cb5ac67', '#8cb5ac96'],
  shadow: '#536741',
  forestFloor: '#657f48',
  trunk: '#55533b',
  treeDark: '#35583d',
  treeShade: '#426a43',
  treeMid: '#567e47',
  treeLight: '#77974f',
  treeTip: '#90a75a',
  movingLeaf: ['#d5cd7850', '#d5cd7895', '#e1d575cd'],
  verge: '#999565',
  roadEdge: '#555c4c',
  road: '#5e6458',
  asphalt: '#676b5d',
  roadLine: '#a5a47d',
  path: '#adac70',
  walk: '#cdba86',
  lot: '#889856',
  lotLine: '#9ea263',
  foundation: '#6d6b4a',
  wall: '#b7aa7a',
  wallLight: '#cdbd8a',
  stone: '#88846f',
  soot: '#575d52',
  goldRoof: ['#e1c785', '#c9ab70', '#aa8f5f'],
  creamRoof: ['#e4d1a2', '#cbb78d', '#aa9679'],
  tealRoof: ['#8ab8a3', '#6c9a87', '#5e7f73'],
  hallRoof: ['#86b7a4', '#528c80', '#40675e'],
  hallStone: '#ddd1a4',
  hallFlag: '#e4ad61',
  rust: ['#cb946a', '#aa785b', '#815f50'],
  marketAwning: ['#dd9470', '#9d665b', '#f1d7a6'],
  clinicRoof: ['#a2bdce', '#7693a2', '#586e78'],
  clinicWall: '#c9cbc1',
  clinicSign: '#457964',
  clinicMark: '#e7edc9',
  glass: '#4b6f67',
  windowLight: '#8caa83',
  door: '#675d46',
  bench: '#97785c',
  benchLight: '#ceaa73',
  flower: '#ead298',
  walkerOutline: '#283d41',
  walkerShadow: '#283d4178',
  walkerSkin: ['#ebcbaa', '#cd9a75', '#ad7860'],
  walkerCoat: ['#ffd082', '#8bdbcf', '#ef9c8a', '#c7b8e8', '#afd88c'],
  grid: '#263e2b1f',
  zoneGrid: '#d3dcb747',
  zoneTint: {
    road: '#c7cbc62e', home: '#c9f17464', work: '#ffc36b6b', park: '#64ecc367',
    hall: '#f8db8d64', market: '#e7a5ef65', clinic: '#89ccf86b',
  },
  selected: '#ffe4a0',
  selectedShade: '#293d2c',
  hover: '#eeefc7',
  bulldoze: '#ffd09e',
  blocked: '#f5aa91',
};

function mix(x, y, seed = 0) {
  const value = Math.imul(x + 41, 374761393) + Math.imul(y + 73, 668265263) + Math.imul(seed, 2246822519);
  return (Math.imul(value ^ (value >>> 13), 1274126177) >>> 17) / 32768;
}

function pixel(ctx, color, x, y, width = 1, height = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function rotateTile(ctx, side) {
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.rotate(side * Math.PI / 2);
  ctx.translate(-SIZE / 2, -SIZE / 2);
}

function drawGrass(ctx, x, y) {
  const grass = Math.floor((mix(x, y) * 0.7 + mix(x >> 1, y >> 1) * 0.3) * COLOR.grass.length);
  pixel(ctx, COLOR.grass[grass], 0, 0, SIZE, SIZE);
  for (let mark = 0; mark < 18; mark++) {
    const px = 1 + Math.floor(mix(x, y, 4 * mark + 1) * 28);
    const py = 1 + Math.floor(mix(x, y, 4 * mark + 2) * 28);
    const shade = mix(x, y, 4 * mark + 3);
    const color = shade > 0.82 ? COLOR.dryGrass : shade > 0.36 ? COLOR.grassLight : COLOR.grassDark;
    pixel(ctx, color, px, py, 1 + Math.floor(mix(x, y, 4 * mark + 4) * 3));
    if (mark % 4 === 0) pixel(ctx, color, px + 1, py + 1);
  }
}

function drawWater(ctx, x, y, state) {
  const shade = Math.floor(mix(x >> 1, y, 39) * COLOR.water.length);
  pixel(ctx, COLOR.water[shade], 0, 0, SIZE, SIZE);
  for (let ripple = 0; ripple < 9; ripple++) {
    const px = 1 + Math.floor(mix(x, y, ripple * 3 + 75) * 25);
    const py = 1 + Math.floor(mix(x, y, ripple * 3 + 76) * 30);
    const width = 2 + Math.floor(mix(x, y, ripple * 3 + 77) * Math.min(7, SIZE - px - 1));
    pixel(ctx, ripple === 0 ? COLOR.waterSpark : ripple % 3 === 0 ? COLOR.waterDark : COLOR.waterLight, px, py, width);
  }

  CARDINAL.forEach(([dx, dy], side) => {
    const neighbor = getTile(state, x + dx, y + dy);
    if (!neighbor || neighbor.terrain === 'water') return;
    ctx.save();
    rotateTile(ctx, side);
    for (let start = 0; start < SIZE; start += 4) {
      const depth = 2 + Math.floor(mix(x, y, 120 + side * 19 + start) * 3);
      pixel(ctx, COLOR.bankShadow, start, 0, 4, depth + 2);
      pixel(ctx, COLOR.shallow, start, 0, 4, depth + 1);
      pixel(ctx, COLOR.shore, start, 0, 4, depth);
      pixel(ctx, COLOR.sand, start, 0, 4, 1);
      if (start % 8 === 4) pixel(ctx, COLOR.waterLight, start, depth + 3, 2);
    }
    ctx.restore();
  });

  CARDINAL.forEach(([dx, dy], side) => {
    const [nextX, nextY] = CARDINAL[(side + 1) % CARDINAL.length];
    const diagonal = getTile(state, x + dx + nextX, y + dy + nextY);
    if (!diagonal || diagonal.terrain === 'water' || getTile(state, x + dx, y + dy)?.terrain !== 'water'
      || getTile(state, x + nextX, y + nextY)?.terrain !== 'water') return;
    ctx.save();
    rotateTile(ctx, side);
    pixel(ctx, COLOR.shallow, 28, 0, 4, 2);
    pixel(ctx, COLOR.shore, 30, 0, 2, 4);
    pixel(ctx, COLOR.sand, 30, 0, 2);
    ctx.restore();
  });
}

function drawTree(ctx, x, y, size, variant) {
  ctx.save();
  ctx.translate(x, y);
  const width = size > 13 ? 13 : 9;
  const mid = Math.floor(width / 2);
  pixel(ctx, COLOR.shadow, 2, size - 3, width + 2, 4);
  pixel(ctx, COLOR.shadow, 4, size - 4, width, 1);
  pixel(ctx, COLOR.trunk, mid - 1, size - 5, 3, 5);
  pixel(ctx, COLOR.treeDark, 1, 4, width - 2, size - 7);
  pixel(ctx, COLOR.treeDark, 3, 1, width - 6, size - 3);
  pixel(ctx, COLOR.treeShade, 0, 6, width, size - 6);
  pixel(ctx, COLOR.treeShade, 1, 4, width - 2, size - 8);
  pixel(ctx, COLOR.treeMid, 2, 3, width - 4, size - 9);
  pixel(ctx, COLOR.treeMid, 4, 1, width - 7, size - 8);
  pixel(ctx, COLOR.treeLight, 3, 4, width - 7, size - 11);
  pixel(ctx, variant ? COLOR.treeLight : COLOR.treeTip, 4, 2, 2, 2);
  pixel(ctx, COLOR.treeLight, 2, 7, 2, 2);
  pixel(ctx, COLOR.treeMid, mid + 1, 9, 2, 2);
  pixel(ctx, COLOR.treeDark, mid + 3, size - 5, 2, 1);
  ctx.restore();
}

function drawForest(ctx, x, y) {
  pixel(ctx, COLOR.forestFloor, 4, 7, 21, 18);
  pixel(ctx, COLOR.forestFloor, 7, 5, 16, 22);
  drawTree(ctx, 2 + Math.floor(mix(x, y, 1) * 6), 2, 14 + Math.floor(mix(x, y, 42) * 3), false);
  drawTree(ctx, 16 + Math.floor(mix(x, y, 2) * 4), 3 + Math.floor(mix(x, y, 18) * 6), 13 + Math.floor(mix(x, y, 59) * 4), true);
  drawTree(ctx, 5 + Math.floor(mix(x, y, 3) * 7), 13, 13 + Math.floor(mix(x, y, 96) * 4), true);
  if (mix(x, y, 4) > 0.46) drawTree(ctx, 19, 16, 12, false);
}

function roadEntry(state, x, y) {
  return ENTRY_ORDER.find((direction) => {
    const [dx, dy] = CARDINAL[direction];
    return getTile(state, x + dx, y + dy)?.building === 'road';
  });
}

function drawRoad(ctx, x, y, state) {
  const neighbors = CARDINAL.map(([dx, dy]) => getTile(state, x + dx, y + dy));
  const connected = neighbors.map((neighbor) => !neighbor || neighbor.building === 'road');

  pixel(ctx, COLOR.verge, 7, 7, 18, 18);
  pixel(ctx, COLOR.roadEdge, 8, 8, 16, 16);
  pixel(ctx, COLOR.road, 10, 10, 12, 12);
  connected.forEach((hasRoad, side) => {
    const [dx, dy] = CARDINAL[side];
    const driveway = !hasRoad && neighbors[side]?.building && roadEntry(state, x + dx, y + dy) === (side + 2) % CARDINAL.length;
    if (!hasRoad && !driveway) return;
    ctx.save();
    rotateTile(ctx, side);
    if (hasRoad) {
      pixel(ctx, COLOR.verge, 7, 0, 18, 8);
      pixel(ctx, COLOR.roadEdge, 8, 0, 16, 10);
      pixel(ctx, COLOR.road, 10, 0, 12, 11);
      pixel(ctx, COLOR.asphalt, 11, 0, 10, 7);
      pixel(ctx, COLOR.roadLine, 15, 2, 2, 5);
    } else {
      pixel(ctx, COLOR.path, 13, 0, 6, 8);
      pixel(ctx, COLOR.walk, 15, 0, 2, 7);
    }
    ctx.restore();
  });

  if (connected[0] && connected[2] && !connected[1] && !connected[3]) pixel(ctx, COLOR.roadLine, 15, 13, 2, 6);
  if (connected[1] && connected[3] && !connected[0] && !connected[2]) pixel(ctx, COLOR.roadLine, 13, 15, 6, 2);
}

function drawLot(ctx, x, y, state) {
  pixel(ctx, COLOR.lotLine, 3, 3, 26, 26);
  pixel(ctx, COLOR.lot, 4, 4, 24, 24);
  const entry = roadEntry(state, x, y);
  const start = entry === undefined ? 3 : 0;
  ctx.save();
  rotateTile(ctx, entry ?? 2);
  pixel(ctx, COLOR.path, 13, start, 6, 14 - start);
  pixel(ctx, COLOR.walk, 15, start, 2, 14 - start);
  ctx.restore();
}

function drawHome(ctx, x, y) {
  const variation = Math.floor(mix(x, y, 151) * 3);
  const [light, mid, dark] = [COLOR.creamRoof, COLOR.goldRoof, COLOR.tealRoof][variation];
  const offset = variation === 1 ? 2 : 0;
  pixel(ctx, COLOR.shadow, 6, 14, 22, 13);
  pixel(ctx, COLOR.shadow, 10, 26, 19, 2);
  pixel(ctx, COLOR.foundation, 6, 13, 19, 13);
  pixel(ctx, COLOR.wall, 7, 14, 17, 11);
  pixel(ctx, COLOR.wallLight, 7, 18, 15, 2);
  pixel(ctx, COLOR.glass, 9, 20, 3, 3);
  pixel(ctx, COLOR.glass, 19, 20, 3, 3);
  pixel(ctx, COLOR.windowLight, 9, 20, 2);
  pixel(ctx, COLOR.windowLight, 19, 20, 2);
  pixel(ctx, COLOR.door, 14, 21, 3, 4);
  pixel(ctx, COLOR.walk, 13, 25, 5, 1);
  pixel(ctx, dark, 5, 8 + offset, 21, 10 - offset);
  pixel(ctx, mid, 6, 8 + offset, 19, 8 - offset);
  pixel(ctx, light, 7, 7 + offset, 17, 5);
  pixel(ctx, light, 6, 12 + offset, 19, 1);
  pixel(ctx, dark, 8, 15, 15, 1);
  pixel(ctx, COLOR.stone, 19, 6 + offset, 3, 4);
  pixel(ctx, COLOR.wallLight, 18, 5 + offset, 5, 2);
  pixel(ctx, COLOR.treeMid, 4, 22, 3, 3);
  pixel(ctx, COLOR.treeLight, 4, 22, 2);
  pixel(ctx, COLOR.flower, 5, 23);
}

function drawWork(ctx, x, y) {
  const [light, mid, dark] = COLOR.rust;
  const shift = Math.floor(mix(x, y, 191) * 3);
  pixel(ctx, COLOR.shadow, 6, 12, 24, 15);
  pixel(ctx, COLOR.foundation, 4, 11, 23, 14);
  pixel(ctx, COLOR.stone, 5, 13, 21, 11);
  pixel(ctx, COLOR.wall, 5, 17, 21, 2);
  pixel(ctx, dark, 4, 8, 23, 9);
  pixel(ctx, mid, 4, 7, 23, 8);
  pixel(ctx, light, 5, 7, 21, 2);
  pixel(ctx, dark, 7, 11, 17, 1);
  pixel(ctx, dark, 7, 14, 17, 1);
  pixel(ctx, COLOR.soot, 18 + shift, 4, 4, 6);
  pixel(ctx, COLOR.stone, 18 + shift, 4, 2, 6);
  pixel(ctx, COLOR.wallLight, 17 + shift, 3, 6, 2);
  pixel(ctx, COLOR.glass, 7, 19, 5, 3);
  pixel(ctx, COLOR.windowLight, 7, 19, 5);
  pixel(ctx, COLOR.soot, 14, 19, 10, 6);
  pixel(ctx, COLOR.wall, 15, 20, 8, 4);
  pixel(ctx, COLOR.stone, 15, 21, 8);
  pixel(ctx, COLOR.stone, 15, 23, 8);
}

function drawPark(ctx) {
  pixel(ctx, COLOR.path, 8, 14, 17, 11);
  pixel(ctx, COLOR.walk, 9, 15, 15, 9);
  drawTree(ctx, 4, 3, 15, false);
  drawTree(ctx, 18, 6, 13, true);
  pixel(ctx, COLOR.shadow, 10, 24, 9, 2);
  pixel(ctx, COLOR.bench, 10, 20, 9, 4);
  pixel(ctx, COLOR.benchLight, 11, 20, 7, 2);
  pixel(ctx, COLOR.flower, 23, 24, 2, 2);
  pixel(ctx, COLOR.flower, 21, 26);
  pixel(ctx, COLOR.treeLight, 7, 26, 2, 1);
}

function drawHall(ctx) {
  const [light, mid, dark] = COLOR.hallRoof;
  pixel(ctx, COLOR.shadow, 5, 15, 25, 12);
  pixel(ctx, COLOR.foundation, 3, 15, 26, 10);
  pixel(ctx, COLOR.wall, 4, 15, 24, 9);
  pixel(ctx, COLOR.hallStone, 4, 16, 24, 2);
  pixel(ctx, COLOR.glass, 7, 19, 3, 4);
  pixel(ctx, COLOR.glass, 22, 19, 3, 4);
  pixel(ctx, COLOR.windowLight, 7, 19, 3);
  pixel(ctx, COLOR.windowLight, 22, 19, 3);

  pixel(ctx, dark, 3, 12, 26, 4);
  pixel(ctx, mid, 4, 11, 24, 4);
  pixel(ctx, light, 5, 11, 22);
  pixel(ctx, COLOR.foundation, 11, 9, 10, 16);
  pixel(ctx, COLOR.wallLight, 12, 10, 8, 14);
  pixel(ctx, COLOR.hallStone, 12, 15, 8);
  pixel(ctx, COLOR.door, 14, 19, 4, 6);
  pixel(ctx, COLOR.hallStone, 11, 18, 2, 6);
  pixel(ctx, COLOR.hallStone, 19, 18, 2, 6);
  pixel(ctx, COLOR.stone, 11, 25, 10, 2);
  pixel(ctx, COLOR.hallStone, 12, 25, 8);
  pixel(ctx, COLOR.hallStone, 11, 27, 10);

  pixel(ctx, COLOR.stone, 14, 11, 4, 4);
  pixel(ctx, COLOR.hallStone, 15, 11, 2, 3);
  pixel(ctx, COLOR.door, 16, 12, 1, 2);
  pixel(ctx, dark, 10, 8, 12, 3);
  pixel(ctx, mid, 11, 7, 10, 3);
  pixel(ctx, light, 13, 6, 6, 2);
  pixel(ctx, COLOR.hallStone, 15, 2, 1, 4);
  pixel(ctx, COLOR.hallFlag, 16, 2, 5, 1);
  pixel(ctx, COLOR.hallFlag, 16, 3, 4, 1);
}

function drawMarket(ctx) {
  const [awning, underside, stripe] = COLOR.marketAwning;
  pixel(ctx, COLOR.shadow, 6, 9, 23, 19);
  pixel(ctx, COLOR.stone, 5, 8, 22, 19);
  pixel(ctx, COLOR.walk, 6, 8, 21, 17);

  for (const x of [7, 17]) {
    pixel(ctx, COLOR.bench, x + 1, 13, 7, 8);
    pixel(ctx, COLOR.benchLight, x + 1, 16, 7, 3);
    pixel(ctx, COLOR.treeShade, x + 1, 16, 2, 2);
    pixel(ctx, COLOR.hallFlag, x + 6, 16, 2, 2);
    pixel(ctx, underside, x, 8, 9, 7);
    pixel(ctx, awning, x, 8, 9, 5);
    for (const strip of [1, 4, 7]) pixel(ctx, stripe, x + strip, 8, 1, 6);
  }

  pixel(ctx, COLOR.stone, 8, 23, 4, 3);
  pixel(ctx, COLOR.benchLight, 8, 22, 4, 2);
  pixel(ctx, COLOR.stone, 21, 23, 4, 3);
  pixel(ctx, COLOR.benchLight, 21, 22, 4, 2);
}

function drawClinic(ctx) {
  const [light, mid, dark] = COLOR.clinicRoof;
  pixel(ctx, COLOR.shadow, 6, 13, 23, 14);
  pixel(ctx, COLOR.foundation, 5, 13, 22, 12);
  pixel(ctx, COLOR.clinicWall, 6, 14, 20, 10);
  pixel(ctx, COLOR.hallStone, 6, 17, 19, 2);
  pixel(ctx, dark, 5, 8, 22, 9);
  pixel(ctx, mid, 6, 8, 20, 7);
  pixel(ctx, light, 7, 8, 18, 2);
  pixel(ctx, light, 7, 13, 18);
  pixel(ctx, COLOR.clinicSign, 13, 10, 6, 6);
  pixel(ctx, COLOR.clinicMark, 15, 11, 2, 4);
  pixel(ctx, COLOR.clinicMark, 14, 12, 4, 2);
  pixel(ctx, COLOR.glass, 8, 19, 4, 4);
  pixel(ctx, COLOR.glass, 20, 19, 4, 4);
  pixel(ctx, light, 8, 19, 4);
  pixel(ctx, light, 20, 19, 4);
  pixel(ctx, dark, 14, 19, 4, 6);
  pixel(ctx, COLOR.walk, 13, 25, 6, 2);
}

const DRAW_BUILDING = {
  home: drawHome, work: drawWork, park: drawPark, hall: drawHall,
  market: drawMarket, clinic: drawClinic,
};

function drawMarker(ctx, point, outline, selected) {
  const x = point.x * SIZE;
  const y = point.y * SIZE;
  const line = selected ? 2 : 1;
  const length = selected ? 8 : 6;
  if (selected) {
    ctx.strokeStyle = COLOR.selectedShade;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, SIZE - 1, SIZE - 1);
  }

  for (const dx of [1, SIZE - length - 1]) {
    for (const dy of [1, SIZE - length - 1]) {
      const edgeX = dx === 1 ? dx : SIZE - line - 1;
      const edgeY = dy === 1 ? dy : SIZE - line - 1;
      pixel(ctx, outline, x + dx, y + edgeY, length, line);
      pixel(ctx, outline, x + edgeX, y + dy, line, length);
    }
  }
}

function drawBase(ctx, state, layer) {
  state.tiles.forEach(({ terrain, building }, index) => {
    const x = index % COLS;
    const y = Math.floor(index / COLS);
    ctx.save();
    ctx.translate(x * SIZE, y * SIZE);
    if (terrain === 'water') {
      drawWater(ctx, x, y, state);
    } else {
      drawGrass(ctx, x, y);
      if (building === 'road') {
        drawRoad(ctx, x, y, state);
      } else if (building) {
        drawLot(ctx, x, y, state);
        DRAW_BUILDING[building]?.(ctx, x, y);
      } else if (terrain === 'forest') {
        drawForest(ctx, x, y);
      }
    }

    if (layer === 'zones') {
      if (building) pixel(ctx, COLOR.zoneTint[building], 1, 1, SIZE - 1, SIZE - 1);
      pixel(ctx, COLOR.zoneGrid, 0, 0, SIZE, 1);
      pixel(ctx, COLOR.zoneGrid, 0, 1, 1, SIZE - 1);
    } else if (terrain !== 'water') {
      pixel(ctx, COLOR.grid, 0, 0, SIZE, 1);
      pixel(ctx, COLOR.grid, 0, 1, 1, SIZE - 1);
    }

    ctx.restore();
  });
}

function roadRoute(state, x, y) {
  const phase = mix(x, y, 241);
  const points = [{ x: x * SIZE + 16, y: y * SIZE + 16 }];
  const visited = new Set([y * COLS + x]);
  let col = x;
  let row = y;

  for (let step = 0; step < 4; step++) {
    const exits = CARDINAL.filter(([dx, dy]) => getTile(state, col + dx, row + dy)?.building === 'road' &&
      !visited.has((row + dy) * COLS + col + dx));
    if (exits.length === 0) break;
    const [dx, dy] = exits[Math.floor(mix(x, y, 242 + step) * exits.length)];
    col += dx;
    row += dy;
    visited.add(row * COLS + col);
    points.push({ x: col * SIZE + 16, y: row * SIZE + 16 });
  }

  if (points.length === 1) {
    const [center] = points;
    if (getTile(state, x, y - 1)?.building === 'hall') {
      points.push({ x: center.x, y: center.y - 18 });
    } else {
      points[0] = { x: center.x - 4, y: center.y + 2 };
      points.push({ x: center.x + 4, y: center.y + 2 });
    }
  }

  let length = 0;
  const segments = [];
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1];
    const to = points[index];
    const start = length;
    length += Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
    segments.push({ from, to, start, end: length });
  }

  return { length, segments, phase };
}

function animationScene(state) {
  const ripples = [];
  const leaves = [];
  const routes = [];

  for (const [index, { terrain, building }] of state.tiles.entries()) {
    const x = index % COLS;
    const y = Math.floor(index / COLS);
    const px = x * SIZE;
    const py = y * SIZE;
    if (terrain === 'water' && mix(x, y, 201) < 0.8) {
      ripples.push({
        x: px + 8 + Math.floor(mix(x, y, 202) * 12),
        y: py + 8 + Math.floor(mix(x, y, 203) * 11),
        phase: mix(x, y, 204),
      });
    }
    if ((terrain === 'forest' && mix(x, y, 211) < 0.55) || building === 'park') {
      leaves.push({
        x: px + 5 + Math.floor(mix(x, y, 212) * 12),
        y: py + 7 + Math.floor(mix(x, y, 213) * 7),
        phase: mix(x, y, 214),
      });
    }
    if (building === 'road') routes.push(roadRoute(state, x, y));
  }

  return { ripples, leaves, routes };
}

function drawNature(ctx, scene, time) {
  for (const { x, y, phase } of scene.ripples) {
    const progress = (time / 4200 + phase) % 1;
    const strength = 1 - Math.abs(progress * 2 - 1);
    if (strength < 0.16) continue;
    const shade = Math.min(2, Math.floor(strength * 3));
    const width = 2 + Math.floor(strength * 5);
    pixel(ctx, COLOR.movingWater[shade], x + Math.floor(progress * 3), y + Math.floor(progress * 5), width);
  }

  for (const { x, y, phase } of scene.leaves) {
    const progress = (time / 5500 + phase) % 1;
    if (progress > 0.65) continue;
    const fall = progress / 0.65;
    const strength = 1 - Math.abs(fall * 2 - 1);
    const shade = Math.min(2, Math.floor(strength * 3));
    const breeze = Math.floor(fall * 8 + Math.sin(fall * 13) * 2);
    pixel(ctx, COLOR.movingLeaf[shade], x + breeze, y + Math.floor(fall * 12), shade === 2 ? 2 : 1);
  }
}

function drawWalker(ctx, x, y, resident, stride, dx, dy) {
  const coat = COLOR.walkerCoat[resident % COLOR.walkerCoat.length];
  const skin = COLOR.walkerSkin[resident % COLOR.walkerSkin.length];
  pixel(ctx, COLOR.walkerShadow, x - 3, y, 7, 2);
  pixel(ctx, COLOR.walkerOutline, x - 2 - stride, y - 2, 2, 2 + stride);
  pixel(ctx, COLOR.walkerOutline, x + 1 + stride, y - 2, 2, 3 - stride);
  pixel(ctx, COLOR.walkerOutline, x - 3, y - 7 - stride, 7, 5);
  pixel(ctx, coat, x - 2, y - 5 - stride, 5, 3);
  pixel(ctx, COLOR.walkerOutline, x - 2, y - 9 - stride, 5, 4);
  if (dy >= 0) pixel(ctx, skin, x - 1 + dx, y - 8 - stride, 3, 2);
}

function drawResidents(ctx, routes, population, time) {
  const count = Math.min(Math.ceil(population / 7), routes.length, 12);
  for (let resident = 0; resident < count; resident++) {
    const route = routes[Math.floor(resident * routes.length / count)];
    const pace = 0.019 + route.phase * 0.012;
    const cycle = route.length * 2;
    const walked = (time * pace + route.phase * cycle) % cycle;
    const returning = walked >= route.length;
    const distance = returning ? cycle - walked : walked;
    const { from, to, start, end } = route.segments.find((segment) => distance <= segment.end);
    const progress = (distance - start) / (end - start);
    const direction = returning ? -1 : 1;
    const dx = Math.sign(to.x - from.x);
    const dy = Math.sign(to.y - from.y);
    const lane = route.length >= SIZE ? 3 : 0;
    const x = Math.round(from.x + (to.x - from.x) * progress) - dy * lane;
    const y = Math.round(from.y + (to.y - from.y) * progress) + dx * lane;
    drawWalker(ctx, x, y, resident, Math.floor(walked / 3) % 2, dx * direction, dy * direction);
  }
}

export function renderMap(canvas, state, {
  selection = null, hover = null, layer = 'terrain', activeTool = 'inspect', animationTime = 0,
} = {}) {
  const width = COLS * SIZE;
  const height = ROWS * SIZE;
  const resized = canvas.width !== width || canvas.height !== height;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const frame = Math.floor(animationTime / FRAME_TIME);

  let base = bases.get(canvas);
  if (!base) {
    const source = canvas.ownerDocument.createElement('canvas');
    source.width = width;
    source.height = height;
    base = { source, tiles: null, layer: null, scene: null, lastView: null };
    bases.set(canvas, base);
  }

  const previous = base.lastView;
  if (!resized && previous?.state === state && previous.frame === frame && base.layer === layer &&
      previous.selection === selection && previous.hover === hover && previous.activeTool === activeTool) return;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;

  const newTiles = base.tiles !== state.tiles;
  if (newTiles) base.scene = animationScene(state);
  if (newTiles || base.layer !== layer) {
    const baseContext = base.source.getContext('2d', { alpha: false });
    drawBase(baseContext, state, layer);
    base.tiles = state.tiles;
    base.layer = layer;
  }
  ctx.drawImage(base.source, 0, 0);
  drawNature(ctx, base.scene, frame * FRAME_TIME);
  drawResidents(ctx, base.scene.routes, state.population, frame * FRAME_TIME);

  if (selection) drawMarker(ctx, selection, COLOR.selected, true);
  if (hover && (hover.x !== selection?.x || hover.y !== selection?.y)) {
    const { ok } = getAction(state, activeTool, hover.x, hover.y);
    const outline = ok ? (activeTool === 'bulldoze' ? COLOR.bulldoze : COLOR.hover) : COLOR.blocked;
    drawMarker(ctx, hover, outline, false);
  }

  base.lastView = { state, frame, selection, hover, activeTool };
}
