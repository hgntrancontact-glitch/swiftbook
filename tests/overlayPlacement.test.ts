import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeOverlayNear,overlaysOverlap} from '../src/utils/overlayPlacement';
const page={left:0,top:0,width:600,height:800};
test('popup uses a free side near its own icon instead of jumping past the entire toolbar',()=>{
 const icon={left:380,top:120,width:24,height:24},toolbar={left:60,top:160,width:300,height:300};
 const popup=placeOverlayNear(icon,{width:220,height:170},page,[icon,toolbar]);
 assert.ok(!overlaysOverlap(popup,icon));assert.ok(!overlaysOverlap(popup,toolbar));
 const distance=Math.hypot(Math.max(icon.left-popup.left-popup.width,popup.left-icon.left-icon.width,0),Math.max(icon.top-popup.top-popup.height,popup.top-icon.top-icon.height,0));
 assert.ok(distance<=8);
});
test('every page edge keeps icon and popup separate, including a preferred position covering the icon',()=>{
 for(const left of [0,280,576])for(const top of [0,380,776]){
  const icon={left,top,width:24,height:24};const popup=placeOverlayNear(icon,{width:220,height:170},page,[icon],{left,top});
  assert.ok(!overlaysOverlap(popup,icon));assert.ok(popup.left>=0&&popup.top>=0&&popup.left+popup.width<=600&&popup.top+popup.height<=800);
 }
});
test('a small page reduces card height rather than covering a central icon',()=>{
 const page={left:0,top:0,width:200,height:180},icon={left:88,top:78,width:24,height:24};
 const card=placeOverlayNear(icon,{width:192,height:164},page,[icon],undefined,5,true);
 assert.ok(!overlaysOverlap(card,icon));assert.ok(card.height<164);assert.ok(card.top>=0&&card.top+card.height<=180);
});
