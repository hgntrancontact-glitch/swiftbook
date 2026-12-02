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
