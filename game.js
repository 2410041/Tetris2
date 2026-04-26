const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const NEXT_BLOCK = 24;
const BASE_DROP_MS = 1000;

const COLORS = {
  I: "#37d4ff",
  O: "#ffd74a",
  T: "#9f7bff",
  S: "#57e389",
  Z: "#ff6f7a",
  J: "#4f7cff",
  L: "#ffad55",
};

const SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};

const boardCanvas = document.getElementById("game");
const boardCtx = boardCanvas.getContext("2d");
boardCtx.scale(BLOCK, BLOCK);

const nextCanvas = document.getElementById("next");
const nextCtx = nextCanvas.getContext("2d");
nextCtx.scale(NEXT_BLOCK, NEXT_BLOCK);

const scoreNode = document.getElementById("score");
const linesNode = document.getElementById("lines");
const levelNode = document.getElementById("level");
const pauseBtn = document.getElementById("pauseBtn");
const restartBtn = document.getElementById("restartBtn");
const archBtn = document.getElementById("archBtn");
const archModal = document.getElementById("archModal");
const overlay = document.getElementById("overlay");

const state = {
  board: createBoard(COLS, ROWS),
  active: null,
  nextType: null,
  score: 0,
  lines: 0,
  level: 1,
  dropCounter: 0,
  dropMs: BASE_DROP_MS,
  bag: [],
  isPaused: false,
  isGameOver: false,
};

function createBoard(width, height) {
  return Array.from({ length: height }, () => Array(width).fill(null));
}

function nextFromBag() {
  if (state.bag.length === 0) {
    state.bag = Object.keys(SHAPES);
    for (let i = state.bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.bag[i], state.bag[j]] = [state.bag[j], state.bag[i]];
    }
  }
  return state.bag.pop();
}

function cloneMatrix(matrix) {
  return matrix.map((row) => row.slice());
}

function spawnPiece() {
  const type = state.nextType ?? nextFromBag();
  state.nextType = nextFromBag();
  const matrix = cloneMatrix(SHAPES[type]);
  const x = Math.floor((COLS - matrix[0].length) / 2);
  const y = -hiddenTopRows(matrix);
  state.active = { type, matrix, x, y };

  if (collides(state.board, state.active)) {
    state.isGameOver = true;
    setOverlay("GAME OVER");
  }
}

function hiddenTopRows(matrix) {
  let rows = 0;
  for (let y = 0; y < matrix.length; y += 1) {
    if (matrix[y].some((cell) => cell !== 0)) return rows;
    rows += 1;
  }
  return 0;
}

function merge(board, piece) {
  piece.matrix.forEach((row, py) => {
    row.forEach((value, px) => {
      if (!value) return;
      const by = py + piece.y;
      const bx = px + piece.x;
      if (by >= 0) board[by][bx] = piece.type;
    });
  });
}

function collides(board, piece) {
  for (let y = 0; y < piece.matrix.length; y += 1) {
    for (let x = 0; x < piece.matrix[y].length; x += 1) {
      if (!piece.matrix[y][x]) continue;
      const by = y + piece.y;
      const bx = x + piece.x;
      if (bx < 0 || bx >= COLS || by >= ROWS) return true;
      if (by >= 0 && board[by][bx]) return true;
    }
  }
  return false;
}

function rotateMatrix(matrix, dir) {
  const size = matrix.length;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < y; x += 1) {
      [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
    }
  }
  if (dir > 0) matrix.forEach((row) => row.reverse());
  else matrix.reverse();
}

function sweepLines() {
  const scoreByClear = [0, 40, 100, 300, 1200];
  let cleared = 0;
  for (let y = state.board.length - 1; y >= 0; y -= 1) {
    if (state.board[y].every((cell) => cell !== null)) {
      const row = state.board.splice(y, 1)[0];
      row.fill(null);
      state.board.unshift(row);
      cleared += 1;
      y += 1;
    }
  }
  if (cleared > 0) {
    state.lines += cleared;
    state.score += scoreByClear[cleared] * state.level;
    state.level = Math.floor(state.lines / 10) + 1;
    state.dropMs = Math.max(100, BASE_DROP_MS - (state.level - 1) * 70);
    updateStats();
  }
}

function lockPiece() {
  merge(state.board, state.active);
  sweepLines();
  spawnPiece();
}

function move(dx) {
  if (state.isPaused || state.isGameOver) return;
  state.active.x += dx;
  if (collides(state.board, state.active)) state.active.x -= dx;
}

function rotate(dir) {
  if (state.isPaused || state.isGameOver) return;
  const originalX = state.active.x;
  let offset = 1;
  rotateMatrix(state.active.matrix, dir);
  while (collides(state.board, state.active)) {
    state.active.x += offset;
    offset = -(offset + (offset > 0 ? 1 : -1));
    if (Math.abs(offset) > state.active.matrix[0].length) {
      rotateMatrix(state.active.matrix, -dir);
      state.active.x = originalX;
      return;
    }
  }
}

function softDrop() {
  if (state.isPaused || state.isGameOver) return;
  state.active.y += 1;
  if (collides(state.board, state.active)) {
    state.active.y -= 1;
    lockPiece();
  } else {
    state.score += 1;
    updateStats();
  }
  state.dropCounter = 0;
}

function hardDrop() {
  if (state.isPaused || state.isGameOver) return;
  let dropped = 0;
  while (!collides(state.board, state.active)) {
    state.active.y += 1;
    dropped += 1;
  }
  state.active.y -= 1;
  dropped -= 1;
  if (dropped > 0) {
    state.score += dropped * 2;
    updateStats();
  }
  lockPiece();
  state.dropCounter = 0;
}

function drawCell(ctx, x, y, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
  ctx.strokeStyle = "rgba(6, 9, 18, 0.55)";
  ctx.lineWidth = 0.07;
  ctx.strokeRect(x + 0.03, y + 0.03, 0.94, 0.94);
  ctx.globalAlpha = 1;
}

function drawBoard() {
  boardCtx.fillStyle = "#0a0d16";
  boardCtx.fillRect(0, 0, COLS, ROWS);
  state.board.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (cell) drawCell(boardCtx, x, y, COLORS[cell]);
    });
  });
}

function ghostY(piece) {
  const ghost = { type: piece.type, matrix: piece.matrix, x: piece.x, y: piece.y };
  while (!collides(state.board, ghost)) ghost.y += 1;
  return ghost.y - 1;
}

function drawPiece(piece) {
  const gy = ghostY(piece);
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (!value) return;
      const dx = x + piece.x;
      const dy = y + gy;
      if (dy >= 0) drawCell(boardCtx, dx, dy, COLORS[piece.type], 0.2);
    });
  });
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (!value) return;
      const dx = x + piece.x;
      const dy = y + piece.y;
      if (dy >= 0) drawCell(boardCtx, dx, dy, COLORS[piece.type]);
    });
  });
}

function drawNext() {
  nextCtx.fillStyle = "#0b1020";
  nextCtx.fillRect(0, 0, nextCanvas.width / NEXT_BLOCK, nextCanvas.height / NEXT_BLOCK);
  if (!state.nextType) return;
  const matrix = SHAPES[state.nextType];
  const size = nextCanvas.width / NEXT_BLOCK;
  const offsetX = Math.floor((size - matrix[0].length) / 2);
  const offsetY = Math.floor((size - matrix.length) / 2);
  matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value) drawCell(nextCtx, x + offsetX, y + offsetY, COLORS[state.nextType]);
    });
  });
}

function draw() {
  drawBoard();
  if (!state.isGameOver && state.active) drawPiece(state.active);
  drawNext();
}

function updateStats() {
  scoreNode.textContent = String(state.score);
  linesNode.textContent = String(state.lines);
  levelNode.textContent = String(state.level);
}

function setOverlay(text) {
  if (!text) {
    overlay.classList.add("hidden");
    overlay.textContent = "";
    return;
  }
  overlay.textContent = text;
  overlay.classList.remove("hidden");
}

function togglePause() {
  if (state.isGameOver) return;
  state.isPaused = !state.isPaused;
  pauseBtn.textContent = state.isPaused ? "Resume" : "Pause";
  setOverlay(state.isPaused ? "PAUSED" : "");
}

function restart() {
  state.board = createBoard(COLS, ROWS);
  state.score = 0;
  state.lines = 0;
  state.level = 1;
  state.dropMs = BASE_DROP_MS;
  state.dropCounter = 0;
  state.bag = [];
  state.nextType = null;
  state.isPaused = false;
  state.isGameOver = false;
  pauseBtn.textContent = "Pause";
  setOverlay("");
  updateStats();
  spawnPiece();
  draw();
}

function update(time = 0) {
  if (!state.isPaused && !state.isGameOver) {
    const delta = time - (update.lastTime || 0);
    update.lastTime = time;
    state.dropCounter += delta;
    if (state.dropCounter >= state.dropMs) {
      state.active.y += 1;
      if (collides(state.board, state.active)) {
        state.active.y -= 1;
        lockPiece();
      }
      state.dropCounter = 0;
    }
  } else {
    update.lastTime = time;
  }
  draw();
  requestAnimationFrame(update);
}
update.lastTime = 0;

// --- Modal Handling ---
function openArchModal() {
  if (!state.isPaused) togglePause();
  archModal.classList.remove("hidden");
}

function closeArchModal() {
  archModal.classList.add("hidden");
  // Resume if it was paused only because of the modal
  if (state.isPaused && !state.isGameOver) {
    togglePause();
  }
}

// Global initialization
function initEvents() {
  // Game controls
  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    
    // Allow ESC to close modal
    if (key === "escape" && !archModal.classList.contains("hidden")) {
      closeArchModal();
      return;
    }

    if (["arrowleft", "arrowright", "arrowdown", "arrowup", " ", "x", "z", "p"].includes(key)) {
      event.preventDefault();
    }
    if (key === "p") {
      togglePause();
      return;
    }
    if (state.isPaused || state.isGameOver) return;
    if (key === "arrowleft") move(-1);
    if (key === "arrowright") move(1);
    if (key === "arrowdown") softDrop();
    if (key === "arrowup" || key === "x") rotate(1);
    if (key === "z") rotate(-1);
    if (key === " ") hardDrop();
  });

  pauseBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", restart);

  // Architecture modal buttons
  archBtn.addEventListener("click", openArchModal);
  
  // Get close button after DOM is definitely ready
  const closeArchBtn = document.getElementById("closeArchBtn");
  if (closeArchBtn) {
    closeArchBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeArchModal();
    });
  }

  // Click outside to close
  window.addEventListener("click", (event) => {
    if (event.target === archModal) {
      closeArchModal();
    }
  });
}

// Start game
initEvents();
restart();
requestAnimationFrame(update);
