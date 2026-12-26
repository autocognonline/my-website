const UPDATE_USER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user_neaito";
const GET_ANSWER_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_answer_neaito";
const GET_QUIZ_IMAGE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/get_quiz_image";

const TOTAL_ITEMS = 60;
const TOTAL_ATTEMPTS = 4;
const SPATIAL_ITEMS = [10, 20, 22, 29, 32, 33, 43, 47, 52, 53];
const TWO_ANSWERS = [1, 24, 25, 27, 44, 48, 55];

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
const CELL_SIZE = 40;

let spatialGrid = [];

function initSpatialGrid(rows, cols) {
  spatialGrid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 0)
  );

  spatialCanvas.width = cols * CELL_SIZE;
  spatialCanvas.height = rows * CELL_SIZE;

  drawSpatialGrid();
}

function drawSpatialGrid() {
  const ctx = spatialCanvas.getContext("2d");

  ctx.clearRect(
    0,
    0,
    spatialCanvas.width,
    spatialCanvas.height
  );

  for (let r = 0; r < spatialGrid.length; r++) {
    for (let c = 0; c < spatialGrid[0].length; c++) {
      ctx.fillStyle = spatialGrid[r][c] ? "#000" : "#fff";

      ctx.fillRect(
        c * CELL_SIZE,
        r * CELL_SIZE,
        CELL_SIZE,
        CELL_SIZE
      );

      ctx.strokeRect(
        c * CELL_SIZE,
        r * CELL_SIZE,
        CELL_SIZE,
        CELL_SIZE
      );
    }
  }
}

function updateSpatialGridFromInputs() {
  const clamp = value => {
    const n = Number(value);

    return Number.isFinite(n)
      ? Math.min(6, Math.max(1, Math.trunc(n)))
      : 1;
  };

  const rows = clamp(rowsInput.value);
  const cols = clamp(colsInput.value);

  initSpatialGrid(rows, cols);
}

rowsInput.addEventListener(
  "change",
  updateSpatialGridFromInputs
);

colsInput.addEventListener(
  "change",
  updateSpatialGridFromInputs
);

resetCanvasBtn.addEventListener("click", () =>
  updateSpatialGridFromInputs()
);

function toggleCellFromEvent(x, y) {
  if (
    busy ||
    !spatialGrid.length ||
    !spatialGrid[0]?.length
  ) {
    return;
  }

  const rect = spatialCanvas.getBoundingClientRect();
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;

  if (rect.width <= 0 || rect.height <= 0) return;

  const c = Math.floor(
    (x - rect.left) / (rect.width / cols)
  );

  const r = Math.floor(
    (y - rect.top) / (rect.height / rows)
  );

  if (r >= 0 && r < rows && c >= 0 && c < cols) {
    spatialGrid[r][c] ^= 1;
    drawSpatialGrid();
  }
}

spatialCanvas.addEventListener("touchstart", (e) => {
  e.preventDefault();

  const touch = e.touches[0];

  toggleCellFromEvent(
    touch.clientX,
    touch.clientY
  );
});

spatialCanvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();

  toggleCellFromEvent(
    e.clientX,
    e.clientY
  );
});

function serializeSpatialAnswer() {
  const rows = spatialGrid.length;
  const cols = spatialGrid[0].length;

  const flat = spatialGrid
    .map(row => row.join(""))
    .join("");

  return `${cols}x${rows}:${flat}`;
}

function showStatusPopup(message, isCorrect) {
  const modal = document.getElementById("statusModal");
  const content = document.getElementById("statusContent");

  content.textContent = message;
  content.style.color = isCorrect ? "green" : "red";

  modal.classList.remove("hidden");

  setTimeout(() => {
    modal.classList.add("show");
  }, 10);

  setTimeout(() => {
    modal.classList.remove("show");

    setTimeout(() => {
      modal.classList.add("hidden");
    }, 200);
  }, 1000);
}

let email = localStorage.getItem("email");
let password = sessionStorage.getItem("password");

if (!email || !password) {
  window.location.href = "login.html";
}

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
  return (
    paid &&
    progressReady &&
    imageReady &&
    !busy &&
    !testFinished &&
    !reloadRequired &&
    currentIndex >= 1 &&
    currentIndex <= TOTAL_ITEMS &&
    !solved.includes(currentIndex) &&
    (attempts[currentIndex - 1] ?? 0) > 0
  );
}

function canNavigate() {
  return (
    progressReady &&
    !busy &&
    !testFinished &&
    !reloadRequired
  );
}

function applyPaidState() {
  const enabled = canSubmit();
  const finishEnabled = paid && canNavigate();

  if (submitBtn) {
    submitBtn.disabled = !enabled;
    submitBtn.style.background = enabled ? "" : "#999";
    submitBtn.style.cursor = enabled
      ? "pointer"
      : "not-allowed";

    submitBtn.title = paid
      ? ""
      : "Payment required before submitting answers.";
  }

  if (finishBtn) {
    finishBtn.disabled = !finishEnabled;
    finishBtn.style.background = finishEnabled
      ? ""
      : "#999";

    finishBtn.style.cursor = finishEnabled
      ? "pointer"
      : "not-allowed";

    finishBtn.title = paid
      ? ""
      : "Payment required before finishing the test.";
  }

  if (prevBtn) {
    prevBtn.disabled = !canNavigate();
  }

  if (nextBtn) {
    nextBtn.disabled = !canNavigate();
  }

  for (const el of [
    document.getElementById("answerInput1"),
    document.getElementById("answerInput2"),
    rowsInput,
    colsInput,
    resetCanvasBtn
  ]) {
    if (el) {
      el.disabled =
        busy ||
        !progressReady ||
        testFinished ||
        reloadRequired ||
        !imageReady;
    }
  }
}

function setBusy(value) {
  busy = value;
  applyPaidState();
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function loadNorm() {
  try {
    const r = await fetch(
      "https://qlmlvtohtkiycwtohqwk.supabase.co/storage/v1/object/public/neaito_questions/norm.json"
    );

    if (r.ok) {
      normoCache = await r.json();
    }
  } catch (e) {
    console.error("Could not load norm", e);
  }
}

loadNorm();

function normalizeClient(s) {
  if (s === undefined || s === null) return "";

  let t = String(s);

  t = t.replace(/[\u200B-\u200D\uFEFF]/g, "");
  t = t.replace(/^[\s"']+|[\s"']+$/g, "");

  return t.toLowerCase().replace(/\s+/g, "");
}

function findNextUnsolved(start, forward = true) {
  let i = start;

  for (let step = 0; step < TOTAL_ITEMS; step++) {
    i = forward
      ? (i % TOTAL_ITEMS) + 1
      : (i - 2 + TOTAL_ITEMS) % TOTAL_ITEMS + 1;

    const isSolved = solved.includes(i);
    const remaining = attempts[i - 1] ?? TOTAL_ATTEMPTS;

    if (!isSolved && remaining > 0) {
      return i;
    }
  }

  return null;
}

async function loadUserProgress() {
  try {
    const res = await fetch(UPDATE_USER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email,
        password
      })
    });

    if (!res.ok) {
      console.error(
        "loadUserProgress: failed",
        await res.text().catch(() => "")
      );

      showStatusPopup(
        "Unable to load your progress. Please reload.",
        false
      );

      return;
    }

    const payload = await res.json().catch(() => ({}));
    const user = payload.user ?? payload;

    paid = user?.paid === true;

    solved = Array.isArray(user?.solved_ids)
      ? user.solved_ids.map(x => Number(x))
      : [];

    if (
      Array.isArray(user?.attempts) &&
      user.attempts.length === TOTAL_ITEMS
    ) {
      attempts = user.attempts.map(n =>
        Number.isFinite(Number(n))
          ? Math.max(0, Number(n))
          : TOTAL_ATTEMPTS
      );
    } else {
      attempts = Array(TOTAL_ITEMS).fill(TOTAL_ATTEMPTS);
    }

    progressReady = true;

    updateTopBar();

    if (user?.finished === true) {
      return showFinalResults();
    }

    const firstAvailable = findNextUnsolved(0, true);

    if (!firstAvailable) {
      await finishFromUI(false);
      return;
    }

    loadQuestionByIndex(firstAvailable);

  } catch (err) {
    console.error("loadUserProgress error:", err);

    showStatusPopup(
      "Unable to load your progress. Please reload.",
      false
    );

  } finally {
    applyPaidState();
  }
}

function clearInputs() {
  const input1 = document.getElementById("answerInput1");
  const input2 = document.getElementById("answerInput2");

  if (input1) input1.value = "";
  if (input2) input2.value = "";
}

function loadQuestionByIndex(index) {
  clearInputs();

  currentIndex = index;

  imageReady = false;

  const generation = ++imageGeneration;

  // Hide the previous question until the new image is ready.
  questionImg.style.visibility = "hidden";

  applyPaidState();

  const encodedEmail = encodeURIComponent(email || "");
  const encodedPassword = encodeURIComponent(password || "");

  questionImg.src = `${GET_QUIZ_IMAGE_URL}?bucket=neaito_questions_items&index=${index}&email=${encodedEmail}&password=${encodedPassword}`;

  questionImg.decode().then(() => {
    if (
      generation !== imageGeneration ||
      testFinished
    ) {
      return;
    }

    imageReady = true;

    questionImg.style.visibility = "";

    applyPaidState();

    if (!busy && !SPATIAL_ITEMS.includes(index)) {
      document.getElementById("answerInput1")?.focus();
    }

  }).catch(err => {
    if (
      generation !== imageGeneration ||
      testFinished
    ) {
      return;
    }

    console.error("Question image failed to load:", err);

    showStatusPopup(
      "Question image unavailable. Navigate again or reload.",
      false
    );

    applyPaidState();
  });

  const answerInput1 = document.getElementById("answerInput1");
  const answerInput2 = document.getElementById("answerInput2");

  if (SPATIAL_ITEMS.includes(index)) {
    spatialContainer.classList.remove("hidden");

    answerInput1.style.display = "none";

    if (answerInput2) {
      answerInput2.style.display = "none";
    }

    updateSpatialGridFromInputs();

  } else {
    spatialContainer.classList.add("hidden");

    answerInput1.style.display = "block";

    if (TWO_ANSWERS.includes(index)) {
      answerInput2.style.display = "block";

      answerInput1.placeholder = "Answer 1";
      answerInput2.placeholder = "Answer 2";

    } else {
      answerInput2.style.display = "none";
      answerInput1.placeholder = "Your answer…";
    }
  }

  updateTopBar();
}

async function loadNextQuestion(fromIndex = currentIndex) {
  const next = findNextUnsolved(fromIndex, true);

  if (!next) {
    return endGame();
  }

  loadQuestionByIndex(next);
}

if (prevBtn) {
  prevBtn.onclick = () => {
    if (!canNavigate()) return;

    const prev = findNextUnsolved(currentIndex, false);

    if (!prev) {
      return finishFromUI(false);
    }

    loadQuestionByIndex(prev);
  };
}

if (nextBtn) {
  nextBtn.onclick = () => {
    if (!canNavigate()) return;

    const next = findNextUnsolved(currentIndex, true);

    if (!next) {
      return finishFromUI(false);
    }

    loadQuestionByIndex(next);
  };
}

async function updateDB({
  extraUpdate = {},
  decrementAttempt = false,
  questionIndex = null,
  solvedItem = null
} = {}) {

  const cleanEmail = String(email || "").trim();

  if (!cleanEmail) {
    throw new Error("Missing email");
  }

  const proposedSolved = [...new Set(solved)];

  if (
    Number.isInteger(solvedItem) &&
    solvedItem >= 1 &&
    solvedItem <= TOTAL_ITEMS &&
    !proposedSolved.includes(solvedItem)
  ) {
    proposedSolved.push(solvedItem);
  }

  const updateObj = {
    ...(proposedSolved.length > 0
      ? { solved_ids: proposedSolved }
      : {}),

    score: proposedSolved.length,

    ...extraUpdate
  };

  const payload = {
    email: cleanEmail,
    password,
    update: updateObj
  };

  if (decrementAttempt) {
    if (
      !Number.isInteger(questionIndex) ||
      questionIndex < 1 ||
      questionIndex > TOTAL_ITEMS
    ) {
      throw new Error("Invalid attempt question index");
    }

    payload.decrement_attempt = true;

    // The backend uses zero-based indices for attempts.
    payload.question_index = questionIndex - 1;
  }

  if (Number.isInteger(solvedItem)) {
    payload.solved_item = solvedItem;
  }

  const res = await fetch(UPDATE_USER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok || body?.error || !body?.user) {
    throw new Error(
      body?.error || "Could not save quiz progress"
    );
  }

  const u = body.user;

  if (
    !Array.isArray(u.solved_ids) ||
    !Array.isArray(u.attempts) ||
    u.attempts.length !== TOTAL_ITEMS
  ) {
    throw new Error("Invalid progress returned by server");
  }

  const savedSolved = [
    ...new Set(u.solved_ids.map(Number))
  ];

  if (
    solvedItem !== null &&
    !savedSolved.includes(solvedItem)
  ) {
    throw new Error(
      "Server did not persist the solved question"
    );
  }

  if (
    extraUpdate.finished === true &&
    u.finished !== true
  ) {
    throw new Error(
      "Server did not confirm test completion"
    );
  }

  paid = u.paid === true;
  solved = savedSolved;

  attempts = u.attempts.map(n =>
    Number.isFinite(Number(n))
      ? Math.max(0, Number(n))
      : 0
  );

  updateTopBar();
  applyPaidState();

  return body;
}

if (submitBtn) {
  submitBtn.onclick = async () => {

    if (!canSubmit()) return;

    const submittedIndex = currentIndex;

    let rawAns;

    if (SPATIAL_ITEMS.includes(submittedIndex)) {

      const hasBlackCell = spatialGrid.some(
        row => row.some(cell => cell === 1)
      );

      if (!hasBlackCell) {
        showStatusPopup(
          "Please enter a spatial answer.",
          false
        );

        return;
      }

      rawAns = serializeSpatialAnswer();

    } else {

      const input1 = document
        .getElementById("answerInput1")
        .value.trim();

      const input2El = document.getElementById("answerInput2");

      // Reject empty or effectively empty answers.
      if (!normalizeClient(input1)) return;

      if (TWO_ANSWERS.includes(submittedIndex)) {
        const input2 = input2El.value.trim();

        const normalized = [
          input1,
          input2
        ].map(normalizeClient);

        if (normalized.some(value => !value)) {
          return;
        }

        rawAns = normalized.sort().join(",");

      } else {
        rawAns = input1;
      }
    }

    setBusy(true);

    let saving = false;

    try {

      const res = await fetch(GET_ANSWER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email,
          password,

          question: submittedIndex,

          answer: rawAns
        })
      });

      if (!res.ok) {
        throw new Error(
          "Answer check failed: " + res.status
        );
      }

      const payload = await res.json();

      if (typeof payload?.correct !== "boolean") {
        throw new Error("Invalid answer-check response");
      }

      saving = true;

      if (payload.correct) {

        // Never use currentIndex here.
        await updateDB({
          solvedItem: submittedIndex
        });

        saving = false;

        showStatusPopup("Correct!", true);

        clearInputs();

        // Keep the interface locked during the transition.
        await delay(1000);

        await loadNextQuestion(submittedIndex);

        return;
      }

      await updateDB({
        decrementAttempt: true,
        questionIndex: submittedIndex
      });

      saving = false;

      showStatusPopup("Incorrect!", false);

      clearInputs();

      const remaining =
        attempts[submittedIndex - 1] ?? 0;

      if (remaining <= 0) {
        await delay(1000);

        await loadNextQuestion(submittedIndex);
      }

    } catch (err) {

      console.error("Submit error:", err);

      if (saving) {

        // The database may have received the update even
        // if its response did not reach the client.
        //
        // Require a reload before allowing another write.
        // This prevents duplicated or conflicting updates.
        reloadRequired = true;

        showStatusPopup(
          "Could not confirm saved progress. Please reload.",
          false
        );

      } else {

        showStatusPopup(
          "Could not process answer. Please try again.",
          false
        );
      }

    } finally {

      // Release the submission lock only after everything
      // has finished, including any automatic navigation.
      setBusy(false);
    }
  };
}

function updateTopBar() {
  scoreEl.innerText = `Score: ${solved.length}`;

  let remaining = "";

  if (currentIndex > 0) {
    remaining = attempts[currentIndex - 1] ?? 0;

    attemptsEl.innerText =
      `Attempts left: ${remaining}`;

  } else {
    attemptsEl.innerText = "Attempts left: -";
  }
}

function showFinalResults() {
  testFinished = true;

  // Invalidate any outstanding question-image requests.
  ++imageGeneration;

  applyPaidState();

  const toggleVideoLink =
    document.getElementById("toggleVideoLink");

  toggleVideoLink?.parentElement?.remove();

  const rawScore = solved.length;

  let iq = normoCache?.[rawScore] ?? "N/A";

  if (rawScore === 0) {
    iq = `${iq} or lower`;

  } else if (rawScore === TOTAL_ITEMS) {
    iq = `${iq} or higher`;
  }

  document.querySelector(".container").innerHTML = `
    <h2>Test Completed</h2>

    <p>
      <strong>Raw score:</strong>
      ${rawScore} / ${TOTAL_ITEMS}
    </p>

    <p>
      <strong>Estimated IQ (Wechsler Scale):</strong>
      ${iq}
    </p>

    <form id="certForm" style="margin-top: 20px;">
      <button type="submit" class="button">
        Show Certificate
      </button>
    </form>

    <div id="result" style="margin-top: 20px;"></div>
  `;

  document
    .getElementById("certForm")
    .addEventListener("submit", async (e) => {

      e.preventDefault();

      const container = document.getElementById("result");

      container.innerHTML =
        `<p style="font-weight:bold;">Certificate is being generated…</p>`;

      try {

        const res = await fetch(
          "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/generate_naites_cert",
          {
            method: "POST",

            headers: {
              "Content-Type": "application/json"
            },

            body: JSON.stringify({
              email
            })
          }
        );

        if (!res.ok) {
          container.innerHTML =
            `<p style="color:red;">Certificate not available.</p>`;

          return;
        }

        const { url } = await res.json();

        container.innerHTML = `
          <iframe
            src="${url}"
            style="width:100%;height:600px;border:1px solid #ccc;margin-top:10px;"
            allowfullscreen
          ></iframe>
        `;

      } catch (err) {

        container.innerHTML =
          `<p style="color:red;">An error occurred. Please try again later.</p>`;

        console.error(err);
      }
    });
}

async function tryFinishTest() {

  if (!paid || reloadRequired || testFinished) {
    return false;
  }

  try {

    await updateDB({
      extraUpdate: {
        finished: true
      }
    });

    return true;

  } catch (err) {

    console.error("Finish error:", err);

    reloadRequired = true;

    showStatusPopup(
      "Could not confirm test completion. Please reload.",
      false
    );

    return false;
  }
}

async function endGame() {

  if (!paid) {
    showStatusPopup(
      "Payment required to finish the test.",
      false
    );

    return;
  }

  const finished = await tryFinishTest();

  if (finished) {
    showFinalResults();
  }
}

async function finishFromUI(confirmFirst = true) {

  if (!paid || !canNavigate()) {
    return;
  }

  if (confirmFirst) {

    const confirmed = window.confirm(
      "Are you sure you want to finish the test?\nOnce submitted, you will not be able to continue working on it."
    );

    if (!confirmed) {
      return;
    }
  }

  setBusy(true);

  try {

    await endGame();

  } finally {

    setBusy(false);
  }
}

finishBtn?.addEventListener("click", () => {
  finishFromUI(true);
});

applyPaidState();
loadUserProgress();
