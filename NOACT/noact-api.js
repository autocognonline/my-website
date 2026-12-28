"use strict";
const NOACT_API = "https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/noact_api";
const NOACT_EMAIL_KEY = "noact_email";
const NOACT_PASSWORD_KEY = "noact_password";
function noactCredentials() {
  const email = sessionStorage.getItem(NOACT_EMAIL_KEY);
  const password = sessionStorage.getItem(NOACT_PASSWORD_KEY);
  return email && password ? {email,password} : null;
}
function clearNoactCredentials() {
  sessionStorage.removeItem(NOACT_EMAIL_KEY);
  sessionStorage.removeItem(NOACT_PASSWORD_KEY);
}
async function noactRequest(action, fields = {}, binary = false) {
  const credentials = action === "login" ? {} : noactCredentials();
  if (!credentials) { location.replace("login.html"); throw new Error("Please log in again."); }
  const headers = {"Content-Type":"application/json"};
  const response = await fetch(NOACT_API, {
    method:"POST", headers, body:JSON.stringify({action,...fields,...credentials}), cache:"no-store",
    referrerPolicy:"no-referrer"
  });
  if (response.status === 401 && action !== "login") {
    clearNoactCredentials();
    location.replace("login.html");
    throw new Error("Please log in again.");
  }
  if (!response.ok) {
    let message = "Request failed. Please try again.";
    try { message = (await response.json()).error || message; } catch {}
    const error = new Error(message); error.status = response.status; throw error;
  }
  if (binary) return response.blob();
  const data = await response.json();
  if (data.ok !== true) throw new Error(data.error || "Unable to confirm request.");
  return data;
}
