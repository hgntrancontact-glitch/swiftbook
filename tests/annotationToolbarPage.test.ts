import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {AnnotationToolbar} from '../src/components/AnnotationToolbar';

test('mounted Box toolbar measures its PDF page and repositions on box movement and zoom',async()=>{
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'});
  const descriptors=new Map<string,PropertyDescriptor|undefined>();
  const frames=new Map<number,FrameRequestCallback>();let serial=0;
  const globals={window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,
    MutationObserver:dom.window.MutationObserver,CSS:{escape:(id:string)=>id},IS_REACT_ACT_ENVIRONMENT:true,
    ResizeObserver:class {observe(){}unobserve(){}disconnect(){}},
    requestAnimationFrame:(fn:FrameRequestCallback)=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:(id:number)=>frames.delete(id)};
  for(const [key,value] of Object.entries(globals)){descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}
  Object.defineProperty(dom.window,'innerWidth',{value:1996});Object.defineProperty(dom.window,'innerHeight',{value:1248});
  let paper={left:350,right:1640,top:250,bottom:1160};
  let box={left:1000,right:1100,top:600,bottom:640};
  dom.window.HTMLElement.prototype.getBoundingClientRect=function(){
    const bounds=this.id==='test-box'?box:this.hasAttribute('data-page-container')?paper:this.classList.contains('box-floating-toolbar')?
      {left:0,top:0,right:Math.min(400,Number.parseFloat(this.style.maxWidth)||400)*(Number(this.style.zoom)||1),bottom:44*(Number(this.style.zoom)||1)}:{left:0,right:1996,top:160,bottom:1248};
    return {...bounds,width:bounds.right-bounds.left,height:bounds.bottom-bounds.top,x:bounds.left,y:bounds.top,toJSON(){}};
  };
  const {createRoot}=await import('react-dom/client');const root=createRoot(dom.window.document.getElementById('root')!);
  const flush=async()=>act(async()=>{
    await Promise.resolve();
    for(let i=0;i<5 && frames.size;i++){const jobs=[...frames.values()];frames.clear();jobs.forEach(fn=>fn(0));await Promise.resolve();}
  });
  try {
    await act(async()=>root.render(React.createElement('div',{className:'pdf-viewport-container'},
      React.createElement('div',{'data-page-container':'true','data-user-zoom':'1'},React.createElement('div',{id:'test-box'}),
        React.createElement(AnnotationToolbar,{anchorId:'test-box',align:'center',fitAnchorEdges:true,scaleWithPage:true,className:'box-floating-toolbar'},'Controls')))));
    const doc=dom.window.document,toolbar=doc.querySelector<HTMLElement>('.box-floating-toolbar')!;
    assert.equal(toolbar.style.left,'850px');assert.equal(toolbar.style.flexWrap,'nowrap');
    box={...box,left:1237,right:1337};
    doc.getElementById('test-box')!.style.left='1237px';await flush();
    assert.equal(toolbar.style.left,'1087px'); // remains balanced instead of snapping to the opposite box edge
    assert.ok(Number.parseFloat(toolbar.style.left)+400<=paper.right);
    box={...box,top:260,bottom:300};doc.getElementById('test-box')!.style.top='260px';await flush();
    assert.equal(toolbar.style.top,'310px');
    paper={left:500,right:800,top:250,bottom:1160};box={left:650,right:750,top:600,bottom:640};
    doc.querySelector('.pdf-viewport-container')!.dispatchEvent(new dom.window.Event('pdf-zoom-frame'));
    assert.equal(Number(toolbar.dataset.annotationToolbarScale),.84);
    for(const zoom of [.25,.5,1,1.5,3]) {
      doc.querySelector<HTMLElement>('[data-page-container]')!.dataset.userZoom=String(zoom);
      doc.querySelector('.pdf-viewport-container')!.dispatchEvent(new dom.window.Event('pdf-zoom-frame'));
      const scale=Number(toolbar.dataset.annotationToolbarScale);
      const left=Number.parseFloat(toolbar.style.left)*scale;
      assert.equal(toolbar.style.flexWrap,'nowrap');
      assert.ok(left>=8);assert.ok(left+400*scale<=1988);
      if (400*scale <= 292) {
        assert.ok(left>=paper.left);assert.ok(left+400*scale<=paper.right);
      }
      assert.equal(scale,zoom>1?.84*Math.min(1.65,Math.pow(zoom,.32)):.84*Math.max(.98,Math.min(1.02,Math.pow(zoom,-.02))));
      assert.equal(toolbar.getBoundingClientRect().height,44*scale);
    }
  } finally {
    await act(async()=>root.unmount());dom.window.close();
    for(const [key,descriptor] of descriptors){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete (globalThis as any)[key];}
  }
});

test('Highlight toolbar keeps its attachment and full controls through typing, repeated layouts, zoom and window resize',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'});
 const descriptors=new Map<string,PropertyDescriptor|undefined>(),frames=new Map<number,FrameRequestCallback>();let serial=0,zoom=1,pageWidth=900,contentHeight=60;
 const globals={window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,
  MutationObserver:dom.window.MutationObserver,CSS:{escape:(id:string)=>id},IS_REACT_ACT_ENVIRONMENT:true,
  ResizeObserver:class{observe(){}unobserve(){}disconnect(){}},requestAnimationFrame:(fn:FrameRequestCallback)=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:(id:number)=>frames.delete(id)};
 for(const [key,value] of Object.entries(globals)){descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});}
 const rect=(left:number,top:number,width:number,height:number)=>({left,top,width,height,right:left+width,bottom:top+height,x:left,y:top,toJSON(){}});
 const toolbar=()=>dom.window.document.querySelector<HTMLElement>('[data-highlight-toolbar]')!;
 dom.window.HTMLElement.prototype.getBoundingClientRect=function(){
  const t=toolbar(),s=Number(t?.style.zoom || 1),h=parseFloat(t?.style.height || '72')*s,w=parseFloat(t?.style.width || '300')*s;
  if(this.hasAttribute('data-highlight-toolbar'))return rect(100+parseFloat(this.style.left || '0')*s,100+parseFloat(this.style.top || '0')*s,w,h);
  if(this.hasAttribute('data-annotation-scroll-area') || this.hasAttribute('data-annotation-scroll-body'))return rect(0,0,w,Math.max(0,h-72*s));
  if(this.id==='hl-anchor')return rect(100+pageWidth*.35,100+50*pageWidth/900,220*pageWidth/900,20*pageWidth/900);
  return rect(100,100,pageWidth,1000*pageWidth/900);
 };
 Object.defineProperty(dom.window.HTMLElement.prototype,'scrollHeight',{configurable:true,get(){return this.tagName==='TEXTAREA' || this.hasAttribute('data-annotation-scroll-body')?contentHeight:0;}});
 const {createRoot}=await import('react-dom/client'),root=createRoot(dom.window.document.getElementById('root')!);
 const render=async(editing:boolean)=>act(async()=>root.render(React.createElement('div',{className:'pdf-viewport-container'},
  React.createElement('div',{'data-user-zoom':zoom,'data-scale':zoom},React.createElement('div',{'data-pdf-page-slot':true},
   React.createElement('div',{'data-page-container':'true','data-pdf-reference-width':900,'data-pdf-reference-height':1000,style:{width:pageWidth}},React.createElement('div',{id:'hl-anchor'}),
    React.createElement(AnnotationToolbar,{anchorId:'hl-anchor','data-highlight-toolbar':'hl',scaleWithPage:true,uiScale:.94} as any,
     React.createElement('div',{'data-highlight-toolbar-body':true},React.createElement('div',{'data-annotation-scroll-area':true},React.createElement('div',{'data-annotation-scroll-body':true},editing?React.createElement('textarea'):React.createElement('span',null,'Note')))),
     React.createElement('div',{'data-highlight-toolbar-edit-actions':true},'Lưu / Hủy'))))))));
 const flush=async()=>act(async()=>{for(let i=0;i<5;i++){await Promise.resolve();const jobs=[...frames.values()];frames.clear();jobs.forEach(fn=>fn(0));}});
 const refresh=async()=>{dom.window.dispatchEvent(new dom.window.Event('resize'));await flush();};
 try{
  await render(false);await flush();const before=toolbar().getBoundingClientRect();
  await render(true);await flush();assert.equal(toolbar().getBoundingClientRect().top,before.top);
  for(const height of [120,500,900,500,120]){
   contentHeight=height;await act(async()=>toolbar().querySelector('textarea')!.dispatchEvent(new dom.window.Event('input',{bubbles:true})));await flush();
   const r=toolbar().getBoundingClientRect();assert.equal(r.top,before.top);assert.equal(toolbar().style.width,'420px');
   assert.ok(r.height>=108*Number(toolbar().style.zoom));assert.ok(r.bottom<=1100);
   assert.equal(toolbar().querySelector('textarea')!.style.height,`${height}px`);
  }
  const pose=()=>{const r=toolbar().getBoundingClientRect();return [r.left,r.top,r.width,r.height,Number(toolbar().style.zoom)];};
  const settled=pose();for(let i=0;i<15;i++)await refresh();assert.deepEqual(pose(),settled);
  const poses=new Map<string,number[]>([['1:900',settled]]);
  for(const [nextZoom,width] of [[.5,450],[2,1200],[1,300],[1,900],[.4,360],[3,1400],[.5,450],[1,300],[2,1200],[1,900]]){
   zoom=nextZoom;pageWidth=width;await render(true);await refresh();const r=toolbar().getBoundingClientRect();
   const margin=4*Math.min(1,pageWidth/900);assert.ok(r.left>=100+margin-.01 && r.right<=100+pageWidth-margin+.01,`${zoom}:${width}: ${pose()}`);assert.ok(r.top>=100+margin-.01 && r.bottom<=100+1000*pageWidth/900-margin+.01);
   const key=`${zoom}:${width}`,old=poses.get(key);if(old)assert.deepEqual(pose(),old,`toolbar layout depends on zoom history: ${key}`);else poses.set(key,pose());
   if(pageWidth<=900){const ratio=pageWidth/900;for(const [actual,expected] of [[r.left,100+(settled[0]-100)*ratio],[r.top,100+(settled[1]-100)*ratio],[r.width,settled[2]*ratio],[r.height,settled[3]*ratio]])assert.ok(Math.abs(actual-expected)<.00001,`toolbar changed 100% geometry at width ${pageWidth}`);}
  }
  assert.equal(toolbar().getBoundingClientRect().top,before.top);assert.equal(toolbar().style.width,'420px');
 }finally{await act(async()=>root.unmount());dom.window.close();for(const [key,d] of descriptors){if(d)Object.defineProperty(globalThis,key,d);else delete (globalThis as any)[key];}}
});
