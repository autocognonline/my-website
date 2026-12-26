const QUIZ_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/quiz_saito";
const CERT_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_saito_cert";
const TOTAL_ITEMS = 30;
const TOTAL_ATTEMPTS = 18;
const SPATIAL_ITEMS = [4,7,15,24,27,30];
const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const answerInput = document.getElementById("answerInput");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const finishBtn = document.getElementById("finishBtn");
const spatialContainer = document.getElementById("spatialContainer");
const spatialCanvas = document.getElementById("spatialCanvas");
const rowsInput = document.getElementById("rowsInput");
const colsInput = document.getElementById("colsInput");
const resetCanvasBtn = document.getElementById("resetCanvasBtn");
let spatialGrid = [];
let CELL_SIZE = 40;
let email = localStorage.getItem("email");
if (!email) window.location.href = "login.html";
let solved = [];
let attempts = TOTAL_ATTEMPTS;
let currentIndex = 0;
let normoCache = null;
let busy = false;
let progressReady = false;
let imageReady = false;
let imageGeneration = 0;
let testFinished = false;
let reloadRequired = false;
let tabBlocked = false;
let statusTimer = null;
function canNavigate() {
  return progressReady && !busy && !testFinished && !reloadRequired && !tabBlocked && attempts > 0;
}
function canSubmit() {
  return canNavigate() && imageReady && currentIndex >= 1 && currentIndex <= TOTAL_ITEMS && !solved.includes(currentIndex);
}
function updateControls() {
  if (submitBtn) submitBtn.disabled = !canSubmit();
  if (prevBtn) prevBtn.disabled = !canNavigate();
  if (nextBtn) nextBtn.disabled = !canNavigate();
  if (finishBtn) finishBtn.disabled = !canNavigate() || attempts > 15;
  [answerInput,rowsInput,colsInput,resetCanvasBtn].forEach(el => {
    if (el) el.disabled = !canSubmit();
  });
}
function setBusy(value) {
  busy = value;
  updateControls();
}
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve,ms));
}
function initSpatialGrid(rows,cols) {
  spatialGrid = Array.from({length:rows},() => Array(cols).fill(0));
  updateCanvasSize();
}
function drawSpatialGrid() {
  if (!spatialGrid.length || !spatialGrid[0]?.length) return;
  const ctx = spatialCanvas.getContext("2d");
  ctx.clearRect(0,0,spatialCanvas.width,spatialCanvas.height);
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  const cellW = spatialCanvas.width / cols;
  const cellH = spatialCanvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = spatialGrid[r][c] ? "#000" : "#fff";
      ctx.fillRect(c * cellW,r * cellH,cellW,cellH);
      ctx.strokeRect(c * cellW,r * cellH,cellW,cellH);
    }
  }
}
function collectDeviceInfo() {
  const w = window.screen.width;
  const h = window.screen.height;
  return {
    browser:navigator.userAgent,
    platform:navigator.platform,
    screen:`${Math.min(w,h)}x${Math.max(w,h)}`,
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
    language:navigator.language,
    cpu:navigator.hardwareConcurrency || null,
    memory:navigator.deviceMemory || null
  };
}
function updateCanvasSize() {
  if (!spatialGrid.length || !spatialGrid[0]?.length) return;
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  const maxWidth = Math.max(1,Math.min(window.innerWidth - 40,400));
  const maxHeight = Math.max(1,Math.min(window.innerHeight / 2,400));
  CELL_SIZE = Math.max(1,Math.floor(Math.min(maxWidth / cols,maxHeight / rows)));
  spatialCanvas.width = cols * CELL_SIZE;
  spatialCanvas.height = rows * CELL_SIZE;
  drawSpatialGrid();
}
function updateSpatialGridFromInputs() {
  const clamp = (value,max) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max,Math.max(1,Math.trunc(n))) : 1;
  };
  const rows = clamp(rowsInput.value,6);
  const cols = clamp(colsInput.value,12);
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
window.addEventListener("resize",updateCanvasSize);
function toggleCellFromEvent(x,y) {
  if (!canSubmit() || !SPATIAL_ITEMS.includes(currentIndex) || !spatialGrid.length || !spatialGrid[0]?.length) return;
  const rect = spatialCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  const c = Math.floor((x - rect.left) / (rect.width / cols));
  const r = Math.floor((y - rect.top) / (rect.height / rows));
  if (r >= 0 && r < rows && c >= 0 && c < cols) {
    spatialGrid[r][c] ^= 1;
    drawSpatialGrid();
  }
}
spatialCanvas.addEventListener("click",e => {
  toggleCellFromEvent(e.clientX,e.clientY);
});
let touchStart = null;
spatialCanvas.addEventListener("touchstart",e => {
  e.preventDefault();
  touchStart = null;
  if (!canSubmit() || e.touches.length !== 1) return;
  const touch = e.touches[0];
  touchStart = {
    x:touch.clientX,
    y:touch.clientY,
    index:currentIndex,
    generation:imageGeneration
  };
},{passive:false});
spatialCanvas.addEventListener("touchend",e => {
  e.preventDefault();
  const start = touchStart;
  touchStart = null;
  if (!start || !canSubmit() || start.index !== currentIndex || start.generation !== imageGeneration) return;
  const touch = e.changedTouches[0];
  if (!touch) return;
  const dx = touch.clientX - start.x;
  const dy = touch.clientY - start.y;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
    if (dx > 0) prevBtn?.click();
    else nextBtn?.click();
    return;
  }
  if (Math.abs(dx) <= 15 && Math.abs(dy) <= 15) toggleCellFromEvent(touch.clientX,touch.clientY);
},{passive:false});
spatialCanvas.addEventListener("touchcancel",() => {
  touchStart = null;
});
function serializeSpatialAnswer() {
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  return `${cols}x${rows}:${spatialGrid.map(row => row.join("")).join("")}`;
}
const APP_CHANNEL = "SAITO_channel";
const TAB_ID = Math.random().toString(36).slice(2);
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(APP_CHANNEL) : null;
if (channel) {
  channel.onmessage = msg => {
    if (msg.data?.type === "HELLO" && msg.data.id !== TAB_ID) blockUI();
  };
  channel.postMessage({type:"HELLO",id:TAB_ID});
}
function blockUI() {
  if (tabBlocked) return;
  tabBlocked = true;
  ++imageGeneration;
  touchStart = null;
  updateControls();
  channel?.close();
  document.body.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;background:#000;color:#fff;font-size:22px;padding:30px;">The test is already open in another tab.<br><br>Please close the other tab and refresh this one.</div>`;
}
async function loadNormSaito() {
  try {
    const r = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/questions3/normsaito.json");
    if (r.ok) normoCache = await r.json();
  } catch {}
}
const normPromise = loadNormSaito();
function normalizeClient(s) {
  if (s === undefined || s === null) return "";
  return String(s).replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
}
function normalizeSolved(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL_ITEMS))].sort((a,b) => a - b);
}
function findNextUnsolved(start,forward = true) {
  let i = start;
  for (let step = 0; step < TOTAL_ITEMS; step++) {
    i = forward ? (i % TOTAL_ITEMS) + 1 : (i - 2 + TOTAL_ITEMS) % TOTAL_ITEMS + 1;
    if (!solved.includes(i)) return i;
  }
  return null;
}
async function fetchQuizAPI(payload) {
  if (tabBlocked || !email) return null;
  const res = await fetch(QUIZ_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
  const body = await res.json();
  if (body?.force_logout) {
    tabBlocked = true;
    ++imageGeneration;
    updateControls();
    channel?.close();
    localStorage.removeItem("email");
    alert("Your account was blocked. You have been logged out.");
    window.location.href = "login.html";
    return null;
  }
  if (!res.ok || body?.error) throw new Error();
  return body;
}
async function loadUserProgress() {
  if (!email || tabBlocked) return;
  setBusy(true);
  try {
    const body = await fetchQuizAPI({email});
    if (!body || tabBlocked) return;
    const user = body.user ?? body;
    if (!user || typeof user !== "object" || typeof user.finished !== "boolean") throw new Error();
    solved = normalizeSolved(user.solved_ids);
    attempts = user.attempts == null ? TOTAL_ATTEMPTS : Number(user.attempts);
    if (!Number.isInteger(attempts) || attempts < 0 || attempts > TOTAL_ATTEMPTS) throw new Error();
    progressReady = true;
    updateTopBar();
    if (user.finished === true) {
      await showFinalResults();
      return;
    }
    if (solved.length >= TOTAL_ITEMS || attempts <= 0) {
      await endGame();
      return;
    }
    const first = findNextUnsolved(0,true);
    if (first) loadQuestionByIndex(first);
    else await endGame();
  } catch {
    progressReady = false;
    showStatus("Unable to load the test. Please reload.","crimson",2500);
  } finally {
    setBusy(false);
    if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput.focus();
  }
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < 1 || index > TOTAL_ITEMS || testFinished || tabBlocked || reloadRequired) return;
  answerInput.value = "";
  touchStart = null;
  currentIndex = index;
  imageReady = false;
  const generation = ++imageGeneration;
  questionImg.style.visibility = "hidden";
  updateControls();
  if (SPATIAL_ITEMS.includes(index)) {
    spatialContainer.style.display = "flex";
    answerInput.style.display = "none";
    updateSpatialGridFromInputs();
  } else {
    spatialContainer.style.display = "none";
    answerInput.style.display = "block";
  }
  questionImg.src = `https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/questions3/Base-${index}.jpg`;
  questionImg.decode().then(() => {
    if (generation !== imageGeneration || testFinished || tabBlocked) return;
    imageReady = true;
    questionImg.style.visibility = "";
    updateControls();
    if (canSubmit() && !SPATIAL_ITEMS.includes(index)) answerInput.focus();
  }).catch(() => {
    if (generation !== imageGeneration || testFinished || tabBlocked) return;
    imageReady = false;
    updateControls();
    showStatus("Unable to load the question. Please try again.","crimson",2500);
  });
  updateTopBar();
}
async function updateDB({extraUpdate = {},decrementAttempt = false,markFinished = false,solvedItem = null} = {}) {
  if (tabBlocked || !email) return null;
  const proposedSolved = normalizeSolved(solved);
  if (Number.isInteger(solvedItem) && solvedItem >= 1 && solvedItem <= TOTAL_ITEMS && !proposedSolved.includes(solvedItem)) proposedSolved.push(solvedItem);
  proposedSolved.sort((a,b) => a - b);
  const updateObj = {
    ...(proposedSolved.length > 0 ? {solved_ids:proposedSolved} : {}),
    score:proposedSolved.length,
    ...extraUpdate
  };
  if (markFinished) updateObj.finished = true;
  const payload = {
    email,
    update:updateObj,
    device_info:collectDeviceInfo()
  };
  if (decrementAttempt) payload.decrement_attempt = true;
  const body = await fetchQuizAPI(payload);
  if (!body || tabBlocked) return null;
  if (body.ok !== true || !body.user) throw new Error();
  const u = body.user;
  const savedSolved = normalizeSolved(u.solved_ids);
  if (proposedSolved.some(n => !savedSolved.includes(n))) throw new Error();
  if (solvedItem !== null && !savedSolved.includes(solvedItem)) throw new Error();
  const savedAttempts = u.attempts == null ? attempts : Number(u.attempts);
  if (!Number.isInteger(savedAttempts) || savedAttempts < 0 || savedAttempts > TOTAL_ATTEMPTS) throw new Error();
  if (decrementAttempt && savedAttempts !== Math.max(0,attempts - 1)) throw new Error();
  solved = savedSolved;
  attempts = savedAttempts;
  updateTopBar();
  return body;
}
function showStatus(message,color = "black",duration = 1500) {
  if (tabBlocked || testFinished) return;
  const modal = document.getElementById("statusModal");
  const text = document.getElementById("statusModalText");
  if (!modal || !text) return;
  clearTimeout(statusTimer);
  text.innerText = message;
  text.style.color = color;
  modal.classList.remove("hidden");
  modal.classList.add("show");
  statusTimer = setTimeout(() => {
    modal.classList.remove("show");
    modal.classList.add("hidden");
  },duration);
}
submitBtn?.addEventListener("click",async () => {
  if (!canSubmit()) return;
  const submittedIndex = currentIndex;
  let rawAns;
  if (SPATIAL_ITEMS.includes(submittedIndex)) {
    if (!spatialGrid.some(row => row.some(cell => cell === 1))) {
      showStatus("Please enter an answer.","crimson");
      return;
    }
    rawAns = serializeSpatialAnswer();
  } else {
    rawAns = answerInput.value;
    if (!normalizeClient(rawAns)) return;
  }
  setBusy(true);
  touchStart = null;
  let saving = false;
  try {
    const body = await fetchQuizAPI({
      question:submittedIndex,
      answer:rawAns
    });
    if (!body || tabBlocked) return;
    if (typeof body.correct !== "boolean") throw new Error();
    saving = true;
    const result = body.correct
      ? await updateDB({solvedItem:submittedIndex})
      : await updateDB({decrementAttempt:true});
    if (!result || tabBlocked) return;
    saving = false;
    answerInput.value = "";
    showStatus(body.correct ? "Correct" : "Incorrect",body.correct ? "#2a7a2a" : "crimson",body.correct ? 1000 : 2000);
    if (result.user.finished === true) {
      await delay(1000);
      if (!tabBlocked) await showFinalResults();
      return;
    }
    if (attempts <= 0 || solved.length >= TOTAL_ITEMS) {
      await endGame();
      return;
    }
    if (body.correct) {
      await delay(1000);
      if (tabBlocked || testFinished || reloadRequired) return;
      const next = findNextUnsolved(submittedIndex,true);
      if (next) loadQuestionByIndex(next);
      else await endGame();
    }
  } catch {
    if (tabBlocked) return;
    if (saving) {
      reloadRequired = true;
      alert("Unable to confirm your progress. Please reload the page.");
    } else {
      showStatus("An error occurred. Please try again.","crimson",2000);
    }
  } finally {
    setBusy(false);
    if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput.focus();
  }
});
prevBtn?.addEventListener("click",() => {
  if (!canNavigate()) return;
  const prev = findNextUnsolved(currentIndex,false);
  if (prev) loadQuestionByIndex(prev);
});
nextBtn?.addEventListener("click",() => {
  if (!canNavigate()) return;
  const next = findNextUnsolved(currentIndex,true);
  if (next) loadQuestionByIndex(next);
});
function updateTopBar() {
  scoreEl.innerText = `Score: ${solved.length}`;
  attemptsEl.innerText = `Attempts left: ${attempts}`;
  updateControls();
}
async function endGame() {
  if (testFinished || reloadRequired || tabBlocked) return;
  const wasBusy = busy;
  setBusy(true);
  try {
    const body = await updateDB({markFinished:true});
    if (!body || tabBlocked) return;
    if (body.user.finished !== true) {
      showStatus("Cannot end the test.","crimson",2500);
      return;
    }
    await showFinalResults();
  } catch {
    if (tabBlocked) return;
    reloadRequired = true;
    alert("Unable to confirm test completion. Please reload the page.");
  } finally {
    setBusy(wasBusy);
  }
}
async function showFinalResults() {
  if (testFinished || tabBlocked) return;
  testFinished = true;
  ++imageGeneration;
  touchStart = null;
  updateControls();
  await normPromise;
  if (tabBlocked) return;
  clearTimeout(statusTimer);
  const modal = document.getElementById("statusModal");
  if (modal) {
    modal.classList.remove("show");
    modal.classList.add("hidden");
  }
  let iq = normoCache?.[solved.length] ?? "N/A";
  if (solved.length === TOTAL_ITEMS) iq = `${iq} or higher`;
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${solved.length} / ${TOTAL_ITEMS}</p><p><strong>Estimated IQ (Wechsler Scale):</strong> ${iq}</p><div id="certificateBox" style="margin-top:20px;padding:16px;border:1px solid #ddd;border-radius:10px;background:#f7f9fc;"><p><strong>Certificate</strong></p><p>If you are authenticated, you can generate your score certificate.</p><button id="generateCertBtn" type="button">Generate Certificate</button><p id="certStatus" style="margin-top:12px;font-weight:bold;"></p></div><p>Thank you for your participation in the project.</p><p>M.N.</p>`;
  document.getElementById("generateCertBtn")?.addEventListener("click",generateCertificate);
}
async function generateCertificate() {
  if (tabBlocked) return;
  const btn = document.getElementById("generateCertBtn");
  const status = document.getElementById("certStatus");
  if (!btn || !status || btn.disabled) return;
  if (!email) {
    status.style.color = "crimson";
    status.textContent = "Please log in again.";
    return;
  }
  btn.disabled = true;
  btn.textContent = "Generating...";
  status.style.color = "#333";
  status.textContent = "Generating certificate...";
  try {
    const res = await fetch(CERT_URL,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email})
    });
    const body = await res.json();
    if (tabBlocked) return;
    if (!res.ok || body.error || typeof body.url !== "string" || !body.url) throw new Error();
    const url = new URL(body.url);
    if (url.protocol !== "https:") throw new Error();
    const link = document.createElement("a");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open certificate PDF";
    status.style.color = "#2a7a2a";
    status.textContent = "Certificate generated successfully.";
    status.appendChild(document.createElement("br"));
    status.appendChild(link);
    btn.textContent = "Certificate Generated";
  } catch {
    if (tabBlocked) return;
    status.style.color = "crimson";
    status.textContent = "Could not generate certificate. Please try again.";
    btn.disabled = false;
    btn.textContent = "Generate Certificate";
  }
}
finishBtn?.addEventListener("click",async () => {
  if (!canNavigate() || attempts > 15) return;
  if (!window.confirm("Are you sure you want to finish the test?\nOnce submitted, you will not be able to continue working on it.")) return;
  await endGame();
});
updateControls();
loadUserProgress();
