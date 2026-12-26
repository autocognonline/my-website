const CAISO_STATE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/caiso_state";
const GET_QUIZ_IMAGE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_quiz_image2";
const CERT_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_caiso_cert";
const CAISO_ITEM_COUNT = 26;
const CAISO_FIRST_ID = 31;
const CAISO_LAST_ID = 56;
const TOTAL_ATTEMPTS = 3;
const SPATIAL_ITEMS = [35,37,44,50,55];
const TWO_ANSWERS = [47,51,54];
const MIN_LOST_ATTEMPTS_TO_FINISH = 5;
const MIN_TEST_DURATION_MS = 2 * 60 * 60 * 1000;
const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const finishBtn = document.getElementById("finishBtn");
const spatialContainer = document.getElementById("spatialContainer");
const spatialCanvas = document.getElementById("spatialCanvas");
const rowsInput = document.getElementById("rowsInput");
const colsInput = document.getElementById("colsInput");
const resetCanvasBtn = document.getElementById("resetCanvasBtn");
const answerInput1 = document.getElementById("answerInput1");
const answerInput2 = document.getElementById("answerInput2");
const CELL_SIZE = 40;
const DEVICE_SESSION_KEY = "caiso_device_session_v1";
const TOUCH_MOVE_TOLERANCE = 10;
let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");
if (!email || !password) window.location.href = "login.html";
let testStart = null;
let spatialGrid = [];
let solved = [];
let attempts = Array(CAISO_ITEM_COUNT).fill(TOTAL_ATTEMPTS);
let currentIndex = CAISO_FIRST_ID;
let normoCache = null;
let busy = true;
let ready = false;
let imageReady = false;
let generation = 0;
let finished = false;
let reloadRequired = false;
let touchStart = null;
let statusTimer = null;
let statusHideTimer = null;
let statusShowTimer = null;
function getDeviceSessionId() {
  let id = sessionStorage.getItem(DEVICE_SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    sessionStorage.setItem(DEVICE_SESSION_KEY,id);
  }
  return id;
}
function collectDeviceTelemetry() {
  const n = navigator;
  const s = window.screen;
  let timezone = null;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {}
  return {
    session_id:getDeviceSessionId(),
    platform:n.userAgentData?.platform || n.platform || null,
    language:n.language || null,
    languages:Array.from(n.languages || []).slice(0,5),
    timezone,
    timezone_offset_minutes:new Date().getTimezoneOffset(),
    screen:{
      width:s.width,
      height:s.height,
      avail_width:s.availWidth,
      avail_height:s.availHeight,
      pixel_ratio:window.devicePixelRatio || 1,
      color_depth:s.colorDepth
    },
    hardware:{
      cores:n.hardwareConcurrency || null,
      device_memory_gb:n.deviceMemory || null,
      max_touch_points:n.maxTouchPoints || 0
    },
    browser:{
      vendor:n.vendor || null,
      cookie_enabled:n.cookieEnabled,
      online:n.onLine
    }
  };
}
function canNavigate() {
  return ready && !busy && !finished && !reloadRequired;
}
function canSubmit() {
  return canNavigate() && imageReady && currentIndex >= CAISO_FIRST_ID && currentIndex <= CAISO_LAST_ID && !solved.includes(currentIndex) && attempts[currentIndex - CAISO_FIRST_ID] > 0;
}
function updateControls() {
  if (prevBtn) prevBtn.disabled = !canNavigate();
  if (nextBtn) nextBtn.disabled = !canNavigate();
  if (submitBtn) submitBtn.disabled = !canSubmit();
  for (const el of [answerInput1,answerInput2,rowsInput,colsInput,resetCanvasBtn]) {
    if (el) el.disabled = !canSubmit();
  }
  updateFinishButton();
}
function setBusy(value) {
  busy = value;
  updateControls();
}
function requireReload() {
  if (reloadRequired) return;
  reloadRequired = true;
  ++generation;
  touchStart = null;
  updateControls();
  alert("Unable to confirm your progress. Please reload the page.");
}
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve,ms));
}
function initSpatialGrid(rows,cols) {
  spatialGrid = Array.from({length:rows},() => Array(cols).fill(0));
  spatialCanvas.width = cols * CELL_SIZE;
  spatialCanvas.height = rows * CELL_SIZE;
  drawSpatialGrid();
}
function drawSpatialGrid() {
  if (!spatialGrid.length || !spatialGrid[0]?.length) return;
  const ctx = spatialCanvas.getContext("2d");
  ctx.clearRect(0,0,spatialCanvas.width,spatialCanvas.height);
  for (let r = 0; r < spatialGrid.length; r++) {
    for (let c = 0; c < spatialGrid[0].length; c++) {
      ctx.fillStyle = spatialGrid[r][c] ? "#000" : "#fff";
      ctx.fillRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
      ctx.strokeRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
    }
  }
}
function updateSpatialGridFromInputs() {
  let rows = Number(rowsInput.value);
  let cols = Number(colsInput.value);
  if (!Number.isFinite(rows)) rows = 2;
  if (!Number.isFinite(cols)) cols = 2;
  rows = Math.min(6,Math.max(2,Math.trunc(rows)));
  cols = Math.min(12,Math.max(2,Math.trunc(cols)));
  rowsInput.value = rows;
  colsInput.value = cols;
  initSpatialGrid(rows,cols);
}
rowsInput.addEventListener("change",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
colsInput.addEventListener("change",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
resetCanvasBtn.addEventListener("click",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
function toggleSpatialCellFromCoordinates(clientX,clientY) {
  if (!canSubmit() || !SPATIAL_ITEMS.includes(currentIndex) || !spatialGrid.length || !spatialGrid[0]?.length) return;
  const rect = spatialCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  const c = Math.floor((clientX - rect.left) / (rect.width / cols));
  const r = Math.floor((clientY - rect.top) / (rect.height / rows));
  if (r >= 0 && r < rows && c >= 0 && c < cols) {
    spatialGrid[r][c] ^= 1;
    drawSpatialGrid();
  }
}
spatialCanvas.addEventListener("contextmenu",e => {
  e.preventDefault();
  toggleSpatialCellFromCoordinates(e.clientX,e.clientY);
});
spatialCanvas.addEventListener("touchstart",e => {
  touchStart = null;
  if (!canSubmit() || e.touches.length !== 1) return;
  const touch = e.touches[0];
  touchStart = {
    x:touch.clientX,
    y:touch.clientY,
    index:currentIndex,
    generation,
    moved:false
  };
},{passive:true});
spatialCanvas.addEventListener("touchmove",e => {
  if (!touchStart) return;
  if (e.touches.length !== 1) {
    touchStart.moved = true;
    return;
  }
  const touch = e.touches[0];
  const dx = touch.clientX - touchStart.x;
  const dy = touch.clientY - touchStart.y;
  if (Math.hypot(dx,dy) > TOUCH_MOVE_TOLERANCE) touchStart.moved = true;
},{passive:true});
spatialCanvas.addEventListener("touchend",e => {
  const start = touchStart;
  touchStart = null;
  if (!start || start.moved || !canSubmit() || start.index !== currentIndex || start.generation !== generation) return;
  const touch = e.changedTouches[0];
  if (!touch || Math.hypot(touch.clientX - start.x,touch.clientY - start.y) > TOUCH_MOVE_TOLERANCE) return;
  if (e.cancelable) e.preventDefault();
  toggleSpatialCellFromCoordinates(start.x,start.y);
},{passive:false});
spatialCanvas.addEventListener("touchcancel",() => {
  touchStart = null;
},{passive:true});
function serializeSpatialAnswer() {
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  return `${cols}x${rows}:${spatialGrid.map(row => row.join("")).join("")}`;
}
function getLostAttempts() {
  return CAISO_ITEM_COUNT * TOTAL_ATTEMPTS - attempts.reduce((sum,value) => sum + value,0);
}
function canManuallyFinish() {
  if (!testStart) return false;
  const startTime = new Date(testStart).getTime();
  if (!Number.isFinite(startTime)) return false;
  return Date.now() - startTime >= MIN_TEST_DURATION_MS && getLostAttempts() >= MIN_LOST_ATTEMPTS_TO_FINISH;
}
function updateFinishButton() {
  if (!finishBtn) return;
  const allowed = ready && !finished && !reloadRequired && canManuallyFinish();
  finishBtn.style.display = allowed ? "" : "none";
  finishBtn.disabled = !allowed || busy;
}
function showStatusPopup(message,isCorrect) {
  if (finished || reloadRequired) return;
  const modal = document.getElementById("statusModal");
  const content = document.getElementById("statusContent");
  if (!modal || !content) return;
  clearTimeout(statusTimer);
  clearTimeout(statusHideTimer);
  clearTimeout(statusShowTimer);
  content.textContent = message;
  content.style.color = isCorrect ? "green" : "red";
  modal.classList.remove("hidden");
  statusShowTimer = setTimeout(() => {
    modal.classList.add("show");
  },10);
  statusTimer = setTimeout(() => {
    modal.classList.remove("show");
    statusHideTimer = setTimeout(() => {
      modal.classList.add("hidden");
    },200);
  },1000);
}
async function loadNorm() {
  try {
    const r = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/caiso_norms/norm.json");
    if (r.ok) normoCache = await r.json();
  } catch {}
}
const normPromise = loadNorm();
function normalizeClient(s) {
  if (s === undefined || s === null) return "";
  return String(s).replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
}
function normalizeSolved(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= CAISO_LAST_ID))].sort((a,b) => a - b);
}
function findNextUnsolved(start,forward = true) {
  let current = start;
  for (let step = 0; step < CAISO_ITEM_COUNT; step++) {
    if (forward) {
      current++;
      if (current > CAISO_LAST_ID) current = CAISO_FIRST_ID;
    } else {
      current--;
      if (current < CAISO_FIRST_ID) current = CAISO_LAST_ID;
    }
    if (!solved.includes(current) && attempts[current - CAISO_FIRST_ID] > 0) return current;
  }
  return null;
}
async function request(action,extra = {}) {
  if (!email || !password || reloadRequired) return null;
  const res = await fetch(CAISO_STATE_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      action,
      email,
      password,
      device:collectDeviceTelemetry(),
      ...extra
    })
  });
  const payload = await res.json();
  if (payload?.blocked === true || payload?.force_logout === true) {
    reloadRequired = true;
    ++generation;
    updateControls();
    sessionStorage.removeItem("password");
    localStorage.removeItem("email");
    alert("Access to CAISO has been blocked.");
    window.location.href = "login.html";
    return null;
  }
  if (!res.ok || payload?.ok !== true) {
    const error = new Error();
    error.rejected = res.status === 403 && action === "finish";
    throw error;
  }
  return payload;
}
function syncUserFromResponse(payload) {
  const u = payload?.user;
  if (!u || typeof u.finished !== "boolean") throw new Error();
  if (u.solved_ids != null && !Array.isArray(u.solved_ids)) throw new Error();
  const nextSolved = normalizeSolved(u.solved_ids);
  const nextAttempts = u.attempts == null && !ready ? Array(CAISO_ITEM_COUNT).fill(TOTAL_ATTEMPTS) : u.attempts;
  if (!Array.isArray(nextAttempts) || nextAttempts.length !== CAISO_ITEM_COUNT) throw new Error();
  if (nextAttempts.some(n => n == null || !Number.isInteger(Number(n)) || Number(n) < 0 || Number(n) > TOTAL_ATTEMPTS)) throw new Error();
  if (ready && solved.some(n => !nextSolved.includes(n))) throw new Error();
  solved = nextSolved;
  attempts = nextAttempts.map(Number);
  testStart = u.start || testStart;
  updateTopBar();
}
async function loadUserProgress() {
  if (!email || !password) return;
  setBusy(true);
  try {
    const payload = await request("progress");
    if (!payload) return;
    syncUserFromResponse(payload);
    ready = true;
    updateControls();
    if (payload.user.finished === true) {
      await showFinalResults();
      return;
    }
    const first = findNextUnsolved(CAISO_LAST_ID,true);
    if (first === null) {
      await endGame(true);
    } else {
      loadQuestionByIndex(first);
    }
  } catch {
    requireReload();
  } finally {
    setBusy(false);
    if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput1.focus();
  }
}
function clearInputs() {
  if (answerInput1) answerInput1.value = "";
  if (answerInput2) answerInput2.value = "";
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < CAISO_FIRST_ID || index > CAISO_LAST_ID || finished || reloadRequired) return;
  clearInputs();
  touchStart = null;
  currentIndex = index;
  imageReady = false;
  const token = ++generation;
  questionImg.style.visibility = "hidden";
  updateControls();
  if (SPATIAL_ITEMS.includes(index)) {
    spatialContainer.classList.remove("hidden");
    answerInput1.style.display = "none";
    if (answerInput2) answerInput2.style.display = "none";
    updateSpatialGridFromInputs();
  } else {
    spatialContainer.classList.add("hidden");
    answerInput1.style.display = "block";
    if (TWO_ANSWERS.includes(index)) {
      answerInput2.style.display = "block";
      answerInput1.placeholder = "Answer 1";
      answerInput2.placeholder = "Answer 2";
    } else {
      if (answerInput2) answerInput2.style.display = "none";
      answerInput1.placeholder = "Your answer…";
    }
  }
  const imageIndex = index - CAISO_FIRST_ID + 1;
  const storedEmail = encodeURIComponent(email);
  const storedPassword = encodeURIComponent(password);
  questionImg.src = `${GET_QUIZ_IMAGE_URL}?bucket=caiso_questions_items&index=${imageIndex}&email=${storedEmail}&password=${storedPassword}`;
  questionImg.decode().then(() => {
    if (token !== generation || finished || reloadRequired) return;
    imageReady = true;
    questionImg.style.visibility = "";
    updateControls();
    if (canSubmit() && !SPATIAL_ITEMS.includes(index)) answerInput1.focus();
  }).catch(() => {
    if (token !== generation || finished || reloadRequired) return;
    imageReady = false;
    updateControls();
    showStatusPopup("Unable to load the question. Please navigate again.",false);
  });
  updateTopBar();
}
async function navigate(forward) {
  if (!canNavigate()) return;
  const next = findNextUnsolved(currentIndex,forward);
  if (next !== null) {
    loadQuestionByIndex(next);
  } else {
    await endGame(true);
  }
}
if (prevBtn) prevBtn.onclick = () => navigate(false);
if (nextBtn) nextBtn.onclick = () => navigate(true);
if (submitBtn) {
  submitBtn.onclick = async () => {
    if (!canSubmit()) return;
    const submittedIndex = currentIndex;
    const attemptIndex = submittedIndex - CAISO_FIRST_ID;
    const previousAttempts = attempts[attemptIndex];
    let rawAns;
    if (SPATIAL_ITEMS.includes(submittedIndex)) {
      if (!spatialGrid.some(row => row.some(cell => cell === 1))) {
        showStatusPopup("Please enter an answer.",false);
        return;
      }
      rawAns = serializeSpatialAnswer();
    } else {
      const a = answerInput1.value.trim();
      if (!normalizeClient(a)) return;
      if (TWO_ANSWERS.includes(submittedIndex)) {
        const b = answerInput2.value.trim();
        if (!normalizeClient(b)) return;
        rawAns = [a,b].map(normalizeClient).sort().join(",");
      } else {
        rawAns = a;
      }
    }
    setBusy(true);
    touchStart = null;
    try {
      const payload = await request("answer",{
        question:submittedIndex,
        answer:rawAns
      });
      if (!payload) return;
      if (typeof payload.correct !== "boolean") throw new Error();
      syncUserFromResponse(payload);
      if (payload.correct && !solved.includes(submittedIndex)) throw new Error();
      if (!payload.correct && attempts[attemptIndex] !== Math.max(0,previousAttempts - 1)) throw new Error();
      if (payload.user.finished === true) {
        await showFinalResults();
        return;
      }
      showStatusPopup(payload.correct ? "Correct!" : "Incorrect!",payload.correct);
      clearInputs();
      await delay(1200);
      if (finished || reloadRequired) return;
      const next = findNextUnsolved(submittedIndex,true);
      if (next === null) {
        await endGame(true);
        return;
      }
      if (payload.correct || attempts[attemptIndex] <= 0) {
        loadQuestionByIndex(next);
      }
    } catch {
      requireReload();
    } finally {
      setBusy(false);
      if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput1.focus();
    }
  };
}
function updateTopBar() {
  scoreEl.innerText = `Score: ${solved.length}`;
  if (currentIndex >= CAISO_FIRST_ID && currentIndex <= CAISO_LAST_ID) {
    attemptsEl.innerText = `Attempts left: ${attempts[currentIndex - CAISO_FIRST_ID] ?? 0}`;
  } else {
    attemptsEl.innerText = "Attempts left: -";
  }
  updateControls();
}
async function finishTestOnServer(force = false) {
  const payload = await request("finish",{force});
  if (!payload) return null;
  syncUserFromResponse(payload);
  if (payload.user.finished !== true) throw new Error();
  return payload;
}
async function endGame(force = false) {
  if (finished || reloadRequired) return;
  if (force && findNextUnsolved(currentIndex,true) !== null) return;
  const previousBusy = busy;
  setBusy(true);
  try {
    const payload = await finishTestOnServer(force);
    if (!payload) return;
    await showFinalResults();
  } catch (error) {
    if (error.rejected && !force) {
      alert("The test cannot be finished yet.");
    } else {
      requireReload();
    }
  } finally {
    setBusy(previousBusy);
  }
}
async function showFinalResults() {
  if (finished || reloadRequired) return;
  finished = true;
  ++generation;
  touchStart = null;
  updateControls();
  clearTimeout(statusTimer);
  clearTimeout(statusHideTimer);
  clearTimeout(statusShowTimer);
  const modal = document.getElementById("statusModal");
  if (modal) {
    modal.classList.remove("show");
    modal.classList.add("hidden");
  }
  await normPromise;
  const rawScore = solved.length;
  let iq = normoCache?.[rawScore] ?? "N/A";
  if (rawScore === 0) {
    iq = `${iq} or lower`;
  } else if (rawScore === 56) {
    iq = `${iq} or higher`;
  }
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${rawScore} / 56</p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id="finalIQ"></span></p><form id="certForm" style="margin-top:20px;"><button type="submit" class="button">Show Certificate</button></form><div id="result" style="margin-top:20px;"></div>`;
  document.getElementById("finalIQ").textContent = String(iq);
  document.getElementById("certForm").addEventListener("submit",generateCertificate);
}
async function generateCertificate(e) {
  e.preventDefault();
  const button = e.currentTarget.querySelector("button");
  const container = document.getElementById("result");
  if (!button || !container || button.disabled) return;
  button.disabled = true;
  container.innerHTML = `<p style="font-weight:bold;">Certificate is being generated…</p>`;
  try {
    const res = await fetch(CERT_URL,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email})
    });
    if (!res.ok) {
      container.innerHTML = `<p style="color:red;">Certificate not available.</p>`;
      return;
    }
    const body = await res.json();
    if (body.error || typeof body.url !== "string" || !body.url) throw new Error();
    const parsed = new URL(body.url);
    if (parsed.protocol !== "https:") throw new Error();
    const frame = document.createElement("iframe");
    frame.src = parsed.href;
    frame.style.cssText = "width:100%;height:600px;border:1px solid #ccc;margin-top:10px;";
    frame.allowFullscreen = true;
    container.replaceChildren(frame);
  } catch {
    container.innerHTML = `<p style="color:red;">An error occurred. Please try again later.</p>`;
  } finally {
    button.disabled = false;
  }
}
finishBtn?.addEventListener("click",async () => {
  if (!canNavigate() || !canManuallyFinish()) return;
  if (!window.confirm("Are you sure you want to finish the test?")) return;
  await endGame(false);
});
setInterval(updateFinishButton,1000);
updateControls();
loadUserProgress();
