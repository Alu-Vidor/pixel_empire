import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLS, GOAL_POPULATION, ROWS, TOOLS, advanceMonth, applyTool,
  createGame, getAction, getStats, getTile, restoreGame,
} from '../src/simulation.js';

function coordinates(index) {
  return [index % COLS, Math.floor(index / COLS)];
}

function hallCoordinates(game) {
  return coordinates(game.tiles.findIndex((tile) => tile.building === 'hall'));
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
  const plan = [
    ['road', 0, 2], ['road', 0, 3], ['home', -1, 1], ['home', 1, 1],
    ['home', -1, 3], ['work', 1, 2], ['work', 1, 3], ['park', -1, 2],
  ];

  for (let seed = 0; seed < 32; seed++) {
    let game = createGame(seed);
    const startingHappiness = getStats(game).happiness;
    const [col, row] = hallCoordinates(game);
    for (const [tool, dx, dy] of plan) {
      const result = applyTool(game, tool, col + dx, row + dy);
      assert.equal(result.ok, true, `Seed ${seed}, ${tool}: ${result.reason}`);
      game = result.game;
    }
    assert.ok(getStats(game).happiness > startingHappiness);
    for (let month = 0; month < 6; month++) {
      game = advanceMonth(game);
      assert.ok(game.budget > 0);
    }
    assert.ok(game.population >= GOAL_POPULATION);
  }
});

test('saved games load without mutable references and malformed maps are rejected', () => {
  const game = advanceMonth(createGame(2026));
  const parsed = JSON.parse(JSON.stringify(game));
  const restored = restoreGame(parsed);
  assert.deepEqual(restored, game);
  assert.notEqual(restored.tiles[0], parsed.tiles[0]);

  const malformed = [
    { ...parsed, version: parsed.version - 1 },
    { ...parsed, seed: -1 },
    { ...parsed, budget: NaN },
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
