'use strict';
/* ほかの図鑑との行き来（4冊とも同じファイルを使う）
   iPhoneではアイコンごとに保存場所が分かれるので、移動せず、このアプリの中にほかの図鑑を重ねて開く */
const BOOKS={
 yasou:{name:'早引き辞典',dir:'../yasou-hayabiki/',zip:'yasou_zenshu.zip',magic:'YASOU001',w:'草'},
 miwake:{name:'見分け図鑑',dir:'../miwake-zukan/',zip:'miwake_zukan.zip',magic:'MIWAKE01',w:'草'},
 sanyasou:{name:'山野草ガイド',dir:'../sanyasou-guide/',zip:'sanyasou_guide.zip',magic:'SANYASO1',w:'草'},
 kinotecho:{name:'樹の手帳',dir:'../kino-techo/',zip:'kino_techo.zip',magic:'KINOTE01',w:'木'}};
const ME=document.documentElement.dataset.book,MY=BOOKS[ME],OTHERS=Object.keys(BOOKS).filter(k=>k!==ME);
const INSIDE=parent!==self&&new URLSearchParams(location.search).has('in');
if(INSIDE)document.documentElement.classList.add('inside');
/* 選んだファイルが、ほかの図鑑のデータだったときの案内 */
const wrongBook=top=>{const k=OTHERS.find(k=>top.includes(BOOKS[k].magic));return k?`これは「${BOOKS[k].name}」のデータです。「${MY.zip}」を選んでください。`:''};
/* 表記だけが違う同じ草／別名は同じでも別の草 */
const SAME=[['ヤブカラシ','ヤブガラシ'],['ハマエノコロ','ハマエノコログサ']],DIFF=[['ミスミソウ','オオミスミソウ']];

const openDb=k=>new Promise((ok,ng)=>{const r=indexedDB.open(k,1);r.onupgradeneeded=()=>['meta','img','rec'].forEach(s=>r.result.createObjectStore(s));r.onerror=()=>ng(r.error);r.onsuccess=()=>ok(r.result)});
/* ほかの図鑑の目次（読み込んでいる冊だけ） */
let otherP=null;
const metaOf=async k=>{let d;try{d=await openDb(k);return await new Promise(ok=>{const g=d.transaction('meta').objectStore('meta').get('set');g.onsuccess=()=>ok(g.result||null);g.onerror=()=>ok(null)})}catch(e){return null}finally{d?.close()}};
const others=()=>otherP||(otherP=Promise.all(OTHERS.map(async k=>[k,await metaOf(k)])).then(a=>a.filter(x=>x[1])));
/* 同じ草の対応表：名前が同じ → 表記ちがい → 別名。別名は、相手の草がこちらに同じ名前で載っていれば使わない。
   樹の手帳は、木と草で別名がたまたま同じことがあるので、名前が同じときだけ */
function pairUp(mine,theirs,k){
 const prep=l=>l.map(p=>({p,n:norm(p.name),a:p.alias.map(norm)})),A=prep(mine),B=prep(theirs),have=new Set(A.map(x=>x.n)),by=new Map(B.map(x=>[x.n,x])),free=[ME,k].includes('kinotecho')?[]:B.filter(x=>!have.has(x.n)),same=SAME.map(a=>a.map(norm)),diff=DIFF.map(a=>a.map(norm)),m=new Map();
 for(const x of A){const s=same.find(a=>a.includes(x.n)),t=by.get(x.n)||(s&&by.get(s.find(y=>y!==x.n)))||free.find(y=>!diff.some(d=>d.includes(x.n)&&d.includes(y.n))&&(y.a.includes(x.n)||x.a.includes(y.n)||y.a.some(z=>x.a.includes(z))));if(t)m.set(x.p.id,t.p)}
 return m;
}
/* 「過去に見た」の記録は全部の図鑑で共通。同じ草の記録を、それぞれの保存場所に置く。
   o=ほかの図鑑で付けた記録の写し（どの図鑑で付けたか。控えの数え方で二重にしないための印）。
   2冊だけだったころの印「1」は、早引き辞典と見分け図鑑の相手のこと */
let twins=new Map();
const from=(l,k)=>!l.o?k:l.o===1?(k==='yasou'?'miwake':'yasou'):l.o;
const copy=(l,k,to)=>{const{o,...r}=l,f=from(l,k);return f===to?r:{...r,o:f}};
const readRec=async k=>{const d=await openDb(k);try{return await new Promise((ok,ng)=>{const o={},r=d.transaction('rec').objectStore('rec').openCursor();r.onsuccess=()=>{const c=r.result;if(c){o[c.key]=c.value;c.continue()}else ok(o)};r.onerror=()=>ng(r.error)})}finally{d.close()}};
const writeRec=async(k,fn)=>{const d=await openDb(k);try{await new Promise((ok,ng)=>{const t=d.transaction('rec','readwrite');t.oncomplete=()=>ok();t.onerror=t.onabort=()=>ng(t.error);fn(t.objectStore('rec'))})}finally{d.close()}};
async function mirror(id,logs){
 for(const[k,t]of twins.get(id)||[])try{await writeRec(k,s=>{const q=s.get(t.id);q.onsuccess=()=>{if(q.result||logs.length)s.put({fav:false,...q.result,logs:logs.map(l=>copy(l,ME,k))},t.id)}})}catch(e){}
}
/* 開いたとき・ほかの図鑑を閉じたときに、全部の記録を合わせる（どの記録も消さない） */
async function share(){
 rec=await allRec();const books=set?await others():[],key=l=>[l.d,l.p,l.m].join('\n');twins=new Map();
 for(const[k,o]of books)for(const[id,t]of pairUp(set.plants,o.plants,k))twins.set(id,[...(twins.get(id)||[]),[k,t]]);
 if(SY.on){await SY.local();SY.kick();return}
 if(!twins.size)return;
 const theirs={},mine={},out={};for(const[k]of books){theirs[k]=await readRec(k);out[k]={}}
 for(const[id,ts]of twins){
  let all=rec[id]?.logs||[];const n=all.length;
  for(const[k,t]of ts){const seen=new Set(all.map(l=>l.t)),ks=new Set(all.map(key));all=all.concat((theirs[k][t.id]?.logs||[]).filter(l=>!seen.has(l.t)&&!ks.has(key(l))).map(l=>copy(l,k,ME)))}
  if(!all.length)continue;
  if(all.length>n){all.sort((x,y)=>y.t-x.t);mine[id]={fav:false,...rec[id],logs:all}}
  for(const[k,t]of ts){const v=all.map(l=>copy(l,ME,k)),b=theirs[k][t.id];if(JSON.stringify(v)!==JSON.stringify(b?.logs||[]))out[k][t.id]={fav:false,...b,logs:v}}
 }
 for(const k in out)if(Object.keys(out[k]).length)await writeRec(k,s=>{for(const id in out[k])s.put(out[k][id],id)});
 if(Object.keys(mine).length){await tx(['rec'],t=>{for(const id in mine)t.objectStore('rec').put(mine[id],id)});Object.assign(rec,mine)}
}
const tryShare=async()=>{try{await share()}catch(e){}};
const sharedNote=p=>{const t=twins.get(p.id);return t?`この記録は${t.map(([k])=>`「${BOOKS[k].name}」`).join('')}と共通です。`:''};
/* 草のページに出すボタン（載っている図鑑の数だけ） */
function twinBtn(p){
 const ts=twins.get(p.id);if(!ts)return null;
 return el('div',{className:'twinbox'},...ts.map(([k,t])=>{const b=el('button',{className:'btn wide twin',type:'button'},`${BOOKS[k].name}でこの${BOOKS[k].w}を見る`,t.name===p.name?null:el('small',{},`「${t.name}」の名前で載っています`));
  b.onclick=()=>INSIDE?parent.closeOther(t.id,k):openOther(t.id,k);return b}));
}
/* 一覧に出すボタン */
async function linkRow(){
 if(INSIDE)return;const have=new Set((await others()).map(x=>x[0]));
 $('#lkBox').replaceChildren(...OTHERS.map(k=>{const b=el('button',{className:'chip',type:'button'},BOOKS[k].name+(have.has(k)?'':'（最初の準備）'));b.dataset.k=k;b.onclick=()=>openOther('',k);return b}));$('#lk').hidden=false;
}
/* 重ねて開く・閉じる */
let box=null,want='',next=null,closing=0;
function openOther(id,k){
 if(box)return;want='';history.pushState({...history.state,o:1},'');
 const b=el('button',{className:'btn',type:'button'},`← ${MY.name}へもどる`);b.onclick=()=>closeOther();
 const f=el('iframe',{title:BOOKS[k].name});f.src=BOOKS[k].dir+'?in=1'+(id?'#'+id:'');
 box=el('div',{id:'other'},el('div',{className:'obar'},b),f);document.body.append(box);document.body.style.overflow='hidden';
}
/* 中で進んだ画面の数だけ履歴を戻す。id があれば、閉じたあとその草のページへ。k がほかの図鑑なら、続けてその図鑑を開く */
function closeOther(id,k){
 if(!box||closing)return;want='';next=null;if(k&&k!==ME)next=[id,k];else want=id||'';let s=null;try{s=box.querySelector('iframe').contentWindow.history.state}catch(e){}
 closing=setTimeout(shut,800);history.go(-(1+(s?.d||0)+(s?.v?1:0)));
}
async function shut(){
 clearTimeout(closing);closing=0;if(!box)return;box.remove();box=null;document.body.style.overflow='';
 if(next){const n=next;next=null;openOther(...n);return}
 otherP=null;linkRow();
 const id=want,was=JSON.stringify(rec);want='';await SY.init();await tryShare();SY.kick();if(id&&id!==decodeURIComponent(location.hash.slice(1))){if(!$('#list').hidden)scrollY0=scrollY;go(id)}
 else if(JSON.stringify(rec)!==was){const y=scrollY0=scrollY;await route();scrollTo(0,y)}
}
addEventListener('popstate',e=>{if(box&&!e.state?.o)shut();else if(!box&&e.state?.o)history.back()});
/* ほかの図鑑の枠も、古いままにならないよう裏で新しくしておく */
if(!INSIDE&&'serviceWorker'in navigator)for(const k of OTHERS)navigator.serviceWorker.getRegistration(BOOKS[k].dir).then(r=>r&&r.scope.endsWith(BOOKS[k].dir.slice(2))&&r.update()).catch(()=>{});
