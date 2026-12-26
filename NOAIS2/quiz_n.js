const API_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nocis_api";
const SUBTEST = "numerical";
const TOTAL_ITEMS = 25;
const TOTAL_ATTEMPTS = 3;
const scoreEl = document.getElementById("scoreEl");
const attemptsEl = document.getElementById("attemptsEl");
const submitBtn = document.getElementById("submitBtn");
const gameSection = document.getElementById("gameSection");
const email = localStorage.getItem("email");
const password = sessionStorage.getItem("password");
const solvedColumn = SUBTEST === "numerical" ? "solved_ids_numerical" : "solved_ids_verbal";
const attemptsColumn = SUBTEST === "numerical" ? "attempt_n" : "attempt_v";
const title = SUBTEST === "numerical" ? "Numerical" : "Verbal";
let solved = [];
let attempts = TOTAL_ATTEMPTS;
let ready = false;
let busy = true;
let finished = false;
let reloadRequired = false;
let popupTimer = null;
function fieldsForItem(id) {
  const single = document.getElementById(`ans${id}`);
  if (single) return [single];
  const fields = [];
  for (let k = 1; ; k++) {
    const input = document.getElementById(`ans${id}.${k}`);
    if (!input) break;
    fields.push(input);
  }
  return fields;
}
function answerForItem(id) {
  return fieldsForItem(id).map(input => input.value.trim()).filter(Boolean).join(",");
}
function normalizeClient(s) {
  return String(s ?? "").replace(/[\u200B-\u200D\uFEFF]/g,"").replace(/^[\s"']+|[\s"']+$/g,"").toLowerCase().replace(/\s+/g,"");
}
function canSubmit() {
  return ready && !busy && !finished && !reloadRequired && attempts > 0 && solved.length < TOTAL_ITEMS;
}
function updateControls() {
  if (submitBtn) submitBtn.disabled = !canSubmit();
  const returnBtn = document.getElementById("returnBtn");
  if (returnBtn) returnBtn.disabled = busy;
  for (let id = 1; id <= TOTAL_ITEMS; id++) {
    const fields = fieldsForItem(id);
    const row = fields[0]?.closest(".item-row");
    const isSolved = solved.includes(id);
    row?.classList.toggle("solved",isSolved);
    row?.classList.toggle("locked",!isSolved && attempts <= 0);
    fields.forEach(input => input.disabled = !canSubmit() || isSolved);
  }
}
function updateTopBar() {
  if (scoreEl) scoreEl.textContent = `Raw score: ${solved.length} / ${TOTAL_ITEMS}`;
  if (attemptsEl) attemptsEl.textContent = `Attempts left: ${solved.length >= TOTAL_ITEMS ? 0 : attempts}`;
  updateControls();
}
function showBigPopup(message,isError = false) {
  let overlay = document.getElementById("bigPopupOverlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "bigPopupOverlay";
    overlay.className = "big-popup-overlay";
    const box = document.createElement("div");
    box.id = "bigPopupBox";
    box.className = "big-popup";
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }
  const box = document.getElementById("bigPopupBox");
  clearTimeout(popupTimer);
  box.textContent = message;
  box.classList.toggle("error",isError);
  overlay.classList.add("show");
  popupTimer = setTimeout(() => overlay.classList.remove("show"),1800);
}
function showFirstSubmitConfirm() {
  return new Promise(resolve => {
    let overlay = document.getElementById("firstSubmitConfirm");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "firstSubmitConfirm";
      overlay.className = "confirm-overlay";
      overlay.innerHTML = `<div class="confirm-box"><h2>Warning</h2><p>After submitting, only unsolved items will remain available.</p><div class="confirm-actions"><button id="confirmSubmitBtn" type="button">Submit</button><button id="cancelSubmitBtn" type="button" class="secondary">Cancel</button></div></div>`;
      document.body.appendChild(overlay);
    }
    const confirmBtn = document.getElementById("confirmSubmitBtn");
    const cancelBtn = document.getElementById("cancelSubmitBtn");
    function cleanup(value) {
      overlay.classList.remove("show");
      confirmBtn.onclick = null;
      cancelBtn.onclick = null;
      resolve(value);
    }
    confirmBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
    overlay.classList.add("show");
  });
}
async function request(action,extra = {}) {
  const res = await fetch(API_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,email,password,subtest:SUBTEST,...extra})
  });
  const payload = await res.json();
  if (!res.ok || payload?.ok !== true || payload?.error || !payload?.user) {
    const error = new Error();
    error.accessDenied = res.status === 401 || res.status === 403;
    error.subtestDenied = payload?.error === "Subtest not allowed";
    throw error;
  }
  return payload;
}
function syncProgress(payload,submitted = false) {
  const user = payload.user;
  const rawSolved = payload.solved_ids ?? user[solvedColumn] ?? [];
  const rawAttempts = payload.attempts ?? user[attemptsColumn];
  if (!Array.isArray(rawSolved) || Array.isArray(rawAttempts)) throw new Error();
  if (submitted && rawAttempts == null) throw new Error();
  const nextSolved = [...new Set(rawSolved.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL_ITEMS))].sort((a,b) => a - b);
  const nextAttempts = rawAttempts == null ? TOTAL_ATTEMPTS : Number(rawAttempts);
  if (!Number.isInteger(nextAttempts) || nextAttempts < 0 || nextAttempts > TOTAL_ATTEMPTS) throw new Error();
  if (submitted && (nextAttempts !== attempts - 1 || solved.some(id => !nextSolved.includes(id)))) throw new Error();
  solved = nextSolved;
  attempts = nextAttempts;
  updateTopBar();
}
async function loadNorm() {
  try {
    const r = await fetch(`https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/noais2_norm/norm_${SUBTEST}.json`);
    if (r.ok) return await r.json();
  } catch {}
  return null;
}
async function showFinalResults() {
  if (finished) return;
  finished = true;
  updateControls();
  const norm = await loadNorm();
  const rawScore = solved.length;
  const value = norm?.[rawScore];
  let standardScore = value != null && Number.isFinite(Number(value)) ? String(Math.round(Number(value))) : "N/A";
  if (standardScore !== "N/A") {
    if (rawScore === 0) standardScore += " or lower";
    else if (rawScore === TOTAL_ITEMS) standardScore += " or higher";
  }
  document.querySelector(".container").innerHTML = `<h2 style="text-align:center">${title} Subtest Completed</h2><p><strong>Raw score:</strong> ${rawScore} / ${TOTAL_ITEMS}</p><p><strong>Estimated standard score:</strong> <span id="finalScore"></span></p><p>Thank you for your participation in the project.</p><p>M.N.</p><div style="text-align:center;margin-top:35px;"><button id="returnBtn" class="secondary-btn">Return to NOAIS-Form 2 index</button></div>`;
  document.getElementById("finalScore").textContent = standardScore;
  document.getElementById("returnBtn").addEventListener("click",returnToIndex);
}
function returnToIndex() {
  if (busy) return;
  if (history.length > 1) history.back();
  else window.location.href = "login.html";
}
async function loadProgress() {
  try {
    const payload = await request("update_user");
    syncProgress(payload);
    ready = true;
    gameSection?.classList.remove("hidden");
    if (attempts <= 0 || solved.length >= TOTAL_ITEMS) await showFinalResults();
  } catch (error) {
    ready = false;
    if (error.accessDenied) {
      if (!error.subtestDenied) sessionStorage.removeItem("password");
      window.location.replace("login.html");
    } else {
      alert("Unable to load your progress. Please reload the page.");
    }
  } finally {
    busy = false;
    updateControls();
  }
}
async function submitAll() {
  if (!canSubmit()) return;
  const answers = {};
  for (let id = 1; id <= TOTAL_ITEMS; id++) {
    if (solved.includes(id)) continue;
    answers[String(id)] = answerForItem(id);
  }
  if (!Object.values(answers).some(answer => normalizeClient(answer).split(",").some(Boolean))) {
    showBigPopup("Please enter at least one answer.",true);
    return;
  }
  busy = true;
  updateControls();
  let reloading = false;
  let sent = false;
  try {
    if (attempts === TOTAL_ATTEMPTS && !await showFirstSubmitConfirm()) return;
    showBigPopup("Scoring…");
    sent = true;
    const payload = await request("submit_form",{answers,expected_attempts:attempts});
    syncProgress(payload,true);
    showBigPopup("Submitted.");
    await new Promise(resolve => setTimeout(resolve,900));
    reloading = true;
    window.location.reload();
  } catch {
    if (sent) {
      reloadRequired = true;
      alert("Unable to confirm your submission. Please reload the page before trying again.");
    } else {
      showBigPopup("Submission cancelled. Please try again.",true);
    }
  } finally {
    if (!reloading) {
      busy = false;
      updateControls();
    }
  }
}
submitBtn?.addEventListener("click",submitAll);
document.getElementById("returnBtn")?.addEventListener("click",returnToIndex);
window.addEventListener("pageshow",event => {
  if (event.persisted) window.location.reload();
});
updateControls();
if (!email || !password) window.location.replace("login.html");
else void loadProgress();
