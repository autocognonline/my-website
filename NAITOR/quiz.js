const UPDATE_USER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user_naitor";
const GET_ANSWER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_answer_naitor";
const GET_QUIZ_IMAGE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_quiz_image";
const TOTAL_ITEMS = 80;
const TOTAL_ATTEMPTS = 4;
const SPATIAL_ITEMS = [2,7,13,21,27,34,38,43,48,53,57,61,65,71,79];
const TWO_ANSWERS = [3,12,20,28,42,50,56,59,72];
const THREE_ANSWERS = [8,47];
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
const paymentNotice = document.getElementById("paymentNotice");
const answerInput1 = document.getElementById("answerInput1");
const answerInput2 = document.getElementById("answerInput2");
const answerInput3 = document.getElementById("answerInput3");
const CELL_SIZE = 40;
let spatialGrid = [];
let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");
if (!email || !password) window.location.href = "login.html";
let solved = [];
let attempts = Array(TOTAL_ITEMS).fill(TOTAL_ATTEMPTS);
let currentIndex = 0;
let normoCache = null;
let paid = false;
let busy = false;
let progressReady = false;
let imageReady = false;
let imageGeneration = 0;
let testFinished = false;
let reloadRequired = false;
function canSubmit() {
  return paid && progressReady && imageReady && !busy && !testFinished && !reloadRequired && currentIndex >= 1 && currentIndex <= TOTAL_ITEMS && !solved.includes(currentIndex) && (attempts[currentIndex - 1] ?? 0) > 0;
}
function canNavigate() {
  return progressReady && !busy && !testFinished && !reloadRequired;
}
function updatePaidState() {
  const enabled = paid && progressReady && imageReady && !busy && !testFinished && !reloadRequired;
  [answerInput1,answerInput2,answerInput3,rowsInput,colsInput,resetCanvasBtn].forEach(el => {
    if (el) el.disabled = !enabled;
  });
  if (submitBtn) submitBtn.disabled = !canSubmit();
  if (finishBtn) finishBtn.disabled = !paid || !canNavigate();
  if (prevBtn) prevBtn.disabled = !canNavigate();
  if (nextBtn) nextBtn.disabled = !canNavigate();
  if (paymentNotice) paymentNotice.classList.toggle("hidden", paid);
}
function setBusy(value) {
  busy = value;
  updatePaidState();
}
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function initSpatialGrid(rows, cols) {
  spatialGrid = Array.from({length:rows}, () => Array(cols).fill(0));
  spatialCanvas.width = cols * CELL_SIZE;
  spatialCanvas.height = rows * CELL_SIZE;
  drawSpatialGrid();
}
function drawSpatialGrid() {
  const ctx = spatialCanvas.getContext("2d");
  ctx.clearRect(0,0,spatialCanvas.width,spatialCanvas.height);
  for (let r = 0; r < spatialGrid.length; r++) {
    for (let c = 0; c < spatialGrid[r].length; c++) {
      ctx.fillStyle = spatialGrid[r][c] ? "#000" : "#fff";
      ctx.fillRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
      ctx.strokeRect(c * CELL_SIZE,r * CELL_SIZE,CELL_SIZE,CELL_SIZE);
    }
  }
}
function updateSpatialGridFromInputs() {
  const clamp = value => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(6,Math.max(1,Math.trunc(n))) : 1;
  };
  const rows = clamp(rowsInput.value);
  const cols = clamp(colsInput.value);
  rowsInput.value = rows;
  colsInput.value = cols;
  initSpatialGrid(rows,cols);
}
rowsInput.addEventListener("change",updateSpatialGridFromInputs);
colsInput.addEventListener("change",updateSpatialGridFromInputs);
resetCanvasBtn.addEventListener("click",updateSpatialGridFromInputs);
function toggleCellFromEvent(x,y) {
  if (!canSubmit() || !spatialGrid.length || !spatialGrid[0]?.length) return;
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
spatialCanvas.addEventListener("touchstart",e => {
  e.preventDefault();
  const touch = e.touches[0];
  if (touch) toggleCellFromEvent(touch.clientX,touch.clientY);
});
spatialCanvas.addEventListener("contextmenu",e => {
  e.preventDefault();
  toggleCellFromEvent(e.clientX,e.clientY);
});
function serializeSpatialAnswer() {
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;
  return `${cols}x${rows}:${spatialGrid.map(row => row.join("")).join("")}`;
}
let popupTimer = null;
let popupHideTimer = null;
let popupShowTimer = null;
function showStatusPopup(message,isCorrect) {
  const modal = document.getElementById("statusModal");
  const content = document.getElementById("statusContent");
  if (!modal || !content) return;
  clearTimeout(popupTimer);
  clearTimeout(popupHideTimer);
  clearTimeout(popupShowTimer);
  content.textContent = message;
  content.style.color = isCorrect ? "green" : "red";
  modal.classList.remove("hidden");
  popupShowTimer = setTimeout(() => modal.classList.add("show"),10);
  popupTimer = setTimeout(() => {
    modal.classList.remove("show");
    popupHideTimer = setTimeout(() => modal.classList.add("hidden"),200);
  },1000);
}
async function loadNorm() {
  try {
    const r = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/naitor_questions/norm.json");
    if (r.ok) normoCache = await r.json();
  } catch {}
}
const normPromise = loadNorm();
function normalizeClient(s) {
  if (s === undefined || s === null) return "";
  return String(s).replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
}
function findNextUnsolved(start,forward = true) {
  let i = start;
  for (let step = 0; step < TOTAL_ITEMS; step++) {
    i = forward ? (i % TOTAL_ITEMS) + 1 : (i - 2 + TOTAL_ITEMS) % TOTAL_ITEMS + 1;
    if (!solved.includes(i) && (attempts[i - 1] ?? 0) > 0) return i;
  }
  return null;
}
function normalizeSolved(values) {
  return [...new Set(values.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL_ITEMS))];
}
function normalizeAttempts(values,fallback) {
  if (!Array.isArray(values) || values.length !== TOTAL_ITEMS) return [...fallback];
  return values.map((n,i) => n != null && Number.isFinite(Number(n)) ? Math.min(TOTAL_ATTEMPTS,Math.max(0,Math.trunc(Number(n)))) : fallback[i]);
}
async function loadUserProgress() {
  try {
    const res = await fetch(UPDATE_USER_URL,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email,password})
    });
    if (!res.ok) throw new Error();
    const payload = await res.json();
    if (payload?.error) throw new Error();
    const user = payload.user ?? payload;
    if (!user || typeof user.paid !== "boolean") throw new Error();
    paid = user.paid === true;
    solved = Array.isArray(user.solved_ids) ? normalizeSolved(user.solved_ids) : [];
    attempts = normalizeAttempts(user.attempts,Array(TOTAL_ITEMS).fill(TOTAL_ATTEMPTS));
    progressReady = true;
    updateTopBar();
    if (user.finished === true) {
      await showFinalResults();
      return;
    }
    const firstAvailable = findNextUnsolved(0,true);
    if (!firstAvailable) {
      await finishFromUI(false);
      return;
    }
    loadQuestionByIndex(firstAvailable);
  } catch {
    showStatusPopup("Unable to load the test. Please reload.",false);
  } finally {
    updatePaidState();
  }
}
function clearInputs() {
  [answerInput1,answerInput2,answerInput3].forEach(el => {
    if (el) el.value = "";
  });
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < 1 || index > TOTAL_ITEMS || testFinished) return;
  clearInputs();
  currentIndex = index;
  imageReady = false;
  const generation = ++imageGeneration;
  questionImg.style.visibility = "hidden";
  updatePaidState();
  if (SPATIAL_ITEMS.includes(index)) {
    spatialContainer.classList.remove("hidden");
    [answerInput1,answerInput2,answerInput3].forEach(el => {
      if (el) el.style.display = "none";
    });
    updateSpatialGridFromInputs();
  } else {
    spatialContainer.classList.add("hidden");
    answerInput1.style.display = "block";
    if (THREE_ANSWERS.includes(index)) {
      answerInput2.style.display = "block";
      answerInput3.style.display = "block";
      answerInput1.placeholder = "Answer 1";
      answerInput2.placeholder = "Answer 2";
      answerInput3.placeholder = "Answer 3";
    } else if (TWO_ANSWERS.includes(index)) {
      answerInput2.style.display = "block";
      answerInput3.style.display = "none";
      answerInput1.placeholder = "Answer 1";
      answerInput2.placeholder = "Answer 2";
    } else {
      answerInput2.style.display = "none";
      answerInput3.style.display = "none";
      answerInput1.placeholder = "Your answer…";
    }
  }
  questionImg.src = `${GET_QUIZ_IMAGE_URL}?bucket=naitor_questions_items&index=${index}&email=${encodeURIComponent(email || "")}&password=${encodeURIComponent(password || "")}`;
  questionImg.decode().then(() => {
    if (generation !== imageGeneration || testFinished) return;
    imageReady = true;
    questionImg.style.visibility = "";
    updatePaidState();
    if (canSubmit() && !SPATIAL_ITEMS.includes(index)) answerInput1.focus();
  }).catch(() => {
    if (generation !== imageGeneration || testFinished) return;
    imageReady = false;
    updatePaidState();
    showStatusPopup("Unable to load the question. Please try again.",false);
  });
  updateTopBar();
}
async function loadNextQuestion(fromIndex = currentIndex) {
  const next = findNextUnsolved(fromIndex,true);
  if (!next) return endGame();
  loadQuestionByIndex(next);
}
if (prevBtn) prevBtn.onclick = () => {
  if (!canNavigate()) return;
  const prev = findNextUnsolved(currentIndex,false);
  if (!prev) return finishFromUI(false);
  loadQuestionByIndex(prev);
};
if (nextBtn) nextBtn.onclick = () => {
  if (!canNavigate()) return;
  const next = findNextUnsolved(currentIndex,true);
  if (!next) return finishFromUI(false);
  loadQuestionByIndex(next);
};
async function updateDB({extraUpdate = {},decrementAttempt = false,questionIndex = null,solvedItem = null} = {}) {
  const cleanEmail = String(email || "").trim();
  if (!cleanEmail) throw new Error();
  const proposedSolved = normalizeSolved(solved);
  if (Number.isInteger(solvedItem) && solvedItem >= 1 && solvedItem <= TOTAL_ITEMS && !proposedSolved.includes(solvedItem)) proposedSolved.push(solvedItem);
  const payload = {
    email:cleanEmail,
    password,
    update:{
      solved_ids:proposedSolved,
      score:proposedSolved.length,
      ...extraUpdate
    }
  };
  if (decrementAttempt) {
    if (!Number.isInteger(questionIndex) || questionIndex < 1 || questionIndex > TOTAL_ITEMS) throw new Error();
    payload.decrement_attempt = true;
    payload.question_index = questionIndex - 1;
  }
  const res = await fetch(UPDATE_USER_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.error) {
    if (extraUpdate.finished === true && res.status >= 400 && res.status < 500) return {rejected:true};
    throw new Error();
  }
  if (!body?.user || body.ok !== true) throw new Error();
  const u = body.user;
  let savedSolved;
  if (Array.isArray(u.solved_ids)) {
    savedSolved = normalizeSolved(u.solved_ids);
  } else if (u.solved_ids == null && proposedSolved.length === 0) {
    savedSolved = [];
  } else {
    throw new Error();
  }
  if (proposedSolved.some(item => !savedSolved.includes(item))) throw new Error();
  if (solvedItem !== null && !savedSolved.includes(solvedItem)) throw new Error();
  if (extraUpdate.finished === true && u.finished !== true) throw new Error();
  const savedAttempts = normalizeAttempts(u.attempts,attempts);
  if (decrementAttempt) {
    const i = questionIndex - 1;
    if (!Array.isArray(u.attempts) || u.attempts.length !== TOTAL_ITEMS || u.attempts[i] == null || !Number.isFinite(Number(u.attempts[i]))) throw new Error();
    if (Number(u.attempts[i]) !== Math.max(0,attempts[i] - 1)) throw new Error();
  }
  if (typeof u.paid === "boolean") paid = u.paid;
  solved = savedSolved;
  attempts = savedAttempts;
  updateTopBar();
  updatePaidState();
  return {ok:true};
}
if (submitBtn) submitBtn.onclick = async () => {
  if (!canSubmit()) return;
  const submittedIndex = currentIndex;
  let rawAns;
  if (SPATIAL_ITEMS.includes(submittedIndex)) {
    if (!spatialGrid.some(row => row.some(cell => cell === 1))) {
      showStatusPopup("Please enter an answer.",false);
      return;
    }
    rawAns = serializeSpatialAnswer();
  } else {
    const input1 = normalizeClient(answerInput1?.value);
    const input2 = normalizeClient(answerInput2?.value);
    const input3 = normalizeClient(answerInput3?.value);
    if (THREE_ANSWERS.includes(submittedIndex)) {
      if (!input1 || !input2 || !input3) return;
      rawAns = [input1,input2,input3].sort().join(",");
    } else if (TWO_ANSWERS.includes(submittedIndex)) {
      if (!input1 || !input2) return;
      rawAns = [input1,input2].sort().join(",");
    } else {
      if (!input1) return;
      rawAns = input1;
    }
  }
  if (!rawAns) return;
  setBusy(true);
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
    if (!res.ok) throw new Error();
    const payload = await res.json();
    if (typeof payload?.correct !== "boolean") throw new Error();
    saving = true;
    if (payload.correct) {
      await updateDB({solvedItem:submittedIndex});
      saving = false;
      showStatusPopup("Correct!",true);
      clearInputs();
      await delay(1000);
      await loadNextQuestion(submittedIndex);
      return;
    }
    await updateDB({
      decrementAttempt:true,
      questionIndex:submittedIndex
    });
    saving = false;
    showStatusPopup("Incorrect!",false);
    clearInputs();
    if ((attempts[submittedIndex - 1] ?? 0) <= 0) {
      await delay(1000);
      await loadNextQuestion(submittedIndex);
    }
  } catch {
    if (saving) {
      reloadRequired = true;
      alert("Unable to confirm your progress. Please reload the page.");
    } else {
      showStatusPopup("An error occurred. Please try again.",false);
    }
  } finally {
    setBusy(false);
    if (canSubmit() && !SPATIAL_ITEMS.includes(currentIndex)) answerInput1.focus();
  }
};
function updateTopBar() {
  scoreEl.innerText = `Score: ${solved.length}`;
  attemptsEl.innerText = currentIndex > 0 ? `Attempts left: ${attempts[currentIndex - 1] ?? 0}` : "Attempts left: -";
}
async function showFinalResults() {
  testFinished = true;
  ++imageGeneration;
  updatePaidState();
  await normPromise;
  const rawScore = solved.length;
  let iq = normoCache?.[rawScore] ?? "N/A";
  if (rawScore === 0) iq = `${iq} or lower`;
  else if (rawScore === TOTAL_ITEMS) iq = `${iq} or higher`;
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${rawScore} / ${TOTAL_ITEMS}</p><p><strong>Estimated IQ (Wechsler Scale):</strong> ${iq}</p><form id="certForm" style="margin-top:20px;"><button type="submit" class="button">Show Certificate</button></form><div id="result" style="margin-top:20px;"></div>`;
  const form = document.getElementById("certForm");
  form.addEventListener("submit",async e => {
    e.preventDefault();
    const button = form.querySelector("button");
    if (button.disabled) return;
    button.disabled = true;
    const container = document.getElementById("result");
    container.innerHTML = `<p style="font-weight:bold;">Certificate is being generated…</p>`;
    try {
      const res = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_nait_cert",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email})
      });
      if (!res.ok) throw new Error();
      const {url} = await res.json();
      if (typeof url !== "string" || !url) throw new Error();
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") throw new Error();
      const iframe = document.createElement("iframe");
      iframe.src = parsed.href;
      iframe.style.cssText = "width:100%;height:600px;border:1px solid #ccc;margin-top:10px;";
      iframe.allowFullscreen = true;
      container.replaceChildren(iframe);
    } catch {
      container.innerHTML = `<p style="color:red;">Certificate not available. Please try again later.</p>`;
    } finally {
      button.disabled = false;
    }
  });
}
async function endGame() {
  if (!paid || testFinished || reloadRequired) return;
  try {
    const result = await updateDB({extraUpdate:{finished:true}});
    if (result?.rejected) {
      alert("You cannot finish the test at this time.");
      return;
    }
    await showFinalResults();
  } catch {
    reloadRequired = true;
    alert("Unable to confirm test completion. Please reload the page.");
  }
}
async function finishFromUI(confirmFirst = true) {
  if (!paid || !canNavigate()) return;
  if (confirmFirst && !window.confirm("Are you sure you want to finish the test?\nOnce submitted, you will not be able to continue working on it.")) return;
  setBusy(true);
  try {
    await endGame();
  } finally {
    setBusy(false);
  }
}
finishBtn?.addEventListener("click",() => finishFromUI(true));
updatePaidState();
loadUserProgress();
