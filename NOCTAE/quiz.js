const UPDATE_USER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user_noctae";
const GET_ANSWER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_answer_noctae";
const GET_ASSET_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_noctae_asset";
const CERT_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_noctae_cert";
const TOTAL_ITEMS = 48;
const TOTAL_ATTEMPTS = 3;
const FALLBACK_TOTAL_TIME_SECONDS = 4 * 3600;
const SPATIAL_ITEMS = [3,6,9,12,15,18,21,24,27,30,33,36,39,42,45,48];
const TWO_ANSWERS = [7,10,13,23,34,38];
const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const spatialContainer = document.getElementById("spatialContainer");
const spatialCanvas = document.getElementById("spatialCanvas");
const rowsInput = document.getElementById("rowsInput");
const colsInput = document.getElementById("colsInput");
const resetCanvasBtn = document.getElementById("resetCanvasBtn");
const timerEl = document.getElementById("timerEl");
const answerInput1 = document.getElementById("answerInput1");
const answerInput2 = document.getElementById("answerInput2");
const darkModeBtn = document.getElementById("darkModeBtn");
const endTestModal = document.getElementById("endTestModal");
const confirmEndBtn = document.getElementById("confirmEndBtn");
const cancelEndBtn = document.getElementById("cancelEndBtn");
const CELL_SIZE = 40;
let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");
if (!email || !password) window.location.href = "login.html";
let timerInterval = null;
let testStartIso = null;
let remainingSeconds = FALLBACK_TOTAL_TIME_SECONDS;
let darkMode = localStorage.getItem("noctae_dark_mode") === "true";
let currentQuestionObjectUrl = null;
let solved = [];
let attempts = Array(TOTAL_ITEMS).fill(TOTAL_ATTEMPTS);
let currentIndex = 0;
let normoCache = null;
let spatialGrid = [];
let paid = false;
let busy = true;
let progressReady = false;
let imageReady = false;
let imageGeneration = 0;
let imageController = null;
let testFinished = false;
let reloadRequired = false;
let expirationPending = false;
let modalOpen = false;
let modalTimer = null;
let popupShowTimer = null;
let popupHideTimer = null;
let popupCloseTimer = null;
let touchStart = null;
function hasTimeRemaining() {
  if (!testStartIso) return false;
  const start = Date.parse(testStartIso);
  return Number.isFinite(start) && Date.now() < start + FALLBACK_TOTAL_TIME_SECONDS * 1000;
}
function canNavigate() {
  return progressReady && paid && !busy && !testFinished && !reloadRequired && !expirationPending && !modalOpen && hasTimeRemaining();
}
function canSubmit() {
  return canNavigate() && imageReady && currentIndex >= 1 && currentIndex <= TOTAL_ITEMS && !solved.includes(currentIndex) && attempts[currentIndex - 1] > 0;
}
function updateControls() {
  const submitAllowed = canSubmit();
  const navigateAllowed = canNavigate();
  if (submitBtn) submitBtn.disabled = !submitAllowed;
  if (prevBtn) prevBtn.disabled = !navigateAllowed;
  if (nextBtn) nextBtn.disabled = !navigateAllowed;
  if (darkModeBtn) darkModeBtn.disabled = busy || testFinished || reloadRequired || expirationPending || modalOpen;
  if (confirmEndBtn) confirmEndBtn.disabled = !modalOpen || busy || testFinished || reloadRequired || expirationPending || !hasTimeRemaining();
  if (cancelEndBtn) cancelEndBtn.disabled = busy || testFinished || reloadRequired || expirationPending;
  for (const el of [answerInput1,answerInput2,rowsInput,colsInput,resetCanvasBtn]) {
    if (el) el.disabled = !submitAllowed;
  }
}
function setBusy(value) {
  busy = value;
  updateControls();
}
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve,ms));
}
function stopTimer() {
  if (timerInterval !== null) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}
function cancelImageLoad() {
  ++imageGeneration;
  if (imageController) {
    imageController.abort();
    imageController = null;
  }
  imageReady = false;
}
function releaseQuestionImage() {
  cancelImageLoad();
  questionImg?.removeAttribute("src");
  if (currentQuestionObjectUrl) {
    URL.revokeObjectURL(currentQuestionObjectUrl);
    currentQuestionObjectUrl = null;
  }
}
function requireReload() {
  if (reloadRequired || testFinished) return;
  reloadRequired = true;
  stopTimer();
  cancelImageLoad();
  closeEndTestModal();
  updateControls();
  alert("Unable to confirm your progress. Please reload the page.");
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
  const filledColor = darkMode ? "#fff" : "#000";
  const emptyColor = darkMode ? "#000" : "#fff";
  const strokeColor = darkMode ? "#c7d0dd" : "#000";
  ctx.clearRect(0,0,spatialCanvas.width,spatialCanvas.height);
  for (let r = 0; r < spatialGrid.length; r++) {
    for (let c = 0; c < spatialGrid[0].length; c++) {
      ctx.fillStyle = spatialGrid[r][c] ? filledColor : emptyColor;
      ctx.fillRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
      ctx.strokeStyle = strokeColor;
      ctx.strokeRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
    }
  }
}
function updateSpatialGridFromInputs() {
  let rows = Math.round(Number(rowsInput.value));
  let cols = Math.round(Number(colsInput.value));
  if (!Number.isFinite(rows)) rows = 4;
  if (!Number.isFinite(cols)) cols = 4;
  rows = Math.max(3,Math.min(8,rows));
  cols = Math.max(3,Math.min(8,cols));
  rowsInput.value = rows;
  colsInput.value = cols;
  initSpatialGrid(rows,cols);
}
function toggleCellFromEvent(x,y) {
  if (!canSubmit() || !SPATIAL_ITEMS.includes(currentIndex)) return;
  if (!spatialGrid.length || !spatialGrid[0]?.length) return;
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
function serializeSpatialAnswer() {
  if (!spatialGrid.length || !spatialGrid[0]?.length) return "";
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  return `${cols}x${rows}:${spatialGrid.map(row => row.join("")).join("")}`;
}
rowsInput?.addEventListener("change",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
colsInput?.addEventListener("change",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
resetCanvasBtn?.addEventListener("click",() => {
  if (canSubmit()) updateSpatialGridFromInputs();
});
spatialCanvas?.addEventListener("touchstart",e => {
  touchStart = null;
  if (!canSubmit() || e.touches.length !== 1) return;
  const touch = e.touches[0];
  touchStart = {
    x:touch.clientX,
    y:touch.clientY,
    index:currentIndex,
    generation:imageGeneration,
    moved:false
  };
},{passive:true});
spatialCanvas?.addEventListener("touchmove",e => {
  if (!touchStart) return;
  if (e.touches.length !== 1) {
    touchStart.moved = true;
    return;
  }
  const touch = e.touches[0];
  if (Math.hypot(touch.clientX - touchStart.x,touch.clientY - touchStart.y) > 10) {
    touchStart.moved = true;
  }
},{passive:true});
spatialCanvas?.addEventListener("touchend",e => {
  const start = touchStart;
  touchStart = null;
  if (!start || start.moved || !canSubmit()) return;
  if (start.index !== currentIndex || start.generation !== imageGeneration) return;
  const touch = e.changedTouches[0];
  if (!touch || Math.hypot(touch.clientX - start.x,touch.clientY - start.y) > 10) return;
  if (e.cancelable) e.preventDefault();
  toggleCellFromEvent(start.x,start.y);
},{passive:false});
spatialCanvas?.addEventListener("touchcancel",() => {
  touchStart = null;
},{passive:true});
spatialCanvas?.addEventListener("contextmenu",e => {
  e.preventDefault();
  toggleCellFromEvent(e.clientX,e.clientY);
});
function clearStatusPopup() {
  clearTimeout(popupShowTimer);
  clearTimeout(popupHideTimer);
  clearTimeout(popupCloseTimer);
  const modal = document.getElementById("statusModal");
  if (modal) {
    modal.classList.remove("show");
    modal.classList.add("hidden");
  }
}
function showStatusPopup(message,isCorrect) {
  if (testFinished || reloadRequired) return;
  clearStatusPopup();
  const modal = document.getElementById("statusModal");
  const content = document.getElementById("statusContent");
  if (!modal || !content) return;
  content.textContent = message;
  content.style.color = isCorrect ? "green" : "red";
  modal.classList.remove("hidden");
  popupShowTimer = setTimeout(() => {
    modal.classList.add("show");
  },10);
  popupHideTimer = setTimeout(() => {
    modal.classList.remove("show");
    popupCloseTimer = setTimeout(() => {
      modal.classList.add("hidden");
    },200);
  },1000);
}
function formatTime(totalSeconds) {
  const safe = Math.max(0,Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2,"0")}:${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`;
}
function setTimerText(seconds) {
  if (timerEl) timerEl.innerText = `Time left: ${formatTime(seconds)}`;
}
function markTimeExpired() {
  if (testFinished || reloadRequired) return;
  expirationPending = true;
  remainingSeconds = 0;
  setTimerText(0);
  stopTimer();
  cancelImageLoad();
  closeEndTestModal();
  updateControls();
}
function tickTimer() {
  if (testFinished || reloadRequired) {
    stopTimer();
    return;
  }
  const start = Date.parse(testStartIso);
  if (!Number.isFinite(start)) {
    requireReload();
    return;
  }
  remainingSeconds = Math.max(0,Math.min(FALLBACK_TOTAL_TIME_SECONDS,Math.ceil((start + FALLBACK_TOTAL_TIME_SECONDS * 1000 - Date.now()) / 1000)));
  setTimerText(remainingSeconds);
  if (remainingSeconds <= 0) {
    markTimeExpired();
    if (!busy) void endGameBecauseTimeExpired();
  }
}
function startTimerFromStartIso(startIso) {
  const start = Date.parse(startIso);
  if (!Number.isFinite(start)) throw new Error();
  testStartIso = startIso;
  stopTimer();
  tickTimer();
  if (!expirationPending && !testFinished && !reloadRequired) {
    timerInterval = setInterval(tickTimer,1000);
  }
}
async function fetchPrivateAsset(path,signal) {
  const res = await fetch(GET_ASSET_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({email,password,path}),
    signal
  });
  if (!res.ok) throw new Error();
  return res;
}
async function loadQuestionImage(index) {
  cancelImageLoad();
  const generation = imageGeneration;
  const requestedDarkMode = darkMode;
  const controller = new AbortController();
  imageController = controller;
  questionImg.style.visibility = "hidden";
  updateControls();
  const padded = String(index).padStart(4,"0");
  const filename = `${requestedDarkMode ? "Dark" : "Light"}_page-${padded}.jpg`;
  let objectUrl = null;
  const isCurrent = () => generation === imageGeneration && index === currentIndex && requestedDarkMode === darkMode && !testFinished && !reloadRequired && !expirationPending;
  try {
    const res = await fetchPrivateAsset(filename,controller.signal);
    const blob = await res.blob();
    if (!isCurrent()) return;
    objectUrl = URL.createObjectURL(blob);
    const preview = new Image();
    preview.src = objectUrl;
    await preview.decode();
    if (!isCurrent()) return;
    const oldUrl = currentQuestionObjectUrl;
    currentQuestionObjectUrl = objectUrl;
    objectUrl = null;
    questionImg.src = currentQuestionObjectUrl;
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    await questionImg.decode();
    if (!isCurrent()) return;
    questionImg.style.visibility = "";
    imageReady = true;
    updateControls();
    if (canSubmit() && !SPATIAL_ITEMS.includes(index)) answerInput1.focus();
  } catch {
    if (!isCurrent() || controller.signal.aborted) return;
    imageReady = false;
    updateControls();
    showStatusPopup("Unable to load the question. Please navigate again.",false);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (imageController === controller) imageController = null;
  }
}
async function loadNorm() {
  try {
    const r = await fetchPrivateAsset("norm.json");
    normoCache = await r.json();
  } catch {}
}
function applyDarkMode() {
  document.body.classList.toggle("dark-mode",darkMode);
  if (darkModeBtn) darkModeBtn.textContent = darkMode ? "Light Mode" : "Dark Mode";
  localStorage.setItem("noctae_dark_mode",String(darkMode));
  drawSpatialGrid();
}
darkModeBtn?.addEventListener("click",() => {
  if (busy || testFinished || reloadRequired || expirationPending || modalOpen) return;
  darkMode = !darkMode;
  applyDarkMode();
  touchStart = null;
  if (currentIndex > 0) void loadQuestionImage(currentIndex);
});
function openEndTestModal() {
  if (!canNavigate() || !endTestModal) return;
  clearTimeout(modalTimer);
  modalOpen = true;
  endTestModal.classList.remove("hidden");
  updateControls();
  modalTimer = setTimeout(() => {
    if (modalOpen) endTestModal.classList.add("show");
  },10);
}
function closeEndTestModal() {
  clearTimeout(modalTimer);
  modalOpen = false;
  if (endTestModal) {
    endTestModal.classList.remove("show");
    modalTimer = setTimeout(() => {
      if (!modalOpen) endTestModal.classList.add("hidden");
    },200);
  }
  updateControls();
}
confirmEndBtn?.addEventListener("click",async () => {
  if (!modalOpen || busy || testFinished || reloadRequired || expirationPending || !hasTimeRemaining()) return;
  setBusy(true);
  closeEndTestModal();
  try {
    await endGame();
  } finally {
    await releaseBusy();
  }
});
cancelEndBtn?.addEventListener("click",() => {
  if (!busy) closeEndTestModal();
});
endTestModal?.addEventListener("click",e => {
  if (busy) return;
  const box = endTestModal.querySelector(".modal-box");
  if (box && !box.contains(e.target)) closeEndTestModal();
});
function normalizeClient(s) {
  return String(s ?? "").replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
}
function clearInputs() {
  if (answerInput1) answerInput1.value = "";
  if (answerInput2) answerInput2.value = "";
}
function normalizeSolved(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL_ITEMS))].sort((a,b) => a - b);
}
function findNextUnsolved(start,forward = true) {
  let i = start;
  for (let step = 0; step < TOTAL_ITEMS; step++) {
    i = forward ? (i % TOTAL_ITEMS) + 1 : (i - 2 + TOTAL_ITEMS) % TOTAL_ITEMS + 1;
    if (!solved.includes(i) && attempts[i - 1] > 0) return i;
  }
  return null;
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < 1 || index > TOTAL_ITEMS || testFinished || reloadRequired || expirationPending) return;
  clearInputs();
  clearStatusPopup();
  touchStart = null;
  currentIndex = index;
  imageReady = false;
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
  updateTopBar();
  void loadQuestionImage(index);
}
async function navigate(forward) {
  if (!canNavigate()) return;
  const next = findNextUnsolved(currentIndex,forward);
  if (next === null) {
    await endGame();
  } else {
    loadQuestionByIndex(next);
  }
}
if (prevBtn) prevBtn.onclick = () => navigate(false);
if (nextBtn) nextBtn.onclick = () => navigate(true);
function isTimeExpiredResponse(payload) {
  return payload?.expired === true || payload?.error === "Time expired";
}
async function requestUser(extra = {}) {
  if (!email || !password || reloadRequired) throw new Error();
  const res = await fetch(UPDATE_USER_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      email:String(email).trim(),
      password,
      ...extra
    })
  });
  const payload = await res.json();
  
  if (isTimeExpiredResponse(payload)) {
    markTimeExpired();
    if (payload.user?.finished === true) return payload;
    const error = new Error();
    error.expired = true;
    throw error;
  }
  if (!res.ok || payload?.error || payload?.ok !== true || !payload?.user) {
    const error = new Error();
    error.paymentRequired = payload?.paid === false;
    throw error;
  }
  return payload;
}
function syncUserFromResponse(payload) {
  const user = payload?.user;
  if (!user || typeof user.paid !== "boolean") throw new Error();
  if (user.solved_ids != null && !Array.isArray(user.solved_ids)) throw new Error();
  const nextSolved = normalizeSolved(user.solved_ids);
  let nextAttempts = [...attempts];
  if (Array.isArray(user.attempts) && user.attempts.length === TOTAL_ITEMS) {
    nextAttempts = user.attempts.map((n,i) => {
      if (n == null || !Number.isFinite(Number(n))) return attempts[i];
      return Math.max(0,Math.min(TOTAL_ATTEMPTS,Math.trunc(Number(n))));
    });
  } else if (user.attempts != null) {
    throw new Error();
  }
  if (progressReady && solved.some(id => !nextSolved.includes(id))) throw new Error();
  if (progressReady && nextAttempts.some((n,i) => n > attempts[i])) throw new Error();
  solved = nextSolved;
  attempts = nextAttempts;
  paid = user.paid === true;
  if (user.start) testStartIso = user.start;
  updateTopBar();
}
async function updateDB({
  extraUpdate = {},
  decrementAttempt = false,
  questionIndex = null,
  markSolvedQuestion = null
} = {}) {
  const extra = {update:{...extraUpdate}};
  let previousAttempts = null;
  if (decrementAttempt) {
    if (!Number.isInteger(questionIndex) || questionIndex < 1 || questionIndex > TOTAL_ITEMS) throw new Error();
    previousAttempts = attempts[questionIndex - 1];
    extra.decrement_attempt = true;
    extra.question_index = questionIndex - 1;
  }
  if (markSolvedQuestion !== null) {
    if (!Number.isInteger(markSolvedQuestion) || markSolvedQuestion < 1 || markSolvedQuestion > TOTAL_ITEMS) throw new Error();
    extra.mark_solved_question = markSolvedQuestion;
  }
  const payload = await requestUser(extra);
  syncUserFromResponse(payload);
  if (payload.user.finished === true) return payload;
  if (markSolvedQuestion !== null && !solved.includes(markSolvedQuestion)) throw new Error();
  if (decrementAttempt && attempts[questionIndex - 1] !== Math.max(0,previousAttempts - 1)) throw new Error();
  if (extraUpdate.finished === true) throw new Error();
  return payload;
}

async function releaseBusy() {
  setBusy(false);
  if (testFinished || reloadRequired) return;
  if (expirationPending || (progressReady && testStartIso && !hasTimeRemaining())) {
    markTimeExpired();
    await endGameBecauseTimeExpired();
    return;
  }
  if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput1.focus();
}
async function loadUserProgress() {
  if (!email || !password || testFinished || reloadRequired) return;
  setBusy(true);
  try {
    const payload = await requestUser();
    syncUserFromResponse(payload);
    progressReady = true;
    const user = payload.user;
    if (user.finished === true) {
      await showFinalResults();
      return;
    }
    if (!paid || !user.start || !Number.isFinite(Date.parse(user.start))) {
      reloadRequired = true;
      location.replace("login.html");
      return;
    }
    startTimerFromStartIso(user.start);
    if (expirationPending) return;
    const firstAvailable = findNextUnsolved(0,true);
    if (firstAvailable === null) {
      await endGame();
    } else {
      loadQuestionByIndex(firstAvailable);
    }
  } catch {
    requireReload();
  } finally {
    await releaseBusy();
  }
}
async function refreshProgressAfterRejection() {
  const payload = await requestUser();
  syncUserFromResponse(payload);
  if (payload.user.finished === true) {
    await showFinalResults();
    return;
  }
  if (expirationPending || !hasTimeRemaining()) {
    markTimeExpired();
    return;
  }
  if (solved.includes(currentIndex) || attempts[currentIndex - 1] <= 0) {
    const next = findNextUnsolved(currentIndex,true);
    if (next === null) {
      await endGame();
    } else {
      loadQuestionByIndex(next);
    }
  }
}
if (submitBtn) {
  submitBtn.onclick = async () => {
    if (!canSubmit()) {
      if (progressReady && testStartIso && !hasTimeRemaining() && !testFinished && !reloadRequired) {
        markTimeExpired();
        if (!busy) await endGameBecauseTimeExpired();
      }
      return;
    }
    const submittedIndex = currentIndex;
    let rawAns;
    if (SPATIAL_ITEMS.includes(submittedIndex)) {
      if (!spatialGrid.some(row => row.some(cell => cell === 1))) {
        showStatusPopup("Please enter an answer.",false);
        return;
      }
      rawAns = serializeSpatialAnswer();
    } else {
      const input1 = answerInput1.value.trim();
      if (!normalizeClient(input1)) return;
      if (TWO_ANSWERS.includes(submittedIndex)) {
        const input2 = answerInput2.value.trim();
        if (!normalizeClient(input2)) return;
        rawAns = [input1,input2].map(normalizeClient).sort().join(",");
      } else {
        rawAns = input1;
      }
    }
    setBusy(true);
    touchStart = null;
    clearStatusPopup();
    try {
      const res = await fetch(GET_ANSWER_URL,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          email,
          password,
          question:submittedIndex,
          answer:rawAns
        })
      });
      const payload = await res.json();
      if (isTimeExpiredResponse(payload)) {
        markTimeExpired();
        return;
      }
      if (!res.ok || payload?.error) {
        if (payload?.error === "Question already solved" || payload?.error === "No attempts left" || payload?.error === "Test already finished") {
          await refreshProgressAfterRejection();
          return;
        }
        if (payload?.paid === false) {
          paid = false;
          alert("Payment is required to submit answers.");
          return;
        }
        throw new Error();
      }
      if (typeof payload.correct !== "boolean") throw new Error();
      const result = payload.correct
        ? await updateDB({markSolvedQuestion:submittedIndex})
        : await updateDB({decrementAttempt:true,questionIndex:submittedIndex});
      if (result.user.finished === true) {
        await showFinalResults();
        return;
      }
      if (expirationPending || !hasTimeRemaining()) {
        markTimeExpired();
        return;
      }
      clearInputs();
      showStatusPopup(payload.correct ? "Correct!" : "Incorrect!",payload.correct);
      await delay(1200);
      if (testFinished || reloadRequired || expirationPending) return;
      if (!hasTimeRemaining()) {
        markTimeExpired();
        return;
      }
      if (payload.correct || attempts[submittedIndex - 1] <= 0) {
        const next = findNextUnsolved(submittedIndex,true);
        if (next === null) {
          await endGame();
        } else {
          loadQuestionByIndex(next);
        }
      }
    } catch (error) {
      if (error.expired) {
        markTimeExpired();
      } else {
        requireReload();
      }
    } finally {
      await releaseBusy();
    }
  };
}
function updateTopBar() {
  if (scoreEl) scoreEl.innerText = `Score: ${solved.length}`;
  if (attemptsEl) {
    attemptsEl.innerText = currentIndex > 0
      ? `Attempts left: ${attempts[currentIndex - 1] ?? 0}`
      : "Attempts left: -";
  }
  updateControls();
}
async function endGameBecauseTimeExpired() {
  if (busy || testFinished || reloadRequired) return;
  markTimeExpired();
  setBusy(true);
  try {
    for (let retry = 0; retry < 10; retry++) {
      const res = await fetch(UPDATE_USER_URL,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email,password})
      });
      const payload = await res.json();
      if (payload?.user?.finished === true) {
        syncUserFromResponse(payload);
        await showFinalResults();
        return;
      }
      if (!res.ok && !isTimeExpiredResponse(payload)) {
        throw new Error();
      }
      await delay(1000);
    }
    requireReload();
  } catch {
    requireReload();
  } finally {
    setBusy(false);
  }
}
async function endGame() {
  if (testFinished || reloadRequired || !paid) return;
  const previousBusy = busy;
  setBusy(true);
  closeEndTestModal();
  try {
    const result = await updateDB({extraUpdate:{finished:true}});
    if (result.user.finished !== true) throw new Error();
    await showFinalResults();
  } catch {
    requireReload();
  } finally {
    setBusy(previousBusy);
  }
}
async function showFinalResults() {
  if (testFinished || reloadRequired) return;
  testFinished = true;
  stopTimer();
  releaseQuestionImage();
  clearStatusPopup();
  closeEndTestModal();
  updateControls();
  const toggleVideoLink = document.getElementById("toggleVideoLink");
  toggleVideoLink?.parentElement?.remove();
  await normPromise;
  const rawScore = solved.length;
  let iq = normoCache?.[rawScore] ?? "N/A";
  if (iq !== "N/A") {
    if (rawScore === 0) {
      iq = `${iq} or lower`;
    } else if (rawScore === TOTAL_ITEMS) {
      iq = `${iq} or higher`;
    }
  }
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${rawScore} / ${TOTAL_ITEMS}</p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id="finalIQ"></span></p><form id="certForm" style="margin-top:20px;"><button type="submit" class="button">Show Certificate</button></form><div id="result" style="margin-top:20px;"></div>`;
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
    const url = new URL(body.url);
    if (url.protocol !== "https:") throw new Error();
    const frame = document.createElement("iframe");
    frame.src = url.href;
    frame.style.cssText = "width:100%;height:600px;border:1px solid #ccc;margin-top:10px;";
    frame.allowFullscreen = true;
    container.replaceChildren(frame);
  } catch {
    container.innerHTML = `<p style="color:red;">An error occurred. Please try again later.</p>`;
  } finally {
    button.disabled = false;
  }
}
applyDarkMode();
updateControls();
const normPromise = email && password ? loadNorm() : Promise.resolve();
if (email && password) void loadUserProgress();
