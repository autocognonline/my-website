"use strict";
const SAITO_API="https://qlmlvtohtkiycwtohqwk.supabase.co/functions/v1/saito_api";
const SAITO_STORAGE_KEY="saito_v2_credentials";
function saitoCredentials(){
  try{const c=JSON.parse(sessionStorage.getItem(SAITO_STORAGE_KEY));return c?.email&&c?.password?c:null;}catch{return null;}
}
function collectDeviceInfo(){
  const w=screen.width,h=screen.height;
  return {browser:navigator.userAgent,platform:navigator.platform,screen:Math.min(w,h)+"x"+Math.max(w,h),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,language:navigator.language,cpu:navigator.hardwareConcurrency??null,memory:navigator.deviceMemory??null};
}
async function saitoRequest(action,payload={},binary=false){
  const creds=saitoCredentials();
  const res=await fetch(SAITO_API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...creds,...payload,action,device_info:collectDeviceInfo()})});
  if(res.ok&&binary)return await res.blob();
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.error){
    if(data.force_logout){sessionStorage.removeItem(SAITO_STORAGE_KEY);alert(data.error||"Account blocked.");location.replace("login.html");}
    const err=new Error(data.error||"Unable to process request.");err.status=res.status;throw err;
  }
  return data;
}
if(document.getElementById("loginBtn")){
  const emailEl=document.getElementById("email"),pwdEl=document.getElementById("password"),loginBtn=document.getElementById("loginBtn"),resetBtn=document.getElementById("forgotPwdBtn"),startBtn=document.getElementById("startTestBtn");
  const loginSection=document.getElementById("loginSection"),instructions=document.getElementById("instructionsSection");
  const msg=document.getElementById("loginMsg"),startMsg=document.getElementById("startMsg");
  let busy=false;
  sessionStorage.removeItem(SAITO_STORAGE_KEY);
  function showPassword(canReset){
    pwdEl.disabled=false;pwdEl.classList.remove("hidden");resetBtn.classList.toggle("hidden",!canReset);pwdEl.focus();
  }
  function lock(value){busy=value;loginBtn.disabled=value;resetBtn.disabled=value;startBtn.disabled=value;}
  async function login(reset=false){
    if(busy)return;
    const email=emailEl.value.trim(),password=pwdEl.disabled?"":pwdEl.value;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){msg.textContent="Enter a valid email address.";return;}
    lock(true);msg.textContent=reset?"Sending password…":"Checking…";
    try{
      const data=await saitoRequest(reset?"reset":"login",{email,password});
      if(data.need_password){
        pwdEl.value="";showPassword(data.can_reset_password===true);
        msg.textContent=data.emailed?"A password was sent to your email.":"Enter your password.";
        return;
      }
      if(!data.user||!password)throw new Error("Invalid login response.");
      sessionStorage.setItem(SAITO_STORAGE_KEY,JSON.stringify({email,password}));
      pwdEl.value="";
      if(data.show_instructions){loginSection.classList.add("hidden");instructions.classList.remove("hidden");}
      else location.replace("quiz.html");
    }catch(e){msg.textContent=e.message;}
    finally{lock(false);}
  }
  loginBtn.onclick=()=>login();resetBtn.onclick=()=>login(true);
  startBtn.onclick=async()=>{
    if(busy)return;
    lock(true);startMsg.textContent="Starting test…";
    try{await saitoRequest("start");location.replace("quiz.html");}
    catch(e){startMsg.textContent=e.message;}
    finally{lock(false);}
  };
  emailEl.addEventListener("input",()=>{pwdEl.value="";pwdEl.disabled=true;pwdEl.classList.add("hidden");resetBtn.classList.add("hidden");});
  for(const el of [emailEl,pwdEl])el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();login();}});
}
