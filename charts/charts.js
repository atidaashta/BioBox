'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const C = {green:'#347958', pale:'#e4efe6', yellow:'#b28b33', brown:'#995f43', raw:'#8d809d', blue:'#6188a1', amber:'#cf9a43', grey:'#a2ada5'};
  const finite = Number.isFinite;
  const value = (n, digits=1) => finite(n) ? n.toLocaleString('en-GB',{minimumFractionDigits:digits,maximumFractionDigits:digits}) : '—';
  const date = (ms, options={day:'2-digit',month:'short'}) => new Intl.DateTimeFormat('en-GB',{...options,timeZone:'UTC'}).format(ms);
  const put = (id, text) => { $(id).textContent = text; };
  const ref = r => /reference_photo_start_of_view/.test(r.h.health_status || '');
  const verified = r => /colour_ratio_verified_regions/.test(r.h.health_status || '');
  const fullDate = r => date(r.t,{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' UTC';
  const label = r => `Photo ${r.index+1} · ${fullDate(r)}\n${r.name}`;
  function el(parent, tag, attrs={}, text) {
    const e=document.createElementNS(NS,tag);
    for (const [k,v] of Object.entries(attrs)) e.setAttribute(k,String(v));
    if(text !== undefined) e.textContent=text;
    parent.append(e); return e;
  }
  function svg(id,w,h,name,minWidth=0) {
    const host=$(id); host.replaceChildren();
    const s=el(host,'svg',{viewBox:`0 0 ${w} ${h}`,role:'group','aria-label':name});
    if(minWidth) s.style.minWidth=minWidth+'px';
    return s;
  }
  function text(s,x,y,t,attrs={}) {const node=el(s,'text',{x,y,class:'axis-label',...attrs},t);if(attrs.fill)node.style.fill=attrs.fill;if(attrs['font-size'])node.style.fontSize=attrs['font-size']+'px';return node;}
  function line(s,x1,y1,x2,y2,attrs={}) {return el(s,'line',{x1,y1,x2,y2,...attrs});}
  function tip(e,message) {
    e.classList.add('point'); e.setAttribute('tabindex','0'); e.setAttribute('aria-label',message.replaceAll('\n',', '));
    const box=$('tooltip');
    function position(x,y) {box.style.left=Math.max(6,Math.min(x+12,innerWidth-box.offsetWidth-8))+'px';box.style.top=Math.max(6,Math.min(y+12,innerHeight-box.offsetHeight-8))+'px';}
    function show(x,y){box.textContent=message;box.hidden=false;position(x,y);}
    e.addEventListener('pointerenter',ev=>show(ev.clientX,ev.clientY));
    e.addEventListener('pointermove',ev=>position(ev.clientX,ev.clientY));
    e.addEventListener('pointerleave',()=>box.hidden=true);
    e.addEventListener('focus',()=>{const r=e.getBoundingClientRect();show(r.left+r.width/2,r.top+r.height/2);});
    e.addEventListener('blur',()=>box.hidden=true);
    e.addEventListener('keydown',ev=>{if(ev.key==='Escape')box.hidden=true;});
    e.addEventListener('click',()=>{const r=e.getBoundingClientRect();show(r.left+r.width/2,r.top+r.height/2);});
  }
  function point(s,x,y,color,message,r=3.8) {tip(el(s,'circle',{cx:x,cy:y,r,fill:color,stroke:'#fff','stroke-width':.9}),message);}
  function empty(s,w,h){text(s,w/2,h/2,'No measurements available',{'text-anchor':'middle',class:'empty-chart'});}
  function frame(s,{l,r,t,b,max,ticks,format}) {
    const y=n=>b-(b-t)*n/max;
    for(let i=0;i<=ticks;i++){const n=max*i/ticks, yy=y(n);line(s,l,yy,r,yy,{class:'gridline'});text(s,l-10,yy+3,format(n),{'text-anchor':'end'});}
    return y;
  }
  function timeAxis(s,rows,l,r,b) {
    const min=rows[0].t,max=rows.at(-1).t;
    const x=t=>max===min?(l+r)/2:l+(t-min)/(max-min)*(r-l);
    const count=max===min?1:Math.min(rows.length,5);
    for(let i=0;i<count;i++){const stamp=count===1?min:min+(max-min)*i/(count-1),xx=x(stamp);const opts=max-min<86400000?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'short'};text(s,xx,b+16,date(stamp,opts),{'text-anchor':i===0&&count>1?'start':i===count-1&&count>1?'end':'middle'});}
    return x;
  }
  function segments(rows,get){const groups=[];let current=[];for(const row of rows){const v=get(row);if(finite(v)){current.push([row,v]);}else if(current.length){groups.push(current);current=[];}}if(current.length)groups.push(current);return groups;}
  function areaChart(rows){
    const W=600,H=215,l=49,r=590,t=25,b=188,s=svg('area-chart',W,H,'Visible projected leaf area in pixels');
    const get=a=>a.m.usable===true&&finite(a.m.plant_pixels)&&a.m.plant_pixels>=0?a.m.plant_pixels:null;
    const nums=rows.map(get).filter(finite); if(!nums.length){empty(s,W,H);return;}
    const top=Math.max(...nums,1), magnitude=10**Math.floor(Math.log10(top)), step=[.1,.2,.25,.5,1,2,5,10].map(v=>v*magnitude).find(v=>v>=top/4)||magnitude;
    const max=Math.ceil(top/step)*step;
    const y=frame(s,{l,r,t,b,max,ticks:Math.round(max/step),format:n=>n>=1000?value(n/1000,n%1000?1:0)+'k':value(n,0)});
    const x=timeAxis(s,rows,l,r,b);text(s,0,11,'Visible area (px)');
    for(const group of segments(rows,get)){
      const p=group.map(([a,v])=>[x(a.t),y(v)]);
      if(p.length>1){el(s,'polygon',{points:[[p[0][0],b],...p,[p.at(-1)[0],b]].map(q=>q.join(',')).join(' '),fill:C.pale});el(s,'polyline',{points:p.map(q=>q.join(',')).join(' '),fill:'none',stroke:C.green,'stroke-width':2,'stroke-linejoin':'round'});}
      group.forEach(([a,v])=>point(s,x(a.t),y(v),C.green,`${label(a)}\nVisible area: ${value(v,0)} px`));
    }
  }
  function colourChart(rows){
    const W=600,H=195,l=38,r=590,t=14,b=169,s=svg('colour-chart',W,H,'Yellow and brown fractions of visible leaf area');
    const fields=[['yellow_fraction_pct',C.yellow,'Yellow tones'],['brown_fraction_pct',C.brown,'Brown tones']];
    const nums=rows.flatMap(a=>a.m.usable===true?fields.map(([k])=>a.m[k]).filter(finite):[]);if(!nums.length){empty(s,W,H);return;}
    const max=Math.max(10,Math.ceil(Math.max(...nums)/10)*10), y=frame(s,{l,r,t,b,max,ticks:max/10,format:n=>n+'%'}),x=timeAxis(s,rows,l,r,b);
    for(const a of rows){if(a.m.usable!==true)continue;for(const [k,c,n] of fields){const v=a.m[k];if(!finite(v))continue;const msg=`${label(a)}\n${n}: ${value(v,2)}%`;if(k==='brown_fraction_pct')tip(el(s,'rect',{x:x(a.t)-3.5,y:y(v)-1.5,width:7,height:3,rx:1,fill:c,stroke:'transparent'}),msg);else point(s,x(a.t),y(v),c,msg,4.6);}}
  }
  function healthChart(rows){
    const W=Math.max(600,rows.length*51+45),H=186,l=35,r=W-9,t=23,b=136,s=svg('health-chart',W,H,'Relative plant health by photo',rows.length>10?W:0);
    const step=(r-l)/rows.length,x=i=>l+step*(i+.5),y=frame(s,{l,r,t,b,max:100,ticks:4,format:n=>n});
    for(let i=0;i<rows.length;i++){const a=rows[i],v=a.h.health_score,raw=a.h.health_score_raw,xx=x(i);
      if(finite(v)){const yy=y(v),bw=step*.65;tip(el(s,'rect',{x:xx-bw/2,y:yy,width:bw,height:Math.max(1,b-yy),rx:2,fill:'#deece2'}),`${label(a)}\nHealth index: ${value(v)}/100\n${a.h.health_status||''}`);text(s,xx,Math.min(yy-8,t-8),value(v),{'text-anchor':'middle',fill:'#203328','font-size':9});}
      else if(ref(a)){const yy=y(100);tip(el(s,'path',{d:`M${xx} ${yy-5}l5 5-5 5-5-5Z`,fill:'#fff',stroke:C.blue,'stroke-width':1.5}),`${label(a)}\nReference photo · no measured score`);text(s,xx,t-8,'Ref.',{'text-anchor':'middle',fill:C.blue});}
      if(finite(raw)){tip(el(s,'rect',{x:xx-5,y:y(raw)-1,width:10,height:2,fill:C.raw}),`${label(a)}\nRaw score: ${value(raw)}/100`);}
      const state=ref(a)?['Reference photo',C.blue]:!finite(v)?['Unavailable',C.grey]:verified(a)?['Verified regions only',C.amber]:['Calculated',C.green];
      point(s,xx,b+13,state[1],`${label(a)}\n${state[0]}`,4);text(s,xx,b+30,date(a.t,{day:'2-digit',month:'2-digit'}).replace('/','.'),{'text-anchor':'middle'});
    }
    for(const group of segments(rows,a=>a.h.health_score)){
      if(group.length>1)el(s,'polyline',{points:group.map(([a,v])=>`${x(a.index)},${y(v)}`).join(' '),fill:'none',stroke:C.green,'stroke-width':1.5,'pointer-events':'none'});
      group.forEach(([a,v])=>point(s,x(a.index),y(v),C.green,`${label(a)}\nHealth index: ${value(v)}/100\nRaw score: ${value(a.h.health_score_raw)}/100`,3.2));
    }
  }
  function heatmap(rows){
    const W=Math.max(600,145+rows.length*43+4),H=204,l=145,t=30,gap=4,step=(W-l-4)/rows.length,rh=32,s=svg('subscores-chart',W,H,'Five health subscores by photo',rows.length>10?W:0);
    const keys=[['score_green','Colour distribution'],['score_yellow','Yellow tones'],['score_brown','Brown / warm tones'],['score_saturation','Saturation change'],['score_hue','Hue change']];
    rows.forEach((a,i)=>text(s,l+step*(i+.5),17,String(i+1).padStart(2,'0'),{'text-anchor':'middle'}));
    keys.forEach(([k,n],j)=>{const yy=t+j*rh;text(s,l-9,yy+rh/2+3,n,{'text-anchor':'end',fill:'#203328'});rows.forEach((a,i)=>{const v=a.h[k],xx=l+i*step,valid=finite(v),ratio=valid?Math.max(0,Math.min(1,v/100)):0;
      const rgb=[238,243,233].map((c,k)=>Math.round(c+([52,117,83][k]-c)*ratio));const fill=valid?`rgb(${rgb.join(',')})`:'#e8edeb';const cell=el(s,'rect',{x:xx+gap/2,y:yy,width:step-gap,height:rh-gap,rx:4,fill});tip(cell,`${label(a)}\n${n}: ${valid?value(v)+'/100':ref(a)?'Reference photo · no comparison':'Unavailable'}`);text(s,xx+step/2,yy+(rh-gap)/2+4,valid?value(v):ref(a)?'Ref.':'—',{'text-anchor':'middle',fill:valid&&ratio>.65?'#fff':ref(a)?C.blue:'#203328','font-size':10,'font-weight':valid?600:400,'pointer-events':'none'});});});
  }
  function render(data){
    if(!Array.isArray(data))throw new Error('Expected the results.json array from the image analysis.');
    const rows=data.map((a,i)=>({t:Date.parse(a?.image?.captured_at),name:a?.image?.file_name||`Photo ${i+1}`,m:a?.image_measurements||{},h:a?.health_assessment||{}})).filter(a=>finite(a.t)).sort((a,b)=>a.t-b.t).map((a,i)=>({...a,index:i}));
    if(!rows.length)throw new Error('No dated analysis records found. Run the image analysis first.');
    const usable=rows.filter(a=>a.m.usable===true),areas=usable.filter(a=>finite(a.m.plant_pixels)&&a.m.plant_pixels>=0),latest=rows.at(-1),first=areas[0],last=areas.at(-1);
    const growth=first&&last&&areas.length>1&&first.m.plant_pixels>0?(last.m.plant_pixels/first.m.plant_pixels-1)*100:null, delta=finite(growth)?`${growth>=0?'+':''}${value(growth)}%`:'—';
    put('period',`${date(rows[0].t,{day:'2-digit',month:'short',...(new Date(rows[0].t).getUTCFullYear()!==new Date(latest.t).getUTCFullYear()?{year:'numeric'}:{})})} – ${date(latest.t,{day:'2-digit',month:'short',year:'numeric'})}`);
    put('photo-count',value(rows.length,0));put('usable-count',`${usable.length} usable captures${rows.length!==data.length?` · ${data.length-rows.length} undated excluded`:''}`);
    put('latest-area',last?value(last.m.plant_pixels,0)+' px':'—');put('growth',finite(growth)?`${delta} since first usable capture`:'Growth unavailable');
    put('latest-health',finite(latest.h.health_score)?`${value(latest.h.health_score)} / 100`:'—');
    const latestColour=usable.at(-1),yellow=latestColour?.m.yellow_fraction_pct,brown=latestColour?.m.brown_fraction_pct;
    put('latest-yellow',finite(yellow)?value(yellow,2)+'%':'—');put('latest-brown',`Brown fraction: ${finite(brown)?value(brown,2)+'%':'—'}`);
    put('area-note',`${usable.length} / ${rows.length} usable captures`);put('area-change',finite(growth)?`${delta} vs. first usable photo`:'');put('brown-note',`Latest brown: ${finite(brown)?value(brown,2)+'%':'—'}`);
    put('health-note',`${rows.filter(a=>finite(a.h.health_score)).length} measured scores · 100 means close to the reference, not a diagnosis.`);
    areaChart(rows);colourChart(rows);healthChart(rows);heatmap(rows);$('loading').hidden=true;$('dashboard').hidden=false;
  }
  function failure(message){put('status',message);$('loading').hidden=false;$('file-picker').hidden=false;}
  $('data-file').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{render(JSON.parse(await f.text()));}catch(err){failure(err.message);}finally{e.target.value='';}});
  (async()=>{if(location.protocol==='file:'){failure('Select results.json to display the charts, or open this page with Live Server.');return;}for(const path of ['results.json','../results.json']){try{const res=await fetch(path,{cache:'no-store'});if(!res.ok)continue;render(await res.json());return;}catch(err){console.warn(path,err);}}failure('Could not load results.json. Select the file manually or check its location.');})();
})();
