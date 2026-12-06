import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureAnnotationPanel,projectAnnotationPanel} from '../src/utils/annotationPanelSize';

test('panel height includes scroll content when the flex body has collapsed, at every CSS zoom',()=>{
 for(const scale of [.6,1,1.4]){
  const area={getBoundingClientRect:()=>({height:0})};
  const panel={getBoundingClientRect:()=>({height:50*scale})} as HTMLElement;
  const body={scrollHeight:180,getBoundingClientRect:()=>({height:0}),closest:()=>area} as unknown as HTMLElement;
  assert.equal(measureAnnotationPanel(panel,body,scale).height,230*scale);
 }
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
