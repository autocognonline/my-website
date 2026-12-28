"use strict";
const loginSection = document.getElementById("loginSection");
const instructionsSection = document.getElementById("instructionsSection");
const loginMsg = document.getElementById("loginMsg");
const startMsg = document.getElementById("startMsg");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("loginBtn");
const startTestBtn = document.getElementById("startTestBtn");

function showInstructions() {
  loginSection.classList.add("hidden");
  instructionsSection.classList.remove("hidden");
}
async function login() {
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email) { loginMsg.textContent = "Enter email."; return; }
  loginBtn.disabled = true;
  loginMsg.textContent = "Checking…";
  try {
    const result = await noactRequest("login",{email,password});
    if (result.need_password) {
      clearNoactCredentials();
      passwordInput.classList.remove("hidden");
      passwordInput.removeAttribute("readonly");
      passwordInput.value = "";
      passwordInput.focus();
      loginMsg.textContent = result.emailed
        ? "A password has been sent to your email. Check your spam folder if necessary."
        : "Enter your password.";
      return;
    }
    if (!result.user || !password) throw new Error("Login unsuccessful.");
    sessionStorage.setItem(NOACT_EMAIL_KEY,email);
    sessionStorage.setItem(NOACT_PASSWORD_KEY,password);
    passwordInput.value = "";
    if (result.user.started || result.user.finished) location.replace("quiz.html");
    else showInstructions();
  } catch (e) {
    loginMsg.textContent = e.message || "Unable to log in.";
  } finally { loginBtn.disabled = false; }
}
loginBtn.onclick = login;
for (const input of [emailInput,passwordInput]) input.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&!loginBtn.disabled) login();
});
startTestBtn.addEventListener("click",async()=>{
  startTestBtn.disabled = true;
  startBtnMessage("Starting…");
  try {
    await noactRequest("start");
    location.replace("quiz.html");
  } catch(e) {
    startBtnMessage(e.message || "Unable to start.");
    startTestBtn.disabled = false;
  }
});
function startBtnMessage(message){startMsg.textContent=message;}
