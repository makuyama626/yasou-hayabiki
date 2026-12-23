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
/* 同じ草を探す：名前が同じ → 表記ちがい → 別名。別名は、相手の草がこちらに同じ名前で載っていれば使わない */
function twin(p,mine,theirs){
 const n=norm(p.name),al=x=>x.alias.map(norm),t=theirs.find(x=>norm(x.name)===n);if(t)return t;
 const s=SAME.find(a=>a.some(x=>norm(x)===n));if(s)return theirs.find(x=>s.some(y=>norm(y)===norm(x.name)));
 const have=new Set(mine.map(x=>norm(x.name))),a=al(p);
 return theirs.find(x=>!have.has(norm(x.name))&&(al(x).includes(n)||a.includes(norm(x.name))||al(x).some(y=>a.includes(y))));
}
/* 草のページに出すボタン */
async function twinBtn(p){
 const o=await otherSet(),t=o&&twin(p,set.plants,o.plants);if(!t)return null;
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
function shut(){
 clearTimeout(closing);closing=0;if(!box)return;box.remove();box=null;document.body.style.overflow='';otherP=null;linkRow();
 const id=want;want='';if(id&&id!==decodeURIComponent(location.hash.slice(1))){if(!$('#list').hidden)scrollY0=scrollY;go(id)}
}
addEventListener('popstate',e=>{if(box&&!e.state?.o)shut();else if(!box&&e.state?.o)history.back()});
