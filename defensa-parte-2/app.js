'use strict';
const rows=JSON.parse(document.querySelector('#data').textContent);
const common={0:-15300000,1:-1897200,2:-1897200,3:-1897200,4:-1897200,5:-1468800,6:-4574275.27,7:-11060589.58};
const flows=[
{...common,8:-7164509.63,9:-6675345.65,10:-4824498.08,11:-2484362.80,12:-1571907.50,15:-2782382.61,16:-1533596.34,36:28832022.80,48:43077797.90,60:78265017.17,66:46340272.73},
{...common,8:-6639155.39,9:-6399563.78,10:-3441620.11,11:-2595271.67,12:-1754529.20,13:-929645.23,36:42971018.08,48:49444487.79,60:89490634.00,66:33566081.84},
{...common,8:-6263181.87,9:-5224640.37,10:-3985802.13,11:-3965008.94,12:-3965008.94,13:-3934773.11,14:-5088793.97,15:-6154182.52,16:-5494380.15,17:-4075707.68,18:-665105.81,19:-128519.64,21:-2505846.36,22:-1795968.96,26:-518701.08,36:13476341.73,48:18710324.09,60:49360976.80,66:58741033.88},
{...common,8:-7253524.14,9:-7018787.42,10:-5493411.24,11:-3745635.19,12:-2274171.15,13:-500212.51,14:-2642708.47,15:-4426834.74,16:-1948146.10,18:-618593.93,19:-3248514.40,20:-748757.86,23:-225706.42,30:-5231915.78,36:5453219.30,48:14591678.03,60:43824699.26,66:41505867.09}
];
const $=id=>document.getElementById(id), all=s=>Array.from(document.querySelectorAll(s)),slides=all('.slide'),num=n=>String(n).padStart(2,'0'),time=n=>num(Math.floor(n/60))+':'+num(n%60),duration=i=>rows.slice(0,i).reduce((s,x)=>s+x[2],0);
let idx=0,passed=0,from=null;
function fit(){let r=$('frame').getBoundingClientRect();$('deck').style.setProperty('--scale',Math.min(r.width/1600,r.height/900))}
new ResizeObserver(fit).observe($('frame'));window.onresize=fit;
function go(i){
 idx=Math.max(0,Math.min(slides.length-1,Number.isFinite(i)?i:0));let r=rows[idx];slides.forEach((s,j)=>s.classList.toggle('active',idx===j));$('count').innerHTML=num(idx+1)+' / '+slides.length+'<span>'+r[1].split(' · ')[0]+'</span>';
 $('progress').value=idx+1;$('prev').disabled=!idx;$('next').disabled=idx===slides.length-1;
 $('copy').innerHTML='<small>'+r[1]+' · '+time(r[2])+'</small><h2>'+r[0]+'</h2><p>'+r[4]+'</p><details><summary>'+r[5]+'</summary><p>'+r[6]+'</p></details><small>TFI · '+r[3]+'</small><small>Tiempo acumulado previsto &nbsp; '+time(duration(idx+1))+'</small><p><b>'+(idx+1<rows.length?'Sigue · '+rows[idx+1][0]:'Cierre y preguntas')+'</b></p>';
 $('notes').scrollTop=0;
 if(location.hash!=='#'+(idx+1)){try{history.replaceState(null,'','#'+(idx+1))}catch{location.hash=idx+1}}
 all('.idx button').forEach((b,j)=>b.setAttribute('aria-current',idx===j));$('more').hidden=!slides[idx].dataset.hint||slides[idx].dataset.hint==='sim';$('more').textContent=({cash:'Cuadro anual',reg:'Ver anticipos',bill:'Ver cobros',hold:'Ver retenciones',tail:'Ver cálculo'})[slides[idx].dataset.hint]||'Detalle';fit()
}
function notes(){let t=$('notes');t.hidden=!t.hidden;$('notesBtn').setAttribute('aria-expanded',!t.hidden);fit()}
function toggleTimer(){if(from===null)from=performance.now();else{passed+=performance.now()-from;from=null}tick()}
function tick(){let t=Math.floor((passed+(from===null?0:performance.now()-from))/1000);$('watch').textContent=(from===null?'▶ ':'Ⅱ ')+time(t)+' / '+time(duration(rows.length));$('watch').classList.toggle('over',t>duration(rows.length))}
setInterval(tick,300);
function modal(id){$(id).showModal();if(id==='toc')document.querySelector('[aria-current=true]').scrollIntoView({block:'nearest'});if(id==='sim')simulate()}
async function full(){if($('app').classList.contains('clean')){$('app').classList.remove('clean');return}try{if(document.fullscreenElement)await document.exitFullscreen();else await $('app').requestFullscreen()}catch{$('app').classList.toggle('clean')}}
const format=(n,d=2)=>n.toLocaleString('es-AR',{minimumFractionDigits:d,maximumFractionDigits:d}),money=v=>(v<0?'−':'+')+'$'+format(Math.abs(v)/1e6)+' M';
function simulate(){
 const f=flows[+$('case').value],k=+$('rate').value/100;
 let acc=0,rep=null;let points=Array.from({length:67},(_,m)=>{acc+=(f[m]||0)/(1+k)**(m/12);if(acc>=0&&rep===null)rep=m;return acc});
 $('k').textContent=format(100*k,1)+' %';
 for(const [id,m] of [['v60',60],['v66',66]]){$(id).textContent=money(points[m]);$(id).classList.toggle('neg',points[m]<0)}
 $('rep').textContent=rep?'Mes '+rep:'No alcanza';$('rep').classList.toggle('neg',!rep);
 let hi=Math.ceil(Math.max(1,...points)/1e7)*10,lo=Math.floor(Math.min(...points)/1e7)*10;
 let x=m=>65+m*13.2,y=v=>25+184*(hi-v)/(hi-lo);
 let g='';for(let v of [lo,0,hi])g+='<path d="M65 '+y(v)+'H940" stroke="'+(v===0?'#607f78':'#cadaD3')+'" stroke-width="1.5"/><text x="53" y="'+(y(v)+5)+'" text-anchor="end">'+v+'</text>';
 for(let m of [0,12,24,36,48,60,66])g+='<text x="'+x(m)+'" y="239" text-anchor="middle">m'+m+'</text>';
 let d='M'+x(0)+' '+y(points[0]/1e6);for(let m=1;m<=66;m++)d+='H'+x(m)+'V'+y(points[m]/1e6);
 g+='<path fill="none" stroke="#0e7967" stroke-width="4" d="'+d+'"/>';
 for(let m of [0,16,36,48,60,66])g+='<circle fill="#0e7967" stroke="white" stroke-width="2" cx="'+x(m)+'" cy="'+y(points[m]/1e6)+'" r="6"><title>Mes '+m+' · '+money(points[m])+'</title></circle>';
 $('curve').innerHTML=g;
}
$('case').onchange=$('rate').oninput=simulate;$('base').onclick=()=>{$('case').value='0';$('rate').value=25;simulate()};
$('list').innerHTML=rows.map((r,i)=>'<button><small style="margin:0">'+num(i+1)+'</small>'+r[0]+'<small>'+time(r[2])+'</small></button>').join('');
all('.idx button').forEach((b,j)=>b.onclick=()=>{$('toc').close();go(j)});
all('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.addEventListener('click',e=>{if(e.target===d&&e.offsetX<0)d.close()})});
$('next').onclick=()=>go(idx+1);$('prev').onclick=()=>go(idx-1);$('notesBtn').onclick=$('hide').onclick=notes;$('indexBtn').onclick=()=>modal('toc');$('simBtn').onclick=()=>modal('sim');$('fs').onclick=full;$('watch').onclick=toggleTimer;$('reset').onclick=()=>{passed=0;from=null;tick()};$('more').onclick=moreDetail;
document.addEventListener('keydown',e=>{
 if(e.metaKey||e.altKey||e.ctrlKey||document.querySelector('dialog[open]'))return;
 if((e.key===' '||e.key==='Enter')&&e.target.matches('button,summary'))return;
 switch(e.key.toLowerCase()){
 case 'arrowright':case 'pagedown':case ' ':go(idx+1);break;
 case 'arrowleft':case 'pageup':go(idx-1);break;
 case 'home':go(0);break;case 'end':go(rows.length-1);break;
 case 'd':moreDetail();break;case 'n':notes();break;case 'i':modal('toc');break;case 's':modal('sim');break;
 case 'f':full();break;case 't':toggleTimer();break;
 case 'escape':$('app').classList.remove('clean');if(!$('notes').hidden)notes();break;default:return;
 }e.preventDefault()
});
let touch=null;$('frame').ontouchstart=e=>touch=e.touches[0];$('frame').ontouchend=e=>{if(!touch)return;let dx=e.changedTouches[0].clientX-touch.clientX;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-touch.clientY))go(idx-(dx>0?1:-1));touch=null};
const taxKeys=['reg','bill','hold'];
function showTax(panel){
  taxKeys.forEach(k=>$(k).hidden=k!==panel);
  all('[data-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.panel===panel)));
  $('taxes').scrollTop=0;
  if(!$('taxes').open)modal('taxes');
}
function taxPayment(){
 const net=2295000*Number($('when').value)/100, gross=net*1.21, withheld=net*.02;
 const data=[['Cobro neto de IVA',net],['IVA cobrado',gross-net],['Total cobrado antes de retenciones',gross],['Ganancias retenida',-withheld],['Ingresos Brutos retenidos',-withheld],['Acreditación bancaria',gross-2*withheld]];
 $('taxBody').innerHTML=data.map(([name,v],j)=>'<tr class="'+(j===5?'focus':'')+'"><td>'+name+'</td><td>'+(v<0?'−':'')+'$'+format(Math.abs(v))+'</td></tr>').join('');
}
all('[data-panel]').forEach(b=>b.onclick=()=>showTax(b.dataset.panel));
$('when').onchange=taxPayment;taxPayment();
function moreDetail(){
 const k=slides[idx].dataset.hint;
 if(taxKeys.includes(k)){$('when').value=99;taxPayment();showTax(k)}
 else if(['cash','tail'].includes(k))modal(k);
}

window.onhashchange=()=>go(parseInt(location.hash.slice(1),10)-1);window.onhashchange();tick();document.fonts.ready.then(fit);
