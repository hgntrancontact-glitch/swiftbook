import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {annotationInkBounds,annotationIntersectsRegion,clipAnnotationFrame} from '../src/utils/annotationBounds';

test('selection measures visible stroke width and round endpoints, excludes transparent hit paths, and intersects actual curve ink',()=>{
  const dom=new JSDOM('<svg><g id="shape"><path d="M10 20H110" stroke="red" stroke-width="10" vector-effect="non-scaling-stroke"/><path stroke="transparent" stroke-width="36"/></g></svg>');
  const group=dom.window.document.querySelector('g')!,path=group.querySelector('path')!;
  const rect=(left:number,top:number,right:number,bottom:number)=>({left,top,right,bottom,width:right-left,height:bottom-top,x:left,y:top,toJSON(){}});
  path.getBoundingClientRect=()=>rect(10,20,110,20);
  const hit=group.querySelectorAll('path')[1];hit.getBoundingClientRect=()=>rect(-20,-20,200,100);
  Object.assign(path,{getScreenCTM:()=>({a:1,b:0,c:0,d:1,e:0,f:0}),getTotalLength:()=>100,getPointAtLength:(d:number)=>({x:10+d,y:20})});
  assert.deepEqual(annotationInkBounds([group]),{left:5,top:15,right:115,bottom:25,width:110,height:10});
  assert.equal(annotationIntersectsRegion([group],{left:50,top:17,right:60,bottom:23}),true);
  assert.equal(annotationIntersectsRegion([group],{left:50,top:28,right:60,bottom:35}),false);
  dom.window.close();
});

test('clipping selection to the document viewport retains the outside halves of visible resize handles',()=>{
  const dom=new JSDOM('<div id="frame"></div>'),frame=dom.window.document.querySelector('div')!;
  frame.getBoundingClientRect=()=>({left:100,top:50,right:300,bottom:200,width:200,height:150,x:100,y:50,toJSON(){}});
  clipAnnotationFrame(frame,{left:0,top:0,right:1000,bottom:900,width:1000,height:900});
  assert.equal(frame.style.clipPath,'inset(-12px -12px -12px -12px)');
  clipAnnotationFrame(frame,{left:0,top:80,right:1000,bottom:900,width:1000,height:820});
  assert.equal(frame.style.clipPath,'inset(30px -12px -12px -12px)');
  dom.window.close();
});

test('non-scaling stroke measurement still includes an outer live CSS pinch',()=>{
  const dom=new JSDOM('<svg><path stroke="red" stroke-width="8" vector-effect="non-scaling-stroke"/></svg>');
  const svg=dom.window.document.querySelector('svg')!,path=svg.querySelector('path')!;
  Object.defineProperty(svg,'clientWidth',{value:100});
  svg.getBoundingClientRect=()=>({left:0,top:0,right:200,bottom:200,width:200,height:200,x:0,y:0,toJSON(){}});
  path.getBoundingClientRect=()=>({left:20,top:40,right:120,bottom:40,width:100,height:0,x:20,y:40,toJSON(){}});
  assert.deepEqual(annotationInkBounds([path]),{left:12,top:32,right:128,bottom:48,width:116,height:16});
  dom.window.close();
});

test('selection uses the zoomed Note paper and SVG geometry rather than padded wrappers/client rects',()=>{
 const dom=new JSDOM('<div id="note"><div data-note-paper></div></div><svg><path stroke="red" stroke-width="8"/></svg>');
 const rect=(left:number,top:number,width:number,height:number)=>({left,top,right:left+width,bottom:top+height,width,height,x:left,y:top,toJSON(){}});
 const note=dom.window.document.querySelector('#note')!,paper=note.firstElementChild!;
 note.getBoundingClientRect=()=>rect(10,20,400,300);paper.getBoundingClientRect=()=>rect(10,20,224,184);
 assert.deepEqual(annotationInkBounds([note]),{left:10,top:20,right:234,bottom:204,width:224,height:184});
 const path=dom.window.document.querySelector('path')!;path.getBoundingClientRect=()=>rect(-100,-100,1000,1000);
 Object.assign(path,{getBBox:()=>({x:10,y:20,width:40,height:30}),getScreenCTM:()=>({a:2,b:0,c:0,d:2,e:100,f:200})});
 assert.deepEqual(annotationInkBounds([path]),{left:112,top:232,right:208,bottom:308,width:96,height:76});
 dom.window.close();
});
