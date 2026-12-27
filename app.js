'use strict';
const $=s=>document.querySelector(s), el=(t,p={},...c)=>{const e=document.createElement(t);for(const k in p)k in e?e[k]=p[k]:e.setAttribute(k,p[k]);e.append(...c.filter(x=>x!=null));return e};
const COLORS=[['白','#fff'],['黄','#f5cf1d'],['赤・ピンク','#e0598b'],['青・紫','#6f62c4'],['緑・茶','#7d8a3c']];
const PLACES=['林・森','道端・空き地','草むら・土手','田畑のあぜ','水辺・湿地','海辺','高い山','岩場'];
const FERN=13; // 月の並びの最後に置く「シダ類」
const when=p=>!p.mtxt?'花は咲かない（シダの仲間）':/^(実|胞子)/.test(p.mtxt)?p.mtxt:'花 '+p.mtxt;
let db,set=null,rec={},st={q:'',m:0,c:'',p:'',r:''},urls=[],scrollY0=0;

/* 保存場所（iPhone本体のIndexedDB） */
const open_=()=>new Promise((ok,ng)=>{const r=indexedDB.open('yasou',1);r.onupgradeneeded=()=>{r.result.createObjectStore('meta');r.result.createObjectStore('img');r.result.createObjectStore('rec')};r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const get=(s,k)=>new Promise((ok,ng)=>{const r=db.transaction(s).objectStore(s).get(k);r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const tx=(stores,fn)=>new Promise((ok,ng)=>{const t=db.transaction(stores,'readwrite');t.oncomplete=()=>ok();t.onerror=t.onabort=()=>ng(t.error||new Error('保存できませんでした'));fn(t)});
const allRec=()=>new Promise((ok,ng)=>{const o={},r=db.transaction('rec').objectStore('rec').openCursor();r.onsuccess=()=>{const c=r.result;if(c){o[c.key]=c.value;c.continue()}else ok(o)};r.onerror=()=>ng(r.error)});

const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96)).replace(/[\s・、（）()]/g,'');
let tt;const toast=(m,ms=3500)=>{const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,ms)};
const clearUrls=()=>{urls.forEach(URL.revokeObjectURL);urls=[]};
async function img(key,alt){const i=el('img',{alt});const [,,w,h]=set.images[key];i.width=w;i.height=h;const b=await get('img',key);if(b){const u=URL.createObjectURL(new Blob([b],{type:'image/jpeg'}));urls.push(u);i.src=u}return i}

/* データファイルの読み込み */
async function importFile(f){
 // ZIP（無圧縮）で届いたときは、中のデータの始まりまで飛ばす
 const top=String.fromCharCode(...new Uint8Array(await f.slice(0,1024).arrayBuffer())),at=top.startsWith('PK')?top.indexOf('YASOU001'):0;if(at>0)f=f.slice(at);
 const head=new Uint8Array(await f.slice(0,12).arrayBuffer());
 const magic=String.fromCharCode(...head.slice(0,8));
 if(magic!=='YASOU001'){
  if(wrongBook(top))throw new Error(wrongBook(top));
  let j=null;try{if(f.size<2e7)j=JSON.parse(await f.text())}catch(e){}
  if(j&&j.kind==='yasou-record'&&j.rec)return importRec(j.rec);
  throw new Error('このアプリのファイルではありません。「yasou_zenshu.zip」を選んでください。');
 }
 const n=new DataView(head.buffer).getUint32(8,true), meta=JSON.parse(await f.slice(12,12+n).text()), o=12+n;
 const keys=Object.keys(meta.images), last=Math.max(...keys.map(k=>meta.images[k][0]+meta.images[k][1]));
 if(f.size<o+last)throw new Error('ファイルが途中で切れています。もう一度iPhoneへ送り直してください。');
 for(let i=0;i<keys.length;i+=20){
  const part=await Promise.all(keys.slice(i,i+20).map(async k=>[k,await f.slice(o+meta.images[k][0],o+meta.images[k][0]+meta.images[k][1]).arrayBuffer()]));
  await tx(['img'],t=>part.forEach(([k,b])=>t.objectStore('img').put(b,k)));
  toast(`保存しています… ${Math.min(i+20,keys.length)}／${keys.length}枚　この画面のままお待ちください`);
 }
 // 前のデータの使わなくなった画像を消してから、新しい目次に切り替える
 await tx(['meta','img'],t=>{t.objectStore('meta').put(meta,'set');const r=t.objectStore('img').openKeyCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;if(!meta.images[c.key])t.objectStore('img').delete(c.key);c.continue()}});
 set=meta;try{navigator.storage?.persist?.()?.catch?.(()=>{})}catch(e){} // 返事を待たない（返事が来ないと画面が切り替わらないため）
 resetFilters();toast(`${meta.plants.length}種を保存しました。圏外でも使えます`);await tryShare();if(!INSIDE)location.hash='';route();
}
async function importRec(r){
 rec=await allRec();
 for(const id in r){const a=rec[id]||{fav:false,logs:[]},b=r[id];const seen=new Set(a.logs.map(x=>x.t));
  rec[id]={fav:a.fav||!!b.fav,logs:a.logs.concat((b.logs||[]).filter(x=>!seen.has(x.t))).sort((x,y)=>y.t-x.t)}}
 await tx(['rec'],t=>{for(const id in rec)t.objectStore('rec').put(rec[id],id)});await tryShare();if(set){location.hash='';toast('記録を戻しました')}else toast('記録を戻しました。次に「yasou_zenshu.zip」を読み込んでください',9000);await route();
}
async function saveRec(id,v){const old=rec[id];rec[id]=v;try{if(SY.on){await SY.save(id,old,v);return true}await tx(['rec'],t=>t.objectStore('rec').put(v,id));await mirror(id,v.logs||[]);return true}catch(e){toast('記録を保存できませんでした。iPhoneの空き容量を確かめてください');return false}}
/* 控え：最後に取った日と、そのときの記録の数を覚えておく */
const nLogs=()=>Object.values(rec).reduce((a,r)=>a+(r.logs?.length||0),0);
const bk=()=>{try{return JSON.parse(localStorage.getItem('yasou-backup'))||{n:0}}catch(e){return{n:0}}};
const nOwn=()=>Object.values(rec).reduce((a,r)=>a+(r.logs||[]).filter(l=>!l.o).length,0);
const newLogs=()=>SY.on?0:Math.max(0,nOwn()-bk().n);
async function exportRec(){
 const n=nOwn(),done=()=>{const t=new Date();try{localStorage.setItem('yasou-backup',JSON.stringify({n,d:`${t.getFullYear()}年${t.getMonth()+1}月${t.getDate()}日`}))}catch(e){}toast('控えを書き出しました');route()};
 const d=new Date(),name=`野草の記録_${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}.json`;
 const file=new File([JSON.stringify({kind:'yasou-record',rec})],name,{type:'application/json'});
 if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')toast('書き出せませんでした。もう一度お試しください');return}done()}
 else{const u=URL.createObjectURL(file);el('a',{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),5000);done()}
}

/* 一覧 */
function resetFilters(){const m=new Date().getMonth()+1;st={q:'',m:0,c:'',p:'',r:''};st.auto=set.plants.some(p=>p.months.includes(m));if(st.auto)st.m=m;$('#q').value=''}
const hit=p=>{const r=rec[p.id];return(!st.m||(st.m===FERN?!p.months.length:p.months.includes(st.m)))&&(!st.c||p.color.includes(st.c))&&(!st.p||p.place.includes(st.p))&&(!st.r||(st.r==='fav'?r?.fav:st.r==='no'?!r?.logs?.length:r?.logs?.length))};
function find(){
 const q=norm(st.q);if(!q)return set.plants.filter(hit).map(p=>[p,'']);
 const out=[];for(const p of set.plants){if(!hit(p))continue;const n=norm(p.name);
  let s=n===q?0:n.startsWith(q)?1:n.includes(q)?2:9,why='';
  if(s===9){const a=[...p.alias,...p.kanji.split('・')].find(x=>norm(x).includes(q));if(a){s=3;why='別名・漢字：'+a}}
  if(s===9){const a=p.sim.find(x=>norm(x).includes(q));if(a){s=4;why=a+'と比べる図あり'}}
  if(s===9&&norm(p.sci+p.fam).includes(q)){s=5;why=p.fam||p.sci}
  if(s<9)out.push([p,why,s])}
 return out.sort((a,b)=>a[2]-b[2]);
}
function chips(box,items,key){box.replaceChildren(...items.map(([v,label,color])=>{const b=el('button',{className:'chip',type:'button'});b.setAttribute('aria-pressed',String(st[key]===v));if(v==='fav')b.setAttribute('aria-label','お気に入り');
 if(color){const d=el('span',{className:'dot'});d.style.background=color;b.append(d)}b.append(label);
 b.onclick=()=>{st[key]=st[key]===v?(key==='m'?0:''):v;const x=box.scrollLeft;draw();box.scrollLeft=x};return b}))}
let drawNo=0;
async function draw(){
 const no=++drawNo,now=new Date().getMonth()+1;
 chips($('#fm'),[[0,'すべて'],...Array.from({length:12},(_,i)=>[i+1,(i+1)+'月'+(i+1===now?'（今月）':'')]),[FERN,'シダ類（花なし）']],'m');
 chips($('#fc'),COLORS.map(([n,c])=>[n,n,c]),'c');chips($('#fp'),PLACES.map(n=>[n,n]),'p');chips($('#fr'),[['log','過去に見た'],['fav','♥\uFE0E'],['no','まだ見ていない']],'r');
 if(!draw.done){draw.done=true;const b=$('#fm').querySelector('[aria-pressed=true]');$('#fm').scrollLeft=b.offsetLeft-$('#fm').offsetLeft-60}
 const res=find();$('#cnt').textContent=res.length+'種';$('#clear').hidden=!(st.q||st.m||st.c||st.p||st.r);
 const note=$('#note');let t='';
 if(!res.length)t=st.q&&(st.m||st.c||st.p||st.r)?'この条件では見つかりません。「条件をすべて消す」を押して、名前だけで探してみてください。':st.r==='no'?'まだ見ていない草はありません。':st.r?'まだ記録がありません。野草のページで付けられます。':'見つかりません。名前の一部だけでも探せます（例：すみれ）。';
 else if(!st.auto&&!st.m&&!st.q&&!st.c&&!st.p&&!st.r)t=`${now}月に咲く花が見つからないため、全種を表示しています。`;
 note.textContent=t;note.hidden=!t;
 const u=newLogs();$('#bk').hidden=u<5;$('#bk').textContent=`控えを取っていない記録が${u}件あります。ここを押すと控えの画面を開きます。`;
 if(no!==drawNo)return;
 lazyOff();
 const cards=res.map(([p,why])=>{const i=el('img',{alt:''});i.width=i.height=320;i.dataset.k=p.thumb;
  const b=el('button',{className:'card',type:'button'},i,el('div',{},el('b',{},p.name),el('small',{},why||when(p))));if(rec[p.id]?.logs?.length)b.append(el('i',{},'✓ 過去に見た'));b.onclick=()=>{scrollY0=scrollY;go(p.id)};return b});
 $('#cards').replaceChildren(...cards);cards.forEach(c=>lazy.observe(c.firstChild));
}
/* 一覧の画像は、見えている所の近くだけ読み込み、離れたら手放す */
const drop=i=>{if(i.src){URL.revokeObjectURL(i.src);i.removeAttribute('src')}};
const lazy=new IntersectionObserver(es=>es.forEach(async e=>{const i=e.target;i.on=e.isIntersecting;if(!i.on)return drop(i);if(i.src)return;const b=await get('img',i.dataset.k);if(b&&i.on&&!i.src&&i.isConnected)i.src=URL.createObjectURL(new Blob([b],{type:'image/jpeg'}))}),{rootMargin:'900px 0px'});
const lazyOff=()=>{lazy.disconnect();document.querySelectorAll('#cards img').forEach(i=>{i.on=false;drop(i)})};
/* 画面の移動。d=アプリの中で何画面進んだか */
const go=id=>{history.pushState({d:(history.state?.d||0)+1},'','#'+id);route()};
const goBack=()=>{if(history.state?.d)history.back();else if(INSIDE)parent.closeOther();else location.hash=''};

/* 詳細 */
async function detail(p){
 const r=rec[p.id]||{fav:false,logs:[]},box=$('#detail');
 const zoom=async(k,a,cls)=>{const i=await img(k,a),b=el('button',{className:cls||'',type:'button'},i);b.setAttribute('aria-label',a+'を拡大');b.onclick=()=>view(i);return b};
 const back=el('button',{className:'btn',type:'button'},'もどる');back.onclick=goBack;
 const seen=el('button',{className:'btn seen',type:'button'}),logs=logSec(p,seen);
 const fav=el('button',{className:'btn heart',type:'button'});fav.innerHTML='<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 20.5C5 15.4 2.5 12 2.5 8.4 2.5 5.6 4.7 3.5 7.3 3.5c1.9 0 3.7 1.1 4.7 2.9 1-1.800 2.8-2.9 4.7-2.9 2.600 0 4.800 2.100 4.800 4.900 0 3.600-2.500 7-9.500 12.100z"/></svg>';fav.setAttribute('aria-label','お気に入り');
 const setFav=on=>fav.setAttribute('aria-pressed',String(!!on));setFav(r.fav);
 fav.onclick=async()=>{const v={logs:[],...(rec[p.id]||{})};v.fav=!v.fav;if(await saveRec(p.id,v)){setFav(v.fav);toast(v.fav?'お気に入りに入れました':'お気に入りから外しました')}};
 const shots=el('div',{className:'shots'},...await Promise.all(p.photos.map((k,i)=>zoom(k,`${p.name}の写真${p.photos.length>1?i+1:''}`))));
 const months=el('div',{className:'months'},...Array.from({length:12},(_,i)=>el('span',{className:p.months.includes(i+1)?'on':''},String(i+1))));
 const dl=el('dl');for(const[k,v]of[['時期',p.mtxt?when(p):'花は咲きません（シダの仲間）'],['環境',p.env],['分布',p.area],['花の色',p.color.join('、')],['別名',p.alias.join('、')],['科・属',p.fam],['学名',p.sci]])if(v)dl.append(el('dt',{},k),k==='時期'&&p.months.length?el('dd',{},v,months):el('dd',{},v));
 const parts=[el('div',{className:'bar'},back,seen,fav),el('div',{className:'name'},el('h1',{},p.name),el('p',{},p.kanji)),await twinBtn(p),p.photos.length?shots:null].filter(Boolean);
 if(p.photos.length>1)parts.push(el('p',{className:'note',style:'margin-top:10px'},`写真は${p.photos.length}枚あります。横に動かすと次が見えます。`));
 parts.push(el('section',{className:'sec'},el('h2',{},'特徴'),el('p',{className:'lead'},p.desc)));
 const sims=p.figs;if(sims.length){const s=el('section',{className:'sec'});let last='';for(const f of sims){if(f.t!==last)s.append(el('h2',{},f.t));last=f.t;s.append(await zoom(f.k,f.t,'fig'))}parts.push(s)}
 const same=p.sim.map(n=>set.plants.find(x=>x.name===n)).filter(Boolean);
 if(same.length)parts.push(el('section',{className:'sec'},el('h2',{},'似ている草を開く'),el('div',{className:'same'},...same.map(x=>{const b=el('button',{className:'chip',type:'button'},x.name);b.onclick=()=>go(x.id);return b}))));
 parts.push(el('section',{className:'sec'},el('h2',{},'名前の由来'),el('p',{className:'lead'},p.head)),el('section',{className:'sec'},el('h2',{},'基本の情報'),dl));
 parts.push(logs);
 const pg=el('div',{className:'pages'});for(const k of p.pages)pg.append(await zoom(k,'本のページ','fig'));
 parts.push(el('section',{className:'sec'},el('h2',{},'本のページ（'+p.book+'）'),pg));
 clearOld();box.replaceChildren(...parts);
}
let oldUrls=[];const clearOld=()=>{oldUrls.forEach(URL.revokeObjectURL);oldUrls=[]};
/* 「過去に見た」：押すと今日の日付で残る。今日押した分（場所・メモなし）は、もう一度押すと取り消せる */
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
function logSec(p,seen){
 const sec=el('section',{className:'sec'}),logsOf=()=>rec[p.id]?.logs||[];
 const keep=async logs=>{const ok=await saveRec(p.id,{fav:false,...(rec[p.id]||{}),logs});if(ok)paint();return ok};
 seen.onclick=async()=>{seen.disabled=true;const logs=logsOf(),x=logs.find(l=>l.q&&l.d===today()&&!l.p&&!l.m);
  if(await keep(x?logs.filter(l=>l!==x):[{t:Date.now(),d:today(),p:'',m:'',q:1},...logs]))toast(x?'今日の記録を取り消しました':'今日の日付で記録しました');seen.disabled=false};
 const lab=(t,i)=>el('label',{},t,i);
 const row=l=>{const isL=y=>y===l||(y.t===l.t&&!logsOf().includes(l)); // そろえたあとは別の写しになるので、時刻で見分ける
  const del=el('button',{className:'link',type:'button'},'消す'),ed=el('button',{className:'link',type:'button'},'書き足す');
  del.onclick=()=>{if(confirm('この記録を消しますか？'))keep(logsOf().filter(y=>!isL(y)))};
  const box=el('div',{className:'log'},el('p',{},[l.d?l.d.replace(/-/g,'/'):'日付なし',l.p,l.m].filter(Boolean).join('\n')),el('div',{className:'acts'},ed,del));
  ed.onclick=()=>{const date=el('input',{type:'date',className:'in',value:l.d||''}),place=el('input',{className:'in',placeholder:'例：幕山の登り口',value:l.p||''}),memo=el('textarea',{className:'in',rows:2,value:l.m||''}),ok=el('button',{className:'btn main wide',type:'button'},'保存');
   ok.onclick=async()=>{if(await keep(logsOf().map(y=>isL(y)?{...l,d:date.value,p:place.value.trim(),m:memo.value.trim()}:y)))toast('保存しました')};
   box.className='log edit';box.replaceChildren(lab('日付',date),lab('場所',place),lab('メモ',memo),ok)};
  return box};
 const paint=()=>{const logs=logsOf(),on=logs.length>0;seen.textContent=on?'✓ 過去に見た':'過去に見た';seen.setAttribute('aria-pressed',String(on));
  sec.replaceChildren(el('h2',{},'見た記録'),...(on?logs.map(row):[el('p',{className:'hint'},'上の「過去に見た」を押すと、今日の日付がここに残ります。')]),...(sharedNote(p)?[el('p',{className:'hint'},sharedNote(p))]:[]))};
 paint();return sec;
}

/* 拡大表示 */
const V=$('#viewer'),vi=V.querySelector('img');let z={s:1,x:0,y:0,min:1},pts=new Map(),tap=0,moved=false;
const put=()=>{const w=vi.naturalWidth*z.s,h=vi.naturalHeight*z.s,W=innerWidth,H=innerHeight;z.x=w<=W?(W-w)/2:Math.min(0,Math.max(W-w,z.x));z.y=h<=H?(H-h)/2:Math.min(0,Math.max(H-h,z.y));vi.style.transform=`translate(${z.x}px,${z.y}px) scale(${z.s})`};
const scaleAt=(s,cx,cy)=>{s=Math.min(z.min*8,Math.max(z.min,s));z.x=cx-(cx-z.x)*s/z.s;z.y=cy-(cy-z.y)*s/z.s;z.s=s;put()};
function view(i){vi.onload=()=>{z.min=z.s=Math.min(innerWidth/vi.naturalWidth,innerHeight/vi.naturalHeight);z.x=z.y=0;put()};vi.style.width='auto';vi.src=i.src;vi.alt=i.alt;V.hidden=false;document.body.style.overflow='hidden';history.pushState({v:1,d:history.state?.d||0},'')}
const hideV=()=>{V.hidden=true;document.body.style.overflow='';pts.clear()};
$('#vclose').onclick=()=>history.back();
V.addEventListener('pointerdown',e=>{if(e.target.id==='vclose')return;V.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===1)moved=false;else moved=true});
V.addEventListener('pointermove',e=>{const a=pts.get(e.pointerId);if(!a)return;const b=[e.clientX,e.clientY];
 if(pts.size===1){if(Math.hypot(b[0]-a[0],b[1]-a[1])<4&&!moved)return;moved=true;z.x+=b[0]-a[0];z.y+=b[1]-a[1];pts.set(e.pointerId,b);put()}
 else{const o=[...pts].find(([k])=>k!==e.pointerId)[1],d0=Math.hypot(a[0]-o[0],a[1]-o[1])||1,d1=Math.hypot(b[0]-o[0],b[1]-o[1]);pts.set(e.pointerId,b);z.x+=(b[0]-a[0])/2;z.y+=(b[1]-a[1])/2;scaleAt(z.s*d1/d0,(b[0]+o[0])/2,(b[1]+o[1])/2)}});
const up=e=>{if(!pts.delete(e.pointerId))return;if(!moved&&!pts.size&&e.type==='pointerup'){const n=Date.now();if(n-tap<350){scaleAt(z.s>z.min*1.2?z.min:z.min*3,e.clientX,e.clientY);tap=0}else tap=n}};
V.addEventListener('pointerup',up);V.addEventListener('pointercancel',up);addEventListener('resize',()=>{if(!V.hidden)vi.onload()});

/* 設定・初回 */
async function setup(first){
 const b=$('#setup'),pick=el('button',{className:'btn main wide',type:'button'},first?'データファイルを読み込む':'ファイルを読み込む（データ・記録）');pick.onclick=()=>$('#file').click();
 const w=el('div',{className:'setup'});
 if(!first){const x=el('button',{className:'btn',type:'button'},'もどる');x.onclick=goBack;w.append(el('div',{className:'bar'},x))}
 const hadRec=Object.keys(rec).length>0;
 if(first)w.append(el('section',{className:'sec'},el('h2',{},'野草早引き辞典 はじめの準備'),el('p',{},hadRec?'野草のデータがiPhoneから消えています。見た記録は残っています。もう一度データファイルを読み込んでください。':'写真とイラストの入ったデータファイルを、最初に1回だけ読み込みます。終わると圏外でも使えます。'),el('ol',{},el('li',{},'下のボタンを押す'),el('li',{},'「ファイルを選択」を選ぶ'),el('li',{},'「yasou_zenshu.zip」を選ぶ')),pick));
 else{const n=nLogs(),k=bk(),ex=el('button',{className:'btn wide',type:'button'},'記録を書き出す（控えを取る）');ex.onclick=exportRec;
  w.append(el('section',{className:'sec'},el('h2',{},'入っているデータ'),el('p',{},`${set.title}　${set.plants.length}種`),set.set==='spring-trial'?el('p',{},'全種版にするには、下の「ファイルを読み込む」から「yasou_zenshu.zip」を選びます。見た記録とお気に入りはそのまま残ります。'):'',el('p',{id:'off'},'')),
   SY.section(),el('section',{className:'sec'},el('h2',{},'見た記録の控え'),el('p',{},`記録は${n}件です。${SY.where()}`),el('p',{id:'bkinfo'},(k.d?`最後に控えを取った日：${k.d}`:'まだ控えを取っていません。')+(newLogs()?`（控えていない記録が${newLogs()}件あります）`:'')),ex,el('p',{},'押したあと「“ファイル”に保存」を選び、「iCloud Drive」に入れてください。iPhoneが壊れても残ります。元に戻すときは、下のボタンからそのファイルを選びます。'),pick),
   el('section',{className:'sec'},el('h2',{},'使うときの注意'),el('p',{},'食べられるかどうかの判断には使わないでください。毒の有無を網羅した辞典ではありません。'),el('p',{},'写真・イラスト・解説は『野草の名前』（高橋勝雄 解説・写真、松見勝弥 絵、山と溪谷社）からのものです。ご自身の学習用にとどめ、データを人に渡したり公開したりしないでください。')))}
 b.replaceChildren(w);
 if(!first){const c='serviceWorker'in navigator&&navigator.serviceWorker.controller;$('#off').textContent=c?'圏外で使う準備はできています。':'圏外で使う準備がまだです。電波のある所でアプリを一度閉じて、開き直してください。'}
}
$('#file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{toast('読み込んでいます…');await importFile(f)}catch(x){toast(x.name==='QuotaExceededError'?'iPhoneの空き容量が足りません':x.message||'読み込めませんでした。もう一度お試しください',15000)}};

/* ホーム画面のアプリとしてではなく、ブラウザで開いたときの注意 */
const asApp=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
let usual=false;try{usual=localStorage.getItem('yasou-usual')==='1'}catch(e){}
$('#where').hidden=asApp||usual||INSIDE;
$('#whereOk').onclick=()=>{try{localStorage.setItem('yasou-usual','1')}catch(e){}$('#where').hidden=true};

let routeNo=0;
async function route(){
 if(!V.hidden)hideV();const no=++routeNo,h=decodeURIComponent(location.hash.slice(1));const show=id=>['list','detail','setup'].forEach(x=>$('#'+x).hidden=x!==id);
 if(!set){await setup(true);show('setup');return}
 if(h==='setting'){await setup(false);show('setup');scrollTo(0,0);return}
 const p=set.plants.find(x=>x.id===h);
 if(p){oldUrls=oldUrls.concat(urls);urls=[];lazyOff();$('#cards').replaceChildren();await detail(p);if(no!==routeNo)return;show('detail');scrollTo(0,0);return}
 show('list');linkRow();await draw();if(no!==routeNo)return;scrollTo(0,scrollY0);
}
addEventListener('popstate',()=>{if(!V.hidden)hideV()});
addEventListener('hashchange',route);
$('#menuBtn').onclick=$('#bk').onclick=()=>{scrollY0=scrollY;go('setting')};
$('#clear').onclick=()=>{st={q:'',m:0,c:'',p:'',r:'',auto:true};$('#q').value='';draw()};
let qt;$('#q').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{st.q=e.target.value;if(st.q&&st.auto&&st.m){st.m=0}draw()},150)};
$('#q').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)e.target.blur()};
(async()=>{
 try{db=await open_();set=await get('meta','set')||null;rec=await allRec();await SY.init();if(set){const k=Object.keys(set.images);if(!await get('img',k[0])||!await get('img',k[k.length-1]))set=null}}catch(e){toast('保存場所を開けませんでした。Safariの「プライベート」を切ってください')}
 if(set){resetFilters();await tryShare()}await route();SY.kick();
 if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
