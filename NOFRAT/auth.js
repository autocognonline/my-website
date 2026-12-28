"use strict";
const NOFRAT_API="https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/nofrat_api";
function nofratCredentials(){
  const email=localStorage.getItem("nofrat_email"),password=sessionStorage.getItem("nofrat_password");
  return email&&password?{email,password}:null;
}
async function nofratRequest(action,extra={},binary=false){
  const credentials=nofratCredentials();
  const response=await fetch(NOFRAT_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...credentials,...extra,action})});
  if(binary&&response.ok)return response.blob();
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data||data.error){
    const error=new Error(data?.error||"Unable to process request.");
    error.status=response.status;throw error;
  }
  return data;
}
if(document.getElementById("loginSection")){
  const emailInput=document.getElementById("email"),passwordInput=document.getElementById("password");
  const loginBtn=document.getElementById("loginBtn"),startBtn=document.getElementById("startTestBtn");
  const msg=document.getElementById("loginMsg"),startMsg=document.getElementById("startMsg");
  const resend=document.getElementById("resendBtn");
  emailInput.value=localStorage.getItem("nofrat_email")||"";
  if(localStorage.getItem("darkMode")==="enabled")document.body.classList.add("dark-mode");
  async function login(resendPassword=false){
    const email=emailInput.value.trim(),password=resendPassword?"":passwordInput.value;
    if(!email||!emailInput.checkValidity()){msg.textContent="Enter a valid email.";return;}
    loginBtn.disabled=true;resend.disabled=true;msg.textContent="Checking…";
    try{
      const payload=await nofratRequest("login",{email,password,resend:resendPassword});
      if(payload.need_password){
        passwordInput.classList.remove("hidden");passwordInput.value="";resend.classList.remove("hidden");
        msg.textContent=payload.emailed?"A password has been sent to your email. Check your spam folder.":"Enter your password, or request a password email.";
        passwordInput.focus();return;
      }
      if(!payload.user)throw new Error("Login response incomplete.");
      localStorage.setItem("nofrat_email",email);sessionStorage.setItem("nofrat_password",password);
      if(payload.user.started||payload.user.finished){location.replace("quiz.html");return;}
      document.getElementById("loginSection").classList.add("hidden");
      document.getElementById("instructionsSection").classList.remove("hidden");
    }catch(e){msg.textContent=e.message;}
    finally{loginBtn.disabled=false;resend.disabled=false;}
  }
  loginBtn.onclick=()=>login();
  resend.onclick=()=>login(true);
  for(const input of [emailInput,passwordInput])input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!loginBtn.disabled)login();});
  startBtn.onclick=async()=>{
    startBtn.disabled=true;startBtn.textContent="Starting…";startMsg.textContent="";
    try{const data=await nofratRequest("start");if(!data.user?.started&&!data.user?.finished)throw new Error("Unable to start test.");location.replace("quiz.html");}
    catch(e){startMsg.textContent=e.message;startBtn.disabled=false;startBtn.textContent="Start Test";}
  };
}
