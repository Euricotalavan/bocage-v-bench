// SPDX-License-Identifier: GPL-3.0-only
import {openV} from './v.mjs';
let v,source,mode;
const send=(kind,o={})=>postMessage({kind,...o});
const stage=description=>send('stage',{description});
async function measure(c){
 const g=new v.cc.Game();
 try{
  for(let i=0;i<c.j;i++){
    const [t,m]=source.steps[i];
    if(!g.draw(t))throw Error('盤面還原失敗');
    if(i<c.j-1)g.apply(m);
  }
  if(g.legalMoves().length!==c.count)throw Error('合法手數不同');
  const result=await v.select(g);
  return {j:c.j,tile:c.tile,count:c.count,...result,match:result.pick===c.ref&&result.via===c.via,
    err:Math.abs(result.check-c.check),reference:c.text};
 }finally{g.free()}
}
onmessage=async e=>{
 try{
  const q=e.data;
  if(!v){
    const start=performance.now();mode=q.mode;
    source=await (await fetch('./fixtures.json')).json();
    v=await openV(mode,stage);
    const init=performance.now()-start;
    stage('暖機並核對電腦版答案');
    const sample=source.cases.find(r=>r.j===5);
    const warm=await measure(sample);
    if(!warm.match||warm.err>0.002)throw Error('暖機未通過 V 的參考答案核對');
    send('ready',{mode,init,warm:warm.total});
  }else if(mode!==q.mode)throw Error('後端切換需要重新初始化');
  const cases=q.hands.map(j=>source.cases.find(c=>c.j===j));
  for(let i=0;i<cases.length;i++){
   const c=cases[i];
   send('turn',{index:i,j:c.j});
   const r=await measure(c);
   if(mode==='gpu'&&(!r.match||r.err>0.002))throw Error('第 '+c.j+' 手的 GPU 數值與電腦版不符');
   send('result',{r});
  }
  send('done');
 }catch(e){send('failure',{message:String(e.message||e).slice(0,250)})}
};
