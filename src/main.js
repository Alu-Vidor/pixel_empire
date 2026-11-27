import {
  advanceMonth, applyTool, COLS, createGame, getAction, getStats, getTile,
  GOAL_POPULATION, restoreGame, ROWS, TOOLS,
} from './simulation.js';
import { renderMap } from './map-view.js';

const storageKey = 'pixel-empire:city';
const number = new Intl.NumberFormat('ru-RU');
const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const toolHints = {
  inspect: 'Выберите клетку, чтобы осмотреть участок.',
  road: 'Проложите дорогу по свободной суше.',
  home: 'Квартал рядом с дорогой вмещает 12 жителей.',
  work: 'Промзона рядом с дорогой создаёт 18 рабочих мест.',
  park: 'Парк у дороги повышает довольство жителей ближайших домов.',
  bulldoze: 'Уберите постройку или дорогу. Последний ход можно отменить.',
};
const tileNames = {
  grass: 'Свободный участок', forest: 'Лес', water: 'Вода', road: 'Дорога',
  home: 'Жилой квартал', work: 'Промзона', park: 'Парк', hall: 'Ратуша',
};
const tileDetails = {
  grass: 'Здесь можно строить.', forest: 'Строительство на этом участке уберёт деревья.',
  water: 'Строительство на воде недоступно.', road: 'Соединяет соседние постройки с дорогой.',
  home: 'До 12 жителей при доступе к дороге.', work: 'До 18 рабочих мест при доступе к дороге.',
  park: 'Повышает довольство ближайших домов при доступе к дороге.',
  hall: 'Стартовое здание. Даёт 12 мест для жилья и 12 рабочих мест.',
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
let game = loadGame();
let previousGame = null;
let tool = 'inspect';
let layer = 'terrain';
let activeCell = hallIndex();
let selection = pointAt(activeCell);
let hover = null;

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
  renderMap(map, game, { selection, hover, layer, activeTool: tool });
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
  setText('goal-current', number.format(stats.population));
  $('goal-progress').value = stats.population;
  setText('goal-description', stats.population >= GOAL_POPULATION
    ? 'Цель достигнута. Город может расти дальше.'
    : `Доведите население до ${GOAL_POPULATION} жителей.`);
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

function chooseTool(button) {
  tool = button.dataset.tool;
  for (const option of toolButtons) {
    const selected = option === button;
    option.setAttribute('aria-pressed', selected);
    option.tabIndex = selected ? 0 : -1;
  }
  setText('tool-hint', toolHints[tool]);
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
    announce(`${coordinate(selection)}. ${result.ok ? label : errors[result.reason] ?? 'Ход недоступен.'}`);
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

$('next-month').addEventListener('click', () => {
  const nextGame = advanceMonth(game);
  const populationChange = nextGame.population - game.population;
  const residentMessage = populationChange === 0 ? 'Население без изменений.'
    : `Жители: ${populationChange > 0 ? '+' : ''}${populationChange}.`;
  const goalMessage = game.population < GOAL_POPULATION && nextGame.population >= GOAL_POPULATION
    ? ' Цель поселения достигнута!' : '';
  commit(nextGame, `Месяц завершён. Баланс ${signedMoney(nextGame.budget - game.budget)}. ${residentMessage}${goalMessage}`);
});

$('undo').addEventListener('click', () => {
  if (!previousGame) return;
  game = previousGame;
  previousGame = null;
  saveGame();
  updateDashboard();
  $('next-month').focus();
  announce('Последний ход отменён.');
});

$('show-help').addEventListener('click', () => $('help-dialog').showModal());
$('show-reset').addEventListener('click', () => {
  $('reset-dialog').returnValue = '';
  $('reset-dialog').showModal();
});
$('reset-dialog').addEventListener('close', (event) => {
  if (event.target.returnValue !== 'reset') return;
  game = createGame();
  previousGame = null;
  selectCell(hallIndex());
  selection = pointAt(activeCell);
  chooseTool(toolButtons[0]);
  saveGame();
  updateDashboard();
  announce('Начато новое поселение.');
});

document.addEventListener('keydown', (event) => {
  if (!/^[1-6]$/.test(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.repeat ||
      document.querySelector('dialog[open]')) return;
  const button = toolButtons[Number(event.key) - 1];
  const focusInToolbar = tools.contains(document.activeElement);
  chooseTool(button);
  if (focusInToolbar) button.focus();
  announce(`Выбран инструмент «${button.querySelector('.tool-name').textContent}». ${toolHints[tool]}`);
});

for (const price of document.querySelectorAll('[data-cost]')) {
  price.textContent = `${TOOLS[price.dataset.cost].cost} ¤`;
}
$('goal-progress').max = GOAL_POPULATION;
setText('goal-target', `/ ${GOAL_POPULATION} жителей`);
setText('map-size', `${COLS} × ${ROWS} участков`);
buildCellControls();
saveGame();
updateDashboard();
