import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureHighlightAttachment,projectHighlightAttachment,constrainHighlightChange,fitHighlightAttachment} from '../src/utils/highlightPopupInteraction';
import {overlaysOverlap} from '../src/utils/overlayPlacement';

const gap=(a:{left:number;top:number;width:number;height:number},b:typeof a)=>Math.hypot(Math.max(a.left-b.left-b.width,b.left-a.left-a.width,0),Math.max(a.top-b.top-b.height,b.top-a.top-a.height,0));
test('facing-edge attachment keeps every compass direction close while PDF and UI zoom at different rates',()=>{
 const icon={left:400,top:300,width:24,height:24};
 for(const [left,top] of [[428,300],[196,300],[300,196],[300,328],[428,196],[196,196],[428,328],[196,328]]){
  const rect={left,top,width:200,height:100},at=captureHighlightAttachment(rect,icon,1);
  for(const pdf of [.3,.5,1,1.1,1.51,2.17,2.24,3,4,2,1]){
   const ui=pdf<=1?pdf:Math.min(1.65,pdf**.4),current={left:400*pdf,top:300*pdf,width:24*ui,height:24*ui};
   const result=projectHighlightAttachment(at,current,{width:200*ui,height:100*ui},ui);
   assert.ok(Math.abs(gap(result,current)-gap(rect,icon)*ui)<1e-6,`owner gap changed at PDF ${pdf}`);
  }
 }
});

test('resize contact stops at obstacles/page edges and preserves the opposite corner throughout the gesture',()=>{
 const page={left:0,top:0,width:500,height:400},start={left:100,top:100,width:200,height:100};
 for(const corner of [0,1,2,3]){
  const left=corner===0 || corner===3,top=corner<2;
  const target={left:left?-80:100,top:top?-80:100,width:380,height:280};
  const obstacle={left:left?20:360,top:top?20:240,width:40,height:40};
  const r=constrainHighlightChange(start,target,page,[obstacle]);
  assert.ok(r.left>=0 && r.top>=0 && r.left+r.width<=500 && r.top+r.height<=400);
  assert.equal(overlaysOverlap(r,obstacle),false);
  assert.ok(Math.abs((left?r.left+r.width:r.left)-(left?300:100))<1e-6);
  assert.ok(Math.abs((top?r.top+r.height:r.top)-(top?200:100))<1e-6);
  assert.deepEqual(constrainHighlightChange(start,r,page,[obstacle]),r,'the last preview changes when applied at release');
 }
});

test('attachment fitting clips the frame for scrolling without moving it to another side or shrinking text',()=>{
 const icon={left:100,top:100,width:24,height:24},start={left:130,top:100,width:300,height:140},at=captureHighlightAttachment(start,icon,1);
 const obstacle={left:350,top:80,width:40,height:220};
 const r=fitHighlightAttachment(at,icon,start,1,{left:0,top:0,width:500,height:400},[icon,obstacle],{width:100,height:84});
 assert.ok(Math.abs(r.left-start.left)<1e-6);assert.ok(r.width<221 && r.width>200);
 assert.equal(overlaysOverlap(r,obstacle),false);assert.equal(r.height,start.height);
});

test('fractional contact is not mistaken for an existing overlap that can be ignored',()=>{
 const start={left:100,top:100,width:200,height:100},obstacle={left:300-1e-12,top:100,width:50,height:100};
 const r=constrainHighlightChange(start,{...start,width:250},{left:0,top:0,width:600,height:400},[obstacle]);
 assert.ok(r.left+r.width<=300+1e-6,'resize passed through an obstacle at fractional contact');
});
