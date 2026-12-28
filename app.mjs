// SPDX-License-Identifier: GPL-3.0-only
const $=id=>document.getElementById(id),text=(k,t)=>$(k).textContent=t;
const deep=document.documentElement.dataset.model==='R800';
const all=deep?[9,35,59]:[1,5,9,14,19,23,26,30,35,39,43,47,49,53,56,59,62,66,68,69,71];
const modes={normal:[5,9,14,19,26,30,35,43,49,53,59,66],quick:[9,35,59],all};
const take=()=>$('group').value==='pick'?[+$('which').value]:modes[$('group').value];
const phase=j=>j<25?0:j<49?1:2, name=j=>['開局','中盤','後盤'][phase(j)];
const seconds=n=>n==null?'—':(n/1000).toFixed(n<1000?3:2)+' 秒';
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
function med(a){if(!a.length)return null;let b=[...a].sort((x,y)=>x-y);return (b[(a.length-1)>>1]+b[a.length>>1])/2}
const ok=x=>x.match&&(deep||x.err<=.002);
let worker,mode,ready=[],rows=[],hands,active=false,timer,watch,start,init,warm,hidden=false,attempted=false,reason='',prior='',runState='';
const label=()=>mode==='gpu'?'WebGPU 優先':'WASM · CPU';
const show=t=>{$('note').hidden=!t;text('note',t)};
function chart(){
 const total=rows.map(r=>r.total),hi=Math.max(1,...total);
 text('scale',total.length?'最高 '+seconds(hi):'秒');
 const bars=hands.map((j,i)=>{
  const d=document.createElement('i'),r=rows[i];
  if(!r&&i===rows.length&&active)d.className='active';
  if(r){
   const b=document.createElement('b');b.style.height=Math.max(2,100*r.total/hi)+'%';
   if(r.via==='exact')b.className='exact';
   d.append(b);d.title='第 '+j+' 手 · '+seconds(r.total);
  }return d;
 });
 $('bars').replaceChildren(...bars);
 Array.from($('stages').children).forEach((e,k)=>e.textContent=seconds(med(rows.filter(x=>phase(x.j)===k).map(x=>x.total))));
 $('rail').style.width=100*rows.length/hands.length+'%';text('steps',rows.length+' / '+hands.length);
 text('typical',total.length?seconds(med(total)).split(' ')[0]:'—');
 text('avg',total.length?seconds(avg(total)):'—');text('slow',total.length?seconds(hi):'—');
 text('match',rows.length?rows.filter(r=>r.match).length+' / '+rows.length:'—');
 $('copy').disabled=!rows.length||active;
 if(!rows.length){$('rows').innerHTML='<tr><td colspan="6" class="empty">開始後，這裡會逐手顯示實測時間。</td></tr>';return}
 $('rows').replaceChildren(...rows.map(r=>{
   const tr=document.createElement('tr');
   const vals=deep?[r.j+' · '+r.tile,r.sim+' 次',r.n,r.visits,seconds(r.total),r.match?'一致':'不同']:[r.j+' · '+r.tile,r.via==='exact'?'精算':r.n+' / '+r.count,r.policy?seconds(r.policy):'—',r.value?seconds(r.value):'—',seconds(r.total),ok(r)?'一致':r.match?'估值差異':'不同'];
   vals.forEach((v,i)=>{const d=document.createElement('td');d.textContent=v;if(i===2||i===3)d.className='more';if(i===5&&!ok(r))d.className='fail';tr.append(d)});
   return tr
 }));
}
function setBusy(on){
 active=on;for(const id of ['which','group','mode'])$(id).disabled=on;
 $('start').classList.toggle('stop',on);text('buttonLabel',on?'停止測試':rows.length?'再測一次':'開始測速');
 $('start').firstElementChild.textContent=on?'■':'▶';
 if(!on){clearTimeout(watch);clearInterval(timer);text('running','')}
}
function clear(){
 rows=[];hands=take();$('one').hidden=$('group').value!=='pick';$('output').hidden=true;
 text('state','準備就緒');text('init','—');text('warm','—');text('backend','尚未啟動');
 show('');setBusy(false);chart()
}
function terminate(){if(worker)worker.terminate();worker=null;ready=[];clearTimeout(watch)}
function stop(message){
 runState=message;setBusy(false);text('state',message);chart();
 const warnings=[reason,hidden?'測試時曾切換分頁，時間可能偏長。':'',rows.some(r=>!ok(r))?'有答案或估值不同，請保留結果供核對。':''].filter(Boolean);
 if(warnings.length)show(warnings.join(' '));
}
function fail(message){
 terminate();
 if(mode==='gpu'){
   reason='WebGPU 未能完成，已改用 WASM 從頭測量。原因：'+message;
   attempted=true;rows=[];show(reason);chart();launch('cpu')
 }else{
   reason=(reason?reason+' ':'')+'無法完成：'+message+'。請確認連線後用 Safari 重新整理。';
   stop('測試中斷')
 }
}
function guard(){clearTimeout(watch);watch=setTimeout(()=>fail('單一步驟等候逾時'),mode==='gpu'?100000:180000)}
function launch(engine){
 if(worker&&mode!==engine)terminate();
 mode=engine;text('backend',label());text('state','準備測試…');
 text('init',worker?'已載入':'—');text('warm',worker?'已暖機':'—');init=null;warm=null;
 try{
  if(!worker)worker=new Worker(new URL(deep?'./rbench.mjs':'./bench.mjs',import.meta.url),{type:'module'});
  const w=worker;
  w.onerror=e=>{if(w===worker&&active)fail(e.message||'無法啟動測試核心')};
  w.onmessage=({data:d})=>{
   if(w!==worker||!active)return;
   guard();
   switch(d.kind){
    case 'stage':text('state',d.description);break;
    case 'ready':
     init=d.init;warm=d.warm;ready=[init,warm];
     text('init',seconds(init));text('warm',seconds(warm));break;
    case 'turn':text('state',name(d.j)+' · 正在算第 '+d.j+' 手');break;
    case 'progress':
     text('state','第 '+d.j+' 手 · '+seconds(d.elapsed));text('steps',d.used+' / '+d.budget);
     $('rail').style.width=(rows.length+d.used/d.budget)/hands.length*100+'%';break;
    case 'result':rows.push(d.r);chart();break;
    case 'failure':fail(d.message);break;
    case 'done':stop('測試完成');break;
   }
  };
  guard();worker.postMessage({hands,mode});
 }catch(e){fail(e.message)}
}
$('start').onclick=()=>{
 if(active){terminate();stop('已停止 · 部分結果');return}
 clear();hidden=false;reason='';setBusy(true);chart();
 start=performance.now();timer=setInterval(()=>text('running','經過 '+Math.floor((performance.now()-start)/1000)+' 秒'),500);
 const auto=$('mode').value==='auto';
 if(auto&&attempted){reason='這個分頁上次未能使用 WebGPU，目前使用 WASM。重新整理可再試 GPU。';show(reason)}
 launch(auto&&!attempted?'gpu':'cpu');
};
function report(){
 const stats=rows.map(r=>r.total);
 if(deep)return ['Bocage R800 ｜ '+label()+' ｜ '+runState+' '+rows.length+'/'+hands.length,
 '中位 '+seconds(med(stats))+'，平均 '+seconds(avg(stats))+'，最慢 '+seconds(Math.max(...stats)),
 '載入 '+$('init').textContent+'，暖機 '+$('warm').textContent,$('note').hidden?'':$('note').textContent,
 '手數 / 耗時 / 搜尋次數 / 合法手 / 首選票數 / 電腦版核對',
 ...rows.map(r=>[r.j,seconds(r.total),r.sim,r.n,r.visits,r.match?'一致':'不同'].join(' · '))].filter(Boolean).join('\n');
 return ['Bocage V · 01 ｜ '+label()+' ｜ '+runState+' '+rows.length+'/'+hands.length,
 '中位 '+seconds(med(stats))+'，平均 '+seconds(avg(stats))+'，最慢 '+seconds(Math.max(...stats)),
 '同手 '+rows.filter(r=>r.match).length+'/'+rows.length+'，載入 '+$('init').textContent+'，暖機 '+$('warm').textContent,
 $('note').hidden?'':$('note').textContent,'手數 / 總耗時 / 提案 ms / 複核 ms / 精算 ms / 參考核對',
 ...rows.map(r=>[r.j,seconds(r.total),r.policy.toFixed(1),r.value.toFixed(1),r.proof.toFixed(1),ok(r)?'OK':'不同'].join(' · '))].filter(Boolean).join('\n');
}
$('copy').onclick=async()=>{
 if(!rows.length)return;const s=report();
 try{await navigator.clipboard.writeText(s);text('running','結果已複製')}
 catch{$('output').hidden=false;$('output').value=s;$('output').select();text('running','請長按文字複製')}
};
for(const j of all)$('which').add(new Option('第 '+j+' 手 · '+(j>=68?'精算':name(j)),j));
$('which').value=deep?'9':'35';
for(const key of ['mode','group','which'])$(key).onchange=clear;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)hidden=true});
clear();
