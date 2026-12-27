'use strict';
/* スマホとパソコンで「お気に入り」と「過去に見た」をそろえる（4冊とも同じファイルを使う）
   記録を1件ずつ「いつ変えたか」と一緒に覚え、新しいほうに合わせる。消したことも1件として覚える。
   k：f|本|草 ＝お気に入り、l|本|草|時刻 ＝見た記録。v：中身（消したら null）。d：まだ送っていない印
   圏外でも普通に記録でき、電波のある所で開いたときに送る */
const SYNC_URL=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'http://localhost:8799/api/sync':'https://zukan-sync.pages.dev/api/sync';
const SY=(()=>{
 let pass='',last=0,err='',wait=0,running=null,again=false,chain=Promise.resolve();
 const lock=fn=>navigator.locks?navigator.locks.request('zukan-sync',fn):(chain=chain.then(fn,fn));
 const withDb=async fn=>{const d=await new Promise((ok,ng)=>{const r=indexedDB.open('zukan-sync',1);r.onupgradeneeded=()=>['item','meta'].forEach(s=>r.result.createObjectStore(s));r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});try{return await fn(d)}finally{d.close()}};
 const write=fn=>withDb(d=>new Promise((ok,ng)=>{const t=d.transaction(['item','meta'],'readwrite');t.oncomplete=()=>ok();t.onerror=t.onabort=()=>ng(t.error);fn(t.objectStore('item'),t.objectStore('meta'))}));
 const load=s=>withDb(d=>new Promise((ok,ng)=>{const t=d.transaction(s),o=t.objectStore(s),k=o.getAllKeys(),v=o.getAll();t.oncomplete=()=>ok(new Map(k.result.map((x,i)=>[x,v.result[i]])));t.onerror=()=>ng(t.error)}));
 /* 中身を、並び順のちがいに左右されない文字にする */
 const enc=({t,...r})=>JSON.stringify(Object.keys(r).filter(k=>r[k]!==undefined).sort().map(k=>[k,r[k]])),dec=(v,t)=>({t,...Object.fromEntries(JSON.parse(v))});
 const fk=(b,id)=>`f|${b}|${id}`,lk=(b,id,t)=>`l|${b}|${id}|${t}`,good=k=>{const a=k.split('|');return!!BOOKS[a[1]]&&(a[0]==='f'?a.length===3:a[0]==='l'&&a.length===4)};
 const sig=r=>r?(r.fav?'1':'0')+(r.logs||[]).map(l=>l.t+enc(l)).sort().join():'0',sigAll=o=>Object.keys(o).sort().map(k=>[k,sig(o[k])]).filter(x=>x[1]!=='0').join('\n');

 /* 端末の中の記録・覚えてある1件ずつの控え・届いた分を合わせる */
 const local=(rows=[],seq,first)=>lock(async()=>{
  if(!pass&&!first)return;
  const R={},S=await load('item'),now=Date.now(),ch=new Set(),put=(k,v,at)=>{S.set(k,{v,at,d:1});ch.add(k)};
  for(const b in BOOKS)R[b]=await readRec(b);
  // 1. 端末にあって控えにない記録（はじめて・控えファイルから戻したとき）を足す。減っている分は「消した」とはみなさない
  for(const b in R)for(const id in R[b]){const r=R[b][id],f=S.get(fk(b,id)),used=new Set();
   if(r.fav&&f?.v!=='1')put(fk(b,id),'1',first?1:Math.max(now,(f?.at||0)+1));
   for(const l of r.logs||[]){let t=Math.trunc(l.t)||1;while(used.has(t))t++;used.add(t);const k=lk(b,id,t),s=S.get(k),v=enc(l);if(s?.v!==v)put(k,v,s?Math.max(now,s.at+1):first?1:now)}}
  // 2. 届いた分を入れる。はじめてつなぐときに中身がちがっていたら、両方残す
  const both=[];
  for(const[k,v,at]of rows){if(!good(k))continue;const s=S.get(k);if(first&&s?.v&&v&&s.v!==v&&k[0]==='l')both.push([k,s.v]);if(!s||at>=s.at){S.set(k,{v,at});ch.add(k)}}
  for(const[k,v]of both){const a=k.split('|');let t=+a[3];while(S.has(lk(a[1],a[2],t)))t++;put(lk(a[1],a[2],t),v,now)}
  // 3. 同じ草の記録を、ほかの図鑑とそろえる（いちばん新しいものに合わせる）
  const idx=new Map;for(const k of S.keys())if(k[0]==='l'){const a=k.split('|'),g=a[1]+'|'+a[2];idx.has(g)||idx.set(g,new Set);idx.get(g).add(+a[3])}
  for(const[id,ts]of twins){
   const M=[[ME,id],...ts.map(([k,t])=>[k,t.id])],T=new Set(M.flatMap(m=>[...idx.get(m.join('|'))||[]]));
   for(const t of T){let w=null;
    for(const[b,i]of M){const s=S.get(lk(b,i,t));if(!s)continue;const v=s.v&&enc(copy(dec(s.v,t),b,ME));if(!w||s.at>w.at||(s.at===w.at&&(v||'')>(w.v||'')))w={v,at:s.at}}
    for(const[b,i]of M){const k=lk(b,i,t),s=S.get(k),v=w.v&&enc(copy(dec(w.v,t),ME,b));if(!s?v:s.v!==v){put(k,v,s&&s.at>=w.at?s.at+1:w.at);const g=b+'|'+i;idx.has(g)||idx.set(g,new Set);idx.get(g).add(t)}}}
  }
  // 4. 日付・場所・メモがすべて同じ記録が2件になったら、1件にする
  for(const[g,T]of idx){const seen=new Set;for(const t of[...T].sort((a,b)=>a-b)){const k=`l|${g}|${t}`,s=S.get(k);if(!s.v)continue;const l=dec(s.v,t),c=[l.d,l.p,l.m].join('\n');if(!c.trim())continue;if(seen.has(c))put(k,null,s.at+1);else seen.add(c)}}
  // 5. 図鑑の保存場所へ書き、そのあとで控えを書く（途中で止まっても記録が消えない順）
  const doc={};for(const[k,s]of S){if(!s.v)continue;const a=k.split('|'),o=((doc[a[1]]??={})[a[2]]??={fav:false,logs:[]});if(a[0]==='f')o.fav=true;else o.logs.push(dec(s.v,+a[3]))}
  for(const b in BOOKS){const D=doc[b]||{},c=[];for(const id of new Set([...Object.keys(D),...Object.keys(R[b])])){const n=D[id]||{fav:false,logs:[]};if(sig(n)!==sig(R[b][id])){n.logs.sort((x,y)=>y.t-x.t);c.push([id,{...R[b][id],...n}])}}
   if(c.length)await writeRec(b,s=>c.forEach(([id,v])=>s.put(v,id)))}
  if(ch.size||seq!=null)await write((i,m)=>{ch.forEach(k=>i.put(S.get(k),k));if(seq!=null)m.put(seq,'seq')});
  wait=[...S.values()].filter(s=>s.d).length;rec=await allRec();
 });

 /* ボタンを押したとき：変わった分だけを、いまの記録に当てる（別の画面で付けた分を消さない） */
 const save=(id,old,v)=>lock(async()=>{
  const A=new Map((old?.logs||[]).map(l=>[l.t,l])),B=new Map((v.logs||[]).map(l=>[l.t,l])),del=[...A.keys()].filter(t=>!B.has(t)),add=[...B.values()].filter(l=>!A.has(l.t)||enc(A.get(l.t))!==enc(l)),fav=!!old?.fav!==!!v.fav,M=[[ME,id],...(del.length||add.length?twins.get(id)||[]:[]).map(([k,t])=>[k,t.id])],S=await load('item'),now=Date.now(),ch=[];
  const put=(k,x)=>ch.push([k,{v:x,at:Math.max(now,(S.get(k)?.at||0)+1),d:1}]);
  for(const[b,i]of M){
   await writeRec(b,s=>{const q=s.get(i);q.onsuccess=()=>{const r={fav:false,logs:[],...q.result},gone=new Set([...del,...add.map(l=>l.t)]);r.logs=r.logs.filter(l=>!gone.has(l.t)).concat(add.map(l=>copy(l,ME,b))).sort((x,y)=>y.t-x.t);if(b===ME&&fav)r.fav=!!v.fav;s.put(r,i);if(b===ME)rec[id]=r}});
   del.forEach(t=>put(lk(b,i,t),null));add.forEach(l=>put(lk(b,i,l.t),enc(copy(l,ME,b))));
  }
  if(fav)put(fk(ME,id),v.fav?'1':null);
  await write(s=>ch.forEach(([k,x])=>s.put(x,k)));
 }).then(()=>{kick()});

 const call=async(p,since,put)=>{const c=new AbortController,t=setTimeout(()=>c.abort(),20000);let r;
  try{r=await fetch(SYNC_URL,{method:'POST',headers:{Authorization:'Bearer '+p,'Content-Type':'application/json'},body:JSON.stringify({since,put}),signal:c.signal,cache:'no-store'});if(r.ok)return await r.json()}catch(e){throw new Error('net')}finally{clearTimeout(t)}
  throw new Error(r.status===401?'pass':'server')};
 const say={net:'電波がないか、つながりませんでした。つながったときに自動で送ります。',pass:'合言葉がちがいます。',server:'保管場所が応答しませんでした。あとで自動でやり直します。'};
 const rounds=async()=>{for(let n=0;n<40;n++){const put=[...await load('item')].filter(x=>x[1].d).slice(0,400).map(([k,s])=>[k,s.v,s.at]);if(n&&!put.length)break;const m=await load('meta'),r=await call(pass,m.get('seq')||0,put);if(!pass)return;await local(r.rows,r.seq)}};
 /* そろえる。ほかの図鑑を重ねて開いている間は、中の図鑑にまかせる */
 function kick(){
  if(!pass||box)return Promise.resolve();if(running){again=true;return running}
  return running=(async()=>{const was=sigAll(rec);
   try{do{again=false;await local();await rounds()}while(again);err='';last=Date.now();await write((i,m)=>m.put(last,'last'))}catch(e){err=say[e.message]||'そろえる途中で止まりました。もう一度お試しください。'}
   running=null;status();if(sigAll(rec)!==was)await repaint()})();
 }
 async function repaint(){if(box||!V.hidden||!$('#setup').hidden||document.querySelector('.log.edit'))return;const y=scrollY0=scrollY;await route();scrollTo(0,y)}
 const link=async p=>{const r=await call(p,0,[]);await local(r.rows,r.seq,true);await write((i,m)=>m.put(p,'pass'));pass=p;await kick()};
 const unlink=async()=>{pass='';await running;await lock(()=>write((i,m)=>{i.clear();m.clear()}));last=0;err='';wait=0};
 const init=async()=>{try{const m=await load('meta');pass=m.get('pass')||'';last=m.get('last')||0}catch(e){}if(pass)$('#where').hidden=true};
 const status=()=>{const s=$('#syst');if(!s)return;const d=new Date(last);s.textContent=err?err+(wait?`（まだ送っていない変更が${wait}件あります）`:''):last?`最後にそろえた時刻：${d.getMonth()+1}月${d.getDate()}日 ${d.getHours()}時${String(d.getMinutes()).padStart(2,'0')}分`:'そろえています…'};
 /* 設定の画面に出す枠 */
 function section(){
  const s=el('section',{className:'sec',id:'sync'},el('h2',{},'スマホとパソコンでそろえる')),b=(t,c,f)=>{const x=el('button',{className:'btn wide'+c,type:'button'},t);x.onclick=async()=>{x.disabled=true;try{await f()}finally{x.disabled=false}};return x};
  if(pass){s.append(el('p',{},'お気に入りと見た記録を、合言葉を入れたほかの端末とそろえています。4冊とも一緒にそろいます。'),el('p',{id:'syst'}),b('今すぐそろえる',' main',async()=>{await kick();if(err)toast(err,6000);else{toast('そろえました');route()}}),b('そろえるのをやめる','',async()=>{if(!confirm('この端末では、そろえるのをやめますか？\n今ある記録は、この端末に残ります。'))return;await unlink();toast('やめました');route()}));setTimeout(status);return s}
  const i=el('input',{className:'in',inputMode:'numeric',autocomplete:'off',placeholder:'16けたの数字'});i.setAttribute('aria-label','合言葉');
  s.append(el('p',{},'お気に入りと見た記録を、スマホとパソコンで同じにします。それぞれの端末で、同じ合言葉を1回だけ入れてください。4冊とも一緒にそろいます。'),el('p',{},'ネットに置くのは、お気に入りの印と見た記録（日付・場所・メモ）だけです。本の写真や文章は置きません。'),i,
   b('そろえ始める',' main',async()=>{const p=i.value.normalize('NFKC').replace(/[^0-9a-zA-Z]/g,'');if(!p)return toast('合言葉を入れてください');toast('そろえています…',20000);try{await link(p)}catch(e){return toast(e.message==='net'?'つながりませんでした。電波のある所で、もう一度お試しください。':say[e.message]||'そろえられませんでした。もう一度お試しください。',8000)}toast(err||`そろえました。記録は${nLogs()}件です`,6000);route()}));
  return s;
 }
 addEventListener('online',()=>kick());addEventListener('focus',()=>kick());document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick()});
 return{get on(){return!!pass},init,local,save,kick,section,unlink,where:()=>pass?'合言葉を入れたほかの端末と、同じ記録になります。':'記録はこの端末の中にだけあります。'};
})();
