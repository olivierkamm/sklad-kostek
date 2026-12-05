'use strict';
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPES={S:'Set',M:'Figurka',G:'Gear',B:'Kniha',O:'Jiné'};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const normNo=(t,no)=>{no=String(no||'').trim().replace(/\s+/g,'');if(t==='S'&&/^\d+$/.test(no))no+='-1';return t==='M'?no.toLowerCase():no};
const CONDS={N:'nové',U:'použité',O:'otevřené'},condOf=c=>CONDS[c]?c:'N';
const natCmp=(a,b)=>String(a).localeCompare(String(b),'cs',{numeric:true,sensitivity:'base'});
const isTmp=no=>String(no).startsWith('N:');
const tmpNo=name=>'N:'+String(name).toLowerCase().replace(/\s+/g,' ').trim().slice(0,80);
const keyOf=(t,no,c,l)=>`${t}|${no}|${c}|${l}`;
const fold=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');

/* everything lives on the phone (IndexedDB), saved after every change */
const store=(()=>{let dp=null;const open=()=>dp||(dp=new Promise((res,rej)=>{const r=indexedDB.open('sklad-kostek-app',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
  const tx=async(mode,fn)=>{const d=await open();return new Promise((res,rej)=>{const t=d.transaction('kv',mode);const q=fn(t.objectStore('kv'));t.oncomplete=()=>res(q&&q.result);t.onerror=t.onabort=()=>rej(t.error)})};
  return{get:k=>tx('readonly',o=>o.get(k)),put:(k,v)=>tx('readwrite',o=>o.put(v,k))}})();
let S={items:[],locs:[],backupAt:0};let cur='';
try{cur=localStorage.getItem('curLoc')||''}catch(e){}
let saveChain=Promise.resolve();
function save(){const snap=JSON.parse(JSON.stringify(S));saveChain=saveChain.then(()=>store.put('state',snap)).catch(()=>toast('Uložení v telefonu selhalo. Udělej si zálohu.',true));try{localStorage.setItem('state-copy',JSON.stringify(S))}catch(e){}}

const locName=id=>(S.locs.find(l=>l.id===id)||{}).name||'(smazané místo)';
let tT;function toast(t,err){const e=$('toast');e.textContent=t;e.className='toast'+(err?' err':'');e.hidden=false;clearTimeout(tT);tT=setTimeout(()=>e.hidden=true,err?6000:2600)}

function addQty(type,no,cond,loc,d,name,extra){
  const k=keyOf(type,no,cond,loc);let it=S.items.find(i=>i.id===k);
  if(!it){if(d<=0)return;it={id:k,type,no,cond,loc,qty:0,name:name||''};applyCat(it);S.items.push(it)}
  it.qty+=d;if(name&&!it.name)it.name=name;if(extra)Object.assign(it,extra);it.updated=Date.now();
  if(it.qty<=0)S.items=S.items.filter(i=>i!==it);
  save();renderAll();
}

function addNote(type,no,cond,loc,note){note=String(note||'').trim();if(!note)return;const it=S.items.find(i=>i.id===keyOf(type,no,cond,loc));if(!it)return;
  const have=(it.note||'').split(/;\s*/).filter(Boolean);if(!have.some(h=>h.toLowerCase()===note.toLowerCase()))have.push(note);it.note=have.join('; ').slice(0,250);save();renderAll()}
/* tabs */
const views=['scan','list','locs'];
views.forEach(v=>$('t-'+v).onclick=()=>{if(v!=='list'&&selMode){selMode=false;sel.clear();renderStock()}views.forEach(x=>{$('v-'+x).hidden=x!==v;$('t-'+x).setAttribute('aria-selected',x===v)});scrollTo(0,0)});

/* render */
function renderPill(){
  const total=S.items.reduce((a,i)=>a+i.qty,0),days=S.backupAt?Math.floor((Date.now()-S.backupAt)/864e5):null,p=$('net');
  const old=total&&(days===null||days>=7);p.className='pill'+(old?' wait':'');
  $('netT').textContent=old?(days===null?'Bez zálohy':`Záloha před ${days} dny`):`${total} ks v telefonu`;
}
function renderLocs(){
  const sortedLocs=[...S.locs].sort((a,b)=>natCmp(a.name,b.name));
  const opts=sortedLocs.map(l=>`<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
  if(!S.locs.some(l=>l.id===cur))cur=sortedLocs[0]?.id||'';
  $('curLoc').innerHTML=S.locs.length?opts:'<option value="">Přidej místo v záložce Místa</option>';$('curLoc').value=cur;
  const f=$('fLoc').value;$('fLoc').innerHTML='<option value="">Všechna místa</option>'+opts;$('fLoc').value=S.locs.some(l=>l.id===f)?f:'';
  const cnt={};S.items.forEach(i=>cnt[i.loc]=(cnt[i.loc]||0)+i.qty);
  $('locList').innerHTML=S.locs.length?`<h2>Místa</h2>`+sortedLocs.map(l=>`<div class="it"><div class="locline"><span class="nm">${esc(l.name)}</span><span class="cnt">${cnt[l.id]||0}</span><span class="hint" style="margin:0">ks</span></div>
    <div class="row" style="gap:0;margin-left:-6px"><button class="lnk g" data-ren="${esc(l.id)}">Přejmenovat</button>${cnt[l.id]?'':`<button class="lnk" data-del="${esc(l.id)}">Smazat</button>`}</div></div>`).join('')
    :`<div class="empty"><b style="color:var(--ink)">Zatím žádná místa</b><br>Klepni pro rychlé přidání:<div class="chips">${['SK-A','SK-B','Postel','Skříň','Jiná adresa'].map(p=>`<button data-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>`;
}
function renderStock(){
  const total=S.items.reduce((a,i)=>a+i.qty,0);
  const g={};S.items.forEach(i=>{const k=i.type+'|'+i.no+'|'+i.cond;(g[k]=g[k]||{type:i.type,no:i.no,cond:i.cond,name:'',theme:'',year:'',rows:[]}).rows.push(i);for(const f of['name','theme','year','img'])if(i[f]&&!g[k][f])g[k][f]=i[f]});
  let list=Object.values(g);
  $('sum').innerHTML=`<div><b>${total}</b><span>kusů</span></div><div><b>${list.length}</b><span>položek</span></div><div><b>${list.filter(x=>x.rows.length>1).length}</b><span>na víc místech</span></div>`;
  const q=$('q').value.trim().toLowerCase(),fl=$('fLoc').value;
  if(fl)list=list.filter(x=>x.rows.some(r=>r.loc===fl));
  if(q)list=list.filter(x=>(x.no+' '+x.name).toLowerCase().includes(q));
  list.sort((a,b)=>a.no.localeCompare(b.no,undefined,{numeric:true}));
  $('stock').innerHTML=list.length?list.map(x=>`<div class="it"><div class="ithead">${x.img?`<img class="thumb" loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()">`:''}<div><div class="row"><span class="no">${esc(isTmp(x.no)?'bez čísla':x.no)}</span><span class="tag${x.rows.length>1?' y':''}">${esc(TYPES[x.type]||x.type)} · ${CONDS[x.cond]||'nové'}</span><span class="cnt r">${x.rows.reduce((a,r)=>a+r.qty,0)}×</span></div>
    ${x.name||x.theme?`<div class="nm">${esc([x.name,x.theme,x.year].filter(Boolean).join(' · '))}${isTmp(x.no)?' · číslo doplníme':''}</div>`:''}</div></div>
    ${x.rows.sort((a,b)=>natCmp(locName(a.loc),locName(b.loc))).map(r=>`<div class="lrow">${selMode?`<label><input type="checkbox" class="pick" data-pick="${esc(r.id)}"${sel.has(r.id)?' checked':''}><span>${esc(locName(r.loc))} · ${r.qty} ks</span></label>`:`<span><button class="locbtn" type="button" data-mv="${esc(r.id)}">${esc(locName(r.loc))}</button>${r.note?`<br><small style="color:var(--soft)">${esc(r.note)}</small>`:''}</span><div class="step"><button data-inc="${esc(r.id)}" data-d="-1" aria-label="Ubrat">−</button><b>${r.qty}</b><button data-inc="${esc(r.id)}" data-d="1" aria-label="Přidat">+</button></div>`}</div>`).join('')}</div>`).join('')
    :`<div class="empty">${S.items.length?'Nic neodpovídá hledání.':'Sklad je zatím prázdný. Začni v záložce Naskladnit.'}</div>`;
  renderSel();
}
let scanned=[];
function renderLog(){
  $('sLog').innerHTML=scanned.slice(-8).reverse().map((x,i)=>`<div class="it"><span class="no" style="font-size:17px">${x.q}×</span><span class="nm" style="color:var(--ink)">${esc(isTmp(x.no)?x.name:x.no)} <span style="color:var(--soft)">· ${esc(locName(x.loc))}${x.cond!=='N'&&CONDS[x.cond]?' · '+CONDS[x.cond]:''}${x.note?' · '+esc(x.note):''}</span></span>${x.undone?'<span class="hint" style="margin:0">vráceno</span>':`<button class="lnk g" data-undo="${scanned.length-1-i}">Zpět</button>`}</div>`).join('');
}
function renderAll(){renderPill();renderLocs();renderStock();renderLog();renderPhotos()}

/* scanning: iPhone "Skenovat text" fills the field, the sheet asks how many */
function parseNo(raw){
  const t=String(raw||'').replace(/[Oo](?=\d)|(?<=\d)[Oo]/g,'0');
  const toks=[...t.matchAll(/(?<![\d-])(\d{3,7}(?:-\d{1,2})?)(?![\d+])/g)].map(m=>m[1]);
  if(!toks.length)return '';
  const pick=toks.find(x=>/^\d{5}(-\d+)?$/.test(x))||toks.find(x=>/^\d{4,7}(-\d+)?$/.test(x))||toks[0];
  return normNo('S',pick);
}
function classify(raw){
  raw=String(raw||'').replace(/\s+/g,' ').trim();
  const no=parseNo(raw);if(no)return{no,name:(S.items.find(i=>i.no===no&&i.name)||{}).name||''};
  if((raw.match(/[A-Za-zÀ-ž]/g)||[]).length<3)return null;
  const f=fold(raw),known=S.items.find(i=>i.name&&!isTmp(i.no)&&fold(i.name)===f);
  if(known)return{no:known.no,name:known.name};
  return{no:tmpNo(raw),name:raw.slice(0,120),tmp:true};
}
let sh=null,shCondV='N',lastLen=0;
function openSheet(c){
  sh=c;$('veil').hidden=false;setCond('N');$('shNote').value='';$('shFix').hidden=!!c.photo;$('shPic').hidden=!c.photo;
  if(c.photo){$('shTag').textContent='Fotka · číslo dohledá Claude';$('shTag').className='tag newtag';$('shNo').textContent='Fotka č. '+c.id;$('shNo').className='shNo txt';
    $('shName').textContent='Zadej počet. Uloží se v telefonu i bez signálu.';$('shPic').src=c.url;setQty(1);return}
  $('shTag').textContent=c.tmp?'Název · číslo doplníme':'Set';$('shTag').className='tag'+(c.tmp?' newtag':' y');
  $('shNo').textContent=c.tmp?c.name:c.no;$('shNo').className='shNo'+(c.tmp?' txt':'');
  const have=S.items.filter(i=>i.no===c.no).reduce((a,i)=>a+i.qty,0);
  if(!c.tmp&&!c.name){const k=catGet(c.no);if(k&&k.n)c.name=k.n;else lookupOne(c.no).then(k=>{if(k&&sh===c){c.name=k.n;$('shName').textContent=[k.n,have?`už máš ${have} ks`:'Nový set ve skladu'].join(' · ')}})}
  $('shName').textContent=[c.name&&!c.tmp?c.name:'',have?`už máš ${have} ks`:(c.tmp?'':'Nový set ve skladu')].filter(Boolean).join(' · ');
  $('shFix').value=c.tmp?c.name:c.no.replace(/-1$/,'');
  setQty(1);
}
function closeSheet(){if(sh&&sh.url)URL.revokeObjectURL(sh.url);sh=null;$('veil').hidden=true;$('sNo').value='';lastLen=0;$('sPrev').hidden=true}
function setQty(q){q=Math.max(1,Math.min(999,parseInt(q)||1));$('shQty').value=q;[...$('shQuick').children].forEach(b=>b.setAttribute('aria-pressed',+b.textContent===q));$('shAdd').textContent=`Přidat ${q} ks do ${locName(cur)}`}
$('shMinus').onclick=()=>setQty(+$('shQty').value-1);$('shPlus').onclick=()=>setQty(+$('shQty').value+1);
$('shQuick').onclick=e=>{const b=e.target.closest('button');if(b)setQty(b.textContent)};
$('shQty').oninput=()=>setQty($('shQty').value);
function setCond(c){shCondV=c;[...$('shCond').children].forEach(x=>x.setAttribute('aria-pressed',x.dataset.c===c))}
$('shCond').onclick=e=>{const b=e.target.closest('button');if(b)setCond(b.dataset.c)};
$('shNoteChips').onclick=e=>{const b=e.target.closest('button');if(!b)return;const v=$('shNote').value.trim();$('shNote').value=v?(v.includes(b.textContent)?v:v+', '+b.textContent):b.textContent};
$('shFix').onchange=()=>{const c=classify($('shFix').value);if(c)openSheet(c)};
$('shCancel').onclick=()=>{closeSheet();if(fromCam)backToCam();else $('sNo').focus()};
$('veil').onclick=e=>{if(e.target===$('veil')){closeSheet();if(fromCam)backToCam()}};
function addFromSheet(){
  if(!sh)return;if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  if(sh.photo){const c=sh,q=Math.max(1,parseInt($('shQty').value)||1),note=$('shNote').value.trim();closeSheet();savePhoto(c,q,shCondV,cur,note);setTimeout(backToCam,350);return}
  const c=sh,q=Math.max(1,parseInt($('shQty').value)||1),cond=shCondV,note=$('shNote').value.trim();
  closeSheet();if(!fromCam)$('sNo').focus();
  addQty('S',c.no,cond,cur,q,c.name||'');addNote('S',c.no,cond,cur,note);if(fromCam)justAdded=c.no;setTimeout(backToCam,350);
  scanned.push({no:c.no,name:c.name,q,loc:cur,cond});renderLog();
  toast(`Přidáno ${q}× ${c.tmp?c.name:c.no}`);
}
$('shAdd').onclick=addFromSheet;
$('shQty').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addFromSheet()}};
$('sNo').oninput=()=>{const v=$('sNo').value,jump=v.length-lastLen;lastLen=v.length;
  const c=classify(v);$('sPrev').hidden=!c;$('sNum').textContent=c?(c.tmp?c.name:c.no):'';
  if(c&&jump>=3)openSheet(c)};
$('sForm').onsubmit=e=>{e.preventDefault();const c=classify($('sNo').value);
  if(!c){toast('Nenašel jsem číslo ani název. Naskenuj znovu nebo napiš.',true);$('sNo').focus();return}openSheet(c)};
$('sLog').onclick=e=>{const b=e.target.closest('button[data-undo]');if(!b)return;const x=scanned[+b.dataset.undo];if(!x||x.undone)return;x.undone=true;addQty('S',x.no,x.cond,x.loc,-x.q,'');toast(`Vráceno ${x.q}× ${isTmp(x.no)?x.name:x.no}`)};

/* camera scanner: live camera + OCR on the phone (works offline, nothing is sent anywhere) */
let justAdded='',ocr=null,ocrP=null,stream=null,scanning=false,fromCam=false,lastHit='',hits=0,busy=false,frame=0,zoomI=0,torchOn=false;
function getOcr(){
  if(ocr)return Promise.resolve(ocr);
  if(!ocrP)ocrP=(async()=>{
    const w=await Tesseract.createWorker('eng',1,{workerPath:'ocr/worker.min.js',corePath:'ocr/',langPath:'ocr',gzip:true,workerBlobURL:false,cacheMethod:'none'});
    await w.setParameters({tessedit_char_whitelist:'0123456789-+',tessedit_pageseg_mode:'7',classify_bln_numeric_mode:'1'});
    ocr=w;return w})().catch(e=>{ocrP=null;throw e});
  return ocrP;
}
/* warm the reader up in the background so the camera starts reading at once */
setTimeout(()=>{getOcr().catch(()=>{})},1500);
function camTrack(){return stream&&stream.getVideoTracks()[0]}
function zoomSteps(){const t=camTrack(),c=t&&t.getCapabilities?t.getCapabilities():{};
  if(c.zoom&&c.zoom.max>1){const lo=Math.max(1,c.zoom.min||1),hi=c.zoom.max;return{hw:true,z:[lo,Math.min(hi,2),Math.min(hi,3)].filter((v,i,a)=>a.indexOf(v)===i)}}
  return{hw:false,z:[1,2,3]}}
async function setZoom(i){const s=zoomSteps();zoomI=i%s.z.length;const z=s.z[zoomI],v=$('vid');
  if(s.hw){v.style.transform='';try{await camTrack().applyConstraints({advanced:[{zoom:z}]})}catch(e){}}
  else v.style.transform=z>1?`scale(${z})`:'';
  $('scZoom').textContent=(s.hw?z/s.z[0]:z).toFixed(0)+'×'}
async function openScanner(){
  if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  $('scanner').hidden=false;$('scLoc').textContent='Místo: '+locName(cur);$('scNo').textContent='';$('scHint').textContent='Připravuji čtečku…';$('guide').className='guide';
  try{
    if(!stream||!stream.active){stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:3840},height:{ideal:2160}},audio:false});$('vid').srcObject=stream;
      const t=camTrack(),c=t.getCapabilities?t.getCapabilities():{};
      try{if((c.focusMode||[]).includes('continuous'))await t.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch(e){}
      $('scTorch').hidden=!c.torch;torchOn=false;$('scTorch').classList.remove('on');setZoom(zoomI)}
    await $('vid').play().catch(()=>{});
  }catch(e){closeScanner();toast('Foťák se nepodařilo zapnout. Povol přístup ke kameře v Nastavení → Safari → Kamera.',true);return}
  try{await getOcr()}catch(e){closeScanner();toast('Čtečka se nenačetla. Otevři appku jednou se signálem.',true);return}
  $('scHint').textContent='';lastHit='';hits=0;scanning=true;loop();
}
function stopCam(){scanning=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
function closeScanner(){scanning=false;fromCam=false;$('scanner').hidden=true;stopCam()}
$('scClose').onclick=closeScanner;
$('camBtn').onclick=openScanner;
$('scZoom').onclick=()=>setZoom(zoomI+1);
$('scTorch').onclick=async()=>{torchOn=!torchOn;try{await camTrack().applyConstraints({advanced:[{torch:torchOn}]})}catch(e){torchOn=false}$('scTorch').classList.toggle('on',torchOn)};
/* clean up the cut-out for the reader: grey, stretch contrast, light text on dark -> flip, black/white */
function prep(src,sx,sy,sw,sh,h,bin){
  const k=Math.min(4,h/sh,2400/sw),W=Math.max(1,Math.round(sw*k)),H=Math.max(1,Math.round(sh*k)),P=12;
  const c=document.createElement('canvas');c.width=W+2*P;c.height=H+2*P;
  const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(src,sx,sy,sw,sh,P,P,W,H);
  const d=x.getImageData(P,P,W,H),p=d.data,n=W*H,g=new Uint8Array(n),hist=new Uint32Array(256);
  /* pick the grey version where the text stands out most: brightness, darkest channel (white text on colour)
     or brightest channel (black text on colour) */
  const tone=[(r,g_,b_)=>(77*r+150*g_+29*b_)>>8,(r,g_,b_)=>Math.min(r,g_,b_),(r,g_,b_)=>Math.max(r,g_,b_)];
  let g0=null,bestC=-99;
  for(const f of tone){const a=new Uint8Array(n),hh=new Uint32Array(256);for(let i=0,j=0;j<n;i+=4,j++){const v=f(p[i],p[i+1],p[i+2]);a[j]=v;hh[v]++}
    let l=0,u=255,m=0,q=0;for(;l<255;l++){q+=hh[l];if(q>n*.003)break}q=0;for(;u>0;u--){q+=hh[u];if(q>n*.003)break}q=0;for(;m<255;m++){q+=hh[m];if(q>=n/2)break}
    const ct=Math.max(u-m,m-l);if(ct>bestC+8){bestC=ct;g0=a}}
  for(let y=0;y<H;y++)for(let X=0;X<W;X++){const j=y*W+X;let sm=0,cn=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=X+dx;if(xx<0||xx>=W)continue;sm+=g0[yy*W+xx];cn++}}const l=(sm/cn)|0;g[j]=l;hist[l]++}
  /* compare each pixel with its surroundings (handles shadows, glare and light falling off across the box) */
  const I=new Float64Array((W+1)*(H+1));for(let y=0;y<H;y++){let row=0;for(let X=0;X<W;X++){row+=g[y*W+X];I[(y+1)*(W+1)+X+1]=I[y*(W+1)+X+1]+row}}
  const rr=Math.max(8,Math.round(H*.6)),dd=new Int16Array(n),dh=new Uint32Array(511);
  for(let y=0;y<H;y++){const y0=Math.max(0,y-rr),y1=Math.min(H,y+rr+1);for(let X=0;X<W;X++){const x0=Math.max(0,X-rr),x1=Math.min(W,X+rr+1);
    const m=(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((y1-y0)*(x1-x0));const v=Math.round(g[y*W+X]-m);dd[y*W+X]=v;dh[v+255]++}}
  let lo=0,hi=510,acc=0;for(;lo<510;lo++){acc+=dh[lo];if(acc>n*.003)break}acc=0;for(;hi>0;hi--){acc+=dh[hi];if(acc>n*.003)break}
  const up=hi-255,dn=255-lo,bright=up>dn,rng=Math.max(up,dn);
  if(rng<20)return null; /* nothing with contrast in the box */
  for(let i=0,j=0;j<n;i+=4,j++){const t=bright?dd[j]:-dd[j];const v=bin?(t>rng*.45?0:255):Math.max(0,Math.min(255,255-Math.max(0,t)*255/rng));p[i]=p[i+1]=p[i+2]=v}
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.putImageData(d,P,P);return c;
}
/* boxes like "18+ | 40730 | 145 pcs": find the characters and the tall divider bars on the cleaned picture,
   split them into groups and hand the reader only the group in the middle of the yellow box */
function focus(c){
  if(!c)return c;const W=c.width,H=c.height,x=c.getContext('2d',{willReadFrequently:true}),p=x.getImageData(0,0,W,H).data;
  const lab=new Int32Array(W*H),comps=[],st=[];let n=0;
  for(let i=0;i<W*H;i++){if(lab[i]||p[i*4]>=128)continue;n++;let x0=W,x1=0,y0=H,y1=0,a=0;st.push(i);lab[i]=n;
    while(st.length){const j=st.pop(),X=j%W,Y=(j/W)|0;a++;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;
      for(const k of [X>0?j-1:-1,X<W-1?j+1:-1,j-W,j+W])if(k>=0&&k<W*H&&!lab[k]&&p[k*4]<128){lab[k]=n;st.push(k)}}
    comps.push({x0,x1,y0,y1,w:x1-x0+1,h:y1-y0+1,a})}
  const chars=comps.filter(o=>o.h>=H*.12&&o.h<=H*.9&&o.w<=o.h*1.3&&o.w>=o.h*.12&&o.a>=o.w*o.h*.12);
  if(chars.length<4)return c;
  const med=a=>{const s=[...a].sort((u,v)=>u-v);return s[s.length>>1]};
  const th=med(chars.map(o=>o.h)),cy=med(chars.map(o=>(o.y0+o.y1)/2));
  const line=chars.filter(o=>o.h>=th*.55&&o.h<=th*1.25&&Math.abs((o.y0+o.y1)/2-cy)<th*.5).sort((u,v)=>u.x0-v.x0);
  const bars=comps.filter(o=>o.h>=th*1.3&&o.w<=th*.3&&o.y0<cy&&o.y1>cy).map(o=>(o.x0+o.x1)/2);
  if(line.length<4)return c;
  const groups=[];let g=null;
  for(const o of line){if(!g||o.x0-g.x1>th*.6||bars.some(b=>b>g.x1&&b<o.x0)){g={x0:o.x0,x1:o.x1,y0:o.y0,y1:o.y1,k:0};groups.push(g)}
    g.x1=Math.max(g.x1,o.x1);g.y0=Math.min(g.y0,o.y0);g.y1=Math.max(g.y1,o.y1);g.k++}
  if(groups.length<2)return c;
  const mid=W/2,d=o=>o.x0<=mid&&o.x1>=mid?0:Math.min(Math.abs(o.x0-mid),Math.abs(o.x1-mid));
  const pick=(groups.filter(o=>o.k>=4).sort((u,v)=>d(u)-d(v))[0])||groups.sort((u,v)=>d(u)-d(v))[0];
  const m=Math.round(th*.35),sx=Math.max(0,pick.x0-m),sy=Math.max(0,pick.y0-m),sw=Math.min(W,pick.x1+m+1)-sx,sh=Math.min(H,pick.y1+m+1)-sy;
  const o=document.createElement('canvas');o.width=sw+24;o.height=sh+24;const ox=o.getContext('2d');ox.fillStyle='#fff';ox.fillRect(0,0,o.width,o.height);
  ox.drawImage(c,sx,sy,sw,sh,12,12,sw,sh);o.full=c;
  /* blank out anything of a divider bar that pokes into the cut-out */
  for(const b of comps)if(b.h>=th*1.3&&b.w<=th*.3)ox.fillRect(b.x0-sx+12-1,b.y0-sy+12-1,b.w+2,b.h+2);
  return o;
}
const VARIANTS=[[120,true],[220,false],[220,true]];
function grab(){
  const v=$('vid'),vw=v.videoWidth,vh=v.videoHeight;if(!vw)return null;
  /* map the on-screen guide box to video pixels (object-fit: cover, plus any zoom) */
  const r=v.getBoundingClientRect(),g=$('guide').getBoundingClientRect(),sc=Math.max(r.width/vw,r.height/vh),ox=(r.width-vw*sc)/2,oy=(r.height-vh*sc)/2;
  const sx=Math.max(0,(g.left-r.left-ox)/sc),sy=Math.max(0,(g.top-r.top-oy)/sc),sw=Math.min(vw-sx,g.width/sc),shh=Math.min(vh-sy,g.height/sc);
  const [h,bin]=VARIANTS[frame++%VARIANTS.length];
  return focus(prep(v,sx,sy,sw,shh,h,bin));
}
/* upside-down boxes: read the way that worked last time; if that gives no sure number, also try the picture
   turned round and keep whichever the reader is clearly more sure about (it remembers the winner) */
let flip=false;
function rot180(c){if(!c)return c;const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const x=o.getContext('2d');
  x.translate(c.width,c.height);x.rotate(Math.PI);x.drawImage(c,0,0);if(c.full)o.full=rot180(c.full);return o}
async function readOne(c){const r=(await ocr.recognize(c)).data;let t=r.text||'',cf=r.confidence||0;
  /* the middle group held no number (e.g. a set name): read the whole box as before */
  if(c.full&&!parseNo(t.replace(/\s+/g,' '))){const r2=(await ocr.recognize(c.full)).data;t=r2.text||'';cf=r2.confidence||0}
  return{t,cf,ok:!!parseNo(t.replace(/\s+/g,' '))}}
async function readBoth(c){
  const a=await readOne(flip?rot180(c):c);if(a.ok&&a.cf>=60)return a.t;
  const b=await readOne(flip?c:rot180(c));
  if(b.ok&&(!a.ok||b.cf>a.cf+15)){flip=!flip;return b.t}
  return a.ok&&a.cf>=30?a.t:(a.ok&&a.cf>=b.cf?a.t:'')}
async function loop(){
  while(scanning){
    if(busy||document.hidden){await new Promise(r=>setTimeout(r,200));continue}
    const c=grab();if(!c){await new Promise(r=>setTimeout(r,120));continue}
    busy=true;let txt='';
    try{txt=await readBoth(c)}catch(e){}
    busy=false;if(!scanning)break;
    const no=parseNo(txt.replace(/\s+/g,' '));
    if(no&&no===justAdded){$('scNo').textContent='';$('scHint').textContent=`${no} přidáno. Namiř na další krabici.`;await new Promise(r=>setTimeout(r,100));continue}
    if(!no)justAdded='';
    if(no&&/^\d{4,7}-\d+$/.test(no)){
      $('scNo').textContent=no;
      if(no===lastHit)hits++;else{lastHit=no;hits=1}
      /* a set already in the stock needs one read, a new number two matching reads */
      const known=S.items.some(i=>i.no===no);
      if(hits>=2||known){$('guide').className='guide hit';try{navigator.vibrate?.(60)}catch(e){}scanning=false;fromCam=true;
        await new Promise(r=>setTimeout(r,200));
        const c2=classify(no);openSheet(c2);return}
      $('scHint').textContent='Drž chvilku…';
    }else{$('scHint').textContent=txt.trim()?'Číslo zatím nečtu. Přibliž se nebo klepni na 2×':'';}
    await new Promise(r=>setTimeout(r,60));
  }
}
function backToCam(){if(fromCam&&!$('scanner').hidden){lastHit='';hits=0;$('scNo').textContent='';$('guide').className='guide';$('scLoc').textContent='Místo: '+locName(cur);scanning=true;loop()}}
window.__scan={grab:()=>grab(),getOcr,prep,focus,parseNo,rot180,readBoth,setOcr:w=>{ocr=w},flip:()=>flip};

/* manual */
let mCond='N';
$('mCond').onclick=e=>{const b=e.target.closest('button');if(!b)return;mCond=b.dataset.c;[...$('mCond').children].forEach(x=>x.setAttribute('aria-pressed',x===b))};
$('manual').onsubmit=e=>{e.preventDefault();
  const t=$('mType').value,no=normNo(t,$('mNo').value),q=Math.max(1,parseInt($('mQty').value)||1);
  if(!no){$('mNo').focus();return}if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  addQty(t,no,mCond,cur,q,'');toast(`Přidáno ${q}× ${no} do ${locName(cur)}`);$('mNo').value='';$('mQty').value=1;
};

/* stock + locations */
$('stock').onclick=e=>{const m=e.target.closest('button[data-mv]');if(m){openMove(m.dataset.mv);return}
  const b=e.target.closest('button[data-inc]');if(!b)return;const it=S.items.find(i=>i.id===b.dataset.inc);if(it)addQty(it.type,it.no,it.cond,it.loc,+b.dataset.d,'')};
$('q').oninput=renderStock;$('fLoc').onchange=renderStock;
$('curLoc').onchange=e=>{cur=e.target.value;try{localStorage.setItem('curLoc',cur)}catch(x){}};
function addLoc(name){name=name.trim();if(!name)return;const id=uid();S.locs.push({id,name,created:Date.now()});cur=id;try{localStorage.setItem('curLoc',cur)}catch(x){}save();renderAll();toast(`Místo „${name}“ přidáno`)}
$('locForm').onsubmit=e=>{e.preventDefault();addLoc($('locName').value);$('locName').value=''};
$('locList').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.preset)addLoc(b.dataset.preset);
  else if(b.dataset.del){if(b.textContent!=='Opravdu smazat?'){b.textContent='Opravdu smazat?';return}S.locs=S.locs.filter(l=>l.id!==b.dataset.del);save();renderAll()}
  else if(b.dataset.ren){const box=b.closest('.it'),l=S.locs.find(x=>x.id===b.dataset.ren);if(!l)return;
    box.innerHTML='<form style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px"><input aria-label="Nový název"><button class="btn" type="submit" style="width:auto">Uložit</button></form>';
    const f=box.querySelector('form'),inp=f.querySelector('input');inp.value=l.name;inp.focus();
    f.onsubmit=ev=>{ev.preventDefault();const v=inp.value.trim();if(v)l.name=v;save();renderAll()}}
};

/* photo queue: photograph a box + count offline, Claude identifies the sets later */
const photoFiles=new Map();
function toCanvas(src,w,h){const k=Math.min(1,1600/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(src,0,0,c.width,c.height);return c}
function askPhoto(canvas){if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  const id=(S.photoSeq||0)+1;canvas.toBlob(b=>{openSheet({photo:true,id,canvas,url:URL.createObjectURL(b)})},'image/jpeg',.6)}
function savePhoto(c,q,cond,loc,note){
  const src=c.canvas,W=src.width,bar=Math.max(56,Math.round(src.height*.08)),out=document.createElement('canvas');out.width=W;out.height=src.height+bar;
  const x=out.getContext('2d');x.drawImage(src,0,0);x.fillStyle='#000';x.fillRect(0,src.height,W,bar);x.fillStyle='#ffd400';x.font=`700 ${Math.round(bar*.55)}px system-ui,sans-serif`;x.textBaseline='middle';
  x.fillText(`#${c.id}   ${q}×   ${locName(loc)}   ${CONDS[cond]}${note?'   '+note:''}`,Math.round(bar*.3),src.height+bar/2);
  out.toBlob(async b=>{try{await store.put('ph:'+c.id,b)}catch(e){toast('Fotku se nepodařilo uložit.',true);return}
    S.photoSeq=Math.max(S.photoSeq||0,c.id);(S.photos=S.photos||[]).push({id:c.id,q,cond,loc,note:note||'',at:Date.now()});
    photoFiles.set(c.id,new File([b],`krabice-${c.id}.jpg`,{type:'image/jpeg'}));save();renderAll();toast(`Fotka č. ${c.id} uložena (${q}×)`)},'image/jpeg',.82);
}
$('scShot').onclick=()=>{const v=$('vid');if(!v.videoWidth)return;scanning=false;fromCam=true;askPhoto(toCanvas(v,v.videoWidth,v.videoHeight))};
$('phBtn').onclick=()=>{if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}$('phFile').click()};
$('phFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const u=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{URL.revokeObjectURL(u);fromCam=false;askPhoto(toCanvas(im,im.naturalWidth,im.naturalHeight))};im.onerror=()=>toast('Fotku se nepodařilo načíst.',true);im.src=u};
function renderPhotos(){const P=S.photos||[];$('phCard').hidden=!P.length;if(!P.length)return;
  $('phCount').textContent=`${P.length} ${P.length===1?'fotka':P.length<5?'fotky':'fotek'} · ${P.reduce((a,p)=>a+p.q,0)} ks`;
  $('phList').innerHTML=P.map(p=>`<div class="it phit"><img data-ph="${p.id}" alt=""><span class="nm" style="color:var(--ink)"><b>#${p.id}</b> · ${p.q}× · ${esc(locName(p.loc))}${p.cond!=='N'&&CONDS[p.cond]?' · '+CONDS[p.cond]:''}${p.note?' · '+esc(p.note):''}</span><button class="lnk" data-phdel="${p.id}">Smazat</button></div>`).join('');
  $('phList').querySelectorAll('img[data-ph]').forEach(async im=>{const id=+im.dataset.ph;let f=photoFiles.get(id);
    if(!f){try{const b=await store.get('ph:'+id);if(b){f=new File([b],`krabice-${id}.jpg`,{type:'image/jpeg'});photoFiles.set(id,f)}}catch(e){}}
    if(f)im.src=URL.createObjectURL(f)});
}
$('phList').onclick=async e=>{const b=e.target.closest('button[data-phdel]');if(!b)return;const id=+b.dataset.phdel;
  if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Opravdu smazat?';return}
  S.photos=(S.photos||[]).filter(p=>p.id!==id);photoFiles.delete(id);save();renderAll();try{await store.put('ph:'+id,null)}catch(x){}};
$('phSend').onclick=async()=>{const files=(S.photos||[]).map(p=>photoFiles.get(p.id)).filter(Boolean);
  if(!files.length){toast('Fotky se ještě načítají, zkus to za chvilku.',true);return}
  if(navigator.canShare&&navigator.canShare({files})){try{await navigator.share({files})}catch(e){}return}
  files.forEach((f,i)=>setTimeout(()=>download(f,f.name),i*400))};
$('phPasteBtn').onclick=()=>{$('phPasteBox').hidden=!$('phPasteBox').hidden;if(!$('phPasteBox').hidden)$('phText').focus()};
function parseReply(t){const out=[];for(const line of String(t).split(/\n/)){
  const m=line.match(/#\s*(\d+)\D*?(\b\d{3,7}(?:-\d{1,2})?\b)(.*)$/);if(!m)continue;
  out.push({id:+m[1],no:normNo('S',m[2]),name:m[3].replace(/^[\s\-–—:·|,]+/,'').replace(/\*+/g,'').trim().slice(0,120)})}return out}
$('phApply').onclick=async()=>{const rows=parseReply($('phText').value),P=S.photos||[];let n=0,ks=0;const done=new Set();
  for(const r of rows){const p=P.find(x=>x.id===r.id);if(!p)continue;addQty('S',r.no,p.cond,p.loc,p.q,r.name);addNote('S',r.no,p.cond,p.loc,p.note);done.add(p.id);n++;ks+=p.q}
  if(!n){toast('V textu jsem nenašel žádné řádky jako „#12 10294 Název“.',true);return}
  S.photos=P.filter(p=>!done.has(p.id));for(const id of done){photoFiles.delete(id);try{await store.put('ph:'+id,null)}catch(e){}}
  $('phText').value='';$('phPasteBox').hidden=true;save();renderAll();
  toast(`Přidáno ${ks} ks (${n} ${n===1?'set':n<5?'sety':'setů'})${S.photos.length?`, ${S.photos.length} fotek zbývá`:''}`)};
window.__photo={parseReply};

/* files: Excel table, backup and restore */
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000)}
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}})();
function zip(files){const enc=new TextEncoder(),parts=[],cd=[];let off=0;
  for(const[name,str]of files){const n=enc.encode(name),d=enc.encode(str),crc=CRC(d);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,n.length,true);
    parts.push(new Uint8Array(h.buffer),n,d);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,n.length,true);c.setUint32(42,off,true);
    cd.push(new Uint8Array(c.buffer),n);off+=30+n.length+d.length}
  const cdLen=cd.reduce((a,x)=>a+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdLen,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cd,new Uint8Array(e.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
const xe=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
function sheetXml(rows,widths){const col=i=>String.fromCharCode(65+i);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r,ri)=>`<row r="${ri+1}">${r.map((v,ci)=>typeof v==='number'?`<c r="${col(ci)}${ri+1}"${ri?'':' s="1"'}><v>${v}</v></c>`:`<c r="${col(ci)}${ri+1}" t="inlineStr"${ri?'':' s="1"'}><is><t xml:space="preserve">${xe(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(rows[0].length-1)}${rows.length}"/></worksheet>`}
function buildXlsx(){
  const lo=id=>locName(id),T=t=>TYPES[t]||t,C=c=>({N:'Nové',U:'Použité',O:'Otevřené'})[c]||'Nové',N=no=>isTmp(no)?'':no;
  const items=[...S.items].sort((a,b)=>a.no.localeCompare(b.no,undefined,{numeric:true})||natCmp(lo(a.loc),lo(b.loc)));
  const g={};items.forEach(i=>{const k=i.type+'|'+i.no+'|'+i.cond;(g[k]=g[k]||{...i,qty:0,locs:[]});g[k].qty+=i.qty;g[k].locs.push(`${lo(i.loc)} (${i.qty})`);if(i.name&&!g[k].name)g[k].name=i.name});
  const s1=[['Číslo','Název','Téma','Rok','Typ','Stav','Počet celkem','Místa'],...Object.values(g).map(x=>[N(x.no),x.name||'',x.theme||'',x.year?+x.year:'',T(x.type),C(x.cond),x.qty,x.locs.join(', ')])];
  const s2=[['Číslo','Název','Typ','Stav','Místo','Počet','Poznámka'],...items.map(i=>[N(i.no),i.name||'',T(i.type),C(i.cond),lo(i.loc),i.qty,i.note||''])];
  const wb=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Souhrn" sheetId="1" r:id="rId1"/><sheet name="Podle míst" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Souhrn!$A$1:$H$${s1.length}</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'Podle míst'!$A$1:$F$${s2.length}</definedName></definedNames></workbook>`;
  return zip([
    ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',wb],
    ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFCC00"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml',sheetXml(s1,[12,40,18,7,10,10,13,50])],
    ['xl/worksheets/sheet2.xml',sheetXml(s2,[12,40,10,10,20,8,34])],
  ]);
}

$('xlsBtn').onclick=()=>{if(!S.items.length){toast('Sklad je zatím prázdný.',true);return}download(buildXlsx(),`sklad-${today()}.xlsx`)};
$('bakBtn').onclick=()=>{S.backupAt=Date.now();save();renderPill();download(new Blob([JSON.stringify({app:'sklad-kostek',version:1,saved:new Date().toISOString(),locs:S.locs,items:S.items},null,1)],{type:'application/json'}),`sklad-zaloha-${today()}.json`);toast('Záloha uložená do Souborů')};
$('resFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(!Array.isArray(d.items)||!Array.isArray(d.locs))throw 0;
    const clean=d.items.filter(i=>i&&i.no&&i.loc&&+i.qty>0).map(i=>({id:keyOf(i.type||'S',String(i.no),condOf(i.cond),String(i.loc)),type:i.type||'S',no:String(i.no),cond:condOf(i.cond),loc:String(i.loc),qty:Math.round(+i.qty),name:String(i.name||''),note:String(i.note||''),theme:String(i.theme||''),year:i.year||'',img:/^https:\/\//.test(i.img||'')?String(i.img):'',updated:i.updated||Date.now()}));
    pendingRestore={locs:d.locs.filter(l=>l&&l.id&&l.name).map(l=>({id:String(l.id),name:String(l.name),created:l.created||0})),items:clean};
    $('resInfo').textContent=`Soubor má ${clean.reduce((a,i)=>a+i.qty,0)} ks a ${pendingRestore.locs.length} míst. Nahradí to všechno, co je teď v telefonu.`;$('resBox').hidden=false;
  }catch(x){toast('Tohle není záloha ze Skladu kostek.',true)}};
let pendingRestore=null;
$('resYes').onclick=()=>{if(!pendingRestore)return;S.locs=pendingRestore.locs;S.items=pendingRestore.items;pendingRestore=null;$('resBox').hidden=true;save();renderAll();toast('Záloha nahraná')};
$('resNo').onclick=()=>{pendingRestore=null;$('resBox').hidden=true};


/* move sets between locations: one at a time, or several at once */
function moveRow(it,to,q){if(!it||!to||to===it.loc)return 0;q=Math.max(0,Math.min(it.qty,q??it.qty));if(!q)return 0;
  const k=keyOf(it.type,it.no,it.cond,to);let t=S.items.find(i=>i.id===k);
  if(!t){t={id:k,type:it.type,no:it.no,cond:it.cond,loc:to,qty:0,name:it.name||''};for(const f of['theme','year','img'])if(it[f])t[f]=it[f];S.items.push(t)}
  t.qty+=q;if(it.note){const have=(t.note||'').split(/;\s*/).filter(Boolean);for(const n of it.note.split(/;\s*/))if(n&&!have.some(h=>h.toLowerCase()===n.toLowerCase()))have.push(n);t.note=have.join('; ').slice(0,250)}
  t.updated=it.updated=Date.now();it.qty-=q;if(it.qty<=0)S.items=S.items.filter(i=>i!==it);return q}
const locOpts=(skip)=>[...S.locs].sort((a,b)=>natCmp(a.name,b.name)).map(l=>`<option value="${esc(l.id)}"${l.id===skip?' disabled':''}>${esc(l.name)}${l.id===skip?' (teď tady)':''}</option>`).join('');
let mv=null;
function openMove(id){const it=S.items.find(i=>i.id===id);if(!it)return;
  if(S.locs.length<2){toast('Nejdřív si v záložce Místa přidej místo, kam to chceš dát.',true);return}
  mv=it;$('mvNo').textContent=isTmp(it.no)?it.name:it.no;$('mvName').textContent=isTmp(it.no)?'':(it.name||'');
  $('mvFrom').textContent=`Teď: ${locName(it.loc)} · ${it.qty} ks`;
  $('mvTo').innerHTML='<option value="">Vyber místo…</option>'+locOpts(it.loc);$('mvTo').value='';
  $('mvQtyBox').hidden=it.qty<2;mvQty(it.qty);$('mvVeil').hidden=false}
function mvQty(q){if(!mv)return;q=Math.max(1,Math.min(mv.qty,parseInt(q)||1));$('mvQty').value=q;$('mvGo').textContent=q===mv.qty?'Přesunout vše':`Přesunout ${q} ks`}
$('mvMinus').onclick=()=>mvQty(+$('mvQty').value-1);$('mvPlus').onclick=()=>mvQty(+$('mvQty').value+1);$('mvQty').oninput=()=>mvQty($('mvQty').value);
const closeMove=()=>{mv=null;$('mvVeil').hidden=true};
$('mvCancel').onclick=closeMove;$('mvVeil').onclick=e=>{if(e.target===$('mvVeil'))closeMove()};
$('mvGo').onclick=()=>{const to=$('mvTo').value;if(!to){toast('Vyber, kam to přesunout.',true);$('mvTo').focus();return}
  const n=moveRow(mv,to,mv.qty<2?mv.qty:+$('mvQty').value);closeMove();save();renderAll();if(n)toast(`Přesunuto ${n} ks do ${locName(to)}`)};
let selMode=false;const sel=new Set();
function renderSel(){const live=new Set(S.items.map(i=>i.id));for(const id of[...sel])if(!live.has(id))sel.delete(id);
  $('selBtn').textContent=selMode?'Hotovo':'Vybrat víc a přesunout';$('selAll').hidden=!selMode;$('selBar').hidden=!selMode;
  document.body.style.paddingBottom=selMode?'130px':'';document.body.classList.toggle('sel',selMode);if(!selMode)return;const n=[...sel].reduce((a,id)=>a+((S.items.find(i=>i.id===id)||{}).qty||0),0);
  $('selN').textContent=sel.size?`Vybráno ${sel.size} (${n} ks)`:'Klepni na sety, které chceš přesunout';$('selGo').disabled=!sel.size;
  const v=$('selTo').value;$('selTo').innerHTML='<option value="">Kam přesunout…</option>'+locOpts();$('selTo').value=S.locs.some(l=>l.id===v)?v:''}
$('selBtn').onclick=()=>{selMode=!selMode;sel.clear();renderStock()};
$('selAll').onclick=()=>{const boxes=[...$('stock').querySelectorAll('[data-pick]')],all=boxes.every(b=>sel.has(b.dataset.pick));boxes.forEach(b=>all?sel.delete(b.dataset.pick):sel.add(b.dataset.pick));renderStock()};
$('stock').addEventListener('change',e=>{const b=e.target.closest('[data-pick]');if(!b)return;b.checked?sel.add(b.dataset.pick):sel.delete(b.dataset.pick);renderSel()});
$('selGo').onclick=()=>{const to=$('selTo').value;if(!sel.size)return;if(!to){toast('Vyber dole, kam to přesunout.',true);$('selTo').focus();return}
  let n=0;for(const id of[...sel])n+=moveRow(S.items.find(i=>i.id===id),to);sel.clear();selMode=false;save();renderAll();toast(`Přesunuto ${n} ks do ${locName(to)}`)};

/* set names, themes and pictures from Rebrickable (free key, kept only on this phone) */
let CAT={},catReady=null,rbBusy=false;
const catNo=no=>String(no||'').toLowerCase();
function catGet(no){return CAT[catNo(no)]}
function applyCat(it){if(it.type!=='S'||isTmp(it.no))return false;const k=catGet(it.no);if(!k||!k.n)return false;
  let ch=false;const set=(f,v)=>{if(v&&it[f]!==v){it[f]=v;ch=true}};set('name',k.n);set('theme',k.t);set('year',k.y);set('img',k.i);return ch}
const rbKey=()=>{try{return localStorage.getItem('rbKey')||''}catch(e){return ''}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let lastCall=0;
async function rb(path){const key=rbKey();if(!key)throw new Error('nokey');
  for(let a=0;a<4;a++){const wait=lastCall+1100-Date.now();if(wait>0)await sleep(wait);lastCall=Date.now();
    const r=await fetch(`https://rebrickable.com/api/v3/lego/${path}${path.includes('?')?'&':'?'}key=${encodeURIComponent(key)}`);
    if(r.status===429){await sleep(4000*(a+1));continue}
    if(r.status===404)return null;if(r.status===401||r.status===403)throw new Error('badkey');
    if(!r.ok)throw new Error('http');return r.json()}
  throw new Error('busy')}
let THEMES=null;
async function themes(){if(THEMES)return THEMES;const t=await store.get('themes');if(t&&Date.now()-t.at<30*864e5)return THEMES=t.m;
  const d=await rb('themes/?page_size=1000'),by={},m={};(d&&d.results||[]).forEach(x=>by[x.id]=x);
  for(const id in by){let x=by[id],g=0;while(x.parent_id&&by[x.parent_id]&&g++<10)x=by[x.parent_id];m[id]=x.name}
  await store.put('themes',{at:Date.now(),m});return THEMES=m}
const inFlight={};
function lookupOne(no){no=catNo(no);if(CAT[no])return Promise.resolve(CAT[no]);if(!rbKey()||!navigator.onLine)return Promise.resolve(null);
  return inFlight[no]||(inFlight[no]=(async()=>{try{const d=await rb(`sets/${encodeURIComponent(no)}/`);
    const k=d?{n:d.name,y:d.year?String(d.year):'',t:(await themes())[d.theme_id]||'',i:d.set_img_url||'',at:Date.now()}:{miss:1,at:Date.now()};
    CAT[no]=k;store.put('cat',CAT).catch(()=>{});
    if(k.n){let ch=false;S.items.forEach(i=>{if(catNo(i.no)===no&&applyCat(i))ch=true});if(ch){save();renderAll()}if(k.i)fetch(k.i,{mode:'no-cors'}).catch(()=>{})}
    return k.n?k:null}catch(e){if(e.message==='badkey')rbBad();return null}finally{delete inFlight[no]}})())}
function rbBad(){toast('Klíč z Rebrickable nefunguje. Zkontroluj ho v záložce Sklad.',true);try{localStorage.setItem('rbBad','1')}catch(e){}renderRb()}
function todo(){const seen=new Set(),out=[];for(const i of S.items){const no=catNo(i.no);if(i.type!=='S'||isTmp(i.no)||seen.has(no))continue;seen.add(no);
  const k=CAT[no];if(!k||(k.miss&&Date.now()-k.at>14*864e5))out.push(no)}return out}
async function fillAll(manual){if(rbBusy||!rbKey())return;if(!navigator.onLine){if(manual)toast('Teď nejsi na internetu. Zkus to, až budeš mít signál.',true);return}
  rbBusy=true;let ch=false;S.items.forEach(i=>{if(applyCat(i))ch=true});if(ch){save();renderAll()}
  const list=todo();let done=0,found=0;
  try{if(list.length)await themes();
    for(const no of list){if(!navigator.onLine||!rbKey())break;$('rbInfo').textContent=`Stahuju názvy a obrázky… ${done}/${list.length}`;
      if(await lookupOne(no))found++;done++}
    // keep pictures for offline use
    const imgs=[...new Set(S.items.map(i=>i.img).filter(Boolean))];for(const u of imgs)await fetch(u,{mode:'no-cors'}).catch(()=>{});
    if(manual||found)toast(list.length?`Doplněno ${found} setů${done-found?`, ${done-found} jsem nenašel`:''}`:'Všechny sety už mají název i obrázek');
  }catch(e){}finally{rbBusy=false;renderRb()}}
function renderRb(){const k=rbKey(),bad=(()=>{try{return localStorage.getItem('rbBad')==='1'}catch(e){return false}})();
  $('rbKeyBox').hidden=!!k&&!bad;$('rbRun').hidden=!k;
  if(rbBusy)return;const sets=new Set(S.items.filter(i=>i.type==='S'&&!isTmp(i.no)).map(i=>catNo(i.no))),have=[...sets].filter(n=>CAT[n]&&CAT[n].n).length;
  $('rbInfo').textContent=!k?'Appka umí sama doplnit přesné názvy setů, téma, rok a obrázek krabice. Stačí jednou vložit klíč (je zdarma).'
    :bad?'Klíč nefunguje. Vlož ho prosím znovu.'
    :`Hotovo u ${have} z ${sets.size} setů. Když jsi na internetu, appka doplňuje nové sety sama. Obrázky se uloží i pro sklep bez signálu.`}
$('rbSave').onclick=()=>{const v=$('rbKey').value.trim();if(!/^[0-9a-f]{20,64}$/i.test(v)){toast('Tohle nevypadá jako klíč. Zkopíruj celý klíč z Rebrickable.',true);return}
  try{localStorage.setItem('rbKey',v);localStorage.removeItem('rbBad')}catch(e){}$('rbKey').value='';renderRb();toast('Klíč uložený v telefonu');fillAll(true)};
$('rbGo').onclick=()=>{for(const n in CAT)if(CAT[n].miss)delete CAT[n];fillAll(true)};
$('rbForget').onclick=e=>{if(e.target.textContent!=='Opravdu smazat klíč?'){e.target.textContent='Opravdu smazat klíč?';return}e.target.textContent='Smazat klíč z telefonu';try{localStorage.removeItem('rbKey');localStorage.removeItem('rbBad')}catch(x){}renderRb()};
addEventListener('online',()=>fillAll(false));
/* start */
(async()=>{
  try{const s=await store.get('state');if(s)S=s;else{const c=localStorage.getItem('state-copy');if(c)S=JSON.parse(c)}}catch(e){}
  S.items=S.items||[];S.locs=S.locs||[];S.photos=S.photos||[];
  try{CAT=(await store.get('cat'))||{}}catch(e){}renderAll();renderRb();setTimeout(()=>fillAll(false),1500);
  try{navigator.storage?.persist?.()}catch(e){}
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  $('installTip').hidden=!!standalone;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
