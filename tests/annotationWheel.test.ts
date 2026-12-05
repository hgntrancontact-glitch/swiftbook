import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {routeAnnotationWheel} from '../src/utils/annotationWheel';

test('annotation content consumes wheel at both boundaries and over its header; modified wheel still zooms the owner',()=>{
 const dom=new JSDOM('<div id="view"></div><div id="card"><header>Header</header><div data-annotation-scroll-body style="overflow-y:auto">Text</div></div>');
 const old=new Map<string,PropertyDescriptor|undefined>();for(const [key,value] of Object.entries({HTMLElement:dom.window.HTMLElement,WheelEvent:dom.window.WheelEvent,getComputedStyle:dom.window.getComputedStyle})){old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true});}
 try{
  const doc=dom.window.document,view=doc.getElementById('view')!,card=doc.getElementById('card')!,body=card.querySelector<HTMLElement>('[data-annotation-scroll-body]')!;
  Object.defineProperties(body,{scrollHeight:{value:500},clientHeight:{value:100}});let forwarded=0;
  view.addEventListener('wheel',e=>{forwarded++;e.preventDefault();});card.addEventListener('wheel',e=>routeAnnotationWheel(e as WheelEvent,view,card,true),{passive:false});
  for(const [top,delta,target] of [[0,-100,body],[400,100,body],[0,100,card.querySelector('header')!]] as const){body.scrollTop=top;target.dispatchEvent(new dom.window.WheelEvent('wheel',{deltaY:delta,bubbles:true,cancelable:true}));assert.equal(view.scrollTop,0);assert.equal(forwarded,0);}
  body.dispatchEvent(new dom.window.WheelEvent('wheel',{deltaY:-30,ctrlKey:true,bubbles:true,cancelable:true}));assert.equal(forwarded,1);
 }finally{dom.window.close();for(const [key,d] of old){if(d)Object.defineProperty(globalThis,key,d);else delete (globalThis as any)[key];}}
});
