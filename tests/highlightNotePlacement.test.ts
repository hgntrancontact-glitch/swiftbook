import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {JSDOM} from 'jsdom';
import {HighlightOverlay} from '../src/components/HighlightOverlay';
import {HIGHLIGHT_COLORS,type HighlightAnnotation,type HighlightColor} from '../src/types';
import {overlaysOverlap} from '../src/utils/overlayPlacement';
import {HIGHLIGHT_NOTE_SIZE,noteUiZoom} from '../src/utils/annotationUi';
import {readFileSync} from 'node:fs';

async function harness(dense=false,initial:Record<string,Partial<HighlightAnnotation>>={}){
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'}),descriptors=new Map<string,PropertyDescriptor|undefined>(),frames=new Map<number,FrameRequestCallback>();let serial=0,pageTop=100,pageWidth=800,pageAspect=1.25;
 const globals={window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,MutationObserver:dom.window.MutationObserver,CSS:{escape:(s:string)=>s},getComputedStyle:dom.window.getComputedStyle,IS_REACT_ACT_ENVIRONMENT:true,
  ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:(fn:FrameRequestCallback)=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:(id:number)=>frames.delete(id)};
 for(const [key,value] of Object.entries(globals)){descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}
 const css=readFileSync(new URL('../src/index.css',import.meta.url),'utf8'),style=dom.window.document.createElement('style');style.textContent=css.slice(css.indexOf('/* Visible annotation scrollbars'));dom.window.document.head.appendChild(style);
 const rect=(left:number,top:number,width:number,height:number)=>({x:left,y:top,left,top,width,height,right:left+width,bottom:top+height,toJSON(){}});
 const metrics=(e:HTMLElement)=>{
  const popup=e.closest<HTMLElement>('[data-highlight-note-popup-frame]'),preview=popup?.querySelector<HTMLElement>('[data-highlight-note-preview]');
  const scale=Number(preview?.style.zoom || 1),unit=Number(preview?.style.getPropertyValue('--highlight-ui-scale') || 1)*scale,width=parseFloat(popup?.style.width || '236');
  const body=popup?.querySelector('[data-highlight-note-body]'),editor=body?.querySelector('textarea');
  const value=editor?.value || body?.textContent || '',characters=Math.max(1,Math.floor((width/unit-30)/6));
  const lines=value.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/characters)),0);
  const chrome=(width/unit<180?66:48)*unit,content=18*lines*unit;
  const height=popup?.style.height?parseFloat(popup.style.height):chrome+content;
  return {width,height,chrome,content,scale};
 };
 Object.defineProperty(dom.window.HTMLElement.prototype,'scrollHeight',{configurable:true,get(){return this.hasAttribute('data-highlight-note-body')?metrics(this).content/metrics(this).scale:0;}});
 Object.defineProperty(dom.window.HTMLElement.prototype,'clientHeight',{configurable:true,get(){if(this.hasAttribute('data-highlight-note-body')){const m=metrics(this);return Math.max(0,m.height-m.chrome)/m.scale;}return 0;}});
 dom.window.HTMLElement.prototype.getBoundingClientRect=function(){
  const e=this as HTMLElement;if(e.classList.contains('pdf-viewport-container'))return rect(100,100,800,900);
  if(e.hasAttribute('data-highlight-note-icon')){const b=e.parentElement!;return rect(100+parseFloat(b.style.left || '0'),pageTop+parseFloat(b.style.top || '0'),parseFloat(e.style.width || '20'),parseFloat(e.style.height || '20'));}
  if(e.hasAttribute('data-highlight-note-popup-frame'))return rect(100+parseFloat(e.style.left || '0'),pageTop+parseFloat(e.style.top || '0'),parseFloat(e.style.width || '200'),parseFloat(e.style.height || '100'));
  if(e.hasAttribute('data-highlight-note-preview')){const m=metrics(e);return rect(0,0,m.width,m.height);}
  if(e.hasAttribute('data-highlight-note-body') || e.hasAttribute('data-annotation-scroll-area')){const m=metrics(e);return rect(0,0,m.width,Math.max(0,m.height-m.chrome));}
  if(e.hasAttribute('data-highlight-height')){const round=(n:number)=>Math.round(n*10)/10;return rect(round(100+parseFloat(e.style.left)*pageWidth/100),round(pageTop+parseFloat(e.style.top)*pageWidth*pageAspect/100),round(parseFloat(e.style.width)*pageWidth/100),round(parseFloat(e.style.height)*pageWidth*pageAspect/100));}
  if(e.hasAttribute('data-highlight-toolbar'))return rect(100+parseFloat(e.style.left || '0'),pageTop+parseFloat(e.style.top || '0'),300,120);
  return rect(100,pageTop,pageWidth,pageWidth*pageAspect);
 };
 const model:{notes:HighlightAnnotation[];color:HighlightColor}={} as any;
 const defaults:HighlightAnnotation[]=[
   {id:'a',createdAt:1,pageNumber:1,text:'Head',color:'yellow',note:'Ghi chú A',selectionGeometry:'line',rects:[{x:10,y:3,width:35,height:2}]},
   {id:'b',createdAt:1,pageNumber:1,text:'Two lines',color:'green',note:'Ghi chú B',selectionGeometry:'line',rects:[{x:10,y:30,width:70,height:2},{x:10,y:dense?32:40,width:30,height:2}]},
   {id:'c',createdAt:1,pageNumber:1,text:'First setup',color:'yellow',selectionGeometry:'line',rects:[{x:10,y:dense?45:65,width:35,height:2}]}];
 function App(){
  const [notes,setNotes]=useState(defaults.map(h=>({...h,...initial[h.id]})));
  const [color,setColor]=useState<HighlightColor>('yellow');Object.assign(model,{notes,color});
  return React.createElement('div',{'data-workspace-doc':'doc'},React.createElement('div',{className:'pdf-viewport-container'},React.createElement('div',{'data-user-zoom':1,'data-scale':1},React.createElement('div',{'data-pdf-page-slot':true,style:{'--pdf-page-width':'800px'} as any},React.createElement('div',{'data-page-container':true,'data-page-number':1,'data-pdf-reference-width':800,'data-pdf-reference-height':1000},React.createElement('div',{id:'elevated-annotation-container-1'}),React.createElement(HighlightOverlay,{pageNumber:1,highlights:notes,
   onDeleteHighlight:id=>setNotes(old=>old.filter(h=>h.id!==id)),onUpdateHighlight:(id,updates)=>setNotes(old=>old.map(h=>h.id===id?{...h,...updates}:h)),
   onUpdateHighlightNote:(id,note)=>setNotes(old=>old.map(h=>h.id===id?{...h,note,noteInitialized:true}:h)),
   onUpdateHighlightColor:(id,color)=>{setColor(color);setNotes(old=>old.map(h=>h.id===id?{...h,color}:h));}}))))));
 }
 const {createRoot}=await import('react-dom/client'),root=createRoot(dom.window.document.getElementById('root')!);
 const flush=async()=>act(async()=>{for(let i=0;i<8;i++){await Promise.resolve();const jobs=[...frames.values()];frames.clear();jobs.forEach(fn=>fn(0));}});
 await act(async()=>root.render(React.createElement(App)));await flush();const doc=dom.window.document;
 const popup=(id:string)=>doc.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${id}"]`)!;
 const icon=(id:string)=>doc.querySelector<HTMLElement>(`[data-highlight-note-icon="${id}"]`)!;
 const event=async(e:Element,type:string,detail=1)=>{await act(async()=>e.dispatchEvent(new dom.window.MouseEvent(type,{bubbles:true,detail})));await flush();};
 const click=async(id:string,label:string)=>event(popup(id).querySelector(`[aria-label="${label}"]`)!,'click');
 const dbl=async(id:string)=>event(doc.querySelector(`[data-highlight-height][data-annotation-id="${id}"]`)!,'dblclick',2);
 const viewport=doc.querySelector<HTMLElement>('.pdf-viewport-container')!,wrapper=doc.querySelector<HTMLElement>('[data-user-zoom]')!,page=doc.querySelector<HTMLElement>('[data-page-container]')!,slot=doc.querySelector<HTMLElement>('[data-pdf-page-slot]')!;
 return {dom,doc,model,popup,icon,click,dbl,event,flush,
  format:async(width:number,height:number)=>{pageWidth=width;pageAspect=height/width;page.dataset.pdfReferenceWidth=String(width);page.dataset.pdfReferenceHeight=String(height);page.style.width=`${width}px`;slot.style.setProperty('--pdf-page-width',`${width}px`);await act(async()=>viewport.dispatchEvent(new dom.window.Event('pdf-zoom-frame')));await flush();},
  startZoom:async()=>{viewport.dataset.zoomGesture='true';await act(async()=>viewport.dispatchEvent(new dom.window.Event('pdf-zoom-start')));await flush();},
  liveZoom:async(width:number)=>{pageWidth=width;wrapper.style.setProperty('--pdf-live-zoom',String(width/(parseFloat(slot.style.getPropertyValue('--pdf-page-width')) || 800)));await act(async()=>viewport.dispatchEvent(new dom.window.Event('pdf-zoom-frame')));await flush();},
  commitZoom:async(z:number)=>{page.style.width=`${pageWidth}px`;slot.style.setProperty('--pdf-page-width',`${pageWidth}px`);wrapper.dataset.userZoom=String(z);wrapper.style.removeProperty('--pdf-live-zoom');delete viewport.dataset.zoomGesture;await act(async()=>viewport.dispatchEvent(new dom.window.Event('pdf-zoom-end')));await flush();await act(async()=>root.render(React.createElement(App)));await flush();},
  resizePage:async(width:number)=>{pageWidth=width;page.style.width=`${width}px`;slot.style.setProperty('--pdf-page-width',`${width}px`);await act(async()=>dom.window.dispatchEvent(new dom.window.Event('resize')));await flush();},
  zoom:async(z:number,width=800*z)=>{pageWidth=width;doc.querySelector<HTMLElement>('[data-page-container]')!.style.width=`${width}px`;doc.querySelector<HTMLElement>('[data-pdf-page-slot]')!.style.setProperty('--pdf-page-width',`${width}px`);doc.querySelector<HTMLElement>('[data-user-zoom]')!.dataset.userZoom=String(z);await act(async()=>doc.querySelector('.pdf-viewport-container')!.dispatchEvent(new dom.window.Event('pdf-zoom-frame')));await flush();},
  scroll:async(top:number)=>{pageTop=top;await act(async()=>doc.querySelector('.pdf-viewport-container')!.dispatchEvent(new dom.window.Event('scroll')));await flush();},dispose:async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,d] of descriptors){if(d)Object.defineProperty(globalThis,key,d);else delete (globalThis as any)[key];}}};
}

test('noted Highlights open editable popup only; pins are independent, palette shares the default color and empty saved notes keep their popup',async()=>{
 const h=await harness();try{
  await h.dbl('a');assert.equal(h.doc.querySelector('.highlight-popup-toolbar'),null);await h.click('a','Ghim hiển thị');
  await h.event(h.icon('b'),'mouseover');assert.equal(h.popup('a').style.visibility,'visible');assert.equal(h.popup('b').style.visibility,'visible');await h.click('b','Ghim hiển thị');
  await h.click('b','Đổi màu Highlight');assert.equal(h.popup('b').querySelector('[aria-label="Chỉnh sửa ghi chú"]'),null);
  await h.click('b','Đổi sang màu Hồng');assert.equal(h.model.color,'pink');assert.equal(h.model.notes.find(n=>n.id==='b')!.color,'pink');
  await h.click('b','Đóng chọn màu');assert.equal((h.popup('b').querySelector('[aria-label="Đổi màu Highlight"] .highlight-popup-color') as HTMLElement).style.backgroundColor,'rgb(255, 45, 149)');
  await h.click('b','Chỉnh sửa ghi chú');assert.ok(h.popup('b').querySelector('textarea'));assert.equal(h.doc.querySelector('.highlight-popup-toolbar'),null);
  // Save an existing draft through the popup; never resurrect the setup toolbar.
  await h.event([...h.popup('b').querySelectorAll('button')].find(e=>e.textContent==='Lưu')!,'click');assert.ok(h.model.notes.find(n=>n.id==='b')!.noteInitialized);
  await h.dbl('c');const setup=h.doc.querySelector<HTMLElement>('.highlight-popup-toolbar')!;assert.ok(setup);
  await h.event([...setup.querySelectorAll('button')].find(e=>e.textContent?.includes('Thêm ghi chú'))!,'click');
  await h.event([...setup.querySelectorAll('button')].find(e=>e.textContent==='Lưu')!,'click');
  assert.equal(h.doc.querySelector('.highlight-popup-toolbar'),null);assert.equal(h.model.notes.find(n=>n.id==='c')!.note,'');assert.equal(h.popup('c').style.visibility,'visible');
  await h.dbl('c');assert.equal(h.doc.querySelector('.highlight-popup-toolbar'),null);assert.equal(h.popup('a').style.visibility,'visible');
 }finally{await h.dispose();}
});

test('lower icons overlap the bottom-right corner; one-line notes cannot switch down, and native page UI never refits while scrolling',async()=>{
 const h=await harness();try{
  await h.dbl('a');const card=h.popup('a').querySelector<HTMLElement>('[data-highlight-note-preview]')!;
  const before=h.icon('a').getBoundingClientRect();await h.event(h.icon('a'),'click');await act(async()=>new Promise(r=>setTimeout(r,280)));await h.flush();assert.equal(h.icon('a').dataset.popupDirection,'above');assert.equal(JSON.stringify(h.icon('a').getBoundingClientRect()),JSON.stringify(before));
  await h.dbl('b');await h.event(h.icon('b'),'click');await act(async()=>new Promise(r=>setTimeout(r,280)));await h.flush();assert.equal(h.icon('b').dataset.popupDirection,'below');
  const last=h.doc.getElementById('hl-b-rect-1')!.getBoundingClientRect(),badge=h.icon('b').getBoundingClientRect();assert.ok(badge.top>=last.bottom-6 && badge.top<last.bottom);
  const unit=card.style.getPropertyValue('--highlight-ui-scale');assert.equal(h.popup('b').querySelector<HTMLElement>('[data-highlight-note-preview]')!.style.getPropertyValue('--highlight-ui-scale'),unit);
  const old=h.popup('b').getBoundingClientRect(),local=h.popup('b').style.top;await h.scroll(-200);const moved=h.popup('b').getBoundingClientRect();assert.equal(h.popup('b').style.top,local);assert.equal(moved.width,old.width);assert.equal(moved.height,old.height);assert.equal(moved.top-old.top,-300);
 }finally{await h.dispose();}
});


test('popup edit exits on actions/outside and deletion requires an explicit note or Highlight choice',async()=>{
 const h=await harness();try{
  await h.dbl('b');await h.click('b','Ghim hiển thị');
  await h.click('b','Chỉnh sửa ghi chú');assert.ok(h.popup('b').querySelector('textarea'));
  await h.click('b','Đổi màu Highlight');assert.equal(h.popup('b').querySelector('textarea'),null);
  await h.click('b','Đóng chọn màu');await h.click('b','Chỉnh sửa ghi chú');
  await h.click('b','Ẩn chỉnh kích thước popup ghi chú');assert.equal(h.popup('b').querySelector('textarea'),null,'footer controls also leave editing');
  await h.click('b','Chỉnh sửa ghi chú');
  await h.event(h.doc.body,'pointerdown');assert.equal(h.popup('b').querySelector('textarea'),null);assert.equal(h.popup('b').style.visibility,'visible');
  const before=h.popup('b').getBoundingClientRect();
  await h.dbl('a');await h.click('a','Xoá Highlight');assert.equal(h.model.notes.length,3);assert.ok(h.popup('a').querySelector('[data-highlight-delete-confirm]'));
  await h.event([...h.popup('a').querySelectorAll('button')].find(e=>e.textContent==='Xoá Highlight')!,'click');assert.equal(h.model.notes.length,3);
  await h.event([...h.popup('a').querySelectorAll('button')].find(e=>e.textContent==='Xác nhận xoá Highlight')!,'click');assert.equal(h.model.notes.length,2);
  assert.equal(JSON.stringify(h.popup('b').getBoundingClientRect()),JSON.stringify(before),'removing a neighbour cannot resize/repack another popup');
  await h.click('b','Xoá Highlight');await h.event([...h.popup('b').querySelectorAll('button')].find(e=>e.textContent==='Xoá ghi chú')!,'click');
  await h.event(h.doc.body,'pointerdown');assert.equal(h.popup('b').querySelector('[data-highlight-delete-confirm]'),null);assert.ok(h.model.notes.find(n=>n.id==='b')!.note);
  await h.click('b','Xoá Highlight');await h.event([...h.popup('b').querySelectorAll('button')].find(e=>e.textContent==='Xoá ghi chú')!,'click');assert.ok(h.icon('b'));
  await h.event([...h.popup('b').querySelectorAll('button')].find(e=>e.textContent==='Xác nhận xoá ghi chú')!,'click');
  assert.equal(h.model.notes.find(n=>n.id==='b')!.note,undefined);assert.equal(h.icon('b'),null);
  await h.dbl('b');assert.ok(h.doc.querySelector('.highlight-popup-toolbar'),'note removal restores first-time setup');
 }finally{await h.dispose();}
});

test('the chevron beside the color swatch opens the same palette',async()=>{
 const h=await harness();try{
  await h.dbl('a');
  const chevron=h.popup('a').querySelector('.highlight-popup-color-trigger > .highlight-color-chevron');assert.ok(chevron);
  assert.equal(chevron.getAttribute('viewBox'),'7 4 10 16');
  const swatch=h.popup('a').querySelector('.highlight-popup-color-trigger > .highlight-popup-color')!;
  const style=h.dom.window.getComputedStyle(swatch);assert.equal(style.top,'50%');assert.equal(style.transform,'translateY(-50%)');
  const button=swatch.closest('button')!;assert.equal(h.dom.window.getComputedStyle(button).alignItems,'center');
  assert.equal(h.dom.window.getComputedStyle(chevron).color,'rgb(163, 163, 163)');
  await h.event(chevron,'click');assert.ok(h.popup('a').querySelector('[data-highlight-popup-palette]'));
  assert.equal(h.popup('a').dataset.popupTransient,'false','palette is not an editing/deletion exception');
 }finally{await h.dispose();}
});

test('the black note glyph stays centred in the same circular SVG at small zoom and fractional device densities',async()=>{
 const h=await harness();try{
  const {default:sharp}=await import('sharp');
  for(const zoom of [.2,.3,.4,.5,.75,1,2,3]){
   await h.zoom(zoom);const svg=h.icon('a').querySelector<SVGSVGElement>('[data-highlight-note-symbol]')!;assert.ok(svg,'disc and glyph need a shared coordinate frame');
   for(const density of [.8,1,1.25,2]){
    const size=Math.max(3,Math.round(h.icon('a').getBoundingClientRect().width*density)),clone=svg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('style');clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width',String(size));clone.setAttribute('height',String(size));clone.querySelector('.highlight-note-direction')?.remove();
    const pixels=await sharp(Buffer.from(clone.outerHTML)).ensureAlpha().raw().toBuffer();
    let x0=size,y0=size,x1=-1,y1=-1;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4;if(pixels[i+3]>100 && pixels[i]<100 && pixels[i+1]<100 && pixels[i+2]<100){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}}
    assert.ok(x1>=x0 && y1>=y0,'black glyph disappeared');
    assert.ok(Math.abs((x0+x1+1)/2-size/2)<=.5 && Math.abs((y0+y1+1)/2-size/2)<=.5,`black glyph is off-centre at zoom ${zoom}, density ${density}`);
   }
  }
 }finally{await h.dispose();}
});

test('long reading notes preserve the exact 100% arrangement and line layout when the page becomes smaller',async()=>{
 const long='Ghi chú dài cần giữ đúng bố trí và cuộn trong khung. '.repeat(40);
 const h=await harness(true,{a:{note:long},b:{note:long},c:{note:long,noteInitialized:true}});
 try{
  for(const id of ['a','b','c']){await h.dbl(id);await h.click(id,'Ghim hiển thị');}
  await h.zoom(1);
  const baseline=['a','b','c'].map(id=>h.popup(id).getBoundingClientRect());
  const check=(ratio:number)=>{
   for(const [i,id] of ['a','b','c'].entries()){
    const r=h.popup(id).getBoundingClientRect(),base=baseline[i];
    assert.equal(Number(h.popup(id).querySelector<HTMLElement>('[data-highlight-note-preview]')!.style.zoom),ratio);
    assert.equal(Number(h.popup(id).style.getPropertyValue('--highlight-frame-scale')),ratio);
    assert.equal(Number(h.icon(id).style.getPropertyValue('--highlight-icon-scale')),ratio);
    for(const [actual,expected] of [[r.left,100+(base.left-100)*ratio],[r.top,100+(base.top-100)*ratio],[r.width,base.width*ratio],[r.height,base.height*ratio]])assert.ok(Math.abs(actual-expected)<.00001,`${id}: expected ${expected}, got ${actual}, ratio ${ratio}`);
    const body=h.popup(id).querySelector<HTMLElement>('[data-highlight-note-body]')!;assert.ok(body.scrollHeight>body.clientHeight);
   }
  };
  for(const z of [.85,.7,.5,.3,.2,1,.4,1]){await h.zoom(z);check(z);}
  for(const width of [640,480,320,800]){await h.zoom(1,width);check(width/800);}
 }finally{await h.dispose();}
});

test('live zoom, release commits and resizing at the same 151% preserve the same reading attachments',async()=>{
 const long='Ghi chú dài: giữ đúng liên kết với Highlight và cuộn nội dung. '.repeat(40);
 const h=await harness(true,{a:{note:long},b:{note:long},c:{note:long,noteInitialized:true}});
 const ids=['a','b','c'];
 try{
  await h.dbl('a');await h.click('a','Ghim hiển thị');await h.dbl('b');await h.click('b','Ghim hiển thị');await h.event(h.icon('c'),'mouseover');
  const baseline=ids.map(id=>h.popup(id).getBoundingClientRect());
  const snapshot=()=>ids.map(id=>{const r=h.popup(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
  let previous:number[][]|undefined,previousWidth=0;
  const check=(width:number)=>{
   const z=width/800,rs=ids.map(id=>h.popup(id).getBoundingClientRect());
   assert.ok(rs[0].top<rs[1].top && rs[1].top<rs[2].top,'zoom changed the notes’ vertical order');
   for(const [i,id] of ids.entries()){
    const r=rs[i],b=baseline[i],epsilon=.00001;
    assert.equal(h.popup(id).style.visibility,'visible',`${id} disappeared during zoom/release`);
    const paper=h.doc.querySelector('[data-page-container]')!.getBoundingClientRect(),icon=h.icon(id).getBoundingClientRect();
    assert.ok(r.left>=paper.left-epsilon && r.right<=paper.right+epsilon && r.top>=paper.top-epsilon && r.bottom<=paper.bottom+epsilon,`${id} left its page`);
    assert.ok(r.width<=paper.width*.4+epsilon,`${id} exceeded the portrait width limit`);
    const card=h.popup(id).querySelector<HTMLElement>('[data-highlight-note-preview]')!;
    const body=h.popup(id).querySelector<HTMLElement>('[data-highlight-note-body]')!,unit=Number(h.popup(id).dataset.popupUnit);
    const gap=Math.hypot(Math.max(r.left-icon.right,icon.left-r.right,0),Math.max(r.top-icon.bottom,icon.top-r.bottom,0));
    assert.ok(gap<=32*unit,`${id} detached at ${width}: gap ${gap/unit}`);
    assert.ok(body.clientHeight*Number(card.style.zoom)>=36*unit-epsilon,'lost the two-line reading area');
    assert.ok(body.clientHeight*Number(card.style.zoom)<=90*unit+epsilon,'portrait note exceeded five visible lines');
    for(const ink of h.doc.querySelectorAll<HTMLElement>('[data-highlight-height]'))assert.equal(overlaysOverlap(r,ink.getBoundingClientRect()),false,`${id} covers a Highlight`);
    for(const other of ids)assert.equal(overlaysOverlap(r,h.icon(other).getBoundingClientRect()),false,`${id} covers ${other}'s icon`);
    for(let j=i+1;j<rs.length;j++)assert.equal(overlaysOverlap(r,rs[j]),false,'popups overlap');
    if(previous && Math.abs(width-previousWidth)<=8.01)for(const [k,value] of [r.left,r.top,r.width,r.height].entries())assert.ok(Math.abs(value-previous[i][k])<12,`${id} jumped inside a small zoom tick`);
   }
   previous=snapshot();previousWidth=width;
  };
  // Include both sides of the reference threshold, with the displayed page
  // changing while committed page width/user zoom still describe the old DOM.
  for(const [from,to] of [[800,320],[320,1440],[1440,560],[560,1208],[1208,800]]){
   await h.startZoom();const step=to>from?8:-8;
   for(let width=from;step>0?width<to:width>to;width+=step){await h.liveZoom(width);check(width);}
   await h.liveZoom(to);check(to);const live=snapshot();
   await h.commitZoom(to/800);check(to);assert.deepEqual(snapshot(),live,'mouse release/React commit moved the final live pose');
  }
  await h.startZoom();await h.liveZoom(1208);await h.commitZoom(1.51);
  for(const width of [1100,960,840,800,720,560,720,800,840,960,1100,1208]){
   await h.resizePage(width);check(width);const pose=snapshot();await h.flush();assert.deepEqual(snapshot(),pose,'deferred layout changed the resized pose');
  }
  // Closed/reopened hover and pin mode changes cannot rearrange pinned peers.
  const before=snapshot().slice(0,2);await h.click('c','Đóng ghi chú');assert.deepEqual(snapshot().slice(0,2),before);
  await h.event(h.icon('c'),'mouseover');assert.deepEqual(snapshot().slice(0,2),before);
  await h.click('c','Ghim hiển thị');assert.deepEqual(snapshot().slice(0,2),before);
 }finally{await h.dispose();}
});

test('a queued hover leave cannot close a preview during zoom or at release with a stationary pointer',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const h=await harness();try{
  await h.event(h.icon('a'),'mouseover');await h.event(h.doc.body,'mousemove'); // schedules a leave before zoom starts
  await h.startZoom();await h.liveZoom(1208);
  await act(async()=>t.mock.timers.tick(1000));await h.flush();assert.equal(h.popup('a').style.visibility,'visible');
  const before=h.popup('a').getBoundingClientRect();await h.commitZoom(1.51);
  await h.event(h.icon('b'),'mouseover');assert.equal(h.popup('b').style.visibility,'hidden','layout-induced hover opened a different owner after release');
  await h.event(h.doc.body,'mousemove');await act(async()=>t.mock.timers.tick(1000));await h.flush();assert.equal(h.popup('a').style.visibility,'visible');
  assert.equal(JSON.stringify(h.popup('a').getBoundingClientRect()),JSON.stringify(before));
  // Ordinary hover dismissal resumes once the user actually moves the mouse.
  const move=new h.dom.window.MouseEvent('mousemove',{bubbles:true});Object.defineProperty(move,'movementX',{value:10});Object.defineProperty(move,'movementY',{value:0});
  await act(async()=>h.doc.body.dispatchEvent(move));await act(async()=>t.mock.timers.tick(1000));await h.flush();assert.equal(h.popup('a').style.visibility,'hidden');
  await h.event(h.icon('a'),'mouseover');await h.click('a','Đặt lại vị trí popup');await h.startZoom();
  await act(async()=>t.mock.timers.tick(2500));await h.flush();assert.equal(h.popup('a').style.visibility,'visible','Reset’s pending close timer fired during zoom');
 }finally{await h.dispose();}
});

test('legacy expanded poses do not reopen as oversized reading cards; edit size never leaks into the reading view',async()=>{
 const long='Nội dung ghi chú dài cần cuộn bên trong khung đọc gọn. '.repeat(80);
 const h=await harness(false,{a:{note:long,notePopupLayout:{x:10,y:65,width:420,height:360,anchorMode:'page',automatic:false,pageNumber:1}}});
 try{
  await h.dbl('a');await h.click('a','Ghim hiển thị');
  const r=h.popup('a').getBoundingClientRect(),unit=Number(h.popup('a').dataset.popupUnit);
  assert.equal(h.popup('a').dataset.popupManual,'false');assert.ok(r.width<=800*.4+.01 && r.height<=160*unit+.01);
  assert.ok(h.popup('a').querySelector<HTMLElement>('[data-highlight-note-body]')!.scrollHeight>h.popup('a').querySelector<HTMLElement>('[data-highlight-note-body]')!.clientHeight);
  await h.click('a','Chỉnh sửa ghi chú');assert.ok(h.popup('a').getBoundingClientRect().width>r.width);
  await h.event([...h.popup('a').querySelectorAll('button')].find(e=>e.textContent==='Lưu')!,'click');
  const after=h.popup('a').getBoundingClientRect();assert.equal(after.width,r.width);assert.equal(after.height,r.height);assert.equal(after.top,r.top);assert.equal(after.left,r.left);
 }finally{await h.dispose();}
});

test('a header click never grants overlap permission; dragging during editing preserves the compact reading dimensions',async()=>{
 const h=await harness(false,{a:{note:'Nội dung dài trong khung đọc. '.repeat(50)}});
 try{
  const proto=h.dom.window.HTMLElement.prototype;proto.setPointerCapture=()=>{};proto.hasPointerCapture=()=>false;
  const pointer=async(target:Element,type:string,x:number,y:number)=>{const event=new h.dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperty(event,'pointerId',{value:1});await act(async()=>target.dispatchEvent(event));await h.flush();};
  await h.dbl('a');await h.click('a','Ghim hiển thị');const r=h.popup('a').getBoundingClientRect(),header=h.popup('a').querySelector('[data-highlight-note-header]')!;
  await pointer(header,'pointerdown',r.left+25,r.top+8);await pointer(h.popup('a'),'pointerup',r.left+25,r.top+8);
  assert.equal(h.model.notes[0].notePopupLayout?.userPlaced,undefined);assert.equal(h.popup('a').dataset.popupManual,'false');
  await h.click('a','Chỉnh sửa ghi chú');const expanded=h.popup('a').getBoundingClientRect();
  await pointer(header,'pointerdown',expanded.left+25,expanded.top+8);await pointer(h.popup('a'),'pointermove',expanded.left+40,expanded.top+28);await pointer(h.popup('a'),'pointerup',expanded.left+40,expanded.top+28);
  await h.event([...h.popup('a').querySelectorAll('button')].find(e=>e.textContent==='Lưu')!,'click');
  const after=h.popup('a').getBoundingClientRect();assert.ok(Math.abs(after.width-r.width)<1e-6);assert.ok(Math.abs(after.height-r.height)<1e-6);assert.equal(h.model.notes[0].notePopupLayout?.userPlaced,true);assert.equal(h.model.notes[0].notePopupLayout?.allowHighlightOverlap,true);
 }finally{await h.dispose();}
});

test('popup and toolbar editors share one complete gold focus border; idle icons stay as note glyphs at every zoom',async()=>{
 const h=await harness();try{
  const check=(e:HTMLElement)=>{e.focus();const s=h.dom.window.getComputedStyle(e);for(const edge of ['Top','Right','Bottom','Left']){
   assert.equal(s.getPropertyValue(`border-${edge.toLowerCase()}-color`),'rgb(245, 196, 26)');
   assert.equal(s.getPropertyValue(`border-${edge.toLowerCase()}-width`),'1px');
  }assert.equal(s.outline,'none');assert.equal(s.boxShadow,'none');};
  await h.dbl('a');await h.click('a','Chỉnh sửa ghi chú');check(h.popup('a').querySelector('textarea')!);
  await h.event(h.doc.body,'pointerdown');await h.dbl('c');const toolbar=h.doc.querySelector('[data-highlight-toolbar="c"]')!;
  await h.event([...toolbar.querySelectorAll('button')].find(e=>e.textContent?.includes('Thêm ghi chú'))!,'click');check(toolbar.querySelector('textarea')!);
  for(const z of [.5,1,2]){await h.zoom(z);assert.equal(h.dom.window.getComputedStyle(h.icon('a').querySelector('.highlight-note-direction')!).display,'none');assert.notEqual(h.dom.window.getComputedStyle(h.icon('a').querySelector('.highlight-note-glyph')!).display,'none');}
 }finally{await h.dispose();}
});

test('double-clicking a multiline text Highlight frames each row; single-line notes stay unframed and outside clicks dismiss frames',async()=>{
 const h=await harness();try{
  await h.dbl('a');assert.equal(h.doc.querySelectorAll('[data-highlight-row-outline]').length,0);
  await h.dbl('b');let rows=h.doc.querySelectorAll<HTMLElement>('[data-highlight-row-outline="b"]');assert.equal(rows.length,2);
  assert.equal(rows[0].style.top,'30%');assert.equal(rows[0].style.height,'2%');assert.equal(rows[1].style.top,'40%');
  await h.click('b','Chỉnh sửa ghi chú');assert.equal(h.doc.querySelectorAll('[data-highlight-row-outline="b"]').length,2);
  await h.event(h.doc.body,'pointerdown');assert.equal(h.doc.querySelectorAll('[data-highlight-row-outline]').length,0);
  const ink=h.doc.querySelector('[data-highlight-height][data-annotation-id="b"]')!;
  await h.event(ink,'contextmenu');await h.event(ink,'contextmenu');assert.equal(h.doc.querySelectorAll('[data-highlight-row-outline="b"]').length,2);
 }finally{await h.dispose();}
});

test('automatic edit and deletion remain open on mouse leave until an outside click',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const h=await harness();try{
  await h.dbl('a');await h.click('a','Chỉnh sửa ghi chú');
  await h.event(h.doc.body,'mousemove');await act(async()=>t.mock.timers.tick(1000));await h.flush();
  assert.ok(h.popup('a').querySelector('textarea'));assert.equal(h.popup('a').style.visibility,'visible');
  await h.click('a','Xoá Highlight');assert.ok(h.popup('a').querySelector('[data-highlight-delete-confirm]'));
  await h.event(h.doc.body,'mousemove');await act(async()=>t.mock.timers.tick(1000));await h.flush();
  assert.equal(h.popup('a').style.visibility,'visible');assert.ok(h.popup('a').querySelector('[data-highlight-delete-confirm]'));
  await h.event(h.doc.body,'pointerdown');assert.equal(h.popup('a').querySelector('[data-highlight-delete-confirm]'),null);
  assert.equal(h.model.notes.length,3);
 }finally{await h.dispose();}
});

test('manual popup drops may cover Highlight ink, avoid icons, and Reset restores automatic avoidance',async()=>{
 const h=await harness();try{
  const proto=h.dom.window.HTMLElement.prototype;
  proto.setPointerCapture=()=>{};proto.hasPointerCapture=()=>false;
  const pointer=async(target:Element,type:string,x:number,y:number)=>{
   const e=new h.dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperty(e,'pointerId',{value:1});
   await act(async()=>target.dispatchEvent(e));await h.flush();
  };
  await h.dbl('b');await h.click('b','Ghim hiển thị');
  const ink=h.doc.getElementById('hl-b-rect-0')!.getBoundingClientRect(),before=h.popup('b').getBoundingClientRect();
  const header=h.popup('b').querySelector('[data-highlight-note-header]')!;
  await pointer(header,'pointerdown',before.left+30,before.top+10);
  await pointer(h.popup('b'),'pointermove',ink.left+50,ink.top+10);
  await pointer(h.popup('b'),'pointerup',ink.left+50,ink.top+10);
  assert.equal(h.popup('b').dataset.popupManual,'true');assert.equal(overlaysOverlap(h.popup('b').getBoundingClientRect(),ink),true);
  assert.equal(overlaysOverlap(h.popup('b').getBoundingClientRect(),h.icon('b').getBoundingClientRect()),false);
  const footprint=h.popup('b').getBoundingClientRect(),ownerIcon=h.icon('b').getBoundingClientRect(),poses=new Map<number,string>();
  const initialGap=Math.hypot(Math.max(footprint.left-ownerIcon.right,ownerIcon.left-footprint.right,0),Math.max(footprint.top-ownerIcon.bottom,ownerIcon.top-footprint.bottom,0))/Number(h.popup('b').dataset.popupUnit);
  for(const width of [792,784,776,768,760,752,744,736,728,720,800,808,816,824,832,840,1208,800]){
   await h.startZoom();await h.liveZoom(width);
   const r=h.popup('b').getBoundingClientRect(),z=width/800;
   const icon=h.icon('b').getBoundingClientRect(),unit=Number(h.popup('b').dataset.popupUnit);
   const gap=Math.hypot(Math.max(r.left-icon.right,icon.left-r.right,0),Math.max(r.top-icon.bottom,icon.top-r.bottom,0));
   assert.ok(gap/unit<=initialGap+1,'zoom increased the user-chosen distance from the owner');
   const value=JSON.stringify(r);await h.commitZoom(z);assert.equal(JSON.stringify(h.popup('b').getBoundingClientRect()),value,'dragged popup moved on release');
   const previous=poses.get(width);if(previous)assert.equal(value,previous);else poses.set(width,value);
  }
  await h.click('b','Đặt lại vị trí popup');
  assert.equal(h.popup('b').dataset.popupManual,'false');assert.equal(h.model.notes.find(n=>n.id==='b')!.notePopupLayout,undefined);
  assert.equal(overlaysOverlap(h.popup('b').getBoundingClientRect(),ink),false);
 }finally{await h.dispose();}
});

test('a manual pose saved at large zoom restores its actual drop position without a second projection shift',async()=>{
 const unit=HIGHLIGHT_NOTE_SIZE*noteUiZoom(2,true),saved={x:20,y:60,width:236,height:112,pageWidth:1600/unit,userPlaced:true,allowHighlightOverlap:true};
 const h=await harness(false,{a:{notePopupLayout:saved}});
 try{
  await h.zoom(2);await h.dbl('a');await h.click('a','Ghim hiển thị');
  const r=h.popup('a').getBoundingClientRect();
  assert.ok(Math.abs(r.left-(100+1600*.2))<.001,'restoring a high-zoom drop shifted horizontally');
  assert.ok(Math.abs(r.top-(100+2000*.6))<.001,'restoring a high-zoom drop shifted vertically');
  for(const width of [1592,1584,1208,800,560,800,1208,1584,1592,1600]){
   await h.startZoom();await h.liveZoom(width);const before=JSON.stringify(h.popup('a').getBoundingClientRect());
   await h.commitZoom(width/800);assert.equal(JSON.stringify(h.popup('a').getBoundingClientRect()),before,'saved drop jumped at release');
  }
  assert.equal(JSON.stringify(h.popup('a').getBoundingClientRect()),JSON.stringify(r));
 }finally{await h.dispose();}
});

test('legacy resize-only saves recover their owner dock instead of restoring the old mouse-up jump',async()=>{
 const h=await harness(false,{a:{note:'Nội dung dài cần giữ gần icon. '.repeat(50),notePopupLayout:{x:70,y:50,width:300,height:112,pageWidth:950,anchorX:200,anchorY:300,userPlaced:true,allowHighlightOverlap:false}}});
 try{
  await h.dbl('a');await h.click('a','Ghim hiển thị');
  for(const z of [1,2.17,2.24,3,.5,1]){
   await h.zoom(z);const r=h.popup('a').getBoundingClientRect(),icon=h.icon('a').getBoundingClientRect(),u=Number(h.popup('a').dataset.popupUnit);
   const gap=Math.hypot(Math.max(r.left-icon.right,icon.left-r.right,0),Math.max(r.top-icon.bottom,icon.top-r.bottom,0));
   assert.ok(gap<12*u,`old resize-only save detached from its source at ${z}`);
  }
 }finally{await h.dispose();}
});

test('reading sizes use available paper: short notes fit completely, portrait long notes show five rows and landscape seven',async()=>{
 for(const [width,height,rows,cap] of [[800,1000,5,.4],[1100,700,7,.3]]){
  const long='Nội dung dài có thể đọc thêm và cuộn trong popup. '.repeat(100);
  const h=await harness(false,{a:{note:undefined},b:{note:long,rects:[{x:30,y:30,width:20,height:2}]}});
  try{
   await h.format(width,height);await h.dbl('b');await h.click('b','Ghim hiển thị');
   const popup=h.popup('b'),body=popup.querySelector<HTMLElement>('[data-highlight-note-body]')!;
   for(const z of [.5,1,1.1,2.17,2.24,3,1]){
    await h.zoom(z,width*z);const r=popup.getBoundingClientRect(),u=Number(popup.dataset.popupUnit),scale=Number(popup.querySelector<HTMLElement>('[data-highlight-note-preview]')!.style.zoom);
    assert.ok(r.width>=width*z*.29 && r.width<=width*z*cap+.01,`reading width ${width} at ${z}: ${r.width/(width*z)}`);
    assert.ok(Math.abs(body.clientHeight*scale-18*rows*u)<.01,`long note did not use ${rows} rows on ${width} at ${z}`);
    assert.ok(body.scrollHeight>body.clientHeight);
   }
  }finally{await h.dispose();}
  const short=await harness(false,{a:{note:undefined},b:{note:'Ghi chú ngắn',rects:[{x:30,y:30,width:20,height:2}]}});
  try{
   await short.format(width,height);await short.dbl('b');const body=short.popup('b').querySelector<HTMLElement>('[data-highlight-note-body]')!;
   assert.ok(body.clientHeight>=body.scrollHeight-.01,'short note was truncated');
   assert.ok(short.popup('b').getBoundingClientRect().width<width*.3,'short note needlessly uses the full long-note width');
  }finally{await short.dispose();}
 }
});

test('all four resize corners keep their opposite corner, dimensions on release, and owner attachment after zoom',async()=>{
 for(const [width,height] of [[800,1000],[1100,700]]){
  const h=await harness(false,{a:{note:undefined},b:{note:'Ghi chú để kiểm tra kéo giãn. '.repeat(50),rects:[{x:25,y:35,width:20,height:2}]}});
  try{
   h.dom.window.HTMLElement.prototype.setPointerCapture=()=>{};h.dom.window.HTMLElement.prototype.hasPointerCapture=()=>false;
   const pointer=async(target:Element,type:string,x:number,y:number)=>{const e=new h.dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperty(e,'pointerId',{value:1});await act(async()=>target.dispatchEvent(e));await h.flush();};
   const near=(a:number,b:number,message:string)=>assert.ok(Math.abs(a-b)<.00001,`${message}: ${a} vs ${b}`);
   await h.format(width,height);await h.dbl('b');await h.click('b','Ghim hiển thị');
   for(const zoom of [.5,1,2.17,3])for(const corner of [0,1,2,3]){
    await h.zoom(zoom,width*zoom);await h.click('b','Đặt lại vị trí popup');
    const start=h.popup('b').getBoundingClientRect(),handle=h.popup('b').querySelector(`[data-highlight-popup-resize="${corner}"]`)!;
    const x=corner===0 || corner===3?start.left:start.right,y=corner<2?start.top:start.bottom;
    const dx=corner===0 || corner===3?-45:45,dy=corner<2?-30:30;
    await pointer(handle,'pointerdown',x,y);await pointer(handle,'pointermove',x+dx,y+dy);
    const preview=h.popup('b').getBoundingClientRect();
    near(corner===0 || corner===3?preview.right:preview.left,corner===0 || corner===3?start.right:start.left,'opposite x moved while resizing');
    near(corner<2?preview.bottom:preview.top,corner<2?start.bottom:start.top,'opposite y moved while resizing');
    await pointer(handle,'pointerup',x+dx,y+dy);const settled=h.popup('b').getBoundingClientRect();
    for(const key of ['left','top','width','height'] as const)near(settled[key],preview[key],`mouse-up changed ${key}, corner ${corner} at ${zoom}`);
    const text=h.popup('b').querySelector<HTMLElement>('[data-highlight-note-body]')!,textScale=Number(h.popup('b').querySelector<HTMLElement>('[data-highlight-note-preview]')!.style.zoom),textUnit=Number(h.popup('b').dataset.popupUnit);
    assert.ok(text.clientHeight*textScale<=18*(height>width?5:7)*textUnit+.001,'manual reading exceeded its row limit');
    await h.flush();for(const key of ['left','top','width','height'] as const)near(h.popup('b').getBoundingClientRect()[key],preview[key],`deferred layout changed ${key}`);
    const icon=h.icon('b').getBoundingClientRect(),u=Number(h.popup('b').dataset.popupUnit);
    const gap=(r:DOMRect,i:DOMRect)=>Math.hypot(Math.max(r.left-i.right,i.left-r.right,0),Math.max(r.top-i.bottom,i.top-r.bottom,0));
    const baseGap=gap(settled,icon)/u;
    await h.startZoom();await h.liveZoom(width*zoom*1.04);
    assert.ok(gap(h.popup('b').getBoundingClientRect(),h.icon('b').getBoundingClientRect())/Number(h.popup('b').dataset.popupUnit)<=baseGap+.1,'resized popup detached at larger zoom');
    const live=h.popup('b').getBoundingClientRect();await h.commitZoom(zoom*1.04);
    for(const key of ['left','top','width','height'] as const)near(h.popup('b').getBoundingClientRect()[key],live[key],`release after zoom changed ${key}`);
    for(const nextZoom of [.4,1,2.17,2.24,3]){
     await h.zoom(nextZoom,width*nextZoom);const r=h.popup('b').getBoundingClientRect(),page=h.doc.querySelector('[data-page-container]')!.getBoundingClientRect();
     assert.ok(r.left>=page.left-.001 && r.top>=page.top-.001 && r.right<=page.right+.001 && r.bottom<=page.bottom+.001,'resized frame exceeded its page');
     for(const ink of h.doc.querySelectorAll<HTMLElement>('[data-highlight-height]'))assert.equal(overlaysOverlap(r,ink.getBoundingClientRect()),false,`resize-only frame covers ink at ${nextZoom}, ${width}x${height}, created ${zoom}, corner ${corner}: ${JSON.stringify({r,ink:ink.getBoundingClientRect(),layout:h.model.notes[1].notePopupLayout})}`);
     for(const other of ['b'])assert.equal(overlaysOverlap(r,h.icon(other).getBoundingClientRect()),false,'resized frame covered its icon');
    }
   }
  }finally{await h.dispose();}
 }
});

test('three long pinned notes stay attached, readable and collision-free through high zoom reversals and browser resizing',async()=>{
 for(const [width,height] of [[800,1000],[1100,700]]){
  const long='Nội dung dài để kiểm tra popup ghim và khoảng cách tới icon. '.repeat(80);
  const h=await harness(true,{a:{note:long},b:{note:long},c:{note:long,noteInitialized:true}});
  try{
   await h.format(width,height);for(const id of ['a','b','c']){await h.dbl(id);await h.click(id,'Ghim hiển thị');}
   const snapshot=()=>['a','b','c'].map(id=>{const r=h.popup(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
   const check=()=>{
    const page=h.doc.querySelector('[data-page-container]')!.getBoundingClientRect(),rects=['a','b','c'].map(id=>h.popup(id).getBoundingClientRect());
    assert.ok(rects[0].top<rects[1].top && rects[1].top<rects[2].top,'reading order changed');
    for(const [i,id] of ['a','b','c'].entries()){
     const r=rects[i],icon=h.icon(id).getBoundingClientRect(),u=Number(h.popup(id).dataset.popupUnit);
     assert.ok(r.left>=page.left-.001 && r.top>=page.top-.001 && r.right<=page.right+.001 && r.bottom<=page.bottom+.001,`${id} exceeded its page`);
     const gap=Math.hypot(Math.max(r.left-icon.right,icon.left-r.right,0),Math.max(r.top-icon.bottom,icon.top-r.bottom,0));
     assert.ok(gap<=40*u,`${id} detached at page ${page.width}: ${gap/u}`);
     for(const ink of h.doc.querySelectorAll<HTMLElement>('[data-highlight-height]'))assert.equal(overlaysOverlap(r,ink.getBoundingClientRect()),false,`${id} covers a Highlight at ${page.width}`);
     for(const other of ['a','b','c'])assert.equal(overlaysOverlap(r,h.icon(other).getBoundingClientRect()),false,`${id} covers ${other}'s icon`);
     for(let j=i+1;j<rects.length;j++)assert.equal(overlaysOverlap(r,rects[j]),false,'pinned popups overlap');
    }
   };
   for(const z of [.4,.8,1,1.05,1.2,1.51,2,2.17,2.24,2.5,3,4,3,2.24,1]){
    await h.startZoom();await h.liveZoom(width*z);check();const live=snapshot();await h.commitZoom(z);check();assert.deepEqual(snapshot(),live,'release moved a pinned popup');
   }
   for(const factor of [1.51,1.1,.9,.7,.5,.7,.9,1.1,1.51]){await h.resizePage(width*factor);check();const live=snapshot();await h.flush();assert.deepEqual(snapshot(),live);}
  }finally{await h.dispose();}
 }
});

test('resizing the middle of three pinned notes does not move any popup at release, and survives zooming back down',async()=>{
 const long='Ghi chú kiểm tra khoảng trống và cuộn nội dung. '.repeat(80);
 const h=await harness(true,{a:{note:long},b:{note:long},c:{note:long,noteInitialized:true}});
 try{
  h.dom.window.HTMLElement.prototype.setPointerCapture=()=>{};h.dom.window.HTMLElement.prototype.hasPointerCapture=()=>false;
  const pointer=async(target:Element,type:string,x:number,y:number)=>{const e=new h.dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperty(e,'pointerId',{value:1});await act(async()=>target.dispatchEvent(e));await h.flush();};
  for(const id of ['a','b','c']){await h.dbl(id);await h.click(id,'Ghim hiển thị');}await h.zoom(2.17);
  const otherPose=()=>['a','c'].map(id=>{const r=h.popup(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
  const pinned=otherPose(),r=h.popup('b').getBoundingClientRect(),handle=h.popup('b').querySelector('[data-highlight-popup-resize="2"]')!;
  await pointer(handle,'pointerdown',r.right,r.bottom);await pointer(handle,'pointermove',r.right+120,r.bottom+70);
  const preview=h.popup('b').getBoundingClientRect();await pointer(handle,'pointerup',r.right+120,r.bottom+70);
  for(const key of ['left','top','width','height'] as const)assert.ok(Math.abs(h.popup('b').getBoundingClientRect()[key]-preview[key])<.00001,`resize moved ${key} at release`);
  assert.deepEqual(otherPose(),pinned,'resizing one popup repacked pinned neighbours');
  for(const z of [2.24,2.5,3,1,.5,1,2.17]){
   await h.startZoom();await h.liveZoom(800*z);
   const rects=['a','b','c'].map(id=>h.popup(id).getBoundingClientRect());
   for(const [i,rect] of rects.entries()){
    for(const ink of h.doc.querySelectorAll<HTMLElement>('[data-highlight-height]'))assert.equal(overlaysOverlap(rect,ink.getBoundingClientRect()),false,`resized/mixed notes cover ink at ${z}`);
    for(const id of ['a','b','c'])assert.equal(overlaysOverlap(rect,h.icon(id).getBoundingClientRect()),false,`resized/mixed notes cover icon at ${z}`);
    for(let j=i+1;j<rects.length;j++)assert.equal(overlaysOverlap(rect,rects[j]),false,`resized note overlaps a pin at ${z}`);
   }
   const live=rects.map(r=>[r.left,r.top,r.width,r.height]);await h.commitZoom(z);
   for(const [i,id] of ['a','b','c'].entries())for(const [k,key] of ['left','top','width','height'].entries())assert.ok(Math.abs(h.popup(id).getBoundingClientRect()[key as 'left']-live[i][k])<.00001,'committing mixed popup layouts changed geometry');
  }
 }finally{await h.dispose();}
});

test('narrowing or shortening a popup keeps its wrapped header and at least two content rows',async()=>{
 const long='Nội dung dài cần giữ ít nhất hai hàng khi thu hẹp. '.repeat(80);
 const h=await harness(true,{a:{note:long},b:{note:long},c:{note:long,noteInitialized:true}});
 try{
  h.dom.window.HTMLElement.prototype.setPointerCapture=()=>{};h.dom.window.HTMLElement.prototype.hasPointerCapture=()=>false;
  const pointer=async(target:Element,type:string,x:number,y:number)=>{const e=new h.dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperty(e,'pointerId',{value:1});await act(async()=>target.dispatchEvent(e));await h.flush();};
  for(const id of ['a','b','c']){await h.dbl(id);await h.click(id,'Ghim hiển thị');}
  for(const zoom of [.5,1,2.17])for(const corner of [0,1,2,3]){
   await h.zoom(zoom);await h.click('b','Đặt lại vị trí popup');const r=h.popup('b').getBoundingClientRect(),handle=h.popup('b').querySelector(`[data-highlight-popup-resize="${corner}"]`)!;
   const x=corner===0 || corner===3?r.left:r.right,y=corner<2?r.top:r.bottom;
   const dx=(corner===0 || corner===3?1:-1)*r.width*.7,dy=(corner<2?1:-1)*r.height*.7;
   await pointer(handle,'pointerdown',x,y);await pointer(handle,'pointermove',x+dx,y+dy);
   const check=()=>{const popup=h.popup('b'),body=popup.querySelector<HTMLElement>('[data-highlight-note-body]')!,scale=Number(popup.querySelector<HTMLElement>('[data-highlight-note-preview]')!.style.zoom),u=Number(popup.dataset.popupUnit);assert.ok(body.clientHeight*scale>=36*u-.001,`lost two rows while narrowing at ${zoom}, corner ${corner}`);};
   check();const preview=h.popup('b').getBoundingClientRect();await pointer(handle,'pointerup',x+dx,y+dy);check();
   for(const key of ['left','top','width','height'] as const)assert.ok(Math.abs(h.popup('b').getBoundingClientRect()[key]-preview[key])<.00001,'narrowing changed geometry on release');
  }
 }finally{await h.dispose();}
});

test('three mounted previews retain their owners and vertical order through zoom and browser width changes',async()=>{
 const h=await harness(true);try{
  await h.dbl('a');await h.click('a','Ghim hiển thị');await h.dbl('b');await h.click('b','Ghim hiển thị');
  await h.dbl('c');const toolbar=h.doc.querySelector('[data-highlight-toolbar="c"]')!;
  await h.event([...toolbar.querySelectorAll('button')].find(e=>e.textContent?.includes('Thêm ghi chú'))!,'click');
  await h.event([...toolbar.querySelectorAll('button')].find(e=>e.textContent==='Lưu')!,'click');await h.click('c','Ghim hiển thị');
  let last:Record<string,number>|undefined;
  const snapshots=new Map<string,number[][]>();
  const snapshot=(key:string)=>{
   const value=['a','b','c'].map(id=>{const r=h.popup(id).getBoundingClientRect();return [r.left,r.top,r.width,r.height,Number(h.popup(id).dataset.popupUnit)];});
   const previous=snapshots.get(key);if(previous)assert.deepEqual(value,previous,`layout depends on zoom/resize history: ${key}`);else snapshots.set(key,value);
  };
  for(const z of [1,.95,.9,.85,.8,.75,.7,.65,.6,.55,.5,.45,.4,.45,.5,.55,.6,.65,.7,.75,.8,.85,.9,.95,1]){
   await h.zoom(z);const paper=h.doc.querySelector('[data-page-container]')!.getBoundingClientRect();
   snapshot(`${z}:${800*z}`);
   const popups=['a','b','c'].map(id=>h.popup(id).getBoundingClientRect());
   assert.ok(popups[0].top<popups[1].top && popups[1].top<popups[2].top,`reading order at ${z}`);
   const offsets:Record<string,number>={};
   for(const [i,id] of ['a','b','c'].entries()){
    const r=popups[i],icon=h.icon(id).getBoundingClientRect(),unit=Number(h.popup(id).dataset.popupUnit);
    assert.ok(r.left>=paper.left && r.top>=paper.top && r.right<=paper.right+.01 && r.bottom<=paper.bottom+.01,`bounds ${z} ${id}`);
    const gap=Math.hypot(Math.max(r.left-icon.right,icon.left-r.right,0),Math.max(r.top-icon.bottom,icon.top-r.bottom,0));
    assert.ok(gap<=80*unit,`owner ${z} ${id}: ${gap}; ${JSON.stringify({r:{...r,toJSON:undefined},icon:{...icon,toJSON:undefined},popups:popups.map(p=>({...p,toJSON:undefined})),unit})}`);
    for(const other of ['a','b','c'])assert.equal(overlaysOverlap(r,h.icon(other).getBoundingClientRect()),false,`icon ${z} ${id} ${other}`);
    for(let j=i+1;j<popups.length;j++)assert.equal(overlaysOverlap(r,popups[j]),false,`overlap ${z}: ${i},${j}; ${JSON.stringify(popups.map(p=>({...p,toJSON:undefined})))}`);
    offsets[id]=r.top-icon.top;
    // A compact header may wrap; crossing an entire panel to another owner is
    // never an acceptable response to a five-percent zoom step.
    if(last)assert.ok(Math.abs(offsets[id]-last[id])<=32,`jump ${z} ${id}: ${offsets[id]-last[id]}`);
   }
   last=offsets;
  }
  for(const width of [700,600,500,420,500,600,800]){await h.zoom(1,width);snapshot(`1:${width}`);const rs=['a','b','c'].map(id=>h.popup(id).getBoundingClientRect());assert.ok(rs[0].top<rs[1].top && rs[1].top<rs[2].top);for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++)assert.equal(overlaysOverlap(rs[i],rs[j]),false);}
  for(const z of [2,.5,3,.75,1,.4,2,.65,1]){await h.zoom(z);snapshot(`${z}:${800*z}`);}
 }finally{await h.dispose();}
});
