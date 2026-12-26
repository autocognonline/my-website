const UPDATE_USER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user";
const GET_ANSWER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_answer";
const GET_QUIZ_IMAGE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_quiz_image";
const CERT_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_certificate";
const TOTAL_ITEMS = 50;
const TOTAL_ATTEMPTS = 30;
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
let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");
if (!email || !password) window.location.href = "login.html";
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
let statusTimer = null;
const savedTheme = localStorage.getItem("darkMode");
if (savedTheme === "enabled") {
  document.body.classList.add("dark-mode");
  if (darkModeBtn) darkModeBtn.textContent = "Light Mode";
} else if (darkModeBtn) {
  darkModeBtn.textContent = "Dark Mode";
}
function canNavigate() {
  return progressReady && !busy && !testFinished && !reloadRequired;
}
function canSubmit() {
  return canNavigate() && paid && imageReady && attempts > 0 && currentIndex >= 1 && currentIndex <= TOTAL_ITEMS && !solved.includes(currentIndex);
}
function updateControls() {
  if (submitBtn) submitBtn.disabled = !canSubmit();
  if (answerInput) answerInput.disabled = !canSubmit();
  if (prevBtn) prevBtn.disabled = !canNavigate();
  if (nextBtn) nextBtn.disabled = !canNavigate();
  if (finishBtn) finishBtn.disabled = !canNavigate() || !paid;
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
  if (!statusEl || testFinished) return;
  statusEl.style.color = color;
  statusEl.innerText = message;
  if (duration > 0) {
    statusTimer = setTimeout(() => {
      statusEl.innerText = "";
    },duration);
  }
}
function requireReload() {
  if (reloadRequired) return;
  reloadRequired = true;
  ++imageGeneration;
  updateControls();
  showStatus("Unable to confirm your progress. Please reload the page.","crimson");
  alert("Unable to confirm your progress. Please reload the page.");
}
async function loadNormo() {
  try {
    const r = await fetch("https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/questions/normo.json");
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
  if (!email || !password) throw new Error();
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
  if (payload?.need_password === true) {
    sessionStorage.removeItem("password");
    reloadRequired = true;
    updateControls();
    window.location.href = "login.html";
    return null;
  }
  if (!res.ok || payload?.error || payload?.ok !== true || !payload?.user) {
    throw new Error();
  }
  return payload;
}
function syncUserFromResponse(payload) {
  const user = payload?.user;
  if (!user || typeof user.paid !== "boolean") throw new Error();
  if (user.solved_ids != null && !Array.isArray(user.solved_ids)) throw new Error();
  if (progressReady && user.solved_ids == null && solved.length > 0) throw new Error();
  const nextSolved = normalizeSolved(user.solved_ids);
  const nextAttempts = user.attempts == null && !progressReady ? TOTAL_ATTEMPTS : Number(user.attempts);
  if (progressReady && user.attempts == null) throw new Error();
  if (!Number.isInteger(nextAttempts) || nextAttempts < 0 || nextAttempts > TOTAL_ATTEMPTS) throw new Error();
  if (progressReady && solved.some(id => !nextSolved.includes(id))) throw new Error();
  if (progressReady && nextAttempts > attempts) throw new Error();
  solved = nextSolved;
  attempts = nextAttempts;
  paid = user.paid === true;
  updateTopBar();
}
async function loadUserProgress() {
  if (!email || !password) return;
  setBusy(true);
  try {
    const payload = await requestUser();
    if (!payload) return;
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
    progressReady = false;
    showStatus("Unable to load your progress. Please reload the page.","crimson");
  } finally {
    setBusy(false);
    if (canSubmit()) answerInput.focus();
  }
}
function loadQuestionByIndex(index) {
  if (!Number.isInteger(index) || index < 1 || index > TOTAL_ITEMS || testFinished || reloadRequired) return;
  clearStatus();
  answerInput.value = "";
  currentIndex = index;
  imageReady = false;
  const generation = ++imageGeneration;
  questionImg.style.visibility = "hidden";
  updateControls();
  const storedEmail = encodeURIComponent(email || "");
  const storedPassword = encodeURIComponent(password || "");
  questionImg.src = `${GET_QUIZ_IMAGE_URL}?bucket=questions_items&index=${index}&email=${storedEmail}&password=${storedPassword}`;
  questionImg.decode().then(() => {
    if (generation !== imageGeneration || testFinished || reloadRequired) return;
    imageReady = true;
    questionImg.style.visibility = "";
    updateControls();
    if (canSubmit()) answerInput.focus();
  }).catch(() => {
    if (generation !== imageGeneration || testFinished || reloadRequired) return;
    imageReady = false;
    updateControls();
    showStatus("Unable to load the question. Please navigate again.","crimson");
  });
  updateTopBar();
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
async function updateDB({extraUpdate = {},decrementAttempt = false} = {}) {
  const previousAttempts = attempts;
  const extra = {};
  if (Object.keys(extraUpdate).length > 0) {
    extra.update = extraUpdate;
  }
  if (decrementAttempt) extra.decrement_attempt = true;
  const payload = await requestUser(extra);
  if (!payload) return null;
  syncUserFromResponse(payload);
  if (decrementAttempt && attempts !== Math.max(0,previousAttempts - 1)) throw new Error();
  if (extraUpdate.finished === true && payload.user.finished !== true) throw new Error();
  return payload;
}
if (submitBtn) {
  submitBtn.onclick = async () => {
    if (!canSubmit()) return;
    const submittedIndex = currentIndex;
    const rawAns = answerInput.value;
    if (!normalizeClient(rawAns)) return;
    setBusy(true);
    clearStatus();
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
      if (!res.ok || payload?.error || typeof payload?.correct !== "boolean") throw new Error();
      if (payload.correct) {
        const result = await updateDB();
        if (!result) return;
        if (!solved.includes(submittedIndex)) throw new Error();
        answerInput.value = "";
        showStatus("Correct","#2a7a2a");
        await delay(1000);
        if (testFinished || reloadRequired) return;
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
      if (!result) return;
      answerInput.value = "";
      showStatus("Incorrect","crimson",2000);
      if (result.user.finished === true) {
        await delay(1000);
        await showFinalResults();
        return;
      }
      if (attempts <= 0) {
        await delay(1000);
        await endGame();
        return;
      }
    } catch {
      requireReload();
    } finally {
      setBusy(false);
      if (canSubmit()) answerInput.focus();
    }
  };
}
function updateTopBar() {
  if (scoreEl) scoreEl.innerText = `Score: ${solved.length}`;
  if (attemptsEl) attemptsEl.innerText = `Attempts left: ${attempts}`;
  updateControls();
}
async function showFinalResults() {
  if (testFinished || reloadRequired) return;
  testFinished = true;
  ++imageGeneration;
  clearStatus();
  updateControls();
  await normPromise;
  const iq = normoCache?.[solved.length] ?? "N/A";
  document.querySelector(".container").innerHTML = `<h2>Test Completed</h2><p><strong>Raw score:</strong> ${solved.length} / ${TOTAL_ITEMS}</p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id="finalIQ"></span></p><form id="certForm" style="margin-top:20px;"><button type="submit" class="button">Show Certificate</button></form><div id="result" style="margin-top:20px;"></div>`;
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
async function endGame() {
  if (!paid || testFinished || reloadRequired) return;
  const previousBusy = busy;
  setBusy(true);
  try {
    const result = await updateDB({
      extraUpdate:{finished:true}
    });
    if (!result) return;
    await showFinalResults();
  } catch {
    requireReload();
  } finally {
    setBusy(previousBusy);
  }
}
finishBtn?.addEventListener("click",async () => {
  if (!canNavigate() || !paid) return;
  const ok = window.confirm("Are you sure you want to finish the test?\nOnce submitted, you won't be able to continue working on it.");
  if (!ok) return;
  await endGame();
});
darkModeBtn?.addEventListener("click",() => {
  document.body.classList.toggle("dark-mode");
  const isDark = document.body.classList.contains("dark-mode");
  localStorage.setItem("darkMode",isDark ? "enabled" : "disabled");
  darkModeBtn.textContent = isDark ? "Light Mode" : "Dark Mode";
});
updateControls();
loadUserProgress();
