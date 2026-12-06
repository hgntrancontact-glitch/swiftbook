import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureAnnotationPanel,projectAnnotationPanel,compactAnnotationPanel} from '../src/utils/annotationPanelSize';
import {JSDOM} from 'jsdom';

test('preview measurement does not inherit the previous scrollbar/hint state and restores the live card',()=>{
 const dom=new JSDOM('<div id="popup"><div id="preview" style="--highlight-ui-scale:.8"><div><div data-annotation-scroll-area><div data-highlight-note-body></div></div></div></div></div>');
 try{
  const popup=dom.window.document.getElementById('popup')!,preview=dom.window.document.getElementById('preview')!,body=popup.querySelector<HTMLElement>('[data-highlight-note-body]')!,area=body.parentElement!;
  preview.getBoundingClientRect=()=>({height:popup.dataset.scrollable==='true'?48:42}) as DOMRect;
  area.getBoundingClientRect=body.getBoundingClientRect=()=>({height:30}) as DOMRect;
  Object.defineProperty(body,'scrollHeight',{value:60});preview.style.zoom='0.4';const style=preview.style.cssText;
  popup.dataset.scrollable='false';const a=compactAnnotationPanel(popup,220,1,undefined,800);
  assert.equal(popup.dataset.scrollable,'false');assert.equal(preview.style.cssText,style);assert.equal(preview.style.zoom,'0.4');
  popup.dataset.scrollable='true';const b=compactAnnotationPanel(popup,220,1,undefined,800);
  assert.deepEqual(a,b);assert.equal(a.minimumHeight,54);assert.equal(preview.style.cssText,style);assert.equal(preview.style.zoom,'0.4');
 }finally{dom.window.close();}
});

test('panel height includes scroll content when the flex body has collapsed, at every CSS zoom',()=>{
 for(const scale of [.6,1,1.4]){
  const area={getBoundingClientRect:()=>({height:0})};
  const panel={getBoundingClientRect:()=>({height:50*scale})} as HTMLElement;
  const body={scrollHeight:180,getBoundingClientRect:()=>({height:0}),closest:()=>area} as unknown as HTMLElement;
  assert.equal(measureAnnotationPanel(panel,body,scale).height,230*scale);
 }
});

test('temporarily measuring a long note cannot reset the reader scroll position',()=>{
 const dom=new JSDOM('<div id="popup"><div><div><div data-annotation-scroll-area><div data-highlight-note-body></div></div></div></div></div>');
 try{
  const popup=dom.window.document.getElementById('popup')!,preview=popup.firstElementChild as HTMLElement,body=popup.querySelector<HTMLElement>('[data-highlight-note-body]')!,area=body.parentElement!;
  body.scrollTop=240;body.scrollLeft=12;
  preview.getBoundingClientRect=()=>{body.scrollTop=0;body.scrollLeft=0;return {height:50} as DOMRect;}; // browser clamps scroll when measurement expands the flex body
  area.getBoundingClientRect=body.getBoundingClientRect=()=>({height:20}) as DOMRect;
  Object.defineProperty(body,'scrollHeight',{value:1000});
  compactAnnotationPanel(popup,300,1,undefined,900);
  assert.equal(body.scrollTop,240);assert.equal(body.scrollLeft,12);
 }finally{dom.window.close();}
});
test('zoom projects attachment edges continuously and reversibly while preserving UI dimensions',()=>{
 const before={dx:-200,dy:-126,width:224,height:120,unit:1,pageWidth:600,iconWidth:24,iconHeight:24};
 for(const z of [.56,.8,1,1.5,2]){
  const u=z**.4,icon={left:100+420*z,top:100+200*z,width:24*u,height:24*u},size={width:224*u,height:120*u};
  const r=projectAnnotationPanel(before,icon,size,600*z);
  assert.ok(Math.abs(r.top+size.height-(icon.top-6*z))<1e-9);
  assert.ok(Math.abs(r.left+size.width-(icon.left+icon.width))<1e-9);
 }
});
