import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {BoxAnnotationsLayer} from '../src/components/BoxAnnotationsLayer';
import type {BoxAnnotation} from '../src/types';

test('Box creation finishes once when the mouse is released beyond either paper edge and never follows the released pointer',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost'}),descriptors=new Map<string,PropertyDescriptor|undefined>();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true})){
  descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 }
 dom.window.HTMLElement.prototype.getBoundingClientRect=()=>({x:100,y:100,left:100,top:100,right:600,bottom:700,width:500,height:600,toJSON(){}});
 const saved:Omit<BoxAnnotation,'id'|'createdAt'>[]=[];
 const {createRoot}=await import('react-dom/client'),root=createRoot(dom.window.document.getElementById('root')!);
 const mouse=async(target:EventTarget,type:string,x:number,y:number)=>act(async()=>{target.dispatchEvent(new dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0,buttons:type==='mouseup'?0:1}));});
 try {
  await act(async()=>root.render(React.createElement('div',{'data-page-container':true},React.createElement(BoxAnnotationsLayer,{pageNumber:1,boxes:[],isBoxToolActive:true,onAddBox:box=>saved.push(box),onUpdateBox(){},onDeleteBox(){}}))));
  const surface=dom.window.document.querySelector('[data-annotation-creation-surface]')!;
  for(const [index,end] of [[0,50],[1,650]] as const){
   await mouse(surface,'mousedown',350,200);await mouse(dom.window,'mousemove',end,350);await mouse(dom.window,'mouseup',end,350);
   assert.equal(saved.length,index+1);const box=saved[index];assert.equal(box.x,end<100?0:50);assert.equal(box.width,50);assert.ok(Math.abs(box.height-25)<1e-6);
   const snapshot=JSON.stringify(saved);await mouse(surface,'mousemove',400,400);await mouse(surface,'mouseup',400,400);
   assert.equal(JSON.stringify(saved),snapshot);
  }
 }finally{
  await act(async()=>root.unmount());dom.window.close();for(const [key,descriptor] of descriptors){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete (globalThis as any)[key];}
 }
});
