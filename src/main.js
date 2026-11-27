import {
  advanceMonth, applyTool, COLS, createGame, getAction, getStats, getTile,
  FINAL_POPULATION, restoreGame, ROWS, setTaxRate, TOOLS,
} from './simulation.js';
import { renderMap } from './map-view.js';

const storageKey = 'pixel-empire:city';
const monthDuration = 12_000;
const frameInterval = 1000 / 16;
const number = new Intl.NumberFormat('ru-RU');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const tiers = { settlement: 'Поселение', village: 'Деревня', town: 'Городок', city: 'Город' };
const milestoneRewards = { market: 'Откроется рынок.', clinic: 'Откроется клиника.' };
const taxLabels = { low: 'Низкие', normal: 'Стандартные', high: 'Высокие' };
const taxHints = {
  low: 'Меньше доходов, выше довольство и рост.',
  normal: 'Обычные доходы, без надбавки или штрафа к довольству.',
  high: 'Больше доходов, ниже довольство и рост.',
};
const toolHints = {
  inspect: 'Выберите клетку, чтобы осмотреть участок.',
  road: 'Проложите дорогу по свободной суше.',
  home: 'Квартал рядом с дорогой вмещает 12 жителей.',
  work: 'Промзона рядом с дорогой создаёт 18 рабочих мест.',
  park: 'Парк у дороги повышает довольство жителей ближайших домов.',
  bulldoze: 'Уберите постройку или дорогу. Последний ход можно отменить.',
  market: 'Рынок у дороги создаёт 8 рабочих мест и получает доход от покупателей.',
  clinic: 'Клиника у дороги создаёт 6 рабочих мест и ускоряет рост ближайших кварталов.',
};
const tileNames = {
  grass: 'Свободный участок', forest: 'Лес', water: 'Вода', road: 'Дорога',
  home: 'Жилой квартал', work: 'Промзона', park: 'Парк', hall: 'Ратуша',
  market: 'Рынок', clinic: 'Клиника',
};
const tileDetails = {
  grass: 'Здесь можно строить.', forest: 'Строительство на этом участке уберёт деревья.',
  water: 'Строительство на воде недоступно.', road: 'Соединяет соседние постройки с дорогой.',
  home: 'До 12 жителей при доступе к дороге.', work: 'До 18 рабочих мест при доступе к дороге.',
  park: 'Повышает довольство ближайших домов при доступе к дороге.',
  hall: 'Стартовое здание. Даёт 12 мест для жилья и 12 рабочих мест.',
  market: 'Создаёт 8 рабочих мест и приносит торговый доход при доступе к дороге.',
  clinic: 'Создаёт 6 рабочих мест и повышает довольство ближайших домов при доступе к дороге.',
};
const errors = {
  water: 'Здесь вода. Выберите участок на суше.', occupied: 'Этот участок уже занят.',
  noRoad: 'Постройке нужна дорога в соседней клетке.', noFunds: 'В казне недостаточно средств.',
  empty: 'На этом участке нечего сносить.', protected: 'Ратушу нельзя снести.',
};
const $ = (id) => document.getElementById(id);
const map = $('city-map');
const cells = $('map-cells');
const tools = $('build-tools');
const toolButtons = [...tools.querySelectorAll('button')];
const layerButtons = [...document.querySelectorAll('[data-layer]')];
const speedButtons = [...document.querySelectorAll('[data-speed]')];
const priceLabels = [...document.querySelectorAll('[data-cost]')];
const incomeRows = [...document.querySelectorAll('[data-income]')];
const expenseRows = [...document.querySelectorAll('[data-expense]')];
let game = loadGame();
let previousGame = null;
let tool = 'inspect';
let layer = 'terrain';
let activeCell = hallIndex();
let selection = pointAt(activeCell);
let hover = null;
let running = false;
let speed = 1;
let monthElapsed = 0;
let animationElapsed = 0;
let frameRequest = 0;
let lastFrame = 0;
let lastPaint = 0;

function loadGame() {
  try {
    return restoreGame(JSON.parse(localStorage.getItem(storageKey))) ?? createGame();
  } catch {
    return createGame();
  }
}

function saveGame() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(game));
    setText('save-state', 'Прогресс сохранён');
  } catch {
    setText('save-state', 'Сохранение недоступно');
  }
}

function setText(id, value) {
  $(id).textContent = value;
}

function signedMoney(value) {
  return `${value > 0 ? '+' : ''}${number.format(value)} ¤`;
}

function coordinate({ x, y }) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

function pointAt(index) {
  return { x: index % COLS, y: Math.floor(index / COLS) };
}

function hallIndex() {
  return game.tiles.findIndex((tile) => tile.building === 'hall');
}

function buildCellControls() {
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < COLS * ROWS; index++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.dataset.cell = index;
    cell.tabIndex = index === activeCell ? 0 : -1;
    fragment.append(cell);
  }
  cells.style.setProperty('--cols', COLS);
  cells.style.setProperty('--rows', ROWS);
  cells.append(fragment);
}

function updateCellLabels() {
  for (const [index, button] of Array.from(cells.children).entries()) {
    const point = pointAt(index);
    const tile = game.tiles[index];
    button.setAttribute('aria-label', `${coordinate(point)}. ${tileNames[tile.building ?? tile.terrain]}`);
  }
}

function updateSelection() {
  const tile = getTile(game, selection.x, selection.y);
  const kind = tile.building ?? tile.terrain;
  setText('tile-coordinate', coordinate(selection));
  setText('tile-name', tileNames[kind]);
  setText('tile-detail', tileDetails[kind]);
}

function paintMap() {
  if (hover) {
    const cell = cells.children[hover.y * COLS + hover.x];
    cell.dataset.unavailable = !getAction(game, tool, hover.x, hover.y).ok;
  }
  renderScene();
}

function renderScene() {
  renderMap(map, game, {
    selection, hover, layer, activeTool: tool,
    animationTime: reducedMotion.matches ? 0 : animationElapsed,
  });
}

function updateEconomy(stats) {
  $('tax-rate').value = stats.taxRate;
  setText('tax-description', taxHints[stats.taxRate]);
  setText('income', signedMoney(stats.income));
  setText('expenses', signedMoney(-stats.expenses));
  for (const row of incomeRows) row.textContent = signedMoney(stats.incomeBreakdown[row.dataset.income]);
  for (const row of expenseRows) row.textContent = signedMoney(-stats.expenseBreakdown[row.dataset.expense]);
}

function updateProgression(stats) {
  const next = stats.nextMilestone;
  const target = next?.population ?? FINAL_POPULATION;
  setText('city-tier', tiers[stats.tier]);
  setText('goal-current', number.format(stats.population));
  setText('goal-target', `/ ${target} жителей`);
  const progress = $('goal-progress');
  progress.max = target;
  progress.value = stats.population;
  setText('goal-description', next
    ? `${tiers[next.tier]} с ${next.population} жителей. ${milestoneRewards[next.unlock] ?? ''}`.trim()
    : 'Все этапы развития пройдены. Можно продолжать строить.');

  for (const label of priceLabels) {
    const type = label.dataset.cost;
    const { cost, unlockAt } = TOOLS[type];
    const locked = Boolean(unlockAt) && !stats.unlocks[type];
    label.textContent = locked ? `С ${unlockAt} жителей` : `${cost} ¤`;
    if (unlockAt) label.closest('button').dataset.locked = locked;
  }
  setText('tool-hint', toolHint());
}

function updateDashboard() {
  const stats = getStats(game);
  setText('month', `${months[(stats.month - 1) % 12]}, год ${Math.ceil(stats.month / 12)}`);
  setText('budget', `${number.format(stats.budget)} ¤`);
  setText('population', number.format(stats.population));
  setText('balance', signedMoney(stats.balance));
  $('balance').classList.toggle('negative', stats.balance < 0);
  $('balance').title = `Доходы ${stats.income} ¤, расходы ${stats.expenses} ¤`;
  setText('happiness', `${stats.happiness}%`);
  setText('housing', number.format(stats.housing));
  setText('jobs', number.format(stats.jobs));
  setText('roads', number.format(stats.roads));
  updateProgression(stats);
  updateEconomy(stats);
  $('undo').disabled = previousGame === null;
  updateCellLabels();
  updateSelection();
  paintMap();
}

function announce(message) {
  setText('game-status', message);
}

function commit(nextGame, message) {
  previousGame = game;
  game = nextGame;
  saveGame();
  updateDashboard();
  announce(message);
}

function toolHint() {
  const selected = toolButtons.find((button) => button.dataset.tool === tool);
  return selected.dataset.locked === 'true'
    ? `Откроется, когда в городе будет ${TOOLS[tool].unlockAt} жителей.` : toolHints[tool];
}

function chooseTool(button) {
  tool = button.dataset.tool;
  for (const option of toolButtons) {
    const selected = option === button;
    option.setAttribute('aria-pressed', selected);
    option.tabIndex = selected ? 0 : -1;
  }
  setText('tool-hint', toolHint());
  cells.dataset.tool = tool;
  paintMap();
}

tools.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-tool]');
  if (button) chooseTool(button);
});

tools.addEventListener('keydown', (event) => {
  const current = toolButtons.indexOf(event.target);
  const movement = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
  if (current < 0 || movement === undefined) return;
  event.preventDefault();
  const button = toolButtons[(current + movement + toolButtons.length) % toolButtons.length];
  chooseTool(button);
  button.focus();
});

for (const button of layerButtons) {
  button.addEventListener('click', () => {
    layer = button.dataset.layer;
    for (const option of layerButtons) option.setAttribute('aria-pressed', option === button);
    paintMap();
  });
}

function selectCell(index, shouldFocus = false) {
  cells.children[activeCell].tabIndex = -1;
  activeCell = index;
  const cell = cells.children[activeCell];
  cell.tabIndex = 0;
  if (shouldFocus) cell.focus({ preventScroll: true });
}

cells.addEventListener('click', (event) => {
  const cell = event.target.closest('[data-cell]');
  if (!cell) return;
  const index = Number(cell.dataset.cell);
  selectCell(index);
  selection = pointAt(index);
  const { x, y } = selection;
  const result = applyTool(game, tool, x, y);
  if (!result.ok || tool === 'inspect') {
    updateSelection();
    paintMap();
    const tile = getTile(game, x, y);
    const label = tileNames[tile.building ?? tile.terrain];
    const reason = result.reason === 'locked' ? toolHint() : errors[result.reason] ?? 'Ход недоступен.';
    announce(`${coordinate(selection)}. ${result.ok ? label : reason}`);
    return;
  }
  const message = tool === 'bulldoze' ? 'Участок освобождён.' : `${tileNames[tool]}. Потрачено ${result.cost} ¤.`;
  commit(result.game, `${coordinate(selection)}. ${message}`);
});

cells.addEventListener('keydown', (event) => {
  const movement = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] }[event.key];
  if (!movement || !event.target.matches('[data-cell]')) return;
  event.preventDefault();
  const { x, y } = pointAt(Number(event.target.dataset.cell));
  const col = Math.min(COLS - 1, Math.max(0, x + movement[0]));
  const row = Math.min(ROWS - 1, Math.max(0, y + movement[1]));
  selectCell(row * COLS + col, true);
});

cells.addEventListener('pointerover', (event) => {
  const cell = event.target.closest('[data-cell]');
  if (!cell || event.pointerType === 'touch') return;
  hover = pointAt(Number(cell.dataset.cell));
  paintMap();
});

cells.addEventListener('pointerout', (event) => {
  if (event.target.matches('[data-cell]')) delete event.target.dataset.unavailable;
});

cells.addEventListener('pointerleave', () => {
  hover = null;
  paintMap();
});

function finishMonth() {
  const nextGame = advanceMonth(game);
  const populationChange = nextGame.population - game.population;
  const residentMessage = populationChange === 0 ? 'Население без изменений.'
    : `Жители: ${populationChange > 0 ? '+' : ''}${populationChange}.`;
  const next = getStats(game).nextMilestone;
  const milestone = next && nextGame.population >= next.population
    ? ` Новый этап: ${tiers[next.tier]}. ${milestoneRewards[next.unlock] ?? ''}`.trimEnd() : '';
  commit(nextGame, `Месяц завершён. Баланс ${signedMoney(nextGame.budget - game.budget)}. ${residentMessage}${milestone}`);
}

function paintClock() {
  $('month-progress').value = monthElapsed;
}

function runFrame(now) {
  // Limit a delayed frame to prevent a burst of simulation after the browser stalls.
  const delta = Math.max(0, Math.min(now - lastFrame, 250));
  lastFrame = now;
  monthElapsed += delta * speed;
  animationElapsed += delta;
  if (monthElapsed >= monthDuration) {
    monthElapsed -= monthDuration;
    finishMonth();
  }
  if (now - lastPaint >= frameInterval) {
    lastPaint = now;
    paintClock();
    if (!reducedMotion.matches) renderScene();
  }
  frameRequest = requestAnimationFrame(runFrame);
}

function syncClockLoop() {
  cancelAnimationFrame(frameRequest);
  if (!running || document.hidden) return;
  lastFrame = performance.now();
  frameRequest = requestAnimationFrame(runFrame);
}

function setRunning(value) {
  running = value;
  setText('clock-state', running ? 'Время идёт' : 'Пауза');
  setText('clock-action', running ? 'Пауза' : 'Продолжить');
  $('clock-icon').dataset.icon = running ? 'pause' : 'play';
  $('next-month').disabled = running;
  paintClock();
  renderScene();
  syncClockLoop();
}

function toggleClock() {
  setRunning(!running);
  announce(running ? 'Время запущено.' : 'Пауза. Можно строить и менять налоги.');
}

$('toggle-clock').addEventListener('click', toggleClock);
document.addEventListener('visibilitychange', syncClockLoop);
reducedMotion.addEventListener('change', renderScene);
$('next-month').addEventListener('click', () => {
  if (running) return;
  monthElapsed = 0;
  finishMonth();
  paintClock();
});

for (const button of speedButtons) {
  button.addEventListener('click', () => {
    speed = Number(button.dataset.speed);
    for (const option of speedButtons) option.setAttribute('aria-pressed', option === button);
  });
}

$('tax-rate').addEventListener('change', (event) => {
  const rate = event.target.value;
  const nextGame = setTaxRate(game, rate);
  if (nextGame !== game) commit(nextGame, `Уровень налогов: ${taxLabels[rate].toLowerCase()}.`);
});

$('undo').addEventListener('click', () => {
  if (!previousGame) return;
  if (game.month !== previousGame.month) monthElapsed = 0;
  game = previousGame;
  previousGame = null;
  setRunning(false);
  saveGame();
  updateDashboard();
  $('toggle-clock').focus();
  announce('Последний ход отменён.');
});

$('show-help').addEventListener('click', () => {
  setRunning(false);
  $('help-dialog').showModal();
});
$('show-reset').addEventListener('click', () => {
  setRunning(false);
  $('reset-dialog').returnValue = '';
  $('reset-dialog').showModal();
});
$('reset-dialog').addEventListener('close', (event) => {
  if (event.target.returnValue !== 'reset') return;
  game = createGame();
  previousGame = null;
  monthElapsed = 0;
  animationElapsed = 0;
  paintClock();
  selectCell(hallIndex());
  selection = pointAt(activeCell);
  chooseTool(toolButtons[0]);
  saveGame();
  updateDashboard();
  announce('Начато новое поселение.');
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.repeat ||
      document.querySelector('dialog[open]') || event.target.closest('select, input, textarea, [contenteditable]')) return;
  if (event.code === 'KeyP' || (event.code === 'Space' && !event.target.closest('button, summary, a'))) {
    event.preventDefault();
    toggleClock();
    return;
  }
  if (!/^[1-8]$/.test(event.key)) return;
  const button = toolButtons[Number(event.key) - 1];
  const focusInToolbar = tools.contains(document.activeElement);
  chooseTool(button);
  if (focusInToolbar) button.focus();
  announce(`Выбран инструмент «${button.querySelector('.tool-name').textContent}». ${toolHint()}`);
});

$('month-progress').max = monthDuration;
buildCellControls();
saveGame();
updateDashboard();
