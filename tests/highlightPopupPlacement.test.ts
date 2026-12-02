import {test} from 'node:test';
import assert from 'node:assert/strict';
import {highlightPopupRoom,highlightPopupScale,placeHighlightPopup} from '../src/utils/highlightPopupPlacement';
import {overlaysOverlap} from '../src/utils/overlayPlacement';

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
