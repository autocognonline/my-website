"use strict";
const TOTAL_ITEMS=55;
const SPATIAL_ITEMS=new Set([1,3,8,13,16,20,23,25,27,30,33,37,42,43,47,51,52]);
const scoreEl=document.getElementById("scoreEl");
const attemptsEl=document.getElementById("attemptsEl");
const questionImg=document.getElementById("questionImg");
const statusEl=document.getElementById("status");
const answerInput=document.getElementById("answerInput");
const submitBtn=document.getElementById("submitBtn");
const prevBtn=document.getElementById("prevBtn");
const nextBtn=document.getElementById("nextBtn");
const darkModeBtn=document.getElementById("darkModeBtn");
const finishBtn=document.getElementById("finishBtn");
const spatialContainer=document.getElementById("spatialContainer");
const spatialCanvas=document.getElementById("spatialCanvas");
const rowsInput=document.getElementById("rowsInput");
const colsInput=document.getElementById("colsInput");
const resetCanvasBtn=document.getElementById("resetCanvasBtn");
const CELL_SIZE=40;
let user=null,current=0,busy=true,ready=false,imageVersion=0,imageURL=null,pdfURL=null,blocked=false;
let statusTimer,spatialGrid=[];
if(!nofratCredentials())location.replace("login.html");
if(localStorage.getItem("darkMode")==="enabled"){document.body.classList.add("dark-mode");darkModeBtn.textContent="Light Mode";}
function available(q){return user&&!user.solved_ids.includes(q)&&user.attempts[q-1]>0;}
function nextItem(from,forward=true){
  for(let step=1;step<=TOTAL_ITEMS;step++){
    const q=((from-1+(forward?step:-step)+TOTAL_ITEMS*2)%TOTAL_ITEMS)+1;
    if(available(q))return q;
  }
  return null;
}
function controls(){
  const nav=!!user&&!busy&&!blocked&&!user.finished;
  const submit=nav&&user.paid&&ready&&available(current);
  submitBtn.disabled=!submit;answerInput.disabled=!submit;
  for(const e of [rowsInput,colsInput,resetCanvasBtn])e.disabled=!submit;
  spatialCanvas.setAttribute("aria-disabled",String(!submit));
  prevBtn.disabled=!nav;nextBtn.disabled=!nav;finishBtn.disabled=!nav||!user.paid;
  scoreEl.textContent="Score: "+(user?.score??0);
  attemptsEl.textContent="Attempts left: "+(user?.attempts[current-1]??"");
}
function status(message,color="",duration=0){
  clearTimeout(statusTimer);statusEl.style.color=color;statusEl.textContent=message;
  if(duration)statusTimer=setTimeout(()=>{statusEl.textContent="";},duration);
}
function sync(data){
  const u=data?.user;
  if(!u||!Array.isArray(u.attempts)||u.attempts.length!==TOTAL_ITEMS||!u.attempts.every(n=>Number.isInteger(n)&&n>=0&&n<=3)||!Array.isArray(u.solved_ids)||!u.solved_ids.every(n=>Number.isInteger(n)&&n>=1&&n<=TOTAL_ITEMS)||!Number.isInteger(u.score)||typeof u.paid!=="boolean"||typeof u.finished!=="boolean")throw new Error("Invalid progress response.");
  if(user&&(user.solved_ids.some(q=>!u.solved_ids.includes(q))||u.attempts.some((n,i)=>n>user.attempts[i])||(user.finished&&!u.finished)))throw new Error("Progress changed unexpectedly.");
  user=u;controls();
}
function requireReload(message){
  blocked=true;ready=false;++imageVersion;
  status((message?message+" ":"")+"Please reload to confirm your progress.","crimson");controls();
}
function drawSpatialGrid(){
  const ctx=spatialCanvas.getContext("2d");
  ctx.clearRect(0,0,spatialCanvas.width,spatialCanvas.height);
  ctx.strokeStyle="#888";
  for(let r=0;r<spatialGrid.length;r++)for(let c=0;c<spatialGrid[r].length;c++){
    ctx.fillStyle=spatialGrid[r][c]?"#000":"#fff";
    ctx.fillRect(c*CELL_SIZE,r*CELL_SIZE,CELL_SIZE,CELL_SIZE);
    ctx.strokeRect(c*CELL_SIZE,r*CELL_SIZE,CELL_SIZE,CELL_SIZE);
  }
}
function resetGrid(){
  const rows=Math.min(6,Math.max(1,Math.trunc(Number(rowsInput.value)||1)));
  const cols=Math.min(12,Math.max(1,Math.trunc(Number(colsInput.value)||1)));
  rowsInput.value=rows;colsInput.value=cols;
  spatialGrid=Array.from({length:rows},()=>Array(cols).fill(0));
  spatialCanvas.width=cols*CELL_SIZE;spatialCanvas.height=rows*CELL_SIZE;
  drawSpatialGrid();
}
for(const el of [rowsInput,colsInput])el.addEventListener("change",()=>{if(!submitBtn.disabled)resetGrid();});
resetCanvasBtn.onclick=()=>{if(!submitBtn.disabled)resetGrid();};
function toggleCell(e){
  if(submitBtn.disabled||!SPATIAL_ITEMS.has(current)||!spatialGrid.length)return;
  const rect=spatialCanvas.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const r=Math.floor((e.clientY-rect.top)*spatialGrid.length/rect.height);
  const c=Math.floor((e.clientX-rect.left)*spatialGrid[0].length/rect.width);
  if(r>=0&&r<spatialGrid.length&&c>=0&&c<spatialGrid[0].length){spatialGrid[r][c]^=1;drawSpatialGrid();}
}
spatialCanvas.addEventListener("click",toggleCell);
spatialCanvas.addEventListener("contextmenu",e=>{e.preventDefault();toggleCell(e);});
function serializeSpatialAnswer(){
  return spatialGrid[0].length+"x"+spatialGrid.length+":"+spatialGrid.map(row=>row.join("")).join("");
}
async function loadImage(q){
  if(!available(q)||blocked||user.finished)return;
  current=q;ready=false;answerInput.value="";questionImg.style.visibility="hidden";
  const spatial=SPATIAL_ITEMS.has(q);
  spatialContainer.style.display=spatial?"flex":"none";answerInput.style.display=spatial?"none":"block";
  if(spatial)resetGrid();
  const version=++imageVersion;
  if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}
  controls();
  try{
    const blob=await nofratRequest("image",{item:q},true);
    if(version!==imageVersion||user.finished||blocked)return;
    if(blob.type!=="image/jpeg")throw new Error("Invalid image.");
    imageURL=URL.createObjectURL(blob);questionImg.src=imageURL;
    await questionImg.decode();
    if(version!==imageVersion||user.finished||blocked)return;
    ready=true;questionImg.style.visibility="";controls();
    if(!submitBtn.disabled&&!spatial)answerInput.focus();
    if(!user.paid)status("Preview mode. Payment is required to submit answers or finish.");
  }catch(e){if(version===imageVersion&&!blocked){status(e.message||"Unable to load item. Navigate again.","crimson");controls();}}
}
async function refresh(){
  sync(await nofratRequest("progress"));
  if(!user.started&&!user.finished){location.replace("login.html");return;}
  if(user.finished){await finalResults();return;}
  const q=nextItem(0);
  if(q===null){if(user.paid)await finish();else status("No answerable items remain. Payment is required to finish.");return;}
  await loadImage(q);
}
async function navigate(forward){
  if(busy||blocked||!user||user.finished)return;
  const q=nextItem(current,forward);
  if(q!==null){status("");await loadImage(q);}
  else if(user.paid)await finish();
}
prevBtn.onclick=()=>navigate(false);nextBtn.onclick=()=>navigate(true);
async function submit(){
  if(submitBtn.disabled||!available(current))return;
  let answer=answerInput.value;
  if(SPATIAL_ITEMS.has(current)){
    if(!spatialGrid.some(row=>row.includes(1))){status("Please enter an answer.","crimson",2000);return;}
    answer=serializeSpatialAnswer();
  }
  if(!answer.trim())return;
  const q=current,expected=user.attempts[q-1];
  busy=true;controls();status("");
  try{
    const data=await nofratRequest("answer",{item:q,answer,expected_remaining:expected});
    if(typeof data.correct!=="boolean")throw new Error("Unexpected answer response.");
    sync(data);
    if(data.correct?(!user.solved_ids.includes(q)||user.attempts[q-1]!==expected):(user.attempts[q-1]!==expected-1||user.solved_ids.includes(q)))throw new Error("Unable to confirm submission.");
    answerInput.value="";
    status(data.correct?"Correct":user.attempts[q-1]===0?"Incorrect — no attempts left for this item.":"Incorrect",data.correct?"#2a7a2a":"crimson");
    if(user.finished){await new Promise(r=>setTimeout(r,700));await finalResults();return;}
    if(!available(q)){
      await new Promise(r=>setTimeout(r,700));
      const next=nextItem(q);
      if(next===null){await finish();return;}
      status("");await loadImage(next);
    }
  }catch(e){
    if(e.status===400)status(e.message,"crimson");
    else if(e.status===403){try{sync(await nofratRequest("progress"));status(e.message,"crimson");if(user.finished)await finalResults();}catch{requireReload(e.message);}}
    else requireReload(e.message);
  }finally{busy=false;controls();if(!submitBtn.disabled&&!SPATIAL_ITEMS.has(current))answerInput.focus();}
}
submitBtn.onclick=submit;
answerInput.addEventListener("keydown",e=>{if(e.key==="Enter")submit();});
async function finish(){
  if(!user?.paid||user.finished||blocked)return;
  busy=true;controls();
  try{
    sync(await nofratRequest("finish"));
    if(!user.finished)throw new Error("Unable to confirm completion.");
    await finalResults();
  }catch(e){requireReload(e.message);}
  finally{busy=false;controls();}
}
finishBtn.onclick=()=>{if(!finishBtn.disabled&&confirm("Are you sure you want to finish the test?\nOnce submitted, you won't be able to continue working on it."))finish();};
darkModeBtn.onclick=()=>{document.body.classList.toggle("dark-mode");const dark=document.body.classList.contains("dark-mode");localStorage.setItem("darkMode",dark?"enabled":"disabled");darkModeBtn.textContent=dark?"Light Mode":"Dark Mode";};
async function finalResults(){
  ++imageVersion;ready=false;controls();
  if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}
  document.getElementById("videoSection")?.remove();
  const root=document.querySelector(".container");
  root.innerHTML="<h2>Test Completed</h2><p><strong>Raw score:</strong> <span id='finalScore'></span></p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id='finalIQ'>Loading…</span></p><p id='normStatus'></p><button id='certButton' type='button'>Show Certificate</button><div id='result' style='margin-top:20px'></div>";
  document.getElementById("finalScore").textContent=user.score+" / "+TOTAL_ITEMS;
  const cert=document.getElementById("certButton");
  cert.disabled=!user.paid||!user.certificate;
  cert.onclick=async()=>{
    cert.disabled=true;
    const result=document.getElementById("result");result.textContent="Certificate is being generated…";
    try{
      const pdf=await nofratRequest("certificate",{},true);
      if(pdf.type!=="application/pdf")throw new Error("Invalid certificate.");
      if(pdfURL)URL.revokeObjectURL(pdfURL);
      pdfURL=URL.createObjectURL(pdf);
      const frame=document.createElement("iframe");frame.src=pdfURL;frame.title="NOFRAT score certificate";frame.style.cssText="width:100%;height:600px;border:1px solid #ccc;";
      const link=document.createElement("a");link.href=pdfURL;link.download="NOFRAT_Certificate.pdf";link.textContent="Download PDF";
      result.replaceChildren(link,frame);
    }catch(e){result.textContent=e.message||"Certificate unavailable.";}
    finally{cert.disabled=false;}
  };
  try{
    const r=await nofratRequest("result");
    document.getElementById("finalIQ").textContent=user.score===55?r.iq+" or higher":String(r.iq);
    document.getElementById("normStatus").textContent=r.normStatus+" norm used.";
  }catch{document.getElementById("finalIQ").textContent="Unavailable";}
}
window.addEventListener("pagehide",()=>{if(imageURL)URL.revokeObjectURL(imageURL);if(pdfURL)URL.revokeObjectURL(pdfURL);});
controls();
if(nofratCredentials())refresh().catch(e=>requireReload(e.message)).finally(()=>{busy=false;controls();});
