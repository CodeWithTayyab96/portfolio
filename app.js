const $=id=>document.getElementById(id);
const durations={focus:25*60,short:5*60,long:15*60};
let mode='focus',left=durations.focus,total=left,timer=null,running=false;
let data=JSON.parse(localStorage.getItem('focusforge')||'{"sessions":[]}');
const save=()=>localStorage.setItem('focusforge',JSON.stringify(data));
function fmt(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function render(){
 $('clock').textContent=fmt(left);
 $('prog').style.strokeDashoffset=553*(1-left/total);
 document.title=fmt(left)+' - FocusForge';
 const today=new Date().toDateString();
 const mins=data.sessions.filter(s=>new Date(s.at).toDateString()===today).reduce((a,s)=>a+s.minutes,0);
 $('todayMin').textContent=mins; $('totalSessions').textContent=data.sessions.length;
 let streak=0,d=new Date();
 while(data.sessions.some(s=>new Date(s.at).toDateString()===d.toDateString())){streak++;d.setDate(d.getDate()-1)}
 $('streak').textContent=streak;
 const week=$('week');week.innerHTML='';
 for(let i=6;i>=0;i--){const day=new Date();day.setDate(day.getDate()-i);
  const m=data.sessions.filter(s=>new Date(s.at).toDateString()===day.toDateString()).reduce((a,s)=>a+s.minutes,0);
  const el=document.createElement('div');el.className='day';
  el.innerHTML=m+'m<div class="bar" style="height:'+Math.min(80,3+m)+'px"></div>'+day.toLocaleDateString(undefined,{weekday:'short'});
  week.appendChild(el)}
 $('history').innerHTML=data.sessions.slice(-6).reverse().map(s=>'<li>'+escapeHtml(s.task||'Focus session')+' - '+s.minutes+' min, '+new Date(s.at).toLocaleDateString()+'</li>').join('')||'<li>No sessions yet. Your first one starts above.</li>';
}
function escapeHtml(t){const d=document.createElement('div');d.textContent=t;return d.innerHTML}
function beep(){if(!$('sound').checked)return;const ctx=new (window.AudioContext||window.webkitAudioContext)();[660,880].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;o.connect(g);g.connect(ctx.destination);o.start(ctx.currentTime+i*.25);o.stop(ctx.currentTime+i*.25+.2)})}
function finish(){
 clearInterval(timer);running=false;$('start').textContent='Start focus';beep();
 if(mode==='focus'){data.sessions.push({task:$('task').value.trim(),minutes:Math.round(total/60),at:Date.now()});save();$('phase').textContent='Session saved. Take a break.'}
 else $('phase').textContent='Break over. Ready for the next one?';
 if(Notification&&Notification.permission==='granted')new Notification('FocusForge',{body:mode==='focus'?'Focus session complete.':'Break complete.'});
 render();
}
function toggle(){
 if(running){clearInterval(timer);running=false;$('start').textContent='Resume';$('phase').textContent='Paused';return}
 if(Notification&&Notification.permission==='default')Notification.requestPermission();
 running=true;$('start').textContent='Pause';$('phase').textContent=mode==='focus'?'Focusing: '+($('task').value.trim()||'one task'):'Rest. Look away from the screen.';
 timer=setInterval(()=>{left--;if(left<=0){left=0;render();finish()}else render()},1000);
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 document.querySelectorAll('[data-mode]').forEach(x=>x.classList.remove('active'));b.classList.add('active');
 mode=b.dataset.mode;clearInterval(timer);running=false;
 total=left=mode==='focus'?Math.max(5,Math.min(120,+$('custom').value||25))*60:durations[mode];
 $('start').textContent=mode==='focus'?'Start focus':'Start break';$('phase').textContent='Ready when you are';render();
});
$('custom').onchange=()=>{if(mode==='focus'&&!running){total=left=Math.max(5,Math.min(120,+$('custom').value||25))*60;render()}};
$('start').onclick=toggle;
$('reset').onclick=()=>{clearInterval(timer);running=false;left=total;$('start').textContent=mode==='focus'?'Start focus':'Start break';$('phase').textContent='Ready when you are';render()};
$('clear').onclick=()=>{if(confirm('Clear all FocusForge data on this browser?')){data={sessions:[]};save();render()}};
$('theme').onclick=()=>{document.body.classList.toggle('light');localStorage.setItem('ff-theme',document.body.className)};
if(localStorage.getItem('ff-theme')==='light')document.body.classList.add('light');
document.addEventListener('keydown',e=>{if(e.code==='Space'&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();toggle()}});
render();
