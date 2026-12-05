import {test} from 'node:test';
import assert from 'node:assert/strict';
import {highlightPopupDropPage,highlightPopupRoom,highlightPopupScale,placeHighlightPopup,highlightEdgeRows,placeHighlightToolbar} from '../src/utils/highlightPopupPlacement';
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

test('toolbar prefers below-left when it fits; a short final row can yield to the previous row right-hand space',()=>{
 const rows=[{left:100,top:480,width:280,height:15},{left:100,top:510,width:60,height:15}];
 const icon={left:150,top:520,width:22,height:22};
 const other=placeHighlightToolbar(rows,{width:260,height:120},page,[icon],10);
 assert.ok(other.left>=380 && other.top>=495);
 assert.equal(overlaysOverlap(other,icon,4),false);
 const longRows=[rows[0],{...rows[1],width:360}],longIcon={...icon,left:450};
 const left=placeHighlightToolbar(longRows,{width:260,height:120},page,[longIcon],10);
 assert.equal(left.left,100);assert.equal(left.top,535);
});

test('popup drop transfers only a strict majority to one complete page, including book spreads and gaps',()=>{
 const a={left:0,top:0,width:600,height:800,page:1},b={...a,top:820,page:2},c={...a,left:620,page:3};
 assert.equal(highlightPopupDropPage({left:100,top:770,width:200,height:100},a,[a,b]),a); // exactly 50% on B
 assert.equal(highlightPopupDropPage({left:100,top:771,width:200,height:100},a,[a,b]),b);
 assert.equal(highlightPopupDropPage({left:100,top:750,width:200,height:100},a,[a,b]),a);
 assert.equal(highlightPopupDropPage({left:571,top:100,width:100,height:100},a,[a,c]),c);
});

test('popup layout uses full page bounds so scroll translation preserves dimensions and page-relative position',()=>{
 const icon={left:400,top:220,width:24,height:24},size={width:300,height:500};
 const initial=placeHighlightPopup(icon,size,page,'above',6);
 for(const dy of [-500,-150,60,300]){
  const moved=placeHighlightPopup({...icon,top:icon.top+dy},size,{...page,top:page.top+dy},'above',6);
  assert.deepEqual({...moved,top:moved.top-dy},initial);
 }
});

test('a readable popup near a page heading chooses adjacent free space instead of shrinking its UI or jumping below unrelated ink',async()=>{
 const {placeReadableHighlightPopup}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:450,top:220,width:550,height:700},icon={left:630,top:250,width:21,height:21};
 const ink=[{left:510,top:265,width:145,height:16},{left:510,top:360,width:400,height:70}];
 const sizes=[{left:0,top:0,width:200,height:180},{left:0,top:0,width:270,height:140}];
 const r=placeReadableHighlightPopup(icon,sizes,bounds,[icon,...ink],'above',.846);
 assert.ok(r.width>=200);assert.ok(r.height>=74);assert.ok(r.top<300);
 for(const o of [icon,...ink])assert.equal(overlaysOverlap(r,o),false);
 assert.ok(Math.hypot(Math.max(r.left-icon.left-icon.width,icon.left-r.left-r.width,0),Math.max(r.top-icon.top-icon.height,icon.top-r.top-r.height,0))<20);
});

test('a panel beside its icon keeps the full content height when the adjacent space fits',async()=>{
 const {placeReadableHighlightPopup}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:0,top:100,width:1000,height:800},icon={left:550,top:120,width:20,height:20};
 const ink={left:100,top:140,width:470,height:20};
 const r=placeReadableHighlightPopup(icon,[{left:0,top:0,width:220,height:260}],bounds,[icon,ink],'above',1);
 assert.equal(r.height,260);assert.equal(overlaysOverlap(r,ink),false);assert.equal(overlaysOverlap(r,icon),false);
});
