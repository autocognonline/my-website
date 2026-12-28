"use strict";
const TOTAL_ITEMS=30,SPATIAL_ITEMS=new Set([4,7,15,24,27,30]);
const el=id=>document.getElementById(id);
const scoreEl=el("scoreEl"),attemptsEl=el("attemptsEl"),questionImg=el("questionImg"),answerInput=el("answerInput"),submitBtn=el("submitBtn"),prevBtn=el("prevBtn"),nextBtn=el("nextBtn"),finishBtn=el("finishBtn");
const spatialContainer=el("spatialContainer"),canvas=el("spatialCanvas"),rowsInput=el("rowsInput"),colsInput=el("colsInput"),resetBtn=el("resetCanvasBtn"),statusEl=el("status");
let user=null,current=0,busy=true,ready=false,blocked=false,version=0,imageURL=null,pdfURL=null,grid=[];
let finishTimer=null;
const credentials=saitoCredentials();
if(!credentials)location.replace("login.html");
function available(q){return !!user&&!user.solved_ids.includes(q)&&user.attempts[q-1]>0;}
function nextItem(from,forward=true){
  for(let step=1;step<=TOTAL_ITEMS;step++){
    const q=((from-1+(forward?step:-step)+TOTAL_ITEMS*2)%TOTAL_ITEMS)+1;
    if(available(q))return q;
  }
  return null;
}
function canNavigate(){return !!user&&!busy&&!blocked&&!user.finished;}
function canSubmit(){return canNavigate()&&ready&&available(current);}
function canFinish(){return nextItem(0)===null||Date.now()-Date.parse(user.start)>=15*60000;}
function controls(){
  const nav=canNavigate(),submit=canSubmit();
  prevBtn.disabled=!nav;nextBtn.disabled=!nav;finishBtn.disabled=!nav||!canFinish();
  [submitBtn,answerInput,rowsInput,colsInput,resetBtn].forEach(x=>x.disabled=!submit);
  scoreEl.textContent="Score: "+(user?.score??0);
  attemptsEl.textContent="Attempts left: "+(user?.attempts[current-1]??"");
}
let statusTimer = null;

function status(message, color = "") {
    clearTimeout(statusTimer);

    statusEl.textContent = message;
    statusEl.style.color = color;

    if (message && !blocked) {
        statusTimer = setTimeout(() => {
            statusEl.textContent = "";
        }, 1500);
    }
}
function sync(data){
  const u=data?.user;
  if(!u||!Array.isArray(u.attempts)||u.attempts.length!==TOTAL_ITEMS||!u.attempts.every(n=>Number.isInteger(n)&&n>=0&&n<=3)||!Array.isArray(u.solved_ids)||!u.solved_ids.every(n=>Number.isInteger(n)&&n>=1&&n<=TOTAL_ITEMS)||!Number.isInteger(u.score)||typeof u.finished!=="boolean")throw new Error("Invalid progress response.");
  user=u;controls();
}
function requireReload(message){blocked=true;ready=false;++version;status((message?message+" ":"")+"Please reload to confirm your progress.","crimson");controls();}
function draw(){
  if(!grid.length)return;
  const rows=grid.length,cols=grid[0].length;
  const size=Math.min(48,Math.floor(360/cols));
  canvas.width=cols*size;canvas.height=rows*size;
  const ctx=canvas.getContext("2d");
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    ctx.fillStyle=grid[r][c]?"#000":"#fff";ctx.fillRect(c*size,r*size,size,size);
    ctx.strokeStyle="#777";ctx.strokeRect(c*size,r*size,size,size);
  }
}
function resetGrid(){
  const limit=(v,max)=>Math.max(1,Math.min(max,Math.trunc(Number(v))||1));
  const r=limit(rowsInput.value,6),c=limit(colsInput.value,12);
  rowsInput.value=r;colsInput.value=c;grid=Array.from({length:r},()=>Array(c).fill(0));draw();
}
for(const input of [rowsInput,colsInput])input.addEventListener("change",()=>{if(canSubmit())resetGrid();});
resetBtn.onclick=()=>{if(canSubmit())resetGrid();};
function toggleCell(e){
  if(!canSubmit()||!SPATIAL_ITEMS.has(current)||!grid.length)return;
  const rect=canvas.getBoundingClientRect();
  const x=e.clientX-rect.left-canvas.clientLeft,y=e.clientY-rect.top-canvas.clientTop;
  const c=Math.floor(x/canvas.clientWidth*grid[0].length),r=Math.floor(y/canvas.clientHeight*grid.length);
  if(r>=0&&r<grid.length&&c>=0&&c<grid[0].length){grid[r][c]^=1;draw();}
}
canvas.addEventListener("click",toggleCell);
canvas.addEventListener("contextmenu",e=>{e.preventDefault();toggleCell(e);});
function matrixAnswer(){return grid[0].length+"x"+grid.length+":"+grid.map(row=>row.join("")).join("");}
async function loadImage(q){
  if(!available(q)||blocked||user.finished)return;
  current=q;ready=false;answerInput.value="";questionImg.style.visibility="hidden";
  spatialContainer.style.display=SPATIAL_ITEMS.has(q)?"flex":"none";
  answerInput.style.display=SPATIAL_ITEMS.has(q)?"none":"block";
  if(SPATIAL_ITEMS.has(q))resetGrid();
  const v=++version;
  if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}
  controls();
  try{
    const blob=await saitoRequest("image",{item:q},true);
    if(v!==version||user.finished||blocked)return;
    if(blob.type!=="image/jpeg")throw new Error("Invalid image.");
    imageURL=URL.createObjectURL(blob);questionImg.src=imageURL;await questionImg.decode();
    if(v!==version||user.finished||blocked)return;
    ready=true;questionImg.style.visibility="";controls();
  }catch(e){if(v===version&&!blocked){status(e.message||"Unable to load image.","crimson");controls();}}
}
async function navigate(forward){if(!canNavigate())return;const q=nextItem(current,forward);if(q!==null){status("");await loadImage(q);}else await finish();}
prevBtn.onclick=()=>navigate(false);nextBtn.onclick=()=>navigate(true);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function submit(){
  if(!canSubmit())return;
  const q=current,expected=user.attempts[q-1],spatial=SPATIAL_ITEMS.has(q);
  if(spatial&&!grid.some(row=>row.includes(1))){status("Please enter an answer.","crimson");return;}
  const answer=spatial?matrixAnswer():answerInput.value;
  if(!answer.trim())return;
  busy=true;controls();status("");
  try{
    const data=await saitoRequest("answer",{item:q,answer,expected_remaining:expected});
    if(typeof data.correct!=="boolean")throw new Error("Unexpected answer response.");
    sync(data);
    if(data.correct?(!user.solved_ids.includes(q)||user.attempts[q-1]!==expected):(user.solved_ids.includes(q)||user.attempts[q-1]!==expected-1))throw new Error("Unable to confirm submission.");
    answerInput.value="";
    status(data.correct?"Correct":user.attempts[q-1]===0?"Incorrect — no attempts left for this item.":"Incorrect",data.correct?"#2a7a2a":"crimson");
    if(user.finished){await delay(1500);await finalResults();return;}
    if(!available(q)){
      await delay(1500);const next=nextItem(q);
      if(next===null){await finish();return;}
      status("");await loadImage(next);
    }
  }catch(e){if(e.status===400||e.status===403)status(e.message,"crimson");else requireReload(e.message);}
  finally{busy=false;controls();}
}
submitBtn.onclick=submit;
answerInput.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();submit();}});
async function finish(){
  if(!user||user.finished||blocked)return;
  busy=true;controls();
  try{sync(await saitoRequest("finish"));if(!user.finished)throw new Error("Unable to confirm completion.");await finalResults();}
  catch(e){if(e.status===403)status(e.message,"crimson");else requireReload(e.message);}
  finally{busy=false;controls();}
}
finishBtn.onclick=()=>{if(!finishBtn.disabled&&confirm("Are you sure you want to finish the test?\nOnce submitted, you won't be able to continue working on it."))finish();};
async function finalResults(){
  ++version;ready=false;controls();clearInterval(finishTimer);
  if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}
  const root=document.querySelector(".container");
  root.innerHTML="<h2>Test Completed</h2><p><strong>Raw score:</strong> <span id='finalScore'></span></p><p><strong>Estimated IQ (Wechsler Scale):</strong> <span id='finalIQ'>Loading…</span></p><p id='normStatus'></p><p>Authenticated members can generate a score certificate.</p><button id='certButton'>Generate Certificate</button><div id='result'></div><p>Thank you for your participation in the project.</p>";
  el("finalScore").textContent=user.score+" / "+TOTAL_ITEMS;
  const cert=el("certButton"),resultEl=el("result");
  cert.onclick=async()=>{
    cert.disabled=true;resultEl.textContent="Generating certificate…";
    try{
      const pdf=await saitoRequest("certificate",{},true);
      if(pdf.type!=="application/pdf")throw new Error("Invalid certificate.");
      if(pdfURL)URL.revokeObjectURL(pdfURL);pdfURL=URL.createObjectURL(pdf);
      const link=document.createElement("a");link.href=pdfURL;link.download="SAITO_Certificate.pdf";link.textContent="Download PDF";
      const frame=document.createElement("iframe");frame.src=pdfURL;frame.title="SAITO score certificate";frame.style.cssText="width:100%;height:600px;border:1px solid #ccc;";
      resultEl.replaceChildren(link,frame);
    }catch(e){resultEl.textContent=e.message;}
    finally{cert.disabled=false;}
  };
  try{const r=await saitoRequest("result");el("finalIQ").textContent=user.score===TOTAL_ITEMS?r.iq+" or higher":String(r.iq);el("normStatus").textContent=r.normStatus+" norm used.";}
  catch{el("finalIQ").textContent="Unavailable";}
}
async function refresh(){
  sync(await saitoRequest("progress"));
  if(user.finished){await finalResults();return;}
  if(!user.start){location.replace("login.html");return;}
  finishTimer=setInterval(controls,1000);
  const q=nextItem(0);
  if(q===null){await finish();return;}
  await loadImage(q);
}
window.addEventListener("pagehide",()=>{clearInterval(finishTimer);if(imageURL)URL.revokeObjectURL(imageURL);if(pdfURL)URL.revokeObjectURL(pdfURL);});
controls();
if(credentials)refresh().catch(e=>requireReload(e.message)).finally(()=>{busy=false;controls();});
