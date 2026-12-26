const API_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nocis_api";
const ASSET_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nocis_asset";

const SUBTEST = "logical";
const TOTAL_ITEMS = 20;
const TOTAL_ATTEMPTS = 3;

const MULTI_ANSWER_ITEMS = {
  4: 3,
  16: 2
};

const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const questionImg = document.getElementById("questionImg");
const answerFields = document.getElementById("answerFields");
const submitBtn = document.getElementById("submitBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const finishBtn = document.getElementById("finishBtn");
const gameSection = document.getElementById("gameSection");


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
