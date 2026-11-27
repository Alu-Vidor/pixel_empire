export const COLS = 14;
export const ROWS = 10;
export const GOAL_POPULATION = 42;
export const FINAL_POPULATION = 72;

const MARKET_UNLOCK = 24;

export const PROGRESSION = Object.freeze([
  Object.freeze({ tier: 'settlement', population: 0, unlock: null }),
  Object.freeze({ tier: 'village', population: MARKET_UNLOCK, unlock: 'market' }),
  Object.freeze({ tier: 'town', population: GOAL_POPULATION, unlock: 'clinic' }),
  Object.freeze({ tier: 'city', population: FINAL_POPULATION, unlock: null }),
]);

export const TAX_RATES = Object.freeze({
  low: Object.freeze({ residents: 6, businesses: 3, happiness: 12 }),
  normal: Object.freeze({ residents: 8, businesses: 4, happiness: 0 }),
  high: Object.freeze({ residents: 10, businesses: 5, happiness: -18 }),
});

export const TOOLS = Object.freeze({
  inspect: Object.freeze({ cost: 0 }),
  road: Object.freeze({ cost: 40 }),
  home: Object.freeze({ cost: 180 }),
  work: Object.freeze({ cost: 240 }),
  park: Object.freeze({ cost: 120 }),
  market: Object.freeze({ cost: 300, unlockAt: MARKET_UNLOCK }),
  clinic: Object.freeze({ cost: 360, unlockAt: GOAL_POPULATION }),
  bulldoze: Object.freeze({ cost: 0 }),
});

const SAVE_VERSION = 3;
const LEGACY_SAVE_VERSION = 2;
const SEED_RANGE = 2 ** 32;
const HALL_CAPACITY = 12;
const HOUSING_PER_HOME = 12;
const JOBS_PER_WORKPLACE = 18;
const JOBS_PER_MARKET = 8;
const JOBS_PER_CLINIC = 6;
const CUSTOMERS_PER_MARKET = 18;
const REVENUE_PER_CUSTOMER = 4;
const PARK_RADIUS = 3;
const CLINIC_RADIUS = 4;
const MAINTENANCE = { hall: 24, road: 7, home: 12, work: 20, park: 14, market: 22, clinic: 34 };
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
    peakPopulation: 10,
    taxRate: 'normal',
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

function isTaxRate(rate) {
  return typeof rate === 'string' && Object.hasOwn(TAX_RATES, rate);
}

export function setTaxRate(game, rate) {
  if (!isTaxRate(rate) || rate === game.taxRate) return game;
  return { ...game, taxRate: rate };
}

export function getAction(game, tool, col, row) {
  const knownTool = typeof tool === 'string' && Object.hasOwn(TOOLS, tool);
  const { cost = 0, unlockAt = 0 } = knownTool ? TOOLS[tool] : {};
  const tile = getTile(game, col, row);
  let reason = null;

  if (!knownTool) {
    reason = 'invalidTool';
  } else if (!tile) {
    reason = 'outside';
  } else if (game.peakPopulation < unlockAt) {
    reason = 'locked';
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

function coverage(homes, services, radius) {
  const servedHomes = homes.filter((home) => services.some((service) =>
    Math.abs(home.col - service.col) + Math.abs(home.row - service.row) <= radius)).length;
  return servedHomes / Math.max(1, homes.length);
}

export function getStats(game) {
  const activeHomes = [];
  const activeParks = [];
  const activeClinics = [];
  const buildingCounts = { hall: 0, road: 0, home: 0, work: 0, park: 0, market: 0, clinic: 0 };
  let activeWorkplaces = 0;
  let activeMarkets = 0;

  for (const [index, tile] of game.tiles.entries()) {
    if (!tile.building) continue;
    buildingCounts[tile.building]++;
    if (tile.building === 'road') continue;

    const col = index % COLS;
    const row = Math.floor(index / COLS);
    if (tile.building === 'hall') {
      activeHomes.push({ col, row });
      continue;
    }

    if (!hasRoad(game, col, row)) continue;
    switch (tile.building) {
      case 'home': activeHomes.push({ col, row }); break;
      case 'work': activeWorkplaces++; break;
      case 'park': activeParks.push({ col, row }); break;
      case 'market': activeMarkets++; break;
      case 'clinic': activeClinics.push({ col, row }); break;
    }
  }

  const housing = buildingCounts.hall * HALL_CAPACITY +
    (activeHomes.length - buildingCounts.hall) * HOUSING_PER_HOME;
  const jobs = buildingCounts.hall * HALL_CAPACITY + activeWorkplaces * JOBS_PER_WORKPLACE +
    activeMarkets * JOBS_PER_MARKET + activeClinics.length * JOBS_PER_CLINIC;
  const employed = Math.min(game.population, jobs);
  const housed = Math.min(game.population, housing);
  const residentCount = Math.max(1, game.population);
  const unemployedShare = (game.population - employed) / residentCount;
  const displacedShare = (game.population - housed) / residentCount;
  const parkCoverage = coverage(activeHomes, activeParks, PARK_RADIUS);
  const clinicCoverage = coverage(activeHomes, activeClinics, CLINIC_RADIUS);
  const tax = TAX_RATES[game.taxRate];
  const wellbeing = 64 + tax.happiness + parkCoverage * 28 + clinicCoverage * 16 -
    unemployedShare * 32 - displacedShare * 22;
  const happiness = Math.max(0, Math.min(100, Math.round(wellbeing)));
  const room = Math.min(housing, jobs) - game.population;
  const arrivals = Math.max(1, Math.floor(happiness / 15)) + Math.floor(clinicCoverage * 2);
  const populationChange = room < 0 ? Math.max(room, -6) : Math.min(room, arrivals);

  const marketCustomers = Math.min(housed, activeMarkets * CUSTOMERS_PER_MARKET);
  const incomeBreakdown = {
    residents: housed * tax.residents,
    businesses: employed * tax.businesses,
    markets: marketCustomers * REVENUE_PER_CUSTOMER,
  };
  const expenseBreakdown = {
    hall: buildingCounts.hall * MAINTENANCE.hall,
    roads: buildingCounts.road * MAINTENANCE.road,
    housing: buildingCounts.home * MAINTENANCE.home,
    workplaces: buildingCounts.work * MAINTENANCE.work,
    services: buildingCounts.park * MAINTENANCE.park + buildingCounts.market * MAINTENANCE.market +
      buildingCounts.clinic * MAINTENANCE.clinic,
  };
  const income = Object.values(incomeBreakdown).reduce((total, amount) => total + amount, 0);
  const expenses = Object.values(expenseBreakdown).reduce((total, amount) => total + amount, 0);
  const milestoneIndex = PROGRESSION.findIndex(({ population }) => population > game.peakPopulation);
  const tier = PROGRESSION.at(milestoneIndex < 0 ? -1 : milestoneIndex - 1).tier;

  return {
    month: game.month,
    budget: game.budget,
    population: game.population,
    peakPopulation: game.peakPopulation,
    housing,
    jobs,
    happiness,
    taxRate: game.taxRate,
    income,
    expenses,
    incomeBreakdown,
    expenseBreakdown,
    balance: income - expenses,
    populationChange,
    roads: buildingCounts.road,
    homes: buildingCounts.home,
    workplaces: buildingCounts.work,
    parks: buildingCounts.park,
    markets: buildingCounts.market,
    clinics: buildingCounts.clinic,
    parkCoverage,
    clinicCoverage,
    employed,
    tier,
    unlocks: {
      market: game.peakPopulation >= MARKET_UNLOCK,
      clinic: game.peakPopulation >= GOAL_POPULATION,
    },
    nextMilestone: PROGRESSION[milestoneIndex] ?? null,
  };
}

export function advanceMonth(game) {
  const stats = getStats(game);
  const population = game.population + stats.populationChange;

  return {
    ...game,
    month: game.month + 1,
    population,
    peakPopulation: Math.max(game.peakPopulation, population),
    budget: game.budget + stats.balance,
  };
}

export function restoreGame(value) {
  const legacy = value?.version === LEGACY_SAVE_VERSION;
  if ((!legacy && value?.version !== SAVE_VERSION) ||
      !Number.isInteger(value.seed) || value.seed < 0 || value.seed >= SEED_RANGE ||
      !Number.isSafeInteger(value.month) || value.month < 1 ||
      !Number.isSafeInteger(value.budget) ||
      !Number.isSafeInteger(value.population) || value.population < 0 ||
      value.population > COLS * ROWS * HOUSING_PER_HOME ||
      !Array.isArray(value.tiles) || value.tiles.length !== COLS * ROWS) {
    return null;
  }

  const peakPopulation = legacy ? value.population : value.peakPopulation;
  const taxRate = legacy ? 'normal' : value.taxRate;
  if (!isTaxRate(taxRate) || !Number.isSafeInteger(peakPopulation) ||
      peakPopulation < value.population || peakPopulation > COLS * ROWS * HOUSING_PER_HOME) {
    return null;
  }

  const tiles = [];
  let halls = 0;
  for (const tile of value.tiles) {
    if (!TERRAIN.has(tile?.terrain) || (tile.building !== null &&
        (tile.terrain !== 'grass' || typeof tile.building !== 'string' ||
         !Object.hasOwn(MAINTENANCE, tile.building) ||
         peakPopulation < (TOOLS[tile.building]?.unlockAt ?? 0)))) {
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
    peakPopulation,
    taxRate,
    tiles,
  };
}
