const API_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nocis_api";
const ASSET_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nocis_asset";

const SUBTEST = "spatial";
const TOTAL_ITEMS = 25;
const TOTAL_ATTEMPTS = 3;

const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const finishBtn = document.getElementById("finishBtn");
const gameSection = document.getElementById("gameSection");

const spatialCanvas = document.getElementById("spatialCanvas");
const ctx = spatialCanvas.getContext("2d");
const canvasStatusEl = document.getElementById("canvasStatus");

let currentQuestionObjectUrl = null;

let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");

if (!email || !password) {
  window.location.href = "login.html";
  throw new Error("Missing login data");
}

let solved = [];
let attempts = Array(TOTAL_ITEMS).fill(TOTAL_ATTEMPTS);
let currentIndex = 0;
let normoCache = null;

const state = {
  tool: "select",
  shapes: [],
  draftPoints: [],
  arcDraft: null,
  previewPoint: null,
  pointerDown: false,
  dragShapeIndex: -1,
  dragPointIndex: -1,
  dragOffset: null,
  hoverShapeIndex: -1,
  history: [],
  matrixDragStarted: false,
  mode: "regular"
};

function getGridDivisions() {
  return 10;
}

function getDecimals() {
  return 2;
}

function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

function snapshot() {
  return {
    shapes: cloneData(state.shapes),
    draftPoints: cloneData(state.draftPoints),
    arcDraft: cloneData(state.arcDraft),
    tool: state.tool,
    mode: state.mode
  };
}

async function loadNorm() {
  try {
    const r = await fetch('https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/noais2_norm/norm_spatial.json');
    if (r.ok) normoCache = await r.json();
  } catch {}
}

function pushHistory() {
  state.history.push(snapshot());
  if (state.history.length > 200) state.history.shift();
}

function undoLastAction() {
  const last = state.history.pop();

  if (!last) {
    setCanvasStatus("Nothing to undo.");
    return;
  }

  state.shapes = last.shapes;
  state.draftPoints = last.draftPoints;
  state.arcDraft = last.arcDraft;
  state.tool = last.tool || "select";
  state.mode = last.mode || "regular";

  applyToolbarState();
  render();
  setCanvasStatus("Last action undone.");
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function snap(v) {
  const g = getGridDivisions();
  return clamp(Math.round(v * g) / g, 0, 1);
}

function pointsEqual(a, b, eps = 1e-9) {
  return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps;
}

function roundN(value) {
  const d = getDecimals();
  const f = 10 ** d;
  return Math.round(value * f) / f;
}

function fmt(value) {
  const n = roundN(value);
  return Number.isInteger(n) ? String(n) : String(n);
}

function normToCanvas(p) {
  return {
    x: p.x * spatialCanvas.width,
    y: p.y * spatialCanvas.height
  };
}

function canvasToNorm(x, y, shouldSnap = false) {
  const rect = spatialCanvas.getBoundingClientRect();

  const px = clamp((x - rect.left) / rect.width, 0, 1);
  const py = clamp((y - rect.top) / rect.height, 0, 1);

  return shouldSnap
    ? { x: snap(px), y: snap(py) }
    : { x: px, y: py };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function degToRad(d) {
  return d * Math.PI / 180;
}

function snapAngle45(deg) {
  let a = Math.round(deg / 45) * 45;
  a %= 360;
  if (a < 0) a += 360;
  return a;
}

function angleFromCenter(center, point) {
  const dx = point.x - center.x;
  const dy = point.y - center.y;

  let deg = Math.atan2(dy, dx) * 180 / Math.PI;
  if (deg < 0) deg += 360;

  return snapAngle45(deg);
}

function setCanvasStatus(msg) {
  if (canvasStatusEl) {
    canvasStatusEl.textContent = msg;
  }
}

function createMatrixCells(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0)
  );
}

function clearCanvasState() {
  state.shapes = [];
  state.draftPoints = [];
  state.arcDraft = null;
  state.previewPoint = null;
  state.matrixDragStarted = false;
  state.dragShapeIndex = -1;
  state.dragPointIndex = -1;
  state.dragOffset = null;
  state.hoverShapeIndex = -1;
}

function resetSpatialAnswerCanvas() {
  clearCanvasState();

  state.pointerDown = false;
  state.history = [];
  state.mode = "regular";
  state.tool = "select";

  applyToolbarState();
  render();
  setCanvasStatus("Move point mode: drag existing line or arc points only.");
}

function getShapeSnapPoints() {
  const points = [];

  for (const shape of state.shapes) {
    if (shape.type === "line") {
      points.push(shape.p1, shape.p2);
    }

    if (shape.type === "arc") {
      points.push(
        shape.c,
        {
          x: shape.c.x + shape.r * Math.cos(degToRad(shape.a0)),
          y: shape.c.y + shape.r * Math.sin(degToRad(shape.a0))
        },
        {
          x: shape.c.x + shape.r * Math.cos(degToRad(shape.a1)),
          y: shape.c.y + shape.r * Math.sin(degToRad(shape.a1))
        }
      );

      if (shape.fullCircle) {
        points.push(
          { x: shape.c.x + shape.r, y: shape.c.y },
          { x: shape.c.x - shape.r, y: shape.c.y },
          { x: shape.c.x, y: shape.c.y + shape.r },
          { x: shape.c.x, y: shape.c.y - shape.r }
        );
      }
    }

    if (shape.type === "matrix") {
      const cs = shape.cellSize;

      for (let r = 0; r <= shape.rows; r++) {
        for (let c = 0; c <= shape.cols; c++) {
          points.push({
            x: shape.origin.x + c * cs,
            y: shape.origin.y + r * cs
          });
        }
      }
    }
  }

  const unique = [];

  for (const p of points) {
    const clamped = {
      x: clamp(p.x, 0, 1),
      y: clamp(p.y, 0, 1)
    };

    if (!unique.some(q => pointsEqual(q, clamped))) {
      unique.push(clamped);
    }
  }

  return unique;
}

function getSnapThresholdNorm() {
  const rect = spatialCanvas.getBoundingClientRect();
  const size = Math.max(1, Math.min(rect.width, rect.height));
  return 14 / size;
}

function snapPoint(p, options = {}) {
  const {
    includeShapePoints = false,
    requireNearShapePoint = true
  } = options;

  const snappedGrid = {
    x: snap(p.x),
    y: snap(p.y)
  };

  let best = snappedGrid;
  let bestDist = dist(p, snappedGrid);

  if (includeShapePoints) {
    const threshold = getSnapThresholdNorm();

    for (const candidate of getShapeSnapPoints()) {
      const d = dist(p, candidate);
      const closeEnough = !requireNearShapePoint || d <= threshold;

      if (closeEnough && d < bestDist) {
        best = candidate;
        bestDist = d;
      }
    }
  }

  return {
    x: clamp(best.x, 0, 1),
    y: clamp(best.y, 0, 1)
  };
}

function applyToolbarState() {
  const matrixButton = document.querySelector('[data-tool="matrix"]');
  const lineButton = document.querySelector('[data-tool="line"]');
  const arcButton = document.querySelector('[data-tool="arc"]');
  const selectButton = document.querySelector('[data-tool="select"]');

  const inMatrixMode = state.mode === "matrix";

  matrixButton?.classList.toggle("active", inMatrixMode);
  lineButton?.classList.toggle("active", !inMatrixMode && state.tool === "line");
  arcButton?.classList.toggle("active", !inMatrixMode && state.tool === "arc");
  selectButton?.classList.toggle("active", !inMatrixMode && state.tool === "select");

  if (lineButton) lineButton.disabled = inMatrixMode;
  if (arcButton) arcButton.disabled = inMatrixMode;
  if (selectButton) selectButton.disabled = inMatrixMode;
}

function setTool(tool) {
  if (tool === "matrix") {
    if (state.mode === "matrix") {
      pushHistory();
      clearCanvasState();
      state.mode = "regular";
      state.tool = "line";
      applyToolbarState();
      setCanvasStatus("Regular mode. You can create lines and arcs.");
      render();
      return;
    }

    pushHistory();
    clearCanvasState();
    state.mode = "matrix";
    state.tool = "matrix";
    applyToolbarState();

    setCanvasStatus("Matrix mode: drag from corner to corner to create a matrix. Click cells to toggle them.");
    render();
    return;
  }

  if (state.mode === "matrix") return;

  state.tool = tool;
  state.draftPoints = [];
  state.arcDraft = null;
  state.previewPoint = null;
  state.matrixDragStarted = false;

  applyToolbarState();

  if (state.tool === "arc") {
    setCanvasStatus("Arc mode: click center, then start point, then end point.");
  } else if (state.tool === "line") {
    setCanvasStatus("Line mode: click two points.");
  } else if (state.tool === "select") {
    setCanvasStatus("Move point mode: drag existing line or arc points only.");
  }

  render();
}

function normalizeLine(shape) {
  const a = shape.p1;
  const b = shape.p2;

  const sa = `${fmt(a.x)},${fmt(a.y)}`;
  const sb = `${fmt(b.x)},${fmt(b.y)}`;

  return sb.localeCompare(sa) < 0
    ? {
        ...shape,
        p1: { x: roundN(b.x), y: roundN(b.y) },
        p2: { x: roundN(a.x), y: roundN(a.y) }
      }
    : {
        ...shape,
        p1: { x: roundN(a.x), y: roundN(a.y) },
        p2: { x: roundN(b.x), y: roundN(b.y) }
      };
}

function normalizeArc(shape) {
  return {
    ...shape,
    c: {
      x: roundN(shape.c.x),
      y: roundN(shape.c.y)
    },
    r: roundN(shape.r),
    a0: Math.round(shape.a0),
    a1: Math.round(shape.a1),
    fullCircle: !!shape.fullCircle
  };
}

function normalizeMatrix(shape) {
  return {
    ...shape,
    origin: {
      x: roundN(shape.origin.x),
      y: roundN(shape.origin.y)
    },
    cellSize: roundN(shape.cellSize),
    cells: cloneData(shape.cells)
  };
}

function matrixRowsText(cells) {
  return cells.map(row => row.join("")).join(" ");
}

function shapeToText(shape) {
  if (shape.type === "line") {
    const s = normalizeLine(shape);
    return `L[(${fmt(s.p1.x)},${fmt(s.p1.y)}),(${fmt(s.p2.x)},${fmt(s.p2.y)})]`;
  }

  if (shape.type === "arc") {
    const s = normalizeArc(shape);
    return `A[(${fmt(s.c.x)},${fmt(s.c.y)}),${fmt(s.r)},${s.a0},${s.fullCircle ? 360 : s.a1}]`;
  }

  if (shape.type === "matrix") {
    const s = normalizeMatrix(shape);
    return `${s.cols}x${s.rows}:${matrixRowsText(s.cells)}`;
  }

  return "";
}

function shapeSortKey(shape) {
  if (shape.type === "line") {
    return `L|${fmt(shape.p1.x)},${fmt(shape.p1.y)}|${fmt(shape.p2.x)},${fmt(shape.p2.y)}`;
  }

  if (shape.type === "arc") {
    return `A|${fmt(shape.c.x)},${fmt(shape.c.y)}|${fmt(shape.r)}|${Math.round(shape.a0)}|${shape.fullCircle ? 360 : Math.round(shape.a1)}`;
  }

  if (shape.type === "matrix") {
    return `M|${shape.cols}x${shape.rows}|${matrixRowsText(shape.cells)}`;
  }

  return "";
}

function computeOriginalBounds(shapes) {
  if (!shapes.length) {
    return {
      minX: 0,
      minY: 0,
      maxX: 1,
      maxY: 1,
      scale: 1
    };
  }

  const points = [];

  for (const shape of shapes) {
    if (shape.type === "line") {
      points.push(shape.p1, shape.p2);
    } else if (shape.type === "arc") {
      points.push(
        {
          x: shape.c.x - shape.r,
          y: shape.c.y - shape.r
        },
        {
          x: shape.c.x + shape.r,
          y: shape.c.y + shape.r
        }
      );
    } else if (shape.type === "matrix") {
      points.push(
        shape.origin,
        {
          x: shape.origin.x + shape.cols * shape.cellSize,
          y: shape.origin.y + shape.rows * shape.cellSize
        }
      );
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }

  const scale = Math.max(1e-9, maxX - minX, maxY - minY);

  return {
    minX,
    minY,
    maxX,
    maxY,
    scale
  };
}

function getLineSignature(shape) {
  const dx = shape.p2.x - shape.p1.x;
  const dy = shape.p2.y - shape.p1.y;
  const len = Math.hypot(dx, dy);

  if (len < 1e-9) return null;

  let ux = dx / len;
  let uy = dy / len;

  if (ux < -1e-9 || (Math.abs(ux) < 1e-9 && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }

  const nx = -uy;
  const ny = ux;
  const c = nx * shape.p1.x + ny * shape.p1.y;

  return {
    ux,
    uy,
    nx,
    ny,
    c
  };
}

function mergeLines(shapes) {
  const groups = new Map();

  for (const shape of shapes) {
    if (shape.type !== "line") continue;

    const n = normalizeLine(shape);
    const sig = getLineSignature(n);

    if (!sig) continue;

    const key = `${roundN(sig.ux)}|${roundN(sig.uy)}|${roundN(sig.c)}`;

    if (!groups.has(key)) {
      groups.set(key, {
        sig,
        segments: []
      });
    }

    const t1 = n.p1.x * sig.ux + n.p1.y * sig.uy;
    const t2 = n.p2.x * sig.ux + n.p2.y * sig.uy;

    groups.get(key).segments.push({
      start: Math.min(t1, t2),
      end: Math.max(t1, t2)
    });
  }

  const merged = [];

  for (const { sig, segments } of groups.values()) {
    segments.sort((a, b) => a.start - b.start || a.end - b.end);

    const intervals = [];

    for (const seg of segments) {
      const last = intervals[intervals.length - 1];

      if (!last || seg.start > last.end + 1e-9) {
        intervals.push({ ...seg });
      } else {
        last.end = Math.max(last.end, seg.end);
      }
    }

    for (const interval of intervals) {
      const p1 = {
        x: sig.ux * interval.start + sig.nx * sig.c,
        y: sig.uy * interval.start + sig.ny * sig.c
      };

      const p2 = {
        x: sig.ux * interval.end + sig.nx * sig.c,
        y: sig.uy * interval.end + sig.ny * sig.c
      };

      merged.push(normalizeLine({
        type: "line",
        p1,
        p2
      }));
    }
  }

  return merged;
}

function getArcSegments45(shape) {
  const arc = normalizeArc(shape);

  if (arc.fullCircle) {
    return Array.from({ length: 8 }, (_, i) => i);
  }

  const segments = [];
  let current = arc.a0 % 360;
  const end = arc.a1 % 360;
  let guard = 0;

  while (current !== end && guard < 16) {
    segments.push((current / 45) % 8);
    current = (current + 45) % 360;
    guard += 1;
  }

  return [...new Set(segments)];
}

function mergeArcs(shapes) {
  const groups = new Map();

  for (const shape of shapes) {
    if (shape.type !== "arc") continue;

    const arc = normalizeArc(shape);
    const key = `${fmt(arc.c.x)}|${fmt(arc.c.y)}|${fmt(arc.r)}`;

    if (!groups.has(key)) {
      groups.set(key, {
        c: arc.c,
        r: arc.r,
        covered: new Set()
      });
    }

    const group = groups.get(key);

    for (const seg of getArcSegments45(arc)) {
      group.covered.add(seg);
    }
  }

  const merged = [];

  for (const group of groups.values()) {
    const covered = Array.from(group.covered).sort((a, b) => a - b);

    if (!covered.length) continue;

    if (covered.length === 8) {
      merged.push({
        type: "arc",
        c: group.c,
        r: group.r,
        a0: 0,
        a1: 360,
        fullCircle: true
      });
      continue;
    }

    const starts = [];

    for (const seg of covered) {
      const prev = (seg + 7) % 8;

      if (!group.covered.has(prev)) {
        starts.push(seg);
      }
    }

    for (const start of starts) {
      let endSeg = start;

      while (
        group.covered.has((endSeg + 1) % 8) &&
        (endSeg + 1) % 8 !== start
      ) {
        endSeg = (endSeg + 1) % 8;
      }

      merged.push({
        type: "arc",
        c: group.c,
        r: group.r,
        a0: start * 45,
        a1: ((endSeg + 1) % 8) * 45,
        fullCircle: false
      });
    }
  }

  return merged;
}

function canonicalizeShapes(shapes) {
  const normalized = shapes.map(shape => {
    if (shape.type === "line") return normalizeLine(shape);
    if (shape.type === "arc") return normalizeArc(shape);
    if (shape.type === "matrix") return normalizeMatrix(shape);
    return shape;
  });

  const matrices = normalized
    .filter(s => s.type === "matrix")
    .map(normalizeMatrix);

  const lines = mergeLines(normalized.filter(s => s.type === "line"));
  const arcs = mergeArcs(normalized.filter(s => s.type === "arc"));

  const merged = [...lines, ...arcs, ...matrices];

  merged.sort((a, b) => shapeSortKey(a).localeCompare(shapeSortKey(b)));

  return merged;
}

function normalizeShapesForScoring(shapes) {
  const canonical = canonicalizeShapes(shapes);
  const bounds = computeOriginalBounds(canonical);

  const normalized = canonical.map(shape => {
    if (shape.type === "line") {
      return normalizeLine({
        ...shape,
        p1: {
          x: (shape.p1.x - bounds.minX) / bounds.scale,
          y: (shape.p1.y - bounds.minY) / bounds.scale
        },
        p2: {
          x: (shape.p2.x - bounds.minX) / bounds.scale,
          y: (shape.p2.y - bounds.minY) / bounds.scale
        }
      });
    }

    if (shape.type === "arc") {
      return normalizeArc({
        ...shape,
        c: {
          x: (shape.c.x - bounds.minX) / bounds.scale,
          y: (shape.c.y - bounds.minY) / bounds.scale
        },
        r: shape.r / bounds.scale
      });
    }

    if (shape.type === "matrix") {
      return normalizeMatrix({
        ...shape,
        origin: {
          x: (shape.origin.x - bounds.minX) / bounds.scale,
          y: (shape.origin.y - bounds.minY) / bounds.scale
        },
        cellSize: shape.cellSize / bounds.scale
      });
    }

    return shape;
  });

  normalized.sort((a, b) => shapeSortKey(a).localeCompare(shapeSortKey(b)));

  return normalized;
}

function serializeSpatialAnswer() {
  return normalizeShapesForScoring(state.shapes)
    .map(shape => {
      if (shape.type === "matrix") {
        return `${shape.cols}x${shape.rows}:${matrixRowsText(shape.cells)}`;
      }

      return shapeToText(shape);
    })
    .join(";");
}

function drawGrid() {
  const g = getGridDivisions();

  ctx.save();

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, spatialCanvas.width, spatialCanvas.height);

  ctx.strokeStyle = "#ecece8";
  ctx.lineWidth = 1;

  for (let i = 0; i <= g; i++) {
    const v = i / g;
    const x = v * spatialCanvas.width;
    const y = v * spatialCanvas.height;

    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, spatialCanvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(spatialCanvas.width, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPoint(p, radius = 4, color = "#171717") {
  const c = normToCanvas(p);

  ctx.beginPath();
  ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawMatrixShape(shape, active) {
  const cs = shape.cellSize * spatialCanvas.width;
  const origin = normToCanvas(shape.origin);
  const borderWidth = active ? 3 : 2;

  for (let r = 0; r < shape.rows; r++) {
    for (let c = 0; c < shape.cols; c++) {
      const x = origin.x + c * cs;
      const y = origin.y + r * cs;

      ctx.fillStyle = shape.cells[r][c] ? "#111111" : "#ffffff";
      ctx.fillRect(x, y, cs, cs);

      ctx.strokeStyle = active ? "#0b5cff" : "#171717";
      ctx.lineWidth = borderWidth;
      ctx.strokeRect(x, y, cs, cs);
    }
  }

  const moveHandle = normToCanvas(shape.origin);

  const resizeHandle = normToCanvas({
    x: shape.origin.x + shape.cols * shape.cellSize,
    y: shape.origin.y + shape.rows * shape.cellSize
  });

  ctx.fillStyle = active ? "#0b5cff" : "#171717";

  ctx.fillRect(moveHandle.x - 5, moveHandle.y - 5, 10, 10);
  ctx.fillRect(resizeHandle.x - 5, resizeHandle.y - 5, 10, 10);
}

function drawShape(shape, index) {
  const active = index === state.hoverShapeIndex;

  ctx.save();

  ctx.lineWidth = active ? 3 : 2;
  ctx.strokeStyle = active ? "#0b5cff" : "#171717";

  const pointColor = active ? "#0b5cff" : "#171717";

  if (shape.type === "line") {
    const a = normToCanvas(shape.p1);
    const b = normToCanvas(shape.p2);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    drawPoint(shape.p1, 4, pointColor);
    drawPoint(shape.p2, 4, pointColor);
  }

  if (shape.type === "arc") {
    const c = normToCanvas(shape.c);

    ctx.beginPath();

    if (shape.fullCircle) {
      ctx.arc(c.x, c.y, shape.r * spatialCanvas.width, 0, Math.PI * 2, false);
    } else {
      ctx.arc(
        c.x,
        c.y,
        shape.r * spatialCanvas.width,
        degToRad(shape.a0),
        degToRad(shape.a1),
        false
      );
    }

    ctx.stroke();

    drawPoint(shape.c, 4, pointColor);

    drawPoint({
      x: shape.c.x + shape.r * Math.cos(degToRad(shape.a0)),
      y: shape.c.y + shape.r * Math.sin(degToRad(shape.a0))
    }, 4, pointColor);

    drawPoint({
      x: shape.c.x + shape.r * Math.cos(degToRad(shape.a1)),
      y: shape.c.y + shape.r * Math.sin(degToRad(shape.a1))
    }, 4, pointColor);
  }

  if (shape.type === "matrix") {
    drawMatrixShape(shape, active);
  }

  ctx.restore();
}

function renderDrafts() {
  ctx.save();

  ctx.strokeStyle = "#8a8a8a";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);

  if (state.tool === "line" && state.draftPoints.length === 1 && state.previewPoint) {
    const a = normToCanvas(state.draftPoints[0]);
    const b = normToCanvas(state.previewPoint);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  if (state.tool === "arc" && state.arcDraft) {
    drawPoint(state.arcDraft.center, 5, "#8a8a8a");

    if (!state.arcDraft.start && state.previewPoint) {
      const a = normToCanvas(state.arcDraft.center);
      const b = normToCanvas(state.previewPoint);

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    if (state.arcDraft.start && state.previewPoint) {
      const c = state.arcDraft.center;
      const s = state.arcDraft.start;
      const e = state.previewPoint;

      const center = normToCanvas(c);
      const r = dist(c, s);
      const a0 = angleFromCenter(c, s);
      const a1 = angleFromCenter(c, e);
      const fullCircle = a0 === a1;

      ctx.beginPath();

      if (fullCircle) {
        ctx.arc(center.x, center.y, r * spatialCanvas.width, 0, Math.PI * 2, false);
      } else {
        ctx.arc(
          center.x,
          center.y,
          r * spatialCanvas.width,
          degToRad(a0),
          degToRad(a1),
          false
        );
      }

      ctx.stroke();
    }
  }

  if (state.mode === "matrix" && state.draftPoints.length === 1 && state.previewPoint) {
    const a = state.draftPoints[0];
    const b = state.previewPoint;

    const minX = Math.min(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxX = Math.max(a.x, b.x);
    const maxY = Math.max(a.y, b.y);

    const origin = normToCanvas({
      x: minX,
      y: minY
    });

    ctx.strokeRect(
      origin.x,
      origin.y,
      (maxX - minX) * spatialCanvas.width,
      (maxY - minY) * spatialCanvas.height
    );
  }

  ctx.setLineDash([]);
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, spatialCanvas.width, spatialCanvas.height);
  drawGrid();
  state.shapes.forEach(drawShape);
  renderDrafts();
}

function distToSegment(p, a, b) {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;

  if (l2 === 0) return dist(p, a);

  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
  t = clamp(t, 0, 1);

  return dist(p, {
    x: a.x + t * (b.x - a.x),
    y: a.y + t * (b.y - a.y)
  });
}

function hitTestMatrixCell(shape, p) {
  if (shape.type !== "matrix") return null;

  const x0 = shape.origin.x;
  const y0 = shape.origin.y;
  const x1 = x0 + shape.cols * shape.cellSize;
  const y1 = y0 + shape.rows * shape.cellSize;
  const eps = 1e-9;

  if (p.x < x0 || p.y < y0 || p.x >= x1 - eps || p.y >= y1 - eps) {
    return null;
  }

  const localX = p.x - x0;
  const localY = p.y - y0;

  const col = Math.min(shape.cols - 1, Math.floor((localX + eps) / shape.cellSize));
  const row = Math.min(shape.rows - 1, Math.floor((localY + eps) / shape.cellSize));

  if (col < 0 || row < 0 || col >= shape.cols || row >= shape.rows) {
    return null;
  }

  return {
    row,
    col,
    key: `${row}:${col}`
  };
}

function hitTestShape(p) {
  const threshold = 0.03;

  for (let i = state.shapes.length - 1; i >= 0; i--) {
    const s = state.shapes[i];

    if (s.type === "line" && distToSegment(p, s.p1, s.p2) < threshold) {
      return i;
    }

    if (s.type === "arc" && (Math.abs(dist(p, s.c) - s.r) < threshold || dist(p, s.c) < threshold)) {
      return i;
    }

    if (s.type === "matrix") {
      if (
        p.x >= s.origin.x &&
        p.y >= s.origin.y &&
        p.x <= s.origin.x + s.cols * s.cellSize &&
        p.y <= s.origin.y + s.rows * s.cellSize
      ) {
        return i;
      }
    }
  }

  return -1;
}

function findVertex(shape, p) {
  const threshold = 0.03;

  if (shape.type === "line") {
    if (dist(shape.p1, p) < threshold) return 0;
    if (dist(shape.p2, p) < threshold) return 1;
  }

  if (shape.type === "arc") {
    if (dist(shape.c, p) < threshold) return 0;

    const start = {
      x: shape.c.x + shape.r * Math.cos(degToRad(shape.a0)),
      y: shape.c.y + shape.r * Math.sin(degToRad(shape.a0))
    };

    const end = {
      x: shape.c.x + shape.r * Math.cos(degToRad(shape.a1)),
      y: shape.c.y + shape.r * Math.sin(degToRad(shape.a1))
    };

    if (dist(start, p) < threshold) return 1;
    if (dist(end, p) < threshold) return 2;
  }

  if (shape.type === "matrix") {
    const moveHandle = shape.origin;

    const resizeHandle = {
      x: shape.origin.x + shape.cols * shape.cellSize,
      y: shape.origin.y + shape.rows * shape.cellSize
    };

    if (dist(moveHandle, p) < threshold) return 0;
    if (dist(resizeHandle, p) < threshold) return 1;
  }

  return -1;
}

function onCanvasClick(ev) {
  const rawP = canvasToNorm(ev.clientX, ev.clientY, false);

  const p = snapPoint(rawP, {
    includeShapePoints: state.tool === "line" || state.tool === "arc",
    requireNearShapePoint: true
  });

  if (state.mode !== "regular") return;

  if (state.tool === "line") {
    if (state.draftPoints.length === 0) {
      pushHistory();
    }

    state.draftPoints.push(p);

    if (state.draftPoints.length === 2) {
      state.shapes.push({
        type: "line",
        p1: state.draftPoints[0],
        p2: state.draftPoints[1]
      });

      state.draftPoints = [];
    }
  } else if (state.tool === "arc") {
    if (!state.arcDraft) {
      pushHistory();

      state.arcDraft = {
        center: p,
        start: null
      };

      setCanvasStatus("Arc mode: now click the start point.");
    } else if (!state.arcDraft.start) {
      state.arcDraft.start = p;
      setCanvasStatus("Arc mode: now click the end point.");
    } else {
      const c = state.arcDraft.center;
      const s = state.arcDraft.start;
      const e = p;
      const r = roundN(dist(c, s));

      if (r > 0) {
        const a0 = angleFromCenter(c, s);
        const a1 = angleFromCenter(c, e);

        state.shapes.push({
          type: "arc",
          c,
          r,
          a0,
          a1,
          fullCircle: a0 === a1
        });
      }

      state.arcDraft = null;
      setCanvasStatus("Arc mode: click center, then start point, then end point.");
    }
  }

  render();
}

function onPointerDown(ev) {
  const rawP = canvasToNorm(ev.clientX, ev.clientY, false);

  const snappedP = snapPoint(rawP, {
    includeShapePoints: state.mode === "regular",
    requireNearShapePoint: true
  });

  state.pointerDown = true;
  spatialCanvas.setPointerCapture(ev.pointerId);

  if (state.mode === "matrix") {
    const p = rawP;
    const matrixIndex = state.shapes.findIndex(s => s.type === "matrix");

    if (matrixIndex >= 0) {
      const matrix = state.shapes[matrixIndex];

      const handlePoint = snapPoint(rawP, {
        includeShapePoints: false
      });

      const vertex = findVertex(matrix, handlePoint);

      if (vertex >= 0) {
        pushHistory();

        state.dragShapeIndex = matrixIndex;
        state.dragPointIndex = vertex;
        state.dragOffset = handlePoint;

        render();
        return;
      }

      const cell = hitTestMatrixCell(matrix, p);

      if (cell && ev.button === 0) {
        pushHistory();

        const current = matrix.cells[cell.row][cell.col];
        matrix.cells[cell.row][cell.col] = current ? 0 : 1;

        render();
        setCanvasStatus(`Cell ${cell.col + 1},${cell.row + 1} toggled.`);
      } else if (!cell) {
        setCanvasStatus("Matrix mode: drag from corner to corner to create a matrix.");
      }

      state.pointerDown = false;
      return;
    }

    state.draftPoints = [
      snapPoint(rawP, {
        includeShapePoints: false
      })
    ];

    state.previewPoint = state.draftPoints[0];
    state.matrixDragStarted = true;

    render();
    return;
  }

  if (state.tool !== "select") return;

  const p = snappedP;
  let idx = hitTestShape(p);

  if (idx >= 0 && state.shapes[idx]?.type === "matrix") {
    idx = -1;
  }

  state.dragShapeIndex = idx;

  if (idx >= 0) {
    pushHistory();

    const shape = state.shapes[idx];
    state.dragPointIndex = findVertex(shape, p);
    state.dragOffset = p;
  } else {
    state.dragPointIndex = -1;
  }

  render();
}

function onPointerMove(ev) {
  const rawP = canvasToNorm(ev.clientX, ev.clientY, false);

  const snappedP = snapPoint(rawP, {
    includeShapePoints: state.mode === "regular",
    requireNearShapePoint: true
  });

  state.previewPoint = state.mode === "matrix"
    ? snapPoint(rawP, { includeShapePoints: false })
    : snappedP;

  state.hoverShapeIndex = hitTestShape(state.mode === "matrix" ? rawP : snappedP);

  if (state.mode === "matrix") {
    const matrixIndex = state.shapes.findIndex(s => s.type === "matrix");

    if (state.pointerDown && matrixIndex >= 0 && state.dragShapeIndex === matrixIndex) {
      const shape = state.shapes[matrixIndex];

      const p = snapPoint(rawP, {
        includeShapePoints: false
      });

      if (state.dragPointIndex === 0) {
        shape.origin = p;
      } else if (state.dragPointIndex === 1) {
        const g = getGridDivisions();
        const cellSize = 1 / g;

        const cols = Math.max(2, Math.round((p.x - shape.origin.x) / cellSize));
        const rows = Math.max(2, Math.round((p.y - shape.origin.y) / cellSize));

        const newCells = Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => shape.cells[r]?.[c] ?? 0)
        );

        shape.cols = cols;
        shape.rows = rows;
        shape.cells = newCells;
      }

      render();
      return;
    }

    if (state.pointerDown && state.draftPoints.length === 1 && state.matrixDragStarted) {
      state.previewPoint = snapPoint(rawP, {
        includeShapePoints: false
      });

      render();
    }

    return;
  }

  if (state.tool === "select" && state.pointerDown && state.dragShapeIndex >= 0) {
    const p = snappedP;
    const shape = state.shapes[state.dragShapeIndex];

    if (state.dragPointIndex >= 0) {
      if (shape.type === "line") {
        if (state.dragPointIndex === 0) shape.p1 = p;
        if (state.dragPointIndex === 1) shape.p2 = p;
      }

      if (shape.type === "arc") {
        if (state.dragPointIndex === 0) {
          shape.c = p;
        }

        if (state.dragPointIndex === 1) {
          shape.a0 = angleFromCenter(shape.c, p);
          shape.fullCircle = false;
        }

        if (state.dragPointIndex === 2) {
          shape.a1 = angleFromCenter(shape.c, p);
          shape.fullCircle = false;
        }
      }
    }
  }

  render();
}

function onPointerUp(ev) {
  if (ev && spatialCanvas.hasPointerCapture?.(ev.pointerId)) {
    spatialCanvas.releasePointerCapture(ev.pointerId);
  }

  if (
    state.mode === "matrix" &&
    state.pointerDown &&
    state.draftPoints.length === 1 &&
    state.previewPoint &&
    state.matrixDragStarted
  ) {
    const a = state.draftPoints[0];
    const b = state.previewPoint;
    const g = getGridDivisions();

    const startCol = Math.round(Math.min(a.x, b.x) * g);
    const startRow = Math.round(Math.min(a.y, b.y) * g);
    const endCol = Math.round(Math.max(a.x, b.x) * g);
    const endRow = Math.round(Math.max(a.y, b.y) * g);

    const cols = endCol - startCol;
    const rows = endRow - startRow;

    if (cols >= 2 && rows >= 2) {
      pushHistory();

      const cellSize = 1 / g;

      state.shapes = state.shapes.filter(s => s.type !== "matrix");

      state.shapes.push({
        type: "matrix",
        origin: {
          x: startCol / g,
          y: startRow / g
        },
        cols,
        rows,
        cellSize,
        cells: createMatrixCells(cols, rows)
      });

      setCanvasStatus(`Matrix created: ${cols}x${rows}.`);
    } else if (!(a.x === b.x && a.y === b.y)) {
      setCanvasStatus("Matrix must be at least 2x2 grid cells.");
    }

    state.draftPoints = [];
    state.previewPoint = null;
    state.matrixDragStarted = false;
  }

  state.pointerDown = false;
  state.dragShapeIndex = -1;
  state.dragPointIndex = -1;
  state.dragOffset = null;

  render();
}

document.querySelectorAll("[data-tool]").forEach(btn => {
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    setTool(btn.dataset.tool);
  });
});

document.getElementById("undoAction")?.addEventListener("click", undoLastAction);

document.getElementById("clearAll")?.addEventListener("click", () => {
  pushHistory();
  clearCanvasState();
  render();
  setCanvasStatus("Canvas cleared.");
});

spatialCanvas.addEventListener("click", onCanvasClick);
spatialCanvas.addEventListener("pointerdown", onPointerDown);
spatialCanvas.addEventListener("pointermove", onPointerMove);
spatialCanvas.addEventListener("pointerup", onPointerUp);
spatialCanvas.addEventListener("pointercancel", onPointerUp);

spatialCanvas.addEventListener("pointerleave", ev => {
  if (!state.pointerDown) {
    state.previewPoint = null;
  }

  onPointerUp(ev);
});

spatialCanvas.addEventListener("contextmenu", ev => {
  ev.preventDefault();
});

window.addEventListener("keydown", ev => {
  const isUndo = (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z";

  if (isUndo) {
    ev.preventDefault();
    undoLastAction();
  }
});

const isSpatial = SUBTEST === "spatial";
const finishedKey = {logical: "finished_l", abstract: "finished_a", spatial: "finished_s"}[SUBTEST];
const endTestModal = document.getElementById("endTestModal");
const confirmEndBtn = document.getElementById("confirmEndBtn");
const cancelEndBtn = document.getElementById("cancelEndBtn");
const returnBtn = document.getElementById("returnBtn");
const fieldsEl = document.getElementById("answerFields");
let busy = false;
let ready = false;
let initialized = false;
let completed = false;
let reloadRequired = false;
let modalOpen = false;
let popupTimer;
let popupHideTimer;
function syncControls() {
  const locked = busy || modalOpen || completed || reloadRequired || !initialized;
  submitBtn.disabled = locked || !ready || solved.includes(currentIndex) || !(attempts[currentIndex - 1] > 0);
  prevBtn.disabled = locked;
  nextBtn.disabled = locked;
  finishBtn.disabled = locked;
  if (returnBtn) returnBtn.disabled = busy || modalOpen;
  if (confirmEndBtn) confirmEndBtn.disabled = busy || !modalOpen || reloadRequired;
  if (cancelEndBtn) cancelEndBtn.disabled = busy;
  fieldsEl?.querySelectorAll("input").forEach(el => el.disabled = locked || !ready);
  if (isSpatial) {
    const drawingLocked = locked || !ready;
    spatialCanvas.style.pointerEvents = drawingLocked ? "none" : "";
    document.querySelectorAll("[data-tool], #undoAction, #clearAll").forEach(el => el.disabled = drawingLocked);
    if (!drawingLocked) applyToolbarState();
  }
}
function showStatusPopup(message, isCorrect) {
  const modal = document.getElementById("statusModal");
  const content = document.getElementById("statusContent");
  if (!modal || !content) {
    if (!isCorrect) window.alert(message);
    return;
  }
  clearTimeout(popupTimer);
  clearTimeout(popupHideTimer);
  content.textContent = message;
  content.style.color = isCorrect ? "green" : "red";
  modal.classList.remove("hidden");
  modal.classList.add("show");
  popupTimer = setTimeout(() => {
    modal.classList.remove("show");
    popupHideTimer = setTimeout(() => modal.classList.add("hidden"), 200);
  }, 1000);
}
function requireReload() {
  reloadRequired = true;
  syncControls();
  if (!document.getElementById("retryProgressBtn")) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "retryProgressBtn";
    button.className = "secondary-btn";
    button.textContent = "Reload quiz";
    button.onclick = () => window.location.reload();
    (document.querySelector(".container") || document.body).appendChild(button);
  }
  if (!initialized) window.alert("Unable to load progress. Please reload the quiz.");
  else showStatusPopup("Unable to confirm progress. Please reload the quiz.", false);
}
async function runTask(task) {
  if (busy || modalOpen || completed || reloadRequired) return;
  busy = true;
  syncControls();
  try {
    await task();
  } catch {
    if (!initialized) requireReload();
    else if (!reloadRequired) showStatusPopup("Please try again.", false);
  } finally {
    busy = false;
    syncControls();
    if (ready && !isSpatial && !submitBtn.disabled) fieldsEl?.querySelector("input")?.focus();
  }
}
function renderAnswerFields(index) {
  if (isSpatial) {
    resetSpatialAnswerCanvas();
    return;
  }
  const count = MULTI_ANSWER_ITEMS[index] || 1;
  fieldsEl.innerHTML = "";
  for (let i = 1; i <= count; i++) {
    const input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.id = `answerInput${i}`;
    input.placeholder = count === 1 ? "Your answer" : `Answer ${i}`;
    fieldsEl.appendChild(input);
  }
}
function getCurrentAnswer(index) {
  if (isSpatial) {
    if (!state.shapes.length || state.pointerDown) return "";
    if (state.shapes.every(shape => shape.type === "matrix" && !shape.cells.some(row => row.some(cell => cell === 1)))) return "";
    return serializeSpatialAnswer();
  }
  const count = MULTI_ANSWER_ITEMS[index] || 1;
  const parts = [];
  for (let i = 1; i <= count; i++) {
    const value = document.getElementById(`answerInput${i}`)?.value.trim() || "";
    const normalized = value.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/^[\s"']+|[\s"']+$/g, "").replace(/[\s,]/g, "");
    if (!normalized) return "";
    parts.push(value);
  }
  return parts.join(",");
}
async function api(action, extra = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({action, email, password, subtest: SUBTEST, ...extra})
  });
  if (!res.ok) {
    const error = new Error("Request failed");
    error.status = res.status;
    throw error;
  }
  return await res.json();
}
function applyProgress(body) {
  if (body?.ok !== true || !body.user || !Array.isArray(body.solved_ids) || !Array.isArray(body.attempts) || body.attempts.length !== TOTAL_ITEMS) throw new Error("Invalid progress");
  const ids = body.solved_ids.map(Number);
  const remaining = body.attempts.map(Number);
  if (ids.some(n => !Number.isInteger(n) || n < 1 || n > TOTAL_ITEMS) || remaining.some(n => !Number.isInteger(n) || n < 0)) throw new Error("Invalid progress");
  solved = [...new Set(ids)];
  attempts = remaining;
  updateTopBar();
  return body.user;
}
async function updateDB(extra = {}, verify = () => true) {
  try {
    const body = await api("update_user", extra);
    const user = applyProgress(body);
    if (!verify(user)) throw new Error("Unconfirmed progress");
    return user;
  } catch {
    requireReload();
    throw new Error("Unable to confirm progress");
  }
}
function updateTopBar() {
  scoreEl.innerText = `Raw score: ${solved.length} / ${TOTAL_ITEMS}`;
  attemptsEl.innerText = `Attempts left: ${currentIndex > 0 ? attempts[currentIndex - 1] : "-"}`;
}
function findNextUnsolved(start, forward = true) {
  let i = start;
  for (let step = 0; step < TOTAL_ITEMS; step++) {
    i = forward ? i % TOTAL_ITEMS + 1 : i <= 1 ? TOTAL_ITEMS : i - 1;
    if (!solved.includes(i) && attempts[i - 1] > 0) return i;
  }
  return null;
}
function releaseImage() {
  questionImg.removeAttribute("src");
  if (currentQuestionObjectUrl) URL.revokeObjectURL(currentQuestionObjectUrl);
  currentQuestionObjectUrl = null;
}
async function loadQuestionByIndex(index) {
  ready = false;
  currentIndex = index;
  releaseImage();
  renderAnswerFields(index);
  updateTopBar();
  syncControls();
  try {
    const path = `Base_${String(index).padStart(2, "0")}.jpg`;
    const res = await fetch(ASSET_URL, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({email, password, subtest: SUBTEST, path})
    });
    if (!res.ok) throw new Error("Image unavailable");
    currentQuestionObjectUrl = URL.createObjectURL(await res.blob());
    questionImg.src = currentQuestionObjectUrl;
    await questionImg.decode();
    if (!questionImg.naturalWidth) throw new Error("Image unavailable");
    const width = document.querySelector(".container")?.clientWidth || questionImg.naturalWidth + 32;
    questionImg.style.width = `${Math.max(1, Math.min(questionImg.naturalWidth, width - 32))}px`;
    ready = true;
  } catch {
    releaseImage();
    showStatusPopup("Unable to load the question. Use navigation or reload the quiz.", false);
  }
}
async function loadNextQuestion(forward = true) {
  const next = findNextUnsolved(currentIndex, forward);
  if (next === null) return endGame();
  await loadQuestionByIndex(next);
}
async function loadUserProgress(initial = false) {
  let body;
  try {
    body = await api("update_user");
  } catch (error) {
    if (initial && (error.status === 401 || error.status === 403)) {
      sessionStorage.removeItem("password");
      window.location.href = "login.html";
      return;
    }
    throw error;
  }
  let user = applyProgress(body);
  if (initial) gameSection?.classList.remove("hidden");
  initialized = true;
  if (user[finishedKey] === true) return showFinalResults();
  if (isSpatial && !user.start) {
    user = await updateDB({update: {started: true}}, u => Boolean(u.start));
    if (user[finishedKey] === true) return showFinalResults();
  }
  currentIndex = 0;
  await loadNextQuestion();
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
submitBtn.onclick = () => runTask(async () => {
  if (!ready || solved.includes(currentIndex) || !(attempts[currentIndex - 1] > 0)) return;
  const index = currentIndex;
  const previousAttempts = attempts[index - 1];
  const answer = getCurrentAnswer(index);
  if (!answer) {
    showStatusPopup(isSpatial ? "Please draw your answer before submitting." : "Please enter an answer in every field.", false);
    return;
  }
  let result;
  try {
    result = await api("get_answer", {question: index, answer});
  } catch (error) {
    if (error.status === 403) {
      try {
        await loadUserProgress();
      } catch {
        requireReload();
      }
    } else showStatusPopup("Unable to check the answer. Please try again.", false);
    return;
  }
  if (typeof result?.correct !== "boolean") {
    showStatusPopup("Unable to check the answer. Please try again.", false);
    return;
  }
  const user = result.correct
    ? await updateDB({mark_solved_question: index}, () => solved.includes(index))
    : await updateDB({decrement_attempt: true, question_index: index - 1}, () => attempts[index - 1] === previousAttempts - 1 && !solved.includes(index));
  showStatusPopup(result.correct ? "Correct." : "Incorrect.", result.correct);
  await wait(1200);
  if (user[finishedKey] === true) return showFinalResults();
  if (result.correct || attempts[index - 1] <= 0) return loadNextQuestion();
  renderAnswerFields(index);
  updateTopBar();
});
prevBtn.onclick = () => runTask(() => loadNextQuestion(false));
nextBtn.onclick = () => runTask(() => loadNextQuestion(true));
async function showFinalResults() {
  completed = true;
  ready = false;
  syncControls();
  releaseImage();
  try {
    const res = await fetch(`https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/noais2_norm/norm_${SUBTEST}.json`);
    if (res.ok) normoCache = await res.json();
  } catch {}
  const rawScore = solved.length;
  const value = normoCache?.[rawScore];
  let standardScore = value != null && Number.isFinite(Number(value)) ? String(Math.round(Number(value))) : "N/A";
  if (standardScore !== "N/A") {
    if (rawScore === 0) standardScore += " or lower";
    else if (rawScore === TOTAL_ITEMS) standardScore += " or higher";
  }
  const title = SUBTEST[0].toUpperCase() + SUBTEST.slice(1);
  document.querySelector(".container").innerHTML = `
    <h2 style="text-align:center">${title} Subtest Completed</h2>
    <p><strong>Raw score:</strong> ${rawScore} / ${TOTAL_ITEMS}</p>
    <p><strong>Estimated standard score:</strong> ${standardScore}</p>
    <p>Thank you for your participation in the project.</p>
    <p>M.N.</p>
    <div style="text-align:center; margin-top:35px;">
      <button id="returnBtn" class="secondary-btn">Return to NOAIS-Form 2 index</button>
    </div>`;
  document.getElementById("returnBtn").onclick = returnToIndex;
}
function returnToIndex() {
  if (busy || modalOpen) return;
  if (history.length > 1) history.back();
  else window.location.href = "login.html";
}
returnBtn?.addEventListener("click", returnToIndex);
async function endGame() {
  await updateDB({update: {finished: true}}, user => user[finishedKey] === true);
  await showFinalResults();
}
function openEndTestModal() {
  if (busy || modalOpen || completed || reloadRequired || !initialized || (isSpatial && state.pointerDown)) return;
  if (!endTestModal) {
    if (window.confirm("Are you sure you want to finish the test?")) runTask(endGame);
    return;
  }
  modalOpen = true;
  endTestModal.classList.remove("hidden");
  endTestModal.classList.add("show");
  syncControls();
}
function closeEndTestModal() {
  modalOpen = false;
  endTestModal?.classList.remove("show");
  endTestModal?.classList.add("hidden");
  syncControls();
}
finishBtn.addEventListener("click", openEndTestModal);
confirmEndBtn?.addEventListener("click", () => {
  if (!modalOpen || busy || completed || reloadRequired) return;
  closeEndTestModal();
  runTask(endGame);
});
cancelEndBtn?.addEventListener("click", closeEndTestModal);
endTestModal?.addEventListener("click", e => {
  const box = endTestModal.querySelector(".modal-box");
  if (modalOpen && box && !box.contains(e.target)) closeEndTestModal();
});
if (isSpatial) {
  const blockDrawing = event => {
    if (busy || modalOpen || completed || reloadRequired || !ready) {
      if (event.pointerId != null && spatialCanvas.hasPointerCapture?.(event.pointerId)) spatialCanvas.releasePointerCapture(event.pointerId);
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  ["click", "pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave"].forEach(type => spatialCanvas.addEventListener(type, blockDrawing, true));
  window.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") blockDrawing(event);
  }, true);
  applyToolbarState();
  render();
  setCanvasStatus("Move point mode: drag existing line or arc points only.");
}
syncControls();
runTask(() => loadUserProgress(true));

