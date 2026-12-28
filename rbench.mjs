// SPDX-License-Identifier: GPL-3.0-only
import {openV} from './v.mjs?r=2';
import {search800} from './r800.mjs';
let v,src,refs;
const emit=(kind,o={})=>postMessage({kind,...o});
async function measure(j,warm=false){
 const c=src.cases.find(a=>a.j===j),g=new v.cc.Game();
 try{
  for(let i=0;i<j;i++){
   const [t,m]=src.steps[i];
   if(!g.draw(t))throw Error('盤面還原失敗');
   if(i!==j-1)g.apply(m);
  }
  if(g.legalMoves().length!==c.count)throw Error('合法手數不同');
  if(warm){
   const r=await v.select(g);
   if(r.pick!==c.ref||Math.abs(r.check-c.check)>.002)throw Error('暖機參考答案不符');
   return r.total;
  }
  const ref=refs.find(a=>a.j===j);
  if(!ref||ref.total!==800)throw Error('缺少桌面參考');
  const r=await search800(v,g,p=>emit('progress',{j,...p}));
  if(r.sim!==ref.total)throw Error('搜尋次數不符');
  return {...r,j,tile:c.tile,match:r.pick===ref.ref};
 }finally{g.free()}
}
onmessage=async({data:{hands,mode}})=>{
 try{
  if(!v){
   const start=performance.now();
   [src,refs]=await Promise.all(['fixtures.json','r-reference.json'].map(async s=>(await fetch('./'+s)).json()));
   v=await openV(mode,description=>emit('stage',{description}));
   const init=performance.now()-start;
   emit('stage',{description:'暖機並核對網路估值'});
   emit('ready',{mode,init,warm:await measure(5,true)});
  }
  for(const j of hands){
   emit('turn',{j});
   emit('result',{r:await measure(j)});
  }
  emit('done');
 }catch(e){emit('failure',{message:String(e.message||e).slice(0,220)})}
};
