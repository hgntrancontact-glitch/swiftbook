import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {JSDOM} from 'jsdom';
import {HighlightOverlay} from '../src/components/HighlightOverlay';
import {HIGHLIGHT_COLORS,type HighlightAnnotation,type HighlightColor} from '../src/types';
import {overlaysOverlap} from '../src/utils/overlayPlacement';

async function harness(){
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'}),descriptors=new Map<string,PropertyDescriptor|undefined>(),frames=new Map<number,FrameRequestCallback>();let serial=0,pageTop=100;
 const globals={window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,MutationObserver:dom.window.MutationObserver,CSS:{escape:(s:string)=>s},getComputedStyle:dom.window.getComputedStyle,IS_REACT_ACT_ENVIRONMENT:true,
  ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:(fn:FrameRequestCallback)=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:(id:number)=>frames.delete(id)};
 for(const [key,value] of Object.entries(globals)){descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}
 const rect=(left:number,top:number,width:number,height:number)=>({x:left,y:top,left,top,width,height,right:left+width,bottom:top+height,toJSON(){}});
 dom.window.HTMLElement.prototype.getBoundingClientRect=function(){
  const e=this as HTMLElement;if(e.classList.contains('pdf-viewport-container'))return rect(100,100,800,900);
  if(e.hasAttribute('data-highlight-note-icon')){const b=e.parentElement!;return rect(100+parseFloat(b.style.left || '0'),pageTop+parseFloat(b.style.top || '0'),parseFloat(e.style.width || '20'),parseFloat(e.style.height || '20'));}
  if(e.hasAttribute('data-highlight-note-popup-frame'))return rect(100+parseFloat(e.style.left || '0'),pageTop+parseFloat(e.style.top || '0'),parseFloat(e.style.width || '200'),parseFloat(e.style.height || '100'));
  if(e.hasAttribute('data-highlight-note-preview')){const unit=Number(e.style.getPropertyValue('--highlight-ui-scale') || 1);return rect(0,0,parseFloat(e.style.width || '236'),Math.max(100,(e.textContent?.split('\n').length || 1)*18+65)*unit);}
  if(e.hasAttribute('data-highlight-note-body'))return rect(0,0,180,70);
  if(e.hasAttribute('data-highlight-height'))return rect(100+parseFloat(e.style.left)*8,pageTop+parseFloat(e.style.top)*10,parseFloat(e.style.width)*8,parseFloat(e.style.height)*10);
  if(e.hasAttribute('data-highlight-toolbar'))return rect(100+parseFloat(e.style.left || '0'),pageTop+parseFloat(e.style.top || '0'),300,120);
  return rect(100,pageTop,800,1000);
 };
 const model:{notes:HighlightAnnotation[];color:HighlightColor}={} as any;
 function App(){
  const [notes,setNotes]=useState<HighlightAnnotation[]>([
   {id:'a',createdAt:1,pageNumber:1,text:'Head',color:'yellow',note:'Ghi chú A',selectionGeometry:'line',rects:[{x:10,y:3,width:35,height:2}]},
   {id:'b',createdAt:1,pageNumber:1,text:'Two lines',color:'green',note:'Ghi chú B',selectionGeometry:'line',rects:[{x:10,y:30,width:70,height:2},{x:10,y:40,width:30,height:2}]},
   {id:'c',createdAt:1,pageNumber:1,text:'First setup',color:'yellow',selectionGeometry:'line',rects:[{x:10,y:65,width:35,height:2}]}]);
  const [color,setColor]=useState<HighlightColor>('yellow');Object.assign(model,{notes,color});
  return React.createElement('div',{'data-workspace-doc':'doc'},React.createElement('div',{className:'pdf-viewport-container'},React.createElement('div',{'data-user-zoom':1,'data-scale':1},React.createElement('div',{'data-pdf-page-slot':true,style:{'--pdf-page-width':'800px'} as any},React.createElement('div',{'data-page-container':true,'data-page-number':1},React.createElement('div',{id:'elevated-annotation-container-1'}),React.createElement(HighlightOverlay,{pageNumber:1,highlights:notes,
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
 return {dom,doc,model,popup,icon,click,dbl,event,flush,scroll:async(top:number)=>{pageTop=top;await act(async()=>doc.querySelector('.pdf-viewport-container')!.dispatchEvent(new dom.window.Event('scroll')));await flush();},dispose:async()=>{await act(async()=>root.unmount());dom.window.close();for(const [key,d] of descriptors){if(d)Object.defineProperty(globalThis,key,d);else delete (globalThis as any)[key];}}};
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

test('the chevron inside the color swatch opens the same palette',async()=>{
 const h=await harness();try{
  await h.dbl('a');
  const chevron=h.popup('a').querySelector('.highlight-popup-color .highlight-color-chevron');assert.ok(chevron);
  await h.event(chevron,'click');assert.ok(h.popup('a').querySelector('[data-highlight-popup-palette]'));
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
  await h.click('b','Đặt lại vị trí popup');
  assert.equal(h.popup('b').dataset.popupManual,'false');assert.equal(h.model.notes.find(n=>n.id==='b')!.notePopupLayout,undefined);
  assert.equal(overlaysOverlap(h.popup('b').getBoundingClientRect(),ink),false);
 }finally{await h.dispose();}
});
