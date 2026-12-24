'use strict';
/* もう1冊の図鑑との行き来（早引き辞典・見分け図鑑で同じファイルを使う）
   iPhoneではアイコンごとに保存場所が分かれるので、移動せず、このアプリの中にもう1冊を重ねて開く */
const BOOKS={yasou:{name:'早引き辞典',dir:'../yasou-hayabiki/'},miwake:{name:'見分け図鑑',dir:'../miwake-zukan/'}};
const ME=document.documentElement.dataset.book,YOU=ME==='yasou'?'miwake':'yasou',MY=BOOKS[ME],OT=BOOKS[YOU];
const INSIDE=parent!==self&&new URLSearchParams(location.search).has('in');
if(INSIDE)document.documentElement.classList.add('inside');
/* 表記だけが違う同じ草 */
const SAME=[['ヤブカラシ','ヤブガラシ'],['ハマエノコロ','ハマエノコログサ']];

/* もう1冊の目次（読み込んでいなければ null） */
let otherP=null;
const otherSet=()=>otherP||(otherP=new Promise(ok=>{const r=indexedDB.open(YOU,1);r.onupgradeneeded=()=>['meta','img','rec'].forEach(s=>r.result.createObjectStore(s));r.onerror=()=>ok(null);
 r.onsuccess=()=>{const d=r.result,g=d.transaction('meta').objectStore('meta').get('set');g.onsuccess=()=>{d.close();ok(g.result||null)};g.onerror=()=>{d.close();ok(null)}}}));
/* 同じ草の対応表：名前が同じ → 表記ちがい → 別名。別名は、相手の草がこちらに同じ名前で載っていれば使わない */
function pairUp(mine,theirs){
 const prep=l=>l.map(p=>({p,n:norm(p.name),a:p.alias.map(norm)})),A=prep(mine),B=prep(theirs),have=new Set(A.map(x=>x.n)),by=new Map(B.map(x=>[x.n,x])),free=B.filter(x=>!have.has(x.n)),same=SAME.map(a=>a.map(norm)),m=new Map();
 for(const x of A){const s=same.find(a=>a.includes(x.n)),t=by.get(x.n)||(s&&by.get(s.find(y=>y!==x.n)))||free.find(y=>y.a.includes(x.n)||x.a.includes(y.n)||y.a.some(z=>x.a.includes(z)));if(t)m.set(x.p.id,t.p)}
 return m;
}
/* 「過去に見た」の記録は2冊で共通。同じ草の記録を両方の保存場所に置く。
   o=もう1冊で付けた記録の写し（控えの数え方で二重にしないための印） */
let twins=new Map();
const flip=l=>{const{o,...r}=l;return o?r:{...r,o:1}};
const otherRec=fn=>new Promise((ok,ng)=>{const r=indexedDB.open(YOU,1);r.onerror=()=>ng(r.error);r.onsuccess=()=>{const d=r.result,t=d.transaction('rec','readwrite');t.oncomplete=()=>{d.close();ok()};t.onerror=t.onabort=()=>{d.close();ng(t.error)};fn(t.objectStore('rec'))}});
async function mirror(id,logs){
 const t=twins.get(id);if(!t)return;
 try{await otherRec(s=>{const q=s.get(t.id);q.onsuccess=()=>{if(q.result||logs.length)s.put({fav:false,...q.result,logs:logs.map(flip)},t.id)}})}catch(e){}
}
/* 開いたとき・もう1冊を閉じたときに、両方の記録を合わせる（どちらの記録も消さない） */
async function share(){
 rec=await allRec();const o=await otherSet();twins=o&&set?pairUp(set.plants,o.plants):new Map();if(!twins.size)return;
 const mine={};
 await otherRec(s=>{const q=s.openCursor(),yours={};q.onsuccess=()=>{const c=q.result;if(c){yours[c.key]=c.value;c.continue();return}
  for(const[id,t]of twins){
   const a=rec[id]?.logs||[],b=yours[t.id]?.logs||[];if(!a.length&&!b.length)continue;
   const key=l=>[l.d,l.p,l.m].join('\n'),ts=new Set(a.map(l=>l.t)),ks=new Set(a.map(key)),add=b.filter(l=>!ts.has(l.t)&&!ks.has(key(l))).map(flip);
   const all=add.length?a.concat(add).sort((x,y)=>y.t-x.t):a;if(add.length)mine[id]={fav:false,...rec[id],logs:all};
   const out=all.map(flip);if(JSON.stringify(out)!==JSON.stringify(b))s.put({fav:false,...yours[t.id],logs:out},t.id);
  }}});
 if(Object.keys(mine).length){await tx(['rec'],t=>{for(const id in mine)t.objectStore('rec').put(mine[id],id)});Object.assign(rec,mine)}
}
const tryShare=async()=>{try{await share()}catch(e){}};
/* 草のページに出すボタン */
function twinBtn(p){
 const t=twins.get(p.id);if(!t)return null;
 const b=el('button',{className:'btn wide twin',type:'button'},`${OT.name}でこの草を見る`,t.name===p.name?null:el('small',{},`「${t.name}」の名前で載っています`));
 b.onclick=()=>INSIDE?parent.closeOther(t.id):openOther(t.id);return el('div',{className:'twinbox'},b);
}
/* 一覧に出すボタン */
async function linkRow(){
 if(INSIDE)return;const o=await otherSet();$('#lkBtn').textContent=o?`${OT.name}を開く`:`${OT.name}とつなぐ（最初に1回だけ）`;
 $('#lkBtn').onclick=()=>openOther('');$('#lk').hidden=false;
}
/* 重ねて開く・閉じる */
let box=null,want='',closing=0;
function openOther(id){
 if(box)return;want='';history.pushState({...history.state,o:1},'');
 const b=el('button',{className:'btn',type:'button'},`← ${MY.name}へもどる`);b.onclick=()=>closeOther();
 const f=el('iframe',{title:OT.name});f.src=OT.dir+'?in=1'+(id?'#'+id:'');
 box=el('div',{id:'other'},el('div',{className:'obar'},b),f);document.body.append(box);document.body.style.overflow='hidden';
}
/* 中で進んだ画面の数だけ履歴を戻す。id があれば、閉じたあとその草のページへ */
function closeOther(id){
 if(!box||closing)return;want=id||'';let s=null;try{s=box.querySelector('iframe').contentWindow.history.state}catch(e){}
 closing=setTimeout(shut,800);history.go(-(1+(s?.d||0)+(s?.v?1:0)));
}
async function shut(){
 clearTimeout(closing);closing=0;if(!box)return;box.remove();box=null;document.body.style.overflow='';otherP=null;linkRow();
 const id=want,was=JSON.stringify(rec);want='';await tryShare();if(id&&id!==decodeURIComponent(location.hash.slice(1))){if(!$('#list').hidden)scrollY0=scrollY;go(id)}
 else if(JSON.stringify(rec)!==was){const y=scrollY0=scrollY;await route();scrollTo(0,y)}
}
addEventListener('popstate',e=>{if(box&&!e.state?.o)shut();else if(!box&&e.state?.o)history.back()});
/* もう1冊のほうの枠も、古いままにならないよう裏で新しくしておく */
if(!INSIDE&&'serviceWorker'in navigator)navigator.serviceWorker.getRegistration(OT.dir).then(r=>r&&r.update()).catch(()=>{});
