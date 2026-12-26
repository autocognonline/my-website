const LOGIN_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/login_noctae";
const UPDATE_URL = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/update_user_noctae";

const loginSection = document.getElementById("loginSection");
const instructionsSection = document.getElementById("instructionsSection");
const loginMsg = document.getElementById("loginMsg");

const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const loginBtn = document.getElementById("loginBtn");
const startTestBtn = document.getElementById("startTestBtn");

let email = "";
let password = sessionStorage.getItem("password") || "";
let paid = false;

function showInstructions(user) {
  loginSection.classList.add("hidden");
  instructionsSection.classList.remove("hidden");

  paid = user?.paid === true;

  if (startTestBtn) {
    startTestBtn.disabled = !paid;
  }
}

function finishLogin(user) {
  if (!user) {
    loginMsg.innerText = "Login succeeded but user data missing. Try again.";
    loginBtn.disabled = false;
    return;
  }

  localStorage.setItem("email", email);

  if (user.start) {
    location.replace("quiz.html");
  } else {
    showInstructions(user);
  }
}

async function login() {
  email = emailInput.value.trim();
  const pw = passwordInput.value;

  if (!email) {
    loginMsg.innerText = "Enter email.";
    return;
  }

  loginBtn.disabled = true;
  loginMsg.innerText = "Checking…";

  try {
    const res = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: pw })
    });

    const payload = await res.json();

    if (!res.ok || payload?.error) {
      loginMsg.innerText = payload?.error || "Login failed.";
      loginBtn.disabled = false;
      return;
    }

    if (payload.need_password) {
      passwordInput.type = "text";
      passwordInput.classList.remove("hidden");
      passwordInput.value = "";

      loginMsg.innerText = payload.emailed
        ? "A password has been sent to your email. Check your spam folder if necessary."
        : "Enter your password.";

      loginBtn.disabled = false;
      return;
    }

    password = pw;
    sessionStorage.setItem("password", pw);

    finishLogin(payload.user);

  } catch (err) {
    console.error(err);
    loginMsg.innerText = "Network error.";
    loginBtn.disabled = false;
  }
}

startTestBtn?.addEventListener("click",async () => {
  if (!paid || startTestBtn.disabled) return;
  const startMsg = document.getElementById("startMsg");
  startTestBtn.disabled = true;
  startTestBtn.innerText = "Starting…";
  startMsg.textContent = "";
  let redirecting = false;
  try {
    const pw = sessionStorage.getItem("password") || password || "";
    if (!email || !pw) {
      location.replace("login.html");
      redirecting = true;
      return;
    }
    const res = await fetch(UPDATE_URL,{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        email,
        password:pw,
        update:{started:true}
      })
    });
    const payload = await res.json();
    if (payload.user?.finished === true || (res.ok && payload.ok === true && Number.isFinite(Date.parse(payload.user?.start)))) {
      localStorage.setItem("email",email);
      sessionStorage.setItem("password",pw);
      redirecting = true;
      location.replace("quiz.html");
      return;
    }
    startMsg.textContent = "Unable to start the test. Please try again.";
  } catch {
    startMsg.textContent = "Unable to confirm the test status. Please log in again.";
    redirecting = true;
  } finally {
    if (!redirecting) {
      startTestBtn.disabled = !paid;
      startTestBtn.innerText = "Start Test";
    }
  }
});

loginBtn.onclick = login;
