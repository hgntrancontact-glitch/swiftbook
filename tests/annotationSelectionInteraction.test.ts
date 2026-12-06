import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import {fixture} from './fixtures/annotations';
import {annotationEntries,annotationSnapshot} from '../src/utils/annotationSelection';
import type {WorkspaceDoc,HistorySnapshot,ActiveTool} from '../src/types';
import {QuickShapesProvider,useQuickShapes} from '../src/contexts/QuickShapesContext';
import {AnnotationSelectionController} from '../src/components/AnnotationSelectionController';
import {LarkFloatingToolbar} from '../src/components/LarkFloatingToolbar';

async function harness(initialTool:ActiveTool='select',minimized=false) {
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'});
  const descriptors=new Map<string,PropertyDescriptor|undefined>(),jobs=new Map<number,FrameRequestCallback>();let serial=0;
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,CSS:{escape:(s:string)=>s},IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:(fn:FrameRequestCallback)=>{jobs.set(++serial,fn);return serial;},cancelAnimationFrame:(id:number)=>jobs.delete(id)})) {
    descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  const css=readFileSync(new URL('../src/index.css',import.meta.url),'utf8'),style=dom.window.document.createElement('style');
  style.textContent=css.slice(css.indexOf('/* The redesigned drawing panels'));dom.window.document.head.appendChild(style);
  const model:{tool:ActiveTool;doc:WorkspaceDoc;ctx:NonNullable<ReturnType<typeof useQuickShapes>>;undo:()=>void;createNote:()=>void}={} as any;
  dom.window.HTMLElement.prototype.getBoundingClientRect=function(){
    const id=this.getAttribute('data-annotation-id'),entry=id?annotationEntries({...model.doc,drawings:[...model.doc.drawings,...model.ctx.temporary,...model.ctx.previewShapes]}).find(({item})=>item.id===id):null;
    let left=0,top=0,width=1000,height=800;
    if(entry) {
      const item:any=entry.item;
      if(entry.kind==='drawings'){left=Math.min(...item.points.map((p:any)=>p.x))*10;top=Math.min(...item.points.map((p:any)=>p.y))*8;width=(Math.max(...item.points.map((p:any)=>p.x))-left/10)*10;height=Math.max(4,(Math.max(...item.points.map((p:any)=>p.y))-top/8)*8);}
      else if(entry.kind==='highlights'){const r=item.rects[0];left=r.x*10;top=r.y*8;width=r.width*10;height=r.height*8;}
      else {left=item.x*10;top=item.y*8;width=entry.kind==='boxes'?item.width*10:entry.kind==='textNotes'?item.width || 224:200;height=entry.kind==='boxes'?item.height*8:entry.kind==='textNotes'?item.height || 184:40;}
    }
    return {left,top,width,height,right:left+width,bottom:top+height,x:left,y:top,toJSON(){}};
  };
  function App() {
    const [tool,setTool]=useState<ActiveTool>(initialTool);model.tool=tool;
    const [doc,setDoc]=useState<WorkspaceDoc>({...fixture(),textNotes:fixture().textNotes.map(n=>minimized?{...n,isMinimized:true}:n),id:'doc',fileId:'doc',selectedIds:[],pastStates:[],futureStates:[],isHidden:false} as WorkspaceDoc);
    model.createNote=()=>setDoc(old=>({...old,textNotes:[...old.textNotes,{...old.textNotes[0],id:'new-note'}]}));
    const ctx=useQuickShapes()!;model.doc=doc;model.ctx=ctx;model.undo=()=>setDoc(old=>({...old,...old.pastStates.at(-1),pastStates:old.pastStates.slice(0,-1)}));
    return React.createElement(React.Fragment,null,
      React.createElement('div',{'data-workspace-doc':'doc'},React.createElement('div',{'data-page-container':'true'},
        React.createElement('div',{'data-empty-canvas':true}),...annotationEntries({...doc,drawings:[...doc.drawings,...ctx.temporary,...ctx.previewShapes]}).map(({item,kind})=>React.createElement('div',{key:item.id,'data-annotation-id':item.id},kind==='textNotes'?React.createElement('textarea',{'aria-label':'Note text',defaultValue:(item as any).text}):kind==='freeTexts'?React.createElement('div',{contentEditable:true,suppressContentEditableWarning:true,tabIndex:0},'Text'):item.id)))),
      React.createElement(AnnotationSelectionController,{docs:[doc],activeId:'doc',activeTool:tool,onActiveToolChange:setTool,disabled:false,
        onSelect:(_,id,shift)=>setDoc(old=>({...old,selectedIds:!id?[]:shift?old.selectedIds.includes(id)?old.selectedIds.filter(x=>x!==id):[...old.selectedIds,id]:[id]})),
        onApply:(_,next,ids,base)=>setDoc(old=>({...old,...next,selectedIds:ids,...(base?{pastStates:[...old.pastStates,base],futureStates:[]}: {})}))}),
      React.createElement(LarkFloatingToolbar,{activeTool:tool,onActiveToolChange:setTool,penColor:ctx.settings.color,penSize:ctx.settings.size,penOpacity:1,eraserSize:20,onPenColorChange(){},onPenSizeChange(){},onPenOpacityChange(){},onEraserSizeChange(){}}));
  }
  const {createRoot}=await import('react-dom/client');const root=createRoot(dom.window.document.getElementById('root')!);
  await act(async()=>root.render(React.createElement(QuickShapesProvider,null,React.createElement(App))));
  const doc=dom.window.document;
  const pointer=async(target:EventTarget,type:string,x=100,y=100,mods:{shiftKey?:boolean;altKey?:boolean}={})=>{
    const event=new dom.window.MouseEvent(type,{bubbles:true,cancelable:true,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y,...mods});
    Object.defineProperty(event,'pointerId',{value:1});await act(async()=>target.dispatchEvent(event));
  };
  const element=(id:string)=>doc.querySelector(`[data-annotation-id="${id}"]`)!;
  const flush=async()=>act(async()=>{const callbacks=[...jobs.values()];jobs.clear();callbacks.forEach(fn=>fn(0));});
  const click=async(label:string)=>act(async()=>doc.querySelector(`[aria-label="${label}"]`)!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
  const key=async(value:string)=>act(async()=>dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true})));
  const selectAll=async()=>{for(const {item} of annotationEntries(model.doc))await pointer(element(item.id),'pointerdown',100,100,{shiftKey:true});};
  return {dom,doc,model,pointer,element,flush,click,key,selectAll,async dispose(){await act(async()=>root.unmount());dom.window.close();for(const [key,descriptor] of descriptors){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete (globalThis as any)[key];}}};
}

test('Shift selects mixed types inside one gold frame and moves them together with one undo snapshot',async()=>{
  const h=await harness();try {
    await h.selectAll();assert.equal(h.model.doc.selectedIds.length,5);
    const frame=h.doc.querySelector<HTMLElement>('[data-annotation-group-frame]')!;
    assert.ok(frame.style.border.includes('rgb(245, 196, 26)'));
    await h.pointer(h.element('b'),'pointerdown',120,120);
    assert.ok(h.doc.querySelector('[data-annotation-operating]'));
    assert.ok(!h.doc.querySelector('[data-page-container]')!.hasAttribute('data-annotation-operating'));
    await h.pointer(h.dom.window,'pointermove',140,150);await h.flush();
    await h.pointer(h.dom.window,'pointerup',140,150);
    const doc=h.model.doc;
    assert.equal(h.doc.querySelector('[data-annotation-operating]'),null);
    assert.equal(doc.boxes[0].x,12);assert.equal(doc.textNotes[0].x,42);assert.equal(doc.freeTexts[0].x,12);
    assert.equal(doc.drawings[0].points[0].x,12);assert.equal(doc.highlights[0].rects[0].x,10);
    assert.equal(doc.textNotes[0].text,'Dòng một\nDòng hai');assert.equal(doc.pastStates.length,1);
    await act(async()=>h.model.undo());assert.deepEqual(annotationSnapshot(h.model.doc),fixture());
    await h.pointer(h.element('n'),'pointerdown',100,100,{shiftKey:true});assert.equal(h.model.doc.selectedIds.includes('n'),false);
  } finally {await h.dispose();}
});

test('Shift selects or toggles inner members through the group drag surface in any order',async()=>{
 const h=await harness();try{
  await h.pointer(h.element('b'),'pointerdown',100,100,{shiftKey:true});
  await h.pointer(h.element('n'),'pointerdown',100,100,{shiftKey:true});
  for(const id of ['q','t','d','q']){
   const hit=h.doc.querySelector('[data-annotation-group-drag]')!;
   h.doc.elementsFromPoint=()=>[hit as Element,h.element(id),h.doc.body];
   await h.pointer(hit,'pointerdown',200,200,{shiftKey:true});
  }
  assert.deepEqual(new Set(h.model.doc.selectedIds),new Set(['b','n','t','d']));
  assert.equal(h.model.doc.pastStates.length,0);
 }finally{await h.dispose();}
});

test('Option duplicates a mixed group; Delete respects editors, deletes all selected copies and is undoable',async()=>{
  const h=await harness();try {
    const original=fixture();await h.selectAll();
    await h.pointer(h.element('q'),'pointerdown',500,560,{altKey:true});
    await h.pointer(h.dom.window,'pointermove',530,590);await h.flush();await h.pointer(h.dom.window,'pointerup',530,590);
    const doc=h.model.doc;assert.equal(annotationEntries(doc).length,11);assert.equal(doc.selectedIds.length,5);assert.equal(doc.pastStates.length,1);
    for(const {item,kind} of annotationEntries(original))assert.deepEqual((doc[kind] as any[]).find(x=>x.id===item.id),item);
    await act(async()=>h.doc.querySelector<HTMLTextAreaElement>('textarea')!.focus());await h.key('Delete');assert.equal(annotationEntries(h.model.doc).length,11);
    await act(async()=>h.doc.querySelector<HTMLTextAreaElement>('textarea')!.blur());await h.key('Delete');
    assert.deepEqual(annotationSnapshot(h.model.doc),original);assert.equal(h.model.doc.selectedIds.length,0);
    await act(async()=>h.model.undo());assert.equal(annotationEntries(h.model.doc).length,11);
  } finally {await h.dispose();}
});

test('mixed groups expose Delete before Copy, resizing scales the group and Escape cancels dragging',async()=>{
  const h=await harness();try {
    await h.selectAll();
    const toolbar=h.doc.querySelector('.annotation-group-toolbar')!;
    assert.deepEqual([...toolbar.querySelectorAll('button')].map(button=>button.getAttribute('aria-label')),['Xóa nhóm','Sao chép nhóm']);
    const before=annotationSnapshot(h.model.doc),history=h.model.doc.pastStates.length;
    await h.pointer(h.element('b'),'pointerdown',120,120);await h.pointer(h.dom.window,'pointermove',140,140);await h.flush();await h.key('Escape');
    assert.deepEqual(annotationSnapshot(h.model.doc),before);assert.equal(h.model.doc.pastStates.length,history);
    const handle=h.doc.querySelector('[aria-label="Đổi kích thước nhóm góc 3"]')!;
    await h.pointer(handle,'pointerdown',700,560);await h.pointer(h.dom.window,'pointerup',740,600);
    assert.ok(h.model.doc.boxes[0].width>before.boxes[0].width);
    assert.ok(h.model.doc.drawings[0].size>before.drawings[0].size);
    assert.ok(h.model.doc.freeTexts[0].fontSize>before.freeTexts[0].fontSize);
    assert.equal(h.model.doc.pastStates.length,history+1);
  } finally {await h.dispose();}
});

test('the group frame follows zoom synchronously and copying selects the copies',async()=>{
  const h=await harness();try {
    await h.selectAll();
    const frame=h.doc.querySelector<HTMLElement>('[data-annotation-group-frame]')!;
    const item=h.element('b');
    const original=item.getBoundingClientRect();
    item.getBoundingClientRect=()=>({...original,left:10,right:original.right});
    item.dispatchEvent(new h.dom.window.Event('pdf-zoom-frame'));
    assert.equal(frame.style.left,'9px');
    await h.click('Sao chép nhóm');
    assert.equal(annotationEntries(h.model.doc).length,11);
    assert.equal(h.model.doc.selectedIds.length,5);
    assert.equal(h.model.doc.pastStates.length,1);
  } finally {await h.dispose();}
});

test('selecting an existing stroke reopens its editor, changes that stroke and clicking blank canvas closes it',async()=>{
  const h=await harness();try {
    await h.pointer(h.element('d'),'pointerdown',100,560);await h.pointer(h.dom.window,'pointerup',100,560);
    assert.equal(h.model.ctx.open,true);assert.equal(h.model.ctx.group,'draw');assert.equal(h.model.doc.selectedIds[0],'d');
    await act(async()=>h.model.ctx.updateSettings({size:18,color:'#3b82f6',dashStyle:'dashed'}));
    assert.equal(h.model.doc.drawings[0].size,18);assert.equal(h.model.doc.drawings[0].color,'#3b82f6');assert.equal(h.model.doc.drawings[0].dashStyle,'dashed');
    await h.pointer(h.doc.querySelector('[data-empty-canvas]')!,'pointerdown',900,700);
    assert.equal(h.model.ctx.open,false);assert.equal(h.model.doc.selectedIds.length,0);
    await h.pointer(h.element('q'),'pointerdown',500,560);await h.pointer(h.dom.window,'pointerup',500,560);assert.equal(h.model.ctx.group,'quick');assert.equal(h.model.ctx.open,true);
  } finally {await h.dispose();}
});

test('temporary group copies start their own 3-second deadline on release, remain out of saved drawings and keep original deadlines',async(t)=>{
  // Exercise gesture time explicitly; a busy host must not expire the fixtures
  // while React/JSDOM is still dispatching the simulated pointer events.
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()});
  const h=await harness();try {
    await act(async()=>h.model.ctx.store.add({...fixture().drawings[1],id:'temporary'},'doc'));
    const originalDeadline=h.model.ctx.temporary[0].expiresAt;
    await h.pointer(h.element('b'),'pointerdown',100,100,{shiftKey:true});
    await h.pointer(h.element('temporary'),'pointerdown',500,560,{shiftKey:true});
    await h.pointer(h.element('temporary'),'pointerdown',500,560,{altKey:true});
    await h.pointer(h.dom.window,'pointermove',520,580);await h.flush();
    assert.equal(h.model.ctx.previewShapes.length,1);assert.equal(h.model.ctx.temporary.length,1);
    await act(async()=>t.mock.timers.tick(750));
    const released=Date.now();await h.pointer(h.dom.window,'pointerup',520,580);
    assert.equal(h.model.ctx.previewShapes.length,0);assert.equal(h.model.ctx.temporary.length,2);
    assert.equal(h.model.ctx.temporary.find(s=>s.id==='temporary')!.expiresAt,originalDeadline);
    const copy=h.model.ctx.temporary.find(s=>s.id!=='temporary')!;
    assert.ok(copy.expiresAt>=released+3000);assert.equal(h.model.doc.drawings.length,2);
    assert.ok(copy.expiresAt>originalDeadline);
    await h.key('Delete');assert.equal(h.model.ctx.temporary.length,1);assert.equal(h.model.doc.boxes.length,1);
    assert.equal(h.model.ctx.temporary[0].expiresAt,originalDeadline);
    await act(async()=>t.mock.timers.tick(2250));assert.equal(h.model.ctx.temporary.length,0);
  } finally {await h.dispose();}
});

test('Option and Delete also work on one Box, note, text, drawing, arrow or text highlight without affecting originals',async()=>{
  for(const id of ['b','n','t','d','q']) {
    const h=await harness();try {
      await h.pointer(h.element(id),'pointerdown',100,100,{altKey:true});
      await h.pointer(h.dom.window,'pointerup',120,120);
      assert.equal(annotationEntries(h.model.doc).length,7);assert.equal(h.model.doc.selectedIds.length,1);
      assert.equal(h.model.doc.pastStates.length,1);
      await h.key('Delete');assert.deepEqual(annotationSnapshot(h.model.doc),fixture());
    } finally {await h.dispose();}
  }
});

test('Shift selection temporarily uses V and restores the previous creating tool after deselection or Escape',async()=>{
  for(const tool of ['pen','smart_highlighter','box','quick_arrow','text'] as const) {
    const h=await harness(tool);
    try {
      await h.pointer(h.element('b'),'pointerdown',100,100,{shiftKey:true});
      assert.equal(h.model.tool,'select');
      await h.pointer(h.element('n'),'pointerdown',400,100,{shiftKey:true});
      assert.equal(h.model.doc.selectedIds.length,2);
      await h.pointer(h.doc.querySelector('[data-empty-canvas]')!,'pointerdown',900,700);
      assert.equal(h.model.doc.selectedIds.length,0);
      assert.equal(h.model.tool,tool);
      await h.pointer(h.element('b'),'pointerdown',100,100,{shiftKey:true});
      await h.pointer(h.element('n'),'pointerdown',400,100,{shiftKey:true});
      await h.key('Escape');
      assert.equal(h.model.doc.selectedIds.length,0);
      assert.equal(h.model.tool,tool);
    } finally {await h.dispose();}
  }
});

test('group corner resize hides toolbar throughout the drag and keeps selection on release',async()=>{
  const h=await harness();
  try {
    await h.selectAll();
    for(const corner of [1,2,3,4]) {
      const handle=h.doc.querySelector('[aria-label="Đổi kích thước nhóm góc '+corner+'"]')!;
      await h.pointer(handle,'pointerdown',300,300);
      assert.ok(h.doc.body.hasAttribute('data-annotation-resizing'));
      await h.pointer(h.dom.window,'pointermove',310,310);await h.flush();
      assert.ok(h.doc.body.hasAttribute('data-annotation-resizing'));
      await h.pointer(h.dom.window,'pointerup',310,310);
      assert.equal(h.doc.body.hasAttribute('data-annotation-resizing'),false);
      assert.equal(h.model.doc.selectedIds.length,5);
    }
  } finally {await h.dispose();}
});


test('dragging blank paper through annotations selects intersecting objects without moving them; empty regions preserve text selection',async()=>{
  const h=await harness();try {
    const before=JSON.stringify(annotationSnapshot(h.model.doc));
    const blank=h.doc.querySelector('[data-empty-canvas]')!;
    await h.pointer(blank,'pointerdown',50,50);
    await h.pointer(h.dom.window,'pointermove',450,390);
    await h.pointer(h.dom.window,'pointerup',450,390);
    assert.ok(h.model.doc.selectedIds.includes('b'));
    assert.ok(h.model.doc.selectedIds.length>1);
    assert.equal(JSON.stringify(annotationSnapshot(h.model.doc)),before);
    assert.equal(h.model.doc.pastStates.length,0);
    await h.pointer(blank,'pointerdown',850,10);
    const event=new h.dom.window.MouseEvent('pointermove',{bubbles:true,cancelable:true,clientX:950,clientY:40});
    Object.defineProperty(event,'pointerId',{value:1});
    await act(async()=>h.dom.window.dispatchEvent(event));
    assert.equal(event.defaultPrevented,false);
    await h.pointer(h.dom.window,'pointerup',950,40);
    assert.equal(h.model.doc.selectedIds.length,0);
  } finally {await h.dispose();}
});


test('marquee excludes text Highlights and closed note icons, while open note content participates',async()=>{
  for(const minimized of [false,true]) {
    const h=await harness('select',minimized);try {
      const canvas=h.doc.querySelector('[data-empty-canvas]')!;
      await h.pointer(canvas,'pointerdown',0,0);
      await h.pointer(h.dom.window,'pointermove',1000,800);
      await h.pointer(h.dom.window,'pointerup',1000,800);
      assert.equal(h.model.doc.selectedIds.includes('h'),false);
      assert.equal(h.model.doc.selectedIds.includes('n'),!minimized);
      assert.ok(h.model.doc.selectedIds.includes('b'));
      const before=annotationSnapshot(h.model.doc);
      await h.click('Xóa nhóm');
      assert.deepEqual(h.model.doc.highlights,before.highlights);
      assert.equal(h.model.doc.boxes.length,0);
      await act(async()=>h.model.undo());assert.deepEqual(annotationSnapshot(h.model.doc),before);
    } finally {await h.dispose();}
  }
});

test('clicking or dragging an existing text Highlight never starts movement or a selection frame',async()=>{
 const h=await harness();try {
  const before=annotationSnapshot(h.model.doc);
  await h.pointer(h.element('h'),'pointerdown',150,330);await h.pointer(h.dom.window,'pointermove',200,360);await h.flush();await h.pointer(h.dom.window,'pointerup',200,360);
  assert.deepEqual(annotationSnapshot(h.model.doc),before);assert.equal(h.model.doc.pastStates.length,0);assert.equal(h.model.doc.selectedIds.length,0);
  assert.equal(h.doc.querySelector('[data-annotation-group-frame]'),null);
 } finally {await h.dispose();}
});

test('homogeneous drawing groups always have floating Delete/Copy above the frame, even when a drawing editor is open',async()=>{
 const h=await harness();try {
  await act(async()=>h.model.ctx.store.add({...fixture().drawings[1],id:'another-arrow'},'doc',7));
  await h.pointer(h.element('q'),'pointerdown',500,560,{shiftKey:true});
  await h.pointer(h.element('another-arrow'),'pointerdown',600,560,{shiftKey:true});
  const toolbar=h.doc.querySelector<HTMLElement>('.annotation-group-toolbar')!;
  assert.ok(toolbar);assert.deepEqual([...toolbar.querySelectorAll('button')].map(el=>el.getAttribute('aria-label')),['Xóa nhóm','Sao chép nhóm']);
  toolbar.getBoundingClientRect=()=>({x:0,y:0,left:0,top:0,right:70,bottom:40,width:70,height:40,toJSON(){}});
  h.dom.window.dispatchEvent(new h.dom.window.Event('resize'));
  const frame=h.doc.querySelector<HTMLElement>('[data-annotation-group-frame]')!;
  assert.ok(parseFloat(toolbar.style.top)+40<parseFloat(frame.style.top));
  assert.equal(h.doc.querySelector('[data-drawing-tools-panel] [aria-label="Sao chép nhóm"]'),null);
  await h.click('Sao chép nhóm');assert.equal(h.model.doc.selectedIds.length,2);
  assert.equal(h.model.ctx.temporary.length,2);assert.equal(h.model.doc.drawings.length,3);
 } finally {await h.dispose();}
});

test('the empty area of a copied group moves its copies and keeps selection/history without touching originals',async()=>{
 const h=await harness();try {
  await h.selectAll();await h.click('Sao chép nhóm');
  const ids=[...h.model.doc.selectedIds],before=annotationSnapshot(h.model.doc),history=h.model.doc.pastStates.length;
  await act(async()=>h.doc.querySelector<HTMLTextAreaElement>('textarea')!.focus());
  const area=h.doc.querySelector('[data-annotation-group-drag]')!;assert.ok(area);
  await h.pointer(area,'pointerdown',300,300);await h.pointer(h.dom.window,'pointermove',320,315);await h.flush();await h.pointer(h.dom.window,'pointerup',320,315);
  assert.deepEqual(h.model.doc.selectedIds,ids);assert.equal(h.model.doc.pastStates.length,history+1);
  assert.equal(h.doc.activeElement,h.doc.body);
  for(const {item,kind} of annotationEntries(before).filter(({item})=>!ids.includes(item.id)))assert.deepEqual((h.model.doc[kind] as any[]).find(x=>x.id===item.id),item);
  assert.ok(h.model.doc.boxes.find(b=>ids.includes(b.id))!.x>before.boxes.find(b=>ids.includes(b.id))!.x);
 } finally {await h.dispose();}
});


test('two empty taps enter Select through the shared canvas controller; drags and Note editors do not',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()});
 const h=await harness('quick_line');try{
  const empty=h.doc.querySelector('[data-empty-canvas]')!;
  await h.pointer(empty,'pointerdown',700,400);await h.pointer(h.dom.window,'pointermove',720,400);await h.pointer(h.dom.window,'pointerup',720,400);
  assert.equal(h.model.tool,'quick_line');
  const note=h.element('n').querySelector('textarea');
  if(note)for(let i=0;i<3;i++){await h.pointer(note,'pointerdown');await h.pointer(note,'pointerup');}
  assert.equal(h.model.tool,'quick_line');
  for(let i=0;i<2;i++){await h.pointer(empty,'pointerdown',700,400);await h.pointer(h.dom.window,'pointerup',700,400);}
  await act(async()=>t.mock.timers.tick(5));assert.equal(h.model.tool,'select');assert.equal(h.model.doc.boxes.length,1);
 }finally{await h.dispose();}
});


test('two taps work on existing drawing dots and every tool, including both erasers; real Note creation resets intent',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.now()});
 for(const tool of ['pen','highlighter','smart_pen','smart_highlighter','box','quick_arrow','quick_line','quick_rectangle','quick_arrow_temporary','quick_line_temporary','quick_rectangle_temporary','eraser','quick_eraser','text','sticky'] as const){
  const h=await harness(tool);try{
   const target=tool==='pen'?h.element('d'):h.doc.querySelector('[data-empty-canvas]')!;
   for(let n=0;n<2;n++){
    await h.pointer(target,'pointerdown',700,400);await h.pointer(h.dom.window,'pointermove',704,403);
    await act(async()=>t.mock.timers.tick(320));await h.pointer(h.dom.window,'pointerup',704,403);await act(async()=>t.mock.timers.tick(1));
   }
   assert.equal(h.model.tool,'select',tool);assert.equal(h.model.doc.drawings.length,2);
  }finally{await h.dispose();}
 }
 const h=await harness('sticky');try{
  const target=h.doc.querySelector('[data-empty-canvas]')!;
  await h.pointer(target,'pointerdown');await act(async()=>h.model.createNote());await h.pointer(h.dom.window,'pointerup');await act(async()=>t.mock.timers.tick(1));
  await h.pointer(target,'pointerdown');await h.pointer(h.dom.window,'pointerup');await act(async()=>t.mock.timers.tick(1));
  assert.equal(h.model.tool,'sticky');assert.equal(h.model.doc.textNotes.length,2);
 }finally{await h.dispose();}
});
