// SPDX-License-Identifier: GPL-3.0-only
// Single-position R800. All observations come from the search engine's own simulated draws.
import {AWAIT_MOVE} from './engine/ccarcassonne.mjs';
export async function search800(v,g,progress=()=>{}){
 const start=performance.now();
 const {cc,net,ort,search}=v;
 const moves=g.legalMoves(),legal=new Set(moves);
 if(g.phase!==AWAIT_MOVE||!moves.length||!search.root_expand_all||search.token_multiple!==32)throw Error('搜尋規格或盤面不符');
 const budget=Math.max(800,moves.length);
 const s=new cc.SearchSession({slots:1,leafBatch:8,tokenMultiple:search.token_multiple,rootExpandAll:true,symMode:'search'});
 let evaluated=0,batches=0,netMs=0,prior=0,last=-Infinity;
 try{
  s.setRoot(0,g,800,{seed:0,noise:false});
  while(!s.allDone()){
   const b=s.collect(),{n,t}=b;
   if(!n){s.apply(new Float32Array(),new Float32Array())}
   else{
    const tick=performance.now();
    // Slice all views before asynchronously evaluating. Engine memory is owned by WASM.
    const ids=b.legalIds.slice(),off=b.legalOffsets.slice();
    const feeds={
     tokens:new ort.Tensor('float32',b.tokens.slice(),[n,t,88]),
     coords:new ort.Tensor('int32',b.coords.slice(),[n,t,2]),
     n_tokens:new ort.Tensor('int32',b.nTokens.slice(),[n]),
     globals:new ort.Tensor('float32',b.globals.slice(),[n,60])
    };
    const out=await net.run(feeds,['policy','value']);
    try{
     const raw=out.policy.data,val=out.value.data;
     if(val.length!==n||raw.length!==n*t*56)throw Error('網路輸出維度錯誤');
     netMs+=performance.now()-tick;
     // Match Network.evaluate: per-row softmax over legal IDs only; use doubles before the final float32 conversion.
     const p=new Float32Array(ids.length),weights=new Float64Array(ids.length),values=new Float32Array(n);
     for(let k=0;k<n;k++){
      const a=off[k],z=off[k+1],base=k*t*56;
      let hi=-Infinity,sum=0;
      for(let i=a;i<z;i++)hi=Math.max(hi,raw[base+ids[i]]);
      for(let i=a;i<z;i++)sum+=weights[i]=Math.exp(raw[base+ids[i]]-hi);
      if((a!==z&&!(sum>0))||!Number.isFinite(val[k]))throw Error('網路估值無效');
      for(let i=a;i<z;i++)p[i]=weights[i]/sum;
      values[k]=2/(1+Math.exp(-val[k]))-1;
     }
     s.apply(p,values);evaluated+=n;batches++;
    }finally{out.policy.dispose?.();out.value.dispose?.()}
   }
   const used=s.simulations(0),now=performance.now();
   if(used<prior||used>budget)throw Error('搜尋次數錯誤');
   if(now-last>130||used===800){progress({used,budget,elapsed:now-start,evaluated});last=now}
   prior=used;
  }
  const root=s.root(0),sim=s.simulations(0),votes=root.visits.reduce((a,b)=>a+b,0);
  if(sim!==budget||votes!==budget||!evaluated||root.moves.length!==legal.size||new Set(root.moves).size!==legal.size||
     !root.moves.every(m=>legal.has(m))||!root.visits.every(n=>n>0)||!root.q.every(Number.isFinite))
     throw Error('800 次搜尋驗算失敗：'+sim+' 次，'+votes+' 票');
  let best=0;
  for(let i=1;i<root.moves.length;i++)
   if(root.visits[i]>root.visits[best]||(root.visits[i]===root.visits[best]&&root.q[i]>root.q[best]))best=i;
  return {pick:root.moves[best],check:(1+root.q[best])/2,n:legal.size,via:'r800',sim,votes,visits:root.visits[best],evaluated,batches,netMs,total:performance.now()-start};
 }finally{s.free()}
}
