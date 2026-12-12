// assets/js/summary-report.js — ERA-PLANOGRAM Summary Report (rekap status submit semua toko)
// Requires: config.js, store-status.js, lucide, jsPDF + jspdf-autotable.
// Halaman ini HANYA MEMBACA data: tidak ada yang dikirim ke Apps Script / Google Sheet.

var MODS=[['ldu','LDU'],['wallbay','Wallbay'],['rak','Rak Aksesoris'],['wbr','Wall Branding']];
// Erafone = semua toko non-Samsung (termasuk Megastore, XLC, ENM, Lottemart): wajib 4 modul. Samsung: hanya Rak.
var GROUPS=[['erafone','Erafone',MODS],['samsung','Samsung',[MODS[2]]]];
var LABEL={done:'Lengkap',part:'Sebagian',belum:'Belum submit'};
var R={stores:[],month:'',tab:'all',run:0,loadedAt:null};
var $=function(id){return document.getElementById(id);};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}
function nowYM(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
function ymLabel(m){var p=m.split('-');return new Date(+p[0],p[1]-1,1).toLocaleDateString('id-ID',{month:'long',year:'numeric'});}
// Submit_Month bisa berupa teks "2026-12" atau Date dari Sheets (tengah malam WIB dalam UTC).
function rowYM(v){if(!v)return'';if(/^\d{4}-\d{2}$/.test(v))return v;var d=new Date(v);return isNaN(d)?'':new Date(d.getTime()+7*36e5).toISOString().slice(0,7);}
function title(s){return String(s||'-').toLowerCase().replace(/\b\w/g,function(c){return c.toUpperCase();});}
function api(q){var u=new URL(CONFIG.API_URL);Object.keys(q).forEach(function(k){u.searchParams.set(k,q[k]);});
  return fetch(u).then(function(r){return r.json();}).then(function(j){if(j.status!=='success')throw new Error(j.message);return j;});}
function local(f){return fetch('assets/data/'+f).then(function(r){return r.json();});}

// ── Status (aturannya di store-status.js) + teks singkat untuk tabel ──
function stLdu(r){var v=StoreStatus.ldu(r);return {s:v.s,d:v.unit?v.unit.toLocaleString('id-ID')+' unit':''};}
function stWallbay(r){var v=StoreStatus.wallbay(r);return {s:v.s,d:v.brand?v.brand+' brand':''};}
function stTarget(r){var v=StoreStatus.target(r);return {s:v.s,d:v.actual?v.actual+'/'+v.target:''};}

async function load(){
  $('saved').hidden=true;var run=++R.run, m=$('month').value||nowYM(), isNow=m===nowYM();
  $('err').hidden=true;$('body').hidden=true;$('loading').hidden=false;$('pdf').disabled=true;
  try{
    var x=await Promise.all([
      api({}),                                  // daftar toko (semua toko, termasuk yang belum submit)
      isNow?null:api({month:m}),                // bulan lama: hanya toko yang submit di bulan itu
      api({action:'getRakErafone',month:m}),api({action:'getRakSamsung',month:m}),api({action:'getWallBranding',month:m}),
      local('rak-samsung.json'),local('store-areas.json'),
      api({action:'getReminderSettings'})]);    // dipakai hanya untuk daftar toko tutup
    if(run!==R.run)return;
    var by=function(rows,k){var o={};(rows||[]).forEach(function(r){o[String(r[k]).trim().toUpperCase()]=r;});return o;};
    var master=by((x[1]||x[0]).data.filter(function(r){return rowYM(r.Submit_Month)===m;}),'Plant Code');
    var rak=by(x[2].data,'plantCode'),sam=by(x[3].data,'plantCode'),wbr=by(x[4].data,'plantCode'),cat=x[5].stores,areas=x[6],list=[];
    x[0].data.forEach(function(r){var c=String(r['Plant Code']).trim().toUpperCase();if(cat[c])return;
      list.push({grp:'erafone',code:c,name:r['Store Name'],area:areas[c]||'LAINNYA',st:{ldu:stLdu(master[c]),wallbay:stWallbay(master[c]),rak:stTarget(rak[c]),wbr:stTarget(wbr[c])}});});
    Object.keys(cat).forEach(function(c){list.push({grp:'samsung',code:c,name:cat[c].name,area:cat[c].area||'LAINNYA',st:{rak:stTarget(sam[c])}});});   // Samsung: hanya Rak
    var tutup=by(x[7].closedList,'plant_code');list=list.filter(function(s){return !tutup[s.code];});
    list.forEach(function(s){var v=Object.keys(s.st).map(function(k){return s.st[k].s;});
      s.all=v.every(function(a){return a==='done';})?'done':v.every(function(a){return a==='belum';})?'belum':'part';});
    list.sort(function(a,b){return a.area.localeCompare(b.area)||a.code.localeCompare(b.code);});
    R.stores=list;R.month=m;R.loadedAt=new Date();
    var ms={};[nowYM()].concat(x[0].availableMonths||[],x[2].availableMonths||[],x[3].availableMonths||[],x[4].availableMonths||[]).forEach(function(k){if(/^\d{4}-\d{2}$/.test(k))ms[k]=1;});
    $('month').innerHTML=Object.keys(ms).sort().reverse().map(function(k){return '<option value="'+k+'"'+(k===m?' selected':'')+'>'+ymLabel(k)+'</option>';}).join('');
    fillArea();
    $('loading').hidden=true;$('body').hidden=false;$('pdf').disabled=false;render();
  }catch(e){if(run!==R.run)return;console.error(e);$('loading').hidden=true;$('err').firstElementChild.textContent='Data belum berhasil dimuat, jadi laporan tidak ditampilkan. Cek koneksi internet lalu coba lagi.';$('err').hidden=false;}
}
function inGroup(){var g=$('grp').value;return R.stores.filter(function(s){return !g||s.grp===g;});}
function fillArea(){
  var sel=$('area').value,as=inGroup().map(function(s){return s.area;}).filter(function(a,i,z){return z.indexOf(a)===i;});
  $('area').innerHTML='<option value="">Semua area</option>'+as.map(function(a){return '<option value="'+esc(a)+'"'+(a===sel?' selected':'')+'>'+esc(title(a))+'</option>';}).join('');
}
function scoped(){var a=$('area').value;return inGroup().filter(function(s){return !a||s.area===a;});}
// Satu baris per modul per jenis toko: Rak Erafone dan Rak Samsung beda form & target, jadi tidak digabung.
function sections(L){
  var out=[],both=GROUPS.filter(function(g){return L.some(function(s){return s.grp===g[0];});});
  both.forEach(function(g){var S=L.filter(function(s){return s.grp===g[0];});
    g[2].forEach(function(m){out.push({grp:g[0],key:m[0],name:m[1]+(m[0]==='rak'?' '+g[1]:''),stores:S,t:modTally(S,m[0])});});});
  return out;
}
function tally(list,get){var o={done:0,part:0,belum:0,n:0};list.forEach(function(s){var v=get(s);if(v){o[v]++;o.n++;}});return o;}
function modTally(list,k){return tally(list,function(s){return s.st[k]&&s.st[k].s;});}
function pct(a,b){return b?Math.round(a/b*100)+'%':'N/A';}
function bar(t){return '<div class="sr-bar" aria-hidden="true">'+['done','part','belum'].map(function(k){return t[k]?'<i class="'+k+'" style="flex:'+t[k]+'"></i>':'';}).join('')+'</div>';}

function render(){
  var L=scoped(),t=tally(L,function(s){return s.all;});
  $('total').innerHTML='<p class="sr-total"><b>'+t.done+'</b> dari '+t.n+' toko sudah lengkap semua modul wajib · '+ymLabel(R.month)+'</p>'+bar(t)+
    '<div class="sr-legend"><span style="--d:#12935A">Lengkap semua <b>'+t.done+'</b></span><span style="--d:#E08A00">Belum lengkap <b>'+t.part+'</b></span><span style="--d:#D6455A">Belum submit sama sekali <b>'+t.belum+'</b></span></div>';
  $('mods').innerHTML=sections(L).map(function(x){var o=x.t,m=[x.key];
    return '<div class="sr-modrow"><div><strong>'+x.name+'</strong><small>'+o.n+' toko wajib</small></div>'+bar(o)+'<div class="sr-nums"><span>Lengkap <b>'+o.done+'</b> ('+pct(o.done,o.n)+')</span>'+(m[0]==='rak'||m[0]==='wbr'?'<span>Sebagian <b>'+o.part+'</b></span>':'')+'<span>Belum <b>'+o.belum+'</b></span></div></div>';}).join('');
  $('tabs').innerHTML=[['all','Semua',t.n],['belum','Belum sama sekali',t.belum],['part','Belum lengkap',t.part],['done','Lengkap',t.done]].map(function(b){return '<button class="sr-tab" data-t="'+b[0]+'" aria-pressed="'+(R.tab===b[0])+'">'+b[1]+' ('+b[2]+')</button>';}).join('');
  rows();lucide.createIcons();
}
function rows(){
  var q=$('q').value.trim().toLowerCase(),last='',h='',cols=$('grp').value==='samsung'?GROUPS[1][2]:MODS;
  $('cols').innerHTML='<tr><th>Toko</th>'+cols.map(function(m){return '<th>'+m[1]+'</th>';}).join('')+'</tr>';
  scoped().filter(function(s){return (R.tab==='all'||s.all===R.tab)&&(!q||(s.code+' '+s.name).toLowerCase().indexOf(q)>=0);}).forEach(function(s){
    if(s.area!==last){last=s.area;h+='<tr class="area"><td colspan="'+(cols.length+1)+'">'+esc(title(last))+'</td></tr>';}
    h+='<tr><td class="name"><b>'+esc(s.name)+'</b><small>'+esc(s.code)+'</small></td>'+cols.map(function(m){var v=s.st[m[0]];
      return v?'<td data-l="'+m[1]+'"><span class="sr-pill '+v.s+'">'+LABEL[v.s]+(v.d?' · '+v.d:'')+'</span></td>':'<td class="none"><span class="sr-pill na">Tidak wajib</span></td>';}).join('')+'</tr>';});
  $('rows').innerHTML=h||'<tr><td colspan="5" class="sr-empty name">Tidak ada toko yang cocok dengan filter ini.</td></tr>';
}

// ── Export All PDF ──
var C={done:[11,107,63],part:[138,75,0],belum:[180,35,47],na:[130,145,165],navy:[14,34,64],blue:[10,98,240],mut:[91,113,144]};
var BG={done:[222,246,233],part:[255,240,214],belum:[253,232,235]};
function buildPdf(){
  var d=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),W=297,M=12,L=scoped(),t=tally(L,function(s){return s.all;});
  var gname={'':'Semua toko',erafone:'Toko Erafone',samsung:'Toko Samsung'}[$('grp').value];
  var scope=($('area').value?title($('area').value):'Semua area')+' · '+ymLabel(R.month);
  var head=function(h,sub){d.setTextColor.apply(d,C.navy);d.setFont('helvetica','bold');d.setFontSize(15);d.text(h,M,17);d.setFont('helvetica','normal');d.setFontSize(9.5);d.setTextColor.apply(d,C.mut);d.text(sub,M,23);};
  var base={theme:'grid',margin:{left:M,right:M,top:28,bottom:14},styles:{font:'helvetica',fontSize:8,cellPadding:{top:1,bottom:1,left:1.8,right:1.8},overflow:'ellipsize',lineColor:[215,225,236],lineWidth:.15,textColor:[30,53,86],valign:'middle'},headStyles:{fillColor:C.navy,textColor:255,fontStyle:'bold'},rowPageBreak:'avoid'};
  var table=function(o){var r={};Object.keys(base).forEach(function(k){r[k]=base[k];});Object.keys(o).forEach(function(k){r[k]=o[k];});d.autoTable(r);};

  // 1. Ringkasan
  d.setFillColor.apply(d,C.blue);d.rect(0,0,W,34,'F');d.setTextColor(255);d.setFont('helvetica','bold');d.setFontSize(20);d.text('ERA-PLANOGRAM Summary Report',M,16);
  d.setFont('helvetica','normal');d.setFontSize(11);d.text('Region 5 · '+gname+' · '+scope+' · Data per '+R.loadedAt.toLocaleString('id-ID',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}),M,25);
  [['Total toko',t.n,C.navy],['Lengkap semua modul',t.done,C.done],['Belum lengkap',t.part,C.part],['Belum submit sama sekali',t.belum,C.belum]].forEach(function(k,i){var w=(W-2*M-15)/4,x=M+i*(w+5);
    d.setDrawColor(215,225,236);d.roundedRect(x,41,w,23,2,2,'S');d.setFont('helvetica','bold');d.setFontSize(20);d.setTextColor.apply(d,k[2]);d.text(String(k[1]),x+5,52);d.setFont('helvetica','normal');d.setFontSize(9.5);d.setTextColor.apply(d,C.mut);d.text(k[0],x+5,59);});
  table({startY:71,head:[['Modul','Toko wajib','Lengkap','Sebagian','Belum submit','% Lengkap']],body:sections(L).map(function(x){var o=x.t;return [x.name,o.n,o.done,x.key==='rak'||x.key==='wbr'?o.part:'-',o.belum,pct(o.done,o.n)];}),styles:Object.assign({},base.styles,{fontSize:10,cellPadding:1.8})});
  var as=L.map(function(s){return s.area;}).filter(function(a,i,z){return z.indexOf(a)===i;});
  table({startY:d.lastAutoTable.finalY+7,head:[['Area','Total toko','Lengkap semua','Belum lengkap','Belum sama sekali','% Lengkap']],body:as.map(function(a){var o=tally(L.filter(function(s){return s.area===a;}),function(s){return s.all;});return [title(a),o.n,o.done,o.part,o.belum,pct(o.done,o.n)];}),styles:Object.assign({},base.styles,{fontSize:10,cellPadding:1.8})});

  // 2. Yang perlu ditindaklanjuti, per modul
  sections(L).forEach(function(x){
    var o=x.t,rank=function(s){return s.st[x.key].s==='belum'?0:1;};
    var g=x.stores.filter(function(s){return s.st[x.key].s!=='done';}).sort(function(a,b){return rank(a)-rank(b)||a.area.localeCompare(b.area)||a.code.localeCompare(b.code);});
    d.addPage();var h=x.name+': toko yang belum submit'+(o.part?' atau belum lengkap':''),sub=o.belum+' belum submit'+(o.part?' · '+o.part+' sebagian':'')+' · dari '+o.n+' toko wajib · '+scope;
    if(!g.length){head(h,sub);d.setFontSize(12);d.setTextColor.apply(d,C.done);d.text('Semua toko sudah lengkap.',M,34);return;}
    table({startY:28,head:[['No','Kode','Nama toko','Area','Status']],body:g.map(function(s,i){var v=s.st[x.key];return [i+1,s.code,s.name,title(s.area),{content:LABEL[v.s]+(v.d?' '+v.d:''),styles:{textColor:C[v.s],fillColor:BG[v.s],fontStyle:'bold'}}];}),columnStyles:{0:{cellWidth:12},1:{cellWidth:22},3:{cellWidth:48},4:{cellWidth:42}},didDrawPage:function(){head(h,sub);}});
  });

  // 3. Semua toko, Erafone dan Samsung di bagian terpisah
  GROUPS.forEach(function(G){
    var S=L.filter(function(s){return s.grp===G[0];}),cols=G[2],body=[],last='';if(!S.length)return;
    S.forEach(function(s,i){if(s.area!==last){last=s.area;body.push([{content:title(last),colSpan:3+cols.length,styles:{fillColor:[230,242,255],fontStyle:'bold',textColor:C.navy}}]);}
      body.push([i+1,s.code,s.name].concat(cols.map(function(m){var v=s.st[m[0]];return {content:LABEL[v.s]+(v.d?' '+v.d:''),styles:{textColor:C[v.s],fillColor:BG[v.s]}};})));});
    var cs={0:{cellWidth:12},1:{cellWidth:18}};cols.forEach(function(m,i){cs[3+i]={cellWidth:38};});
    d.addPage();table({startY:28,head:[['No','Kode','Nama toko'].concat(cols.map(function(m){return m[1];}))],body:body,columnStyles:cs,didDrawPage:function(){head('Status semua toko '+G[1],S.length+' toko · '+scope);}});
  });
  var n=d.getNumberOfPages();for(var i=1;i<=n;i++){d.setPage(i);d.setFont('helvetica','normal');d.setFontSize(8.5);d.setTextColor.apply(d,C.mut);d.text('ERA-PLANOGRAM · Region 5',M,204);d.text('Halaman '+i+' dari '+n,W-M,204,{align:'right'});}
  return d;
}
$('pdf').onclick=function(){
  var b=$('pdf'),html=b.innerHTML,box=$('saved');
  b.disabled=true;b.textContent='Membuat PDF…';box.hidden=true;
  setTimeout(function(){                       // beri waktu browser menggambar status tombol
    try{
      var name='ERA-PLANOGRAM-Summary-Report-'+($('grp').value?$('grp').value.toUpperCase()+'-':'')+R.month+($('area').value?'-'+$('area').value.replace(/\s+/g,'-'):'')+'.pdf',d=buildPdf();
      d.save(name);
      box.className='sr-saved';box.innerHTML='<strong>PDF sudah dibuat ('+d.getNumberOfPages()+' halaman).</strong> Kalau muncul jendela Simpan, klik Simpan. Kalau tidak, cek folder Downloads: '+esc(name);
    }catch(e){console.error(e);box.className='sr-saved bad';box.textContent='PDF gagal dibuat. Muat ulang halaman lalu coba lagi.';}
    box.hidden=false;b.innerHTML=html;b.disabled=false;
  },50);
};
$('month').onchange=load;$('grp').onchange=function(){$('saved').hidden=true;R.tab='all';fillArea();render();};
$('area').onchange=function(){$('saved').hidden=true;render();};$('q').oninput=rows;
$('tabs').onclick=function(e){var b=e.target.closest('[data-t]');if(b){R.tab=b.dataset.t;render();}};
lucide.createIcons();load();
