import {test} from 'node:test';
import assert from 'node:assert/strict';
import {highlightPopupRoom,highlightPopupScale,placeHighlightPopup,highlightEdgeRows} from '../src/utils/highlightPopupPlacement';
import {overlaysOverlap,placeOverlayNear} from '../src/utils/overlayPlacement';

const page={left:100,top:100,width:600,height:800};
test('Highlight popup stays on the icon side and extends left, shifting horizontally only at paper edges',()=>{
  for(const side of ['above','below'] as const)for(const left of [105,400,665]){
    const icon={left,top:450,width:24,height:24};
    const popup=placeHighlightPopup(icon,{width:280,height:180},page,side,6);
    assert.equal(popup.left,Math.max(page.left,Math.min(700-280,left+24-280)));
    assert.equal(popup.top,side==='above'?450-6-180:474+6);
    assert.equal(overlaysOverlap(popup,icon),false);
  }
});

test('toolbar anchors use the last visual line left edge, including unordered and fragmented PDF text',()=>{
 const {first,last}=highlightEdgeRows([{left:200,top:180,width:50,height:12},{left:90,top:140,width:80,height:12},
   {left:120,top:180,width:60,height:12},{left:100,top:160,width:190,height:12}]);
 assert.deepEqual(first,{left:90,top:140,width:80,height:12});assert.deepEqual(last,{left:120,top:180,width:130,height:12});
});
test('a popup dropped onto ink/icon/toolbar settles at the nearest non-overlapping position on either side',()=>{
 const icon={left:350,top:300,width:24,height:24},ink={left:180,top:330,width:300,height:20},toolbar={left:180,top:360,width:180,height:120};
 for(const desired of [{left:340,top:300},{left:200,top:340},{left:200,top:380}]){
  const placed=placeOverlayNear(icon,{width:140,height:90},page,[icon,ink,toolbar],desired,4,true);
  for(const obstacle of [icon,ink,toolbar])assert.ok(!overlaysOverlap(placed,obstacle));
  assert.ok(Math.hypot(placed.left-desired.left,placed.top-desired.top)<200);
 }
});
test('limited vertical room clips height for scrolling instead of flipping; dragging follows the requested position within its side',()=>{
  const icon={left:400,top:180,width:24,height:24};
  const room=highlightPopupRoom(icon,page,'above',6);
  const small=placeHighlightPopup(icon,{width:280,height:300},page,'above',6);
  assert.equal(room,74);assert.equal(small.height,74);assert.equal(small.top,100);
  const initial=placeHighlightPopup({...icon,top:450},{width:280,height:100},page,'above',6);
  for(let dx=1;dx<=20;dx++){
    const moved=placeHighlightPopup({...icon,top:450},{width:280,height:100},page,'above',6,{left:initial.left+dx,top:initial.top-10});
    assert.equal(moved.left,initial.left+dx);assert.equal(moved.top,initial.top-10);
  }
  const wrongSide=placeHighlightPopup(icon,{width:280,height:50},page,'above',6,{left:300,top:500});
  assert.equal(wrongSide.top+wrongSide.height,174);
});
test('zoom-out shrinks the UI unit continuously, keeping the same text width and icon side on narrow paper',()=>{
  let previous=0;
  for(let zoom=.2;zoom<=1.001;zoom+=.01){
    const width=600*zoom,unit=highlightPopupScale(.9*.94*Math.max(.7,zoom**.4),360,width-8);
    assert.ok(unit>=previous-1e-9);previous=unit;
    const bounds={left:100,top:100,width:width-8,height:800*zoom};
    const icon={left:100+width*.8,top:100+500*zoom,width:20*unit,height:20*unit};
    const popup=placeHighlightPopup(icon,{width:360*unit,height:160*unit},bounds,'above',6*unit);
    assert.ok(Math.abs(popup.width/unit-360)<1e-8);
    assert.ok(popup.top+popup.height<=icon.top-6*unit+1e-8);
  }
});
