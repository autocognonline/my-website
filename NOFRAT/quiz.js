const UPDATE_USER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user2";
const GET_ANSWER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_answer2";
const GET_QUIZ_IMAGE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_quiz_image";
const CERT_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_certificate2";
const TOTAL_ITEMS = 55;
const TOTAL_ATTEMPTS = 35;
const SPATIAL_ITEMS = [1,3,8,13,16,20,23,25,27,30,33,37,42,43,47,51,52];
const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const statusEl = document.getElementById("status");
const answerInput = document.getElementById("answerInput");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const darkModeBtn = document.getElementById("darkModeBtn");
const finishBtn = document.getElementById("finishBtn");
const spatialContainer = document.getElementById("spatialContainer");
const spatialCanvas = document.getElementById("spatialCanvas");
const rowsInput = document.getElementById("rowsInput");
const colsInput = document.getElementById("colsInput");
const resetCanvasBtn = document.getElementById("resetCanvasBtn");
const CELL_SIZE = 40;
let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");
if (!email || !password) window.location.href = "login.html";
let spatialGrid = [];
let solved = [];
let attempts = TOTAL_ATTEMPTS;
let currentIndex = 0;
let normoCache = null;
let paid = false;
let busy = true;
let progressReady = false;
let imageReady = false;
let imageGeneration = 0;
let testFinished = false;
let reloadRequired = false;
let tabBlocked = false;
let statusTimer = null;
const savedTheme = localStorage.getItem("darkMode");
if (savedTheme === "enabled") {
  document.body.classList.add("dark-mode");
  if (darkModeBtn) darkModeBtn.textContent = "Light Mode";
} else if (darkModeBtn) {
  darkModeBtn.textContent = "Dark Mode";
}
function canNavigate() {
  return progressReady && !busy && !testFinished && !reloadRequired && !tabBlocked;
}
function canSubmit() {
  return canNavigate() && paid && imageReady && attempts > 0 && currentIndex >= 1 && currentIndex <= TOTAL_ITEMS && !solved.includes(currentIndex);
}
function updateControls() {
  const submitAllowed = canSubmit();
  const finishAllowed = canNavigate() && paid;
  if (submitBtn) {
    submitBtn.disabled = !submitAllowed;
    submitBtn.style.opacity = submitAllowed ? "" : "0.5";
    submitBtn.style.cursor = submitAllowed ? "" : "not-allowed";
  }
  if (finishBtn) {
    finishBtn.disabled = !finishAllowed;
    finishBtn.style.opacity = finishAllowed ? "" : "0.5";
    finishBtn.style.cursor = finishAllowed ? "" : "not-allowed";
  }
  if (prevBtn) prevBtn.disabled = !canNavigate();
  if (nextBtn) nextBtn.disabled = !canNavigate();
  for (const el of [answerInput,rowsInput,colsInput,resetCanvasBtn]) {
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
function clearStatus() {
  clearTimeout(statusTimer);
  if (statusEl) statusEl.innerText = "";
}
function showStatus(message,color = "",duration = 0) {
  clearTimeout(statusTimer);
  if (!statusEl || testFinished || tabBlocked) return;
  statusEl.style.color = color;
  statusEl.innerText = message;
  if (duration > 0) {
    statusTimer = setTimeout(() => {
      statusEl.innerText = "";
    },duration);
  }
}
function requireReload() {
  if (reloadRequired || tabBlocked) return;
  reloadRequired = true;
  ++imageGeneration;
  updateControls();
  showStatus("Unable to confirm your progress. Please reload the page.","crimson");
  alert("Unable to confirm your progress. Please reload the page.");
}
function blockUI() {
  if (tabBlocked) return;
  tabBlocked = true;
  ++imageGeneration;
  clearTimeout(statusTimer);
  updateControls();
  document.body.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;background:#000;color:#fff;font-size:22px;padding:30px;">The test is already open in another tab.<br><br>Please close the other tab and refresh this one.</div>`;
}
const APP_CHANNEL = "NOFRAT_channel";
const TAB_ID = Math.random().toString(36).slice(2);
let channel = null;
if (typeof BroadcastChannel !== "undefined") {
  channel = new BroadcastChannel(APP_CHANNEL);
  channel.onmessage = msg => {
    if (msg.data?.type === "HELLO" && msg.data.id !== TAB_ID) {
      blockUI();
    }
  };
  channel.postMessage({type:"HELLO",id:TAB_ID});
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
  if (!Number.isFinite(rows)) rows = 1;
  if (!Number.isFinite(cols)) cols = 1;
  rows = Math.min(6,Math.max(1,Math.trunc(rows)));
  cols = Math.min(12,Math.max(1,Math.trunc(cols)));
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
spatialCanvas.addEventListener("contextmenu",e => {
  e.preventDefault();
  if (!canSubmit() || !SPATIAL_ITEMS.includes(currentIndex)) return;
  if (!spatialGrid.length || !spatialGrid[0]?.length) return;
  const rect = spatialCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  const c = Math.floor((e.clientX - rect.left) / (rect.width / cols));
  const r = Math.floor((e.clientY - rect.top) / (rect.height / rows));
  if (r >= 0 && r < rows && c >= 0 && c < cols) {
    spatialGrid[r][c] ^= 1;
    drawSpatialGrid();
  }
});
function serializeSpatialAnswer() {
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  return `${cols}x${rows}:${spatialGrid.map(row => row.join("")).join("")}`;
}
async function loadNormo() {
  try {
    const r = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/questions2/normfr.json");
    if (r.ok) normoCache = await r.json();
  } catch {}
}
const normPromise = loadNormo();
function normalizeClient(s) {
  return String(s ?? "").replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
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
async function requestUser(extra = {}) {
  if (!email || !password || tabBlocked || reloadRequired) throw new Error();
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
  if (tabBlocked) return null;
  if (payload?.need_password === true) {
    reloadRequired = true;
    sessionStorage.removeItem("password");
    updateControls();
    window.location.href = "login.html";
    return null;
  }
  if (!res.ok || payload?.error || payload?.ok !== true || !payload?.user) throw new Error();
  return payload;
}
function syncUserFromResponse(payload) {
  const user = payload?.user;
  if (!user || typeof user.paid !== "boolean") throw new Error();
  if (user.solved_ids != null && !Array.isArray(user.solved_ids)) throw new Error();
  const nextSolved = normalizeSolved(user.solved_ids);
  const nextAttempts = user.attempts == null ? attempts : Number(user.attempts);
  if (!Number.isInteger(nextAttempts) || nextAttempts < 0 || nextAttempts > TOTAL_ATTEMPTS) throw new Error();
  if (progressReady && solved.some(id => !nextSolved.includes(id))) throw new Error();
  if (progressReady && nextAttempts > attempts) throw new Error();
  solved = nextSolved;
  attempts = nextAttempts;
  paid = user.paid === true;
  updateTopBar();
}
async function loadUserProgress() {
  if (!email || !password || tabBlocked) return;
  setBusy(true);
  try {
    const payload = await requestUser();
    if (!payload || tabBlocked) return;
    syncUserFromResponse(payload);
    progressReady = true;
    updateControls();
    if (payload.user.finished === true) {
      await showFinalResults();
      return;
    }
    if (solved.length >= TOTAL_ITEMS || attempts <= 0) {
      if (paid) {
        await endGame();
      } else {
        showStatus("The test is unavailable.","crimson");
      }
      return;
    }
    const first = findNextUnsolved(0,true);
    if (first !== null) loadQuestionByIndex(first);
  } catch {
    if (tabBlocked) return;
    progressReady = false;
    showStatus("Unable to load your progress. Please reload the page.","crimson");
  } finally {
    setBusy(false);
    if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput.focus();
  }
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < 1 || index > TOTAL_ITEMS || testFinished || reloadRequired || tabBlocked) return;
  clearStatus();
  answerInput.value = "";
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
  const storedEmail = encodeURIComponent(email || "");
  const storedPassword = encodeURIComponent(password || "");
  questionImg.src = `${GET_QUIZ_IMAGE_URL}?bucket=questions2_items&index=${index}&email=${storedEmail}&password=${storedPassword}`;
  questionImg.decode().then(() => {
    if (generation !== imageGeneration || testFinished || reloadRequired || tabBlocked) return;
    imageReady = true;
    questionImg.style.visibility = "";
    updateControls();
    if (canSubmit() && !SPATIAL_ITEMS.includes(index)) answerInput.focus();
  }).catch(() => {
    if (generation !== imageGeneration || testFinished || reloadRequired || tabBlocked) return;
    imageReady = false;
    updateControls();
    showStatus("Unable to load the question. Please navigate again.","crimson");
  });
  updateTopBar();
  if (!paid) showStatus("Payment is required to submit answers and finish the test.","#777");
}
async function navigate(forward) {
  if (!canNavigate()) return;
  const next = findNextUnsolved(currentIndex,forward);
  if (next === null) {
    if (paid) await endGame();
    return;
  }
  loadQuestionByIndex(next);
}
if (prevBtn) prevBtn.onclick = () => navigate(false);
if (nextBtn) nextBtn.onclick = () => navigate(true);
async function updateDB({extraUpdate = {},decrementAttempt = false,solvedItem = null} = {}) {
  if (tabBlocked || reloadRequired) return null;
  const proposedSolved = [...solved];
  if (Number.isInteger(solvedItem) && solvedItem >= 1 && solvedItem <= TOTAL_ITEMS && !proposedSolved.includes(solvedItem)) {
    proposedSolved.push(solvedItem);
  }
  proposedSolved.sort((a,b) => a - b);
  const previousAttempts = attempts;
  await normPromise;
  if (tabBlocked || reloadRequired) return null;
  const updateObj = {
    ...(proposedSolved.length > 0 ? {solved_ids:proposedSolved} : {}),
    score:proposedSolved.length,
    ...extraUpdate
  };
  if (proposedSolved.length === 0) {
    updateObj.iq = null;
  } else {
    const value = normoCache?.[proposedSolved.length];
    if (value != null && Number.isFinite(Number(value))) {
      updateObj.iq = Number(value);
    }
  }
  const extra = {update:updateObj};
  if (decrementAttempt) extra.decrement_attempt = true;
  const payload = await requestUser(extra);
  if (!payload || tabBlocked) return null;
  const user = payload.user;
  const savedSolved = normalizeSolved(user.solved_ids);
  if (proposedSolved.some(id => !savedSolved.includes(id))) throw new Error();
  if (solvedItem !== null && !savedSolved.includes(solvedItem)) throw new Error();
  if (decrementAttempt) {
    if (user.attempts == null || Number(user.attempts) !== Math.max(0,previousAttempts - 1)) throw new Error();
  }
  if (extraUpdate.finished === true && user.finished !== true) throw new Error();
  syncUserFromResponse(payload);
  return payload;
}
if (submitBtn) {
  submitBtn.onclick = async () => {
    if (!canSubmit()) return;
    const submittedIndex = currentIndex;
    let rawAns;
    if (SPATIAL_ITEMS.includes(submittedIndex)) {
      if (!spatialGrid.some(row => row.some(cell => cell === 1))) {
        showStatus("Please enter an answer.","crimson",2000);
        return;
      }
      rawAns = serializeSpatialAnswer();
    } else {
      rawAns = answerInput.value;
      if (!normalizeClient(rawAns)) return;
    }
    setBusy(true);
    clearStatus();
    let saving = false;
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
      if (tabBlocked || reloadRequired) return;
      if (!res.ok || payload?.error || typeof payload?.correct !== "boolean") throw new Error();
      saving = true;
      if (payload.correct) {
        const result = await updateDB({solvedItem:submittedIndex});
        if (!result || tabBlocked) return;
        saving = false;
        answerInput.value = "";
        showStatus("Correct","#2a7a2a");
        await delay(1000);
        if (tabBlocked || reloadRequired || testFinished) return;
        if (result.user.finished === true) {
          await showFinalResults();
          return;
        }
        if (solved.length >= TOTAL_ITEMS || attempts <= 0) {
          await endGame();
          return;
        }
        const next = findNextUnsolved(submittedIndex,true);
        if (next === null) {
          await endGame();
        } else {
          loadQuestionByIndex(next);
        }
        return;
      }
      const result = await updateDB({decrementAttempt:true});
      if (!result || tabBlocked) return;
      saving = false;
      answerInput.value = "";
      showStatus("Incorrect","crimson",2000);
      if (result.user.finished === true) {
        await delay(1000);
        if (!tabBlocked) await showFinalResults();
        return;
      }
      if (attempts <= 0) {
        await delay(1000);
        if (!tabBlocked) await endGame();
      }
    } catch {
      if (tabBlocked) return;
      if (saving) {
        requireReload();
      } else {
        showStatus("Unable to check your answer. Please try again.","crimson",3000);
      }
    } finally {
      setBusy(false);
      if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput.focus();
    }
  };
}
function updateTopBar() {
  if (scoreEl) scoreEl.innerText = `Score: ${solved.length}`;
  if (attemptsEl) attemptsEl.innerText = `Attempts left: ${attempts}`;
  updateControls();
}
async function showFinalResults() {
  if (testFinished || reloadRequired || tabBlocked) return;
  testFinished = true;
  ++imageGeneration;
  clearStatus();
  updateControls();
  await normPromise;
  if (tabBlocked) return;
  const toggleVideoLink = document.getElementById("toggleVideoLink");
  toggleVideoLink?.parentElement?.remove();
  const iq = normoCache?.[solved.length] ?? "N/A";
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${solved.length} / ${TOTAL_ITEMS}</p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id="finalIQ"></span></p><form id="certForm" style="margin-top:20px;"><button type="submit" class="button">Show Certificate</button></form><div id="result" style="margin-top:20px;"></div>`;
  document.getElementById("finalIQ").textContent = String(iq);
  document.getElementById("certForm").addEventListener("submit",generateCertificate);
}
async function generateCertificate(e) {
  e.preventDefault();
  if (tabBlocked) return;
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
    if (tabBlocked) return;
    if (!res.ok) {
      container.innerHTML = `<p style="color:red;">Certificate not available.</p>`;
      return;
    }
    const body = await res.json();
    if (tabBlocked) return;
    if (body.error || typeof body.url !== "string" || !body.url) throw new Error();
    const url = new URL(body.url);
    if (url.protocol !== "https:") throw new Error();
    const frame = document.createElement("iframe");
    frame.src = url.href;
    frame.style.cssText = "width:100%;height:600px;border:1px solid #ccc;margin-top:10px;";
    frame.allowFullscreen = true;
    container.replaceChildren(frame);
  } catch {
    if (!tabBlocked) container.innerHTML = `<p style="color:red;">An error occurred. Please try again later.</p>`;
  } finally {
    button.disabled = false;
  }
}
async function endGame() {
  if (!paid || testFinished || reloadRequired || tabBlocked) return;
  const previousBusy = busy;
  setBusy(true);
  try {
    const result = await updateDB({
      extraUpdate:{finished:true}
    });
    if (!result || tabBlocked) return;
    await showFinalResults();
  } catch {
    if (!tabBlocked) requireReload();
  } finally {
    setBusy(previousBusy);
  }
}
darkModeBtn?.addEventListener("click",() => {
  if (tabBlocked) return;
  document.body.classList.toggle("dark-mode");
  const isDark = document.body.classList.contains("dark-mode");
  localStorage.setItem("darkMode",isDark ? "enabled" : "disabled");
  darkModeBtn.textContent = isDark ? "Light Mode" : "Dark Mode";
});
finishBtn?.addEventListener("click",async () => {
  if (!canNavigate() || !paid) return;
  const ok = window.confirm("Are you sure you want to finish the test?\nOnce submitted, you will not be able to continue working on it.");
  if (!ok) return;
  await endGame();
});
updateControls();
loadUserProgress();
