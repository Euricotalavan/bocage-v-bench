// SPDX-License-Identifier: GPL-3.0-only
// Numeric V benchmark. API accepts a single observation, never a hidden tile sequence.
import {loadCcarcassonne,AWAIT_MOVE,AWAIT_DRAW,OVER,SOLVED,PROVEN_WIN,PROVEN_LOSS} from './engine/ccarcassonne.mjs';
const now=()=>performance.now();
export async function openV(mode,notice) {
 const gpu=mode==='gpu';
 if(gpu){
  if(!self.isSecureContext||!navigator.gpu)throw Error('瀏覽器沒有提供 WebGPU');
  if(!(await navigator.gpu.requestAdapter()))throw Error('找不到可用的 GPU');
 }
 const file=async(path,as)=>{const r=await fetch(path);if(!r.ok)throw Error(path+' · HTTP '+r.status);return r[as]()};
 notice('載入完整模型與運算引擎');
 const [cc,ort,meta,bytes]=await Promise.all([loadCcarcassonne(),
   gpu?import('./ort/ort.webgpu.min.mjs'):import('./ort/ort.wasm.min.mjs'),
   file('./net/sharakussonne.json','json'),file('./net/sharakussonne.onnx','arrayBuffer')]);
 if(cc.fingerprint!==meta.observation_fingerprint||cc.rulesVersion!==meta.rules_version||bytes.byteLength!==29606414)throw Error('模型與引擎版本不符');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!=='f6d6f4185fe11eb677153903d34b1501889c14ebff6612ee8f9b0a944d4c1f3d')throw Error('模型未完整下載');
 ort.env.wasm.numThreads=1;
 ort.env.wasm.proxy=false;
 ort.env.wasm.wasmPaths=new URL('./ort/',import.meta.url).href;
 notice('初始化 '+(gpu?'WebGPU':'WASM')+' 運算');
 const net=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:gpu?['webgpu','wasm']:['wasm'],graphOptimizationLevel:'all'});
 const enc=new cc.Observer();
 // Remove only masked padding, not positions, candidates or features. Use the same width in a batch.
 async function forward(states,head){
   const n=states.length;
   const t=Math.max(...states.map(g=>enc.encode(g,0,16).t));
   const tokens=new Float32Array(n*t*88),coords=new Int32Array(n*t*2),nt=new Int32Array(n),globals=new Float32Array(n*60);
   let ids;
   for(let i=0;i<n;i++){
     const b=enc.encode(states[i],0,t);
     if(b.t!==t)throw Error('輸入維度不符');
     tokens.set(b.tokens,i*t*88);coords.set(b.coords,i*t*2);nt[i]=b.nTokens[0];globals.set(b.globals,i*60);
     if(head==='policy')ids=b.legalIds.slice();
   }
   const result=await net.run({tokens:new ort.Tensor('float32',tokens,[n,t,88]),
    coords:new ort.Tensor('int32',coords,[n,t,2]),n_tokens:new ort.Tensor('int32',nt,[n]),
    globals:new ort.Tensor('float32',globals,[n,60])},[head]);
   const values=result[head].data.slice();result[head].dispose?.();
   if(!values.length||!values.every(Number.isFinite))throw Error('模型回傳無效數值');
   return {values,ids};
 }
 async function select(g) {
   const start=now(),s=g.info(),left=s.remaining.reduce((a,b)=>a+b,0),moves=g.legalMoves();
   if(s.phase!==AWAIT_MOVE||!moves.length)throw Error('無法辨識這個測試盤面');
   let proof=0;
   if(left<=3){
     const p=cc.solve(g,{maxNodes:left<=2?2600000:350000,exact:true,scoreDiff:true});proof=now()-start;
     if([PROVEN_WIN,PROVEN_LOSS,SOLVED].includes(p.status)){
       if(!moves.includes(p.bestMove))throw Error('精算結果不合法');
       return {pick:p.bestMove,check:p.winProb,via:'exact',n:0,total:now()-start,policy:0,value:0,proof};
     }
   }
   const {values:logits,ids}=await forward([g],'policy');
   if(ids.length!==moves.length||!ids.every(id=>id>=0&&id<logits.length))throw Error('候選數量不符');
   const order=Array.from(moves,(_,i)=>i).sort((a,b)=>logits[ids[b]]-logits[ids[a]]||a-b).slice(0,8);
   const mid=now(),kids=[],map=[],score=[];
   try{
     for(const i of order){
       const child=g.copy();kids.push(child);child.apply(moves[i]);
       if(child.phase===OVER)score[i]=child.winner()===s.player?20:-20;
       else if(child.phase===AWAIT_DRAW)map.push([i,child]);
       else throw Error('落子後狀態錯誤');
     }
     if(map.length){
       const {values}=await forward(map.map(r=>r[1]),'value');
       if(values.length!==map.length)throw Error('估值筆數不符');
       map.forEach(([i],k)=>score[i]=-values[k]);
     }
   }finally{for(const child of kids)child.free()}
   const best=order.reduce((m,i)=>score[i]>score[m]?i:m),end=now();
   return {pick:moves[best],check:1/(1+Math.exp(-score[best])),n:order.length,via:'net',
           total:end-start,policy:mid-start-proof,value:end-mid,proof};
 }
 return {cc,net,ort,search:meta.search,select,close:async()=>{enc.free();await net.release()}};
}
