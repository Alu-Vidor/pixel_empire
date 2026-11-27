import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLS, FINAL_POPULATION, GOAL_POPULATION, ROWS, TAX_RATES, TOOLS, advanceMonth, applyTool,
  createGame, getAction, getStats, getTile, restoreGame, setTaxRate,
} from '../src/simulation.js';

function coordinates(index) {
  return [index % COLS, Math.floor(index / COLS)];
}

function hallCoordinates(game) {
  return coordinates(game.tiles.findIndex((tile) => tile.building === 'hall'));
}

const OPENING_PLAN = [
  ['road', 0, 2], ['road', 0, 3], ['home', -1, 1], ['home', 1, 1],
  ['home', -1, 3], ['work', 1, 2], ['work', 1, 3], ['park', -1, 2],
];

const CITY_PLAN = [
  ['road', 0, -1], ['road', 0, -2], ['road', 1, -2], ['home', -1, -1],
  ['home', 1, -1], ['market', 1, -3], ['clinic', 2, -2], ['work', 0, -3],
];

function buildPlan(game, plan) {
  const [col, row] = hallCoordinates(game);
  for (const [tool, dx, dy] of plan) {
    const result = applyTool(game, tool, col + dx, row + dy);
    assert.equal(result.ok, true, `Seed ${game.seed}, ${tool}: ${result.reason}`);
    game = result.game;
  }
  return game;
}

function advanceMonths(game, months) {
  for (let month = 0; month < months; month++) {
    game = advanceMonth(game);
    assert.ok(game.budget > 0);
  }
  return game;
}

test('a seed reproduces the map and different seeds generate different terrain', () => {
  const seed = 2026;
  const game = createGame(seed);
  const other = createGame(14);
  assert.equal(game.seed, seed);
  assert.deepEqual(game, createGame(seed));
  assert.notDeepEqual(game.tiles.map(({ terrain }) => terrain), other.tiles.map(({ terrain }) => terrain));
  assert.ok(game.tiles.some(({ terrain }) => terrain === 'forest'));
  for (let row = 0; row < ROWS; row++) {
    assert.ok(game.tiles.slice(row * COLS + 9, (row + 1) * COLS).some(({ terrain }) => terrain === 'water'));
  }
});

test('the town hall and its road support the starting settlement', () => {
  const game = createGame(2026);
  const stats = getStats(game);
  assert.equal(game.tiles.length, COLS * ROWS);
  assert.deepEqual(game.tiles.map(({ building }) => building).filter(Boolean), ['hall', 'road']);
  const [col, row] = hallCoordinates(game);
  assert.equal(getTile(game, col, row + 1).building, 'road');
  assert.equal(stats.roads, 1);
  assert.equal(stats.population, 10);
  assert.equal(stats.housing, 12);
  assert.equal(stats.jobs, 12);
  assert.ok(stats.balance > 0);
  const next = advanceMonth(game);
  assert.equal(next.population, stats.housing);
  assert.equal(advanceMonth(next).population, next.population);
  assert.equal(next.month, stats.month + 1);
  assert.equal(next.budget, stats.budget + stats.balance);
});

test('placement applies the published cost and preserves the previous map', () => {
  const game = createGame(2026);
  const [col, row] = hallCoordinates(game);
  const result = applyTool(game, 'home', col + 1, row + 1);
  assert.equal(result.ok, true);
  assert.equal(result.game.budget, game.budget - TOOLS.home.cost);
  assert.equal(getTile(game, col + 1, row + 1).building, null);
  assert.equal(getTile(result.game, col + 1, row + 1).building, 'home');
  assert.equal(getStats(result.game).housing, getStats(game).housing + 12);
});

test('invalid actions leave the city unchanged', () => {
  const game = createGame(2026);
  const [col, row] = hallCoordinates(game);
  const water = coordinates(game.tiles.findIndex((tile) => tile.terrain === 'water'));
  assert.equal(getAction(game, 'road', ...water).reason, 'water');
  assert.equal(getAction(game, 'road', col, row).reason, 'occupied');
  assert.equal(getAction(game, 'home', col, row - 1).reason, 'noRoad');
  assert.equal(getAction(game, 'road', -1, 2).reason, 'outside');
  assert.equal(getAction(game, 'bulldoze', col + 1, row + 1).reason, 'empty');
  assert.equal(getAction(game, '__proto__', col, row).reason, 'invalidTool');
  const protectedHall = applyTool(game, 'bulldoze', col, row);
  assert.equal(protectedHall.reason, 'protected');
  assert.equal(protectedHall.game, game);

  const broke = { ...game, budget: 0 };
  const result = applyTool(broke, 'work', col + 1, row + 1);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'noFunds');
  assert.equal(result.game, broke);
});

test('demolishing the only access road removes linked jobs until it is restored', () => {
  const start = createGame(2026);
  const [col, row] = hallCoordinates(start);
  const game = applyTool(start, 'work', col + 1, row + 1).game;
  const cutOff = applyTool(game, 'bulldoze', col, row + 1).game;
  assert.equal(getStats(game).jobs, 30);
  assert.equal(getStats(cutOff).jobs, 12);
  assert.equal(getStats(cutOff).workplaces, 1);
  const restored = applyTool(cutOff, 'road', col, row + 1).game;
  assert.equal(getStats(restored).jobs, getStats(game).jobs);
});

test('the opening budget and clearing support a path to the goal across different maps', () => {
  for (let seed = 0; seed < 32; seed++) {
    const game = createGame(seed);
    const opening = buildPlan(game, OPENING_PLAN);
    assert.ok(getStats(opening).happiness > getStats(game).happiness);
    const town = advanceMonths(opening, 7);
    assert.ok(town.population >= GOAL_POPULATION);
    const city = advanceMonths(buildPlan(town, CITY_PLAN), 5);
    assert.equal(city.population, FINAL_POPULATION);
    assert.equal(getStats(city).tier, 'city');
    assert.equal(getStats(city).nextMilestone, null);
  }
});

test('tax rates trade treasury income for happiness and migration', () => {
  const game = buildPlan(createGame(2026), [['home', -1, 1], ['work', 1, 1]]);
  const low = setTaxRate(game, 'low');
  const high = setTaxRate(game, 'high');
  const [lowStats, normalStats, highStats] = [low, game, high].map(getStats);
  assert.equal(normalStats.taxRate, 'normal');
  assert.equal(setTaxRate(game, 'invalid'), game);
  assert.equal(setTaxRate(game, 'normal'), game);
  assert.ok(lowStats.income < normalStats.income && normalStats.income < highStats.income);
  assert.ok(lowStats.happiness > normalStats.happiness && normalStats.happiness > highStats.happiness);
  assert.ok(lowStats.populationChange > normalStats.populationChange &&
    normalStats.populationChange > highStats.populationChange);

  for (const [policy, stats] of [[low, lowStats], [game, normalStats], [high, highStats]]) {
    const rate = TAX_RATES[policy.taxRate];
    assert.deepEqual(stats.incomeBreakdown, {
      residents: game.population * rate.residents,
      businesses: game.population * rate.businesses,
      markets: 0,
    });
    assert.deepEqual(stats.expenseBreakdown, { hall: 24, roads: 7, housing: 12, workplaces: 20, services: 0 });
    const next = advanceMonth(policy);
    assert.equal(next.budget - policy.budget, stats.income - stats.expenses);
    assert.equal(next.population - policy.population, stats.populationChange);
  }
});

test('milestones unlock new road-dependent services and survive population loss', () => {
  const start = createGame(2026);
  const [col, row] = hallCoordinates(start);
  assert.equal(getStats(start).nextMilestone.unlock, 'market');
  assert.equal(getAction(start, 'market', col + 1, row + 1).reason, 'locked');
  assert.equal(getAction(start, 'clinic', col + 1, row + 1).reason, 'locked');

  const opening = buildPlan(start, OPENING_PLAN);
  const village = advanceMonths(opening, 3);
  assert.equal(getStats(village).tier, 'village');
  assert.deepEqual(getStats(village).unlocks, { market: true, clinic: false });
  assert.equal(getStats(village).nextMilestone.unlock, 'clinic');
  assert.equal(getAction(village, 'clinic', col + 1, row - 1).reason, 'locked');

  const town = advanceMonths(village, 4);
  assert.equal(getStats(town).tier, 'town');
  const city = buildPlan(town, CITY_PLAN);
  const stats = getStats(city);
  assert.equal(stats.jobs - getStats(town).jobs, 32);
  assert.equal(stats.incomeBreakdown.markets, 72);
  assert.equal(stats.expenseBreakdown.services - getStats(town).expenseBreakdown.services, 56);
  assert.ok(stats.clinicCoverage > 0);

  const disconnected = applyTool(city, 'bulldoze', col + 1, row - 2).game;
  const after = getStats(disconnected);
  assert.equal(after.incomeBreakdown.markets, 0);
  assert.equal(after.jobs, stats.jobs - 14);
  assert.equal(after.clinicCoverage, 0);
  assert.equal(after.expenseBreakdown.services, stats.expenseBreakdown.services);

  const homes = city.tiles.flatMap((tile, index) => tile.building === 'home' ? [coordinates(index)] : []);
  const downsized = homes.reduce((game, [x, y]) => applyTool(game, 'bulldoze', x, y).game, city);
  const reduced = advanceMonths(downsized, 6);
  const reducedStats = getStats(reduced);
  assert.ok(reduced.population < TOOLS.market.unlockAt);
  assert.equal(reducedStats.tier, 'town');
  assert.deepEqual(reducedStats.unlocks, { market: true, clinic: true });
  assert.equal(getAction(reduced, 'clinic', col + 1, row + 1).ok, true);
});

test('version two saves preserve the town and initialize tax policy and achieved milestones', () => {
  const { taxRate, peakPopulation, ...oldGame } = advanceMonths(buildPlan(createGame(2026), OPENING_PLAN), 7);
  const restored = restoreGame({ ...oldGame, version: 2 });
  assert.deepEqual(restored.tiles, oldGame.tiles);
  assert.equal(restored.month, oldGame.month);
  assert.equal(restored.budget, oldGame.budget);
  assert.equal(restored.population, oldGame.population);
  assert.equal(restored.seed, oldGame.seed);
  assert.equal(restored.taxRate, 'normal');
  assert.equal(restored.peakPopulation, oldGame.population);
  assert.deepEqual(getStats(restored).unlocks, { market: true, clinic: true });
});

test('saved games load without mutable references and malformed maps are rejected', () => {
  const game = advanceMonth(setTaxRate(createGame(2026), 'high'));
  const parsed = JSON.parse(JSON.stringify(game));
  const restored = restoreGame(parsed);
  assert.deepEqual(restored, game);
  assert.notEqual(restored.tiles[0], parsed.tiles[0]);

  const malformed = [
    { ...parsed, version: 1 },
    { ...parsed, seed: -1 },
    { ...parsed, budget: NaN },
    { ...parsed, peakPopulation: parsed.population - 1 },
    { ...parsed, taxRate: 'unknown' },
    { ...parsed, tiles: parsed.tiles.slice(1) },
    { ...parsed, tiles: [{ terrain: 'water', building: 'home' }, ...parsed.tiles.slice(1)] },
    { ...parsed, tiles: [{ terrain: 'grass', building: ['road'] }, ...parsed.tiles.slice(1)] },
    { ...parsed, tiles: parsed.tiles.map((tile) => tile.building === 'hall' ? { ...tile, building: null } : tile) },
    { ...parsed, tiles: [{ terrain: 'grass', building: 'hall' }, ...parsed.tiles.slice(1)] },
    { ...parsed, tiles: Array(COLS * ROWS) },
    null,
  ];
  for (const value of malformed) assert.equal(restoreGame(value), null);
});
