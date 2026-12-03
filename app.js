'use strict';
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPES={S:'Set',M:'Figurka',G:'Gear',B:'Kniha',O:'Jiné'};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const normNo=(t,no)=>{no=String(no||'').trim().replace(/\s+/g,'');if(t==='S'&&/^\d+$/.test(no))no+='-1';return t==='M'?no.toLowerCase():no};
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
  if(!it){if(d<=0)return;it={id:k,type,no,cond,loc,qty:0,name:name||''};S.items.push(it)}
  it.qty+=d;if(name&&!it.name)it.name=name;if(extra)Object.assign(it,extra);it.updated=Date.now();
  if(it.qty<=0)S.items=S.items.filter(i=>i!==it);
  save();renderAll();
}

/* tabs */
const views=['scan','list','locs'];
views.forEach(v=>$('t-'+v).onclick=()=>{views.forEach(x=>{$('v-'+x).hidden=x!==v;$('t-'+x).setAttribute('aria-selected',x===v)});scrollTo(0,0)});

/* render */
function renderPill(){
  const total=S.items.reduce((a,i)=>a+i.qty,0),days=S.backupAt?Math.floor((Date.now()-S.backupAt)/864e5):null,p=$('net');
  const old=total&&(days===null||days>=7);p.className='pill'+(old?' wait':'');
  $('netT').textContent=old?(days===null?'Bez zálohy':`Záloha před ${days} dny`):`${total} ks v telefonu`;
}
function renderLocs(){
  const opts=S.locs.map(l=>`<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
  if(!S.locs.some(l=>l.id===cur))cur=S.locs[0]?.id||'';
  $('curLoc').innerHTML=S.locs.length?opts:'<option value="">Přidej místo v záložce Místa</option>';$('curLoc').value=cur;
  const f=$('fLoc').value;$('fLoc').innerHTML='<option value="">Všechna místa</option>'+opts;$('fLoc').value=S.locs.some(l=>l.id===f)?f:'';
  const cnt={};S.items.forEach(i=>cnt[i.loc]=(cnt[i.loc]||0)+i.qty);
  $('locList').innerHTML=S.locs.length?`<h2>Místa</h2>`+S.locs.map(l=>`<div class="it"><div class="locline"><span class="nm">${esc(l.name)}</span><span class="cnt">${cnt[l.id]||0}</span><span class="hint" style="margin:0">ks</span></div>
    <div class="row" style="gap:0;margin-left:-6px"><button class="lnk g" data-ren="${esc(l.id)}">Přejmenovat</button>${cnt[l.id]?'':`<button class="lnk" data-del="${esc(l.id)}">Smazat</button>`}</div></div>`).join('')
    :`<div class="empty"><b style="color:var(--ink)">Zatím žádná místa</b><br>Klepni pro rychlé přidání:<div class="chips">${['SK-A','SK-B','Postel','Skříň','Jiná adresa'].map(p=>`<button data-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>`;
}
function renderStock(){
  const total=S.items.reduce((a,i)=>a+i.qty,0);
  const g={};S.items.forEach(i=>{const k=i.type+'|'+i.no+'|'+i.cond;(g[k]=g[k]||{type:i.type,no:i.no,cond:i.cond,name:'',theme:'',year:'',rows:[]}).rows.push(i);for(const f of['name','theme','year'])if(i[f]&&!g[k][f])g[k][f]=i[f]});
  let list=Object.values(g);
  $('sum').innerHTML=`<div><b>${total}</b><span>kusů</span></div><div><b>${list.length}</b><span>položek</span></div><div><b>${list.filter(x=>x.rows.length>1).length}</b><span>na víc místech</span></div>`;
  const q=$('q').value.trim().toLowerCase(),fl=$('fLoc').value;
  if(fl)list=list.filter(x=>x.rows.some(r=>r.loc===fl));
  if(q)list=list.filter(x=>(x.no+' '+x.name).toLowerCase().includes(q));
  list.sort((a,b)=>a.no.localeCompare(b.no,undefined,{numeric:true}));
  $('stock').innerHTML=list.length?list.map(x=>`<div class="it"><div class="row"><span class="no">${esc(isTmp(x.no)?'bez čísla':x.no)}</span><span class="tag${x.rows.length>1?' y':''}">${esc(TYPES[x.type]||x.type)} · ${x.cond==='U'?'použité':'nové'}</span><span class="cnt r">${x.rows.reduce((a,r)=>a+r.qty,0)}×</span></div>
    ${x.name||x.theme?`<div class="nm">${esc([x.name,x.theme,x.year].filter(Boolean).join(' · '))}${isTmp(x.no)?' · číslo doplníme':''}</div>`:''}
    ${x.rows.map(r=>`<div class="lrow"><span>${esc(locName(r.loc))}</span><div class="step"><button data-inc="${esc(r.id)}" data-d="-1" aria-label="Ubrat">−</button><b>${r.qty}</b><button data-inc="${esc(r.id)}" data-d="1" aria-label="Přidat">+</button></div></div>`).join('')}</div>`).join('')
    :`<div class="empty">${S.items.length?'Nic neodpovídá hledání.':'Sklad je zatím prázdný. Začni v záložce Naskladnit.'}</div>`;
}
let scanned=[];
function renderLog(){
  $('sLog').innerHTML=scanned.slice(-8).reverse().map((x,i)=>`<div class="it"><span class="no" style="font-size:17px">${x.q}×</span><span class="nm" style="color:var(--ink)">${esc(isTmp(x.no)?x.name:x.no)} <span style="color:var(--soft)">· ${esc(locName(x.loc))}${x.cond==='U'?' · použité':''}</span></span>${x.undone?'<span class="hint" style="margin:0">vráceno</span>':`<button class="lnk g" data-undo="${scanned.length-1-i}">Zpět</button>`}</div>`).join('');
}
function renderAll(){renderPill();renderLocs();renderStock();renderLog()}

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
  sh=c;$('veil').hidden=false;
  $('shTag').textContent=c.tmp?'Název · číslo doplníme':'Set';$('shTag').className='tag'+(c.tmp?' newtag':' y');
  $('shNo').textContent=c.tmp?c.name:c.no;$('shNo').className='shNo'+(c.tmp?' txt':'');
  const have=S.items.filter(i=>i.no===c.no).reduce((a,i)=>a+i.qty,0);
  $('shName').textContent=[c.name&&!c.tmp?c.name:'',have?`už máš ${have} ks`:(c.tmp?'':'Nový set ve skladu')].filter(Boolean).join(' · ');
  $('shFix').value=c.tmp?c.name:c.no.replace(/-1$/,'');
  setQty(1);
}
function closeSheet(){sh=null;$('veil').hidden=true;$('sNo').value='';lastLen=0;$('sPrev').hidden=true}
function setQty(q){q=Math.max(1,Math.min(999,parseInt(q)||1));$('shQty').value=q;[...$('shQuick').children].forEach(b=>b.setAttribute('aria-pressed',+b.textContent===q));$('shAdd').textContent=`Přidat ${q} ks do ${locName(cur)}`}
$('shMinus').onclick=()=>setQty(+$('shQty').value-1);$('shPlus').onclick=()=>setQty(+$('shQty').value+1);
$('shQuick').onclick=e=>{const b=e.target.closest('button');if(b)setQty(b.textContent)};
$('shQty').oninput=()=>setQty($('shQty').value);
$('shCond').onclick=e=>{const b=e.target.closest('button');if(!b)return;shCondV=b.dataset.c;[...$('shCond').children].forEach(x=>x.setAttribute('aria-pressed',x===b))};
$('shFix').onchange=()=>{const c=classify($('shFix').value);if(c)openSheet(c)};
$('shCancel').onclick=()=>{closeSheet();if(fromCam)backToCam();else $('sNo').focus()};
$('veil').onclick=e=>{if(e.target===$('veil')){closeSheet();if(fromCam)backToCam()}};
function addFromSheet(){
  if(!sh)return;if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  const c=sh,q=Math.max(1,parseInt($('shQty').value)||1),cond=shCondV;
  closeSheet();if(!fromCam)$('sNo').focus();
  addQty('S',c.no,cond,cur,q,c.name||'');if(fromCam)justAdded=c.no;setTimeout(backToCam,350);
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
let justAdded='',ocr=null,ocrP=null,stream=null,scanning=false,fromCam=false,lastHit='',hits=0,busy=false;
function getOcr(){
  if(ocr)return Promise.resolve(ocr);
  if(!ocrP)ocrP=(async()=>{
    const w=await Tesseract.createWorker('eng',1,{workerPath:'ocr/worker.min.js',corePath:'ocr/',langPath:'ocr',gzip:true,workerBlobURL:false,cacheMethod:'none'});
    await w.setParameters({tessedit_char_whitelist:'0123456789-',tessedit_pageseg_mode:'6'});
    ocr=w;return w})().catch(e=>{ocrP=null;throw e});
  return ocrP;
}
async function openScanner(){
  if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  $('scanner').hidden=false;$('scLoc').textContent='Místo: '+locName(cur);$('scNo').textContent='';$('scHint').textContent='Připravuji čtečku…';$('guide').className='guide';
  try{
    if(!stream||!stream.active){stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});$('vid').srcObject=stream}
    await $('vid').play().catch(()=>{});
  }catch(e){closeScanner();toast('Foťák se nepodařilo zapnout. Povol přístup ke kameře v Nastavení → Safari → Kamera.',true);return}
  try{await getOcr()}catch(e){closeScanner();toast('Čtečka se nenačetla. Otevři appku jednou se signálem.',true);return}
  $('scHint').textContent='';lastHit='';hits=0;scanning=true;loop();
}
function stopCam(){scanning=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
function closeScanner(){scanning=false;fromCam=false;$('scanner').hidden=true;stopCam()}
$('scClose').onclick=closeScanner;
$('camBtn').onclick=openScanner;
function grab(){
  const v=$('vid'),vw=v.videoWidth,vh=v.videoHeight;if(!vw)return null;
  /* map the on-screen guide box to video pixels (object-fit: cover) */
  const r=v.getBoundingClientRect(),g=$('guide').getBoundingClientRect(),sc=Math.max(r.width/vw,r.height/vh),ox=(r.width-vw*sc)/2,oy=(r.height-vh*sc)/2;
  const sx=Math.max(0,(g.left-r.left-ox)/sc),sy=Math.max(0,(g.top-r.top-oy)/sc),sw=Math.min(vw-sx,g.width/sc),shh=Math.min(vh-sy,g.height/sc);
  const k=Math.min(2,800/sw,240/shh),c=document.createElement('canvas');c.width=Math.round(sw*k);c.height=Math.round(shh*k);
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(v,sx,sy,sw,shh,0,0,c.width,c.height);
  const d=x.getImageData(0,0,c.width,c.height),p=d.data;
  for(let i=0;i<p.length;i+=4){const l=.299*p[i]+.587*p[i+1]+.114*p[i+2];p[i]=p[i+1]=p[i+2]=l}
  x.putImageData(d,0,0);return c;
}
async function loop(){
  while(scanning){
    if(busy||document.hidden){await new Promise(r=>setTimeout(r,200));continue}
    const c=grab();if(!c){await new Promise(r=>setTimeout(r,200));continue}
    busy=true;let txt='';
    try{const r=await ocr.recognize(c);txt=r.data.text||''}catch(e){}
    busy=false;if(!scanning)break;
    const no=parseNo(txt.replace(/\s+/g,' '));
    if(no&&no===justAdded){$('scNo').textContent='';$('scHint').textContent=`${no} přidáno. Namiř na další krabici.`;await new Promise(r=>setTimeout(r,150));continue}
    if(!no)justAdded='';
    if(no&&/^\d{4,7}-\d+$/.test(no)){
      $('scNo').textContent=no;
      if(no===lastHit)hits++;else{lastHit=no;hits=1}
      if(hits>=2){$('guide').className='guide hit';try{navigator.vibrate?.(60)}catch(e){}scanning=false;fromCam=true;
        await new Promise(r=>setTimeout(r,250));
        const c2=classify(no);openSheet(c2);return}
      $('scHint').textContent='Drž chvilku…';
    }else{$('scHint').textContent=txt.trim()?'Číslo zatím nečtu, přibliž se':'';}
    await new Promise(r=>setTimeout(r,120));
  }
}
function backToCam(){if(fromCam&&!$('scanner').hidden){lastHit='';hits=0;$('scNo').textContent='';$('guide').className='guide';$('scLoc').textContent='Místo: '+locName(cur);scanning=true;loop()}}
window.__scan={grab:()=>grab(),getOcr};

/* manual */
let mCond='N';
$('mCond').onclick=e=>{const b=e.target.closest('button');if(!b)return;mCond=b.dataset.c;[...$('mCond').children].forEach(x=>x.setAttribute('aria-pressed',x===b))};
$('manual').onsubmit=e=>{e.preventDefault();
  const t=$('mType').value,no=normNo(t,$('mNo').value),q=Math.max(1,parseInt($('mQty').value)||1);
  if(!no){$('mNo').focus();return}if(!cur){toast('Nejdřív přidej místo v záložce Místa.',true);return}
  addQty(t,no,mCond,cur,q,'');toast(`Přidáno ${q}× ${no} do ${locName(cur)}`);$('mNo').value='';$('mQty').value=1;
};

/* stock + locations */
$('stock').onclick=e=>{const b=e.target.closest('button[data-inc]');if(!b)return;const it=S.items.find(i=>i.id===b.dataset.inc);if(it)addQty(it.type,it.no,it.cond,it.loc,+b.dataset.d,'')};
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
  const lo=id=>locName(id),T=t=>TYPES[t]||t,C=c=>c==='U'?'Použité':'Nové',N=no=>isTmp(no)?'':no;
  const items=[...S.items].sort((a,b)=>a.no.localeCompare(b.no,undefined,{numeric:true})||lo(a.loc).localeCompare(lo(b.loc)));
  const g={};items.forEach(i=>{const k=i.type+'|'+i.no+'|'+i.cond;(g[k]=g[k]||{...i,qty:0,locs:[]});g[k].qty+=i.qty;g[k].locs.push(`${lo(i.loc)} (${i.qty})`);if(i.name&&!g[k].name)g[k].name=i.name});
  const s1=[['Číslo','Název','Téma','Rok','Typ','Stav','Počet celkem','Místa'],...Object.values(g).map(x=>[N(x.no),x.name||'',x.theme||'',x.year?+x.year:'',T(x.type),C(x.cond),x.qty,x.locs.join(', ')])];
  const s2=[['Číslo','Název','Typ','Stav','Místo','Počet'],...items.map(i=>[N(i.no),i.name||'',T(i.type),C(i.cond),lo(i.loc),i.qty])];
  const wb=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Souhrn" sheetId="1" r:id="rId1"/><sheet name="Podle míst" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Souhrn!$A$1:$H$${s1.length}</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'Podle míst'!$A$1:$F$${s2.length}</definedName></definedNames></workbook>`;
  return zip([
    ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',wb],
    ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFCC00"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml',sheetXml(s1,[12,40,18,7,10,10,13,50])],
    ['xl/worksheets/sheet2.xml',sheetXml(s2,[12,40,10,10,20,8])],
  ]);
}

$('xlsBtn').onclick=()=>{if(!S.items.length){toast('Sklad je zatím prázdný.',true);return}download(buildXlsx(),`sklad-${today()}.xlsx`)};
$('bakBtn').onclick=()=>{S.backupAt=Date.now();save();renderPill();download(new Blob([JSON.stringify({app:'sklad-kostek',version:1,saved:new Date().toISOString(),locs:S.locs,items:S.items},null,1)],{type:'application/json'}),`sklad-zaloha-${today()}.json`);toast('Záloha uložená do Souborů')};
$('resFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const d=JSON.parse(await f.text());if(!Array.isArray(d.items)||!Array.isArray(d.locs))throw 0;
    const clean=d.items.filter(i=>i&&i.no&&i.loc&&+i.qty>0).map(i=>({id:keyOf(i.type||'S',String(i.no),i.cond==='U'?'U':'N',String(i.loc)),type:i.type||'S',no:String(i.no),cond:i.cond==='U'?'U':'N',loc:String(i.loc),qty:Math.round(+i.qty),name:String(i.name||''),theme:String(i.theme||''),year:i.year||'',updated:i.updated||Date.now()}));
    pendingRestore={locs:d.locs.filter(l=>l&&l.id&&l.name).map(l=>({id:String(l.id),name:String(l.name),created:l.created||0})),items:clean};
    $('resInfo').textContent=`Soubor má ${clean.reduce((a,i)=>a+i.qty,0)} ks a ${pendingRestore.locs.length} míst. Nahradí to všechno, co je teď v telefonu.`;$('resBox').hidden=false;
  }catch(x){toast('Tohle není záloha ze Skladu kostek.',true)}};
let pendingRestore=null;
$('resYes').onclick=()=>{if(!pendingRestore)return;S.locs=pendingRestore.locs;S.items=pendingRestore.items;pendingRestore=null;$('resBox').hidden=true;save();renderAll();toast('Záloha nahraná')};
$('resNo').onclick=()=>{pendingRestore=null;$('resBox').hidden=true};

/* start */
(async()=>{
  try{const s=await store.get('state');if(s)S=s;else{const c=localStorage.getItem('state-copy');if(c)S=JSON.parse(c)}}catch(e){}
  S.items=S.items||[];S.locs=S.locs||[];renderAll();
  try{navigator.storage?.persist?.()}catch(e){}
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  $('installTip').hidden=!!standalone;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
