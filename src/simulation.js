export const COLS = 14;
export const ROWS = 10;
export const GOAL_POPULATION = 42;

export const TOOLS = Object.freeze({
  inspect: Object.freeze({ cost: 0 }),
  road: Object.freeze({ cost: 40 }),
  home: Object.freeze({ cost: 180 }),
  work: Object.freeze({ cost: 240 }),
  park: Object.freeze({ cost: 120 }),
  bulldoze: Object.freeze({ cost: 0 }),
});

const SAVE_VERSION = 2;
const SEED_RANGE = 2 ** 32;
const HALL_CAPACITY = 12;
const HOUSING_PER_HOME = 12;
const JOBS_PER_WORKPLACE = 18;
const PARK_RADIUS = 3;
const MAINTENANCE = { hall: 24, road: 7, home: 12, work: 20, park: 14 };
const ADJACENT = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const TERRAIN = new Set(['grass', 'forest', 'water']);

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / SEED_RANGE;
  };
}

function createMap(seed) {
  const random = seededRandom(seed);
  const between = (min, max) => min + Math.floor(random() * (max - min + 1));
  const hallCol = between(4, 6);
  const hallRow = between(3, 5);
  const lakeCol = between(1, 2);
  const lakeRow = random() < 0.5 ? between(1, 3) : between(6, 8);
  const groves = [
    [between(0, 3), 0],
    [between(5, 8), between(0, 1)],
    [between(0, 3), 9],
    [between(6, 9), between(8, 9)],
    [13, between(0, 3)],
    [13, between(6, 9)],
  ];
  const forestChance = [0.96, 0.76, 0.43, 0.16];
  const river = [];
  let riverLeft = between(9, 11);
  for (let row = 0; row < ROWS; row++) {
    river.push({ left: riverLeft, right: Math.min(12, riverLeft + (random() < 0.24 ? 2 : 1)) });
    riverLeft = Math.max(9, Math.min(11, riverLeft + between(-1, 1)));
  }

  return Array.from({ length: COLS * ROWS }, (_, index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const { left, right } = river[row];
    if (col >= left && col <= right) return { terrain: 'water', building: null };

    // Reserve two building lots on either side of the road for each extension.
    const clearing = Math.abs(col - hallCol) <= 1 && row >= hallRow - 1 && row <= hallRow + 3;
    if (clearing) {
      let building = null;
      if (col === hallCol && row === hallRow) building = 'hall';
      if (col === hallCol && row === hallRow + 1) building = 'road';
      return { terrain: 'grass', building };
    }

    const lakeX = Math.abs(col - lakeCol);
    const lakeY = Math.abs(row - lakeRow);
    if (lakeX + lakeY <= 1 || (lakeX === 1 && lakeY === 1 && random() < 0.45)) {
      return { terrain: 'water', building: null };
    }

    const groveDistances = groves.map(([x, y]) => Math.abs(col - x) + Math.abs(row - y));
    const forest = random() < (forestChance[Math.min(...groveDistances)] ?? 0.04);
    return { terrain: forest ? 'forest' : 'grass', building: null };
  });
}

export function createGame(seed = Math.floor(Math.random() * SEED_RANGE)) {
  const mapSeed = seed >>> 0;
  return {
    version: SAVE_VERSION,
    seed: mapSeed,
    month: 1,
    budget: 1450,
    population: 10,
    tiles: createMap(mapSeed),
  };
}

export function getTile(game, col, row) {
  if (!Number.isInteger(col) || !Number.isInteger(row) ||
      col < 0 || col >= COLS || row < 0 || row >= ROWS) {
    return null;
  }
  return game.tiles[row * COLS + col];
}

function hasRoad(game, col, row) {
  return ADJACENT.some(([dc, dr]) => getTile(game, col + dc, row + dr)?.building === 'road');
}

export function getAction(game, tool, col, row) {
  const knownTool = typeof tool === 'string' && Object.hasOwn(TOOLS, tool);
  const cost = knownTool ? TOOLS[tool].cost : 0;
  const tile = getTile(game, col, row);
  let reason = null;

  if (!knownTool) {
    reason = 'invalidTool';
  } else if (!tile) {
    reason = 'outside';
  } else if (tool === 'bulldoze') {
    if (tile.building === 'hall') reason = 'protected';
    if (!tile.building) reason = 'empty';
  } else if (tool !== 'inspect') {
    if (tile.terrain === 'water') {
      reason = 'water';
    } else if (tile.building) {
      reason = 'occupied';
    } else if (tool !== 'road' && !hasRoad(game, col, row)) {
      reason = 'noRoad';
    } else if (game.budget < cost) {
      reason = 'noFunds';
    }
  }

  return { ok: reason === null, reason, cost };
}

export function applyTool(game, tool, col, row) {
  const action = getAction(game, tool, col, row);
  if (!action.ok || tool === 'inspect') return { game, ...action };

  const tiles = game.tiles.slice();
  const index = row * COLS + col;
  tiles[index] = { terrain: 'grass', building: tool === 'bulldoze' ? null : tool };
  return { game: { ...game, budget: game.budget - action.cost, tiles }, ...action };
}

export function getStats(game) {
  const activeHomes = [];
  const activeParks = [];
  let homes = 0;
  let workplaces = 0;
  let parks = 0;
  let roads = 0;
  let housing = 0;
  let jobs = 0;
  let expenses = 0;

  for (const [index, tile] of game.tiles.entries()) {
    if (!tile.building) continue;
    expenses += MAINTENANCE[tile.building];
    if (tile.building === 'road') {
      roads++;
      continue;
    }

    const col = index % COLS;
    const row = Math.floor(index / COLS);
    if (tile.building === 'hall') {
      activeHomes.push({ col, row });
      housing += HALL_CAPACITY;
      jobs += HALL_CAPACITY;
      continue;
    }

    const connected = hasRoad(game, col, row);
    if (tile.building === 'home') {
      homes++;
      if (connected) {
        activeHomes.push({ col, row });
        housing += HOUSING_PER_HOME;
      }
    } else if (tile.building === 'work') {
      workplaces++;
      if (connected) jobs += JOBS_PER_WORKPLACE;
    } else if (tile.building === 'park') {
      parks++;
      if (connected) activeParks.push({ col, row });
    }
  }

  const employed = Math.min(game.population, jobs);
  const residents = Math.max(1, game.population);
  const unemployedShare = (game.population - employed) / residents;
  const displacedShare = Math.max(0, game.population - housing) / residents;
  const coveredHomes = activeHomes.filter((home) => activeParks.some((park) =>
    Math.abs(home.col - park.col) + Math.abs(home.row - park.row) <= PARK_RADIUS)).length;
  const parkCoverage = coveredHomes / Math.max(1, activeHomes.length);
  const happiness = Math.round(64 + parkCoverage * 28 - unemployedShare * 32 - displacedShare * 22);
  const income = Math.min(game.population, housing) * 8 + employed * 4;

  return {
    month: game.month,
    budget: game.budget,
    population: game.population,
    housing,
    jobs,
    happiness,
    income,
    expenses,
    balance: income - expenses,
    roads,
    homes,
    workplaces,
    parks,
    employed,
  };
}

export function advanceMonth(game) {
  const stats = getStats(game);
  const room = Math.min(stats.housing, stats.jobs) - game.population;
  const change = room >= 0
    ? Math.min(room, Math.max(1, Math.floor(stats.happiness / 15)))
    : Math.max(room, -6);

  return {
    ...game,
    month: game.month + 1,
    population: game.population + change,
    budget: game.budget + stats.balance,
  };
}

export function restoreGame(value) {
  if (value?.version !== SAVE_VERSION ||
      !Number.isInteger(value.seed) || value.seed < 0 || value.seed >= SEED_RANGE ||
      !Number.isSafeInteger(value.month) || value.month < 1 ||
      !Number.isSafeInteger(value.budget) ||
      !Number.isSafeInteger(value.population) || value.population < 0 ||
      value.population > COLS * ROWS * HOUSING_PER_HOME ||
      !Array.isArray(value.tiles) || value.tiles.length !== COLS * ROWS) {
    return null;
  }

  const tiles = [];
  let halls = 0;
  for (const tile of value.tiles) {
    if (!TERRAIN.has(tile?.terrain) || (tile.building !== null &&
        (tile.terrain !== 'grass' || typeof tile.building !== 'string' ||
         !Object.hasOwn(MAINTENANCE, tile.building)))) {
      return null;
    }
    if (tile.building === 'hall') halls++;
    tiles.push({ terrain: tile.terrain, building: tile.building });
  }
  if (halls !== 1) return null;

  return {
    version: SAVE_VERSION,
    seed: value.seed,
    month: value.month,
    budget: value.budget,
    population: value.population,
    tiles,
  };
}
