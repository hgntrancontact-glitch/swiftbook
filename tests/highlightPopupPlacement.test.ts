import {test} from 'node:test';
import assert from 'node:assert/strict';
import {highlightPopupDropPage,highlightPopupRoom,highlightPopupScale,placeHighlightPopup,highlightEdgeRows,placeHighlightToolbar} from '../src/utils/highlightPopupPlacement';
import {overlaysOverlap,placeOverlayNear} from '../src/utils/overlayPlacement';
import {layoutHighlightPreviews,type HighlightPreviewPlan} from '../src/utils/highlightPopupPlacement';

test('dense contents page keeps all three previews by their actual icons and scales the 100% layout down intact',()=>{
 const paper={left:0,top:0,width:564,height:796},u=.846;
 const sources=[
  {id:'Các loại động từ',owner:{left:74,top:34,width:117,height:12},icon:{left:189,top:19,width:20,height:20}},
  {id:'Giới từ',owner:{left:78,top:183,width:85,height:12},icon:{left:161,top:184,width:20,height:20}},
  {id:'Liên từ',owner:{left:79,top:285,width:174,height:12},icon:{left:242,top:283,width:20,height:20}},
 ];
 const highlights=[...sources.map(p=>p.owner),...[105,121,137,153].map(top=>({left:72,top,width:444,height:13})),
  {left:50,top:177,width:465,height:12},{left:50,top:265,width:465,height:12},
  {left:298,top:327,width:104,height:29},{left:340,top:409,width:118,height:58},{left:50,top:412,width:465,height:12}];
 const sizes=[236,220,200,180,160,140,120,100].map(w=>({left:0,top:0,width:w*u,height:(w<180?124:106)*u,minimumHeight:(w<180?106:88)*u}));
 const plans:HighlightPreviewPlan[]=sources.map(p=>({...p,side:'above',dock:'below',unit:u,sizes}));
 const fixed=[...highlights,...sources.map(p=>p.icon)];
 for(const open of [plans.slice(0,1),plans.slice(1,2),plans.slice(2),plans]){
  const baseline=layoutHighlightPreviews(open,paper,fixed);
  for(const p of open){const r=baseline.get(p.id)!;
   const gap=Math.hypot(Math.max(r.left-p.icon.left-p.icon.width,p.icon.left-r.left-r.width,0),Math.max(r.top-p.icon.top-p.icon.height,p.icon.top-r.top-r.height,0));
   assert.ok(gap<=24*u,`${p.id} displaced to a different heading: ${JSON.stringify(r)}`);
   assert.ok(r.width<=236*u+.001 && r.height<=124*u+.001,`${p.id} expanded in read mode`);
   for(const obstacle of fixed)assert.equal(overlaysOverlap(r,obstacle),false,`${p.id} covers Highlight/icon`);
  }
  for(const scale of [.85,.7,.5,.3]){
   const mul=(r:typeof paper)=>({left:r.left*scale,top:r.top*scale,width:r.width*scale,height:r.height*scale});
   const small=layoutHighlightPreviews(open.map(p=>({...p,owner:mul(p.owner),icon:mul(p.icon),unit:p.unit*scale,sizes:p.sizes.map(s=>({...mul(s),minimumHeight:s.minimumHeight*scale}))})),mul(paper),fixed.map(mul),scale);
   for(const p of open){const expected=mul(baseline.get(p.id)!),actual=small.get(p.id)!;for(const key of ['left','top','width','height'] as const)assert.ok(Math.abs(actual[key]-expected[key])<.00001,`${p.id} changed arrangement at ${scale}: ${key}`);}
  }
 }
});

test('page preview layout is independent of input order and scrolling, with readable non-overlapping frames',()=>{
 const page={left:100,top:100,width:600,height:800};
 const plans:HighlightPreviewPlan[]=[80,260,400].map((y,i)=>({id:String(i),owner:{left:160,top:100+y,width:240,height:16},icon:{left:380,top:80+y,width:20,height:20},side:'above',dock:'below',unit:1,
  sizes:[236,200,160,120].map(width=>({left:0,top:0,width,height:140,minimumHeight:84}))}));
 const fixed=plans.flatMap(p=>[p.owner,p.icon]);
 const first=layoutHighlightPreviews(plans,page,fixed),reversed=layoutHighlightPreviews([...plans].reverse(),page,[...fixed].reverse());
 assert.deepEqual([...first],[...reversed]);
 const translate=(r:typeof page)=>({...r,left:r.left-60,top:r.top-250});
 const moved=layoutHighlightPreviews(plans.map(p=>({...p,owner:translate(p.owner),icon:translate(p.icon)})),translate(page),fixed.map(translate));
 for(const p of plans){const r=first.get(p.id)!;assert.deepEqual(moved.get(p.id),translate(r));assert.ok(r.height>=84);for(const obstacle of fixed)assert.equal(overlaysOverlap(r,obstacle),false);}
 const rects=[...first.values()];for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)assert.equal(overlaysOverlap(rects[i],rects[j]),false);
});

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

test('reading order constrains only panel starts; it never cuts the two-line content area',async()=>{
 const {placeReadableHighlightPopup}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:0,top:0,width:600,height:600},a={left:420,top:80,width:20,height:20},b={...a,top:200};
 const sizes=[{left:0,top:0,width:220,height:250}];
 const first=placeReadableHighlightPopup(a,sizes,bounds,[a,b],'above',1,undefined,110,{min:0,max:140});
 const second=placeReadableHighlightPopup(b,sizes,bounds,[a,b,first],'above',1,undefined,110,{min:140,max:490});
 assert.ok(first.top<second.top);assert.ok(first.height>=110 && second.height>=110);
 assert.equal(overlaysOverlap(first,second),false);
});

test('a short popup fits the near corner between two badges instead of jumping below the next Highlight',async()=>{
 const {placeReadableHighlightPopup}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:336,top:366,width:768,height:430},icon={left:601.89,top:353.61,width:18.23,height:18.23};
 const obstacles=[icon,{left:447.83,top:367.81,width:162.95,height:21.55},{left:447.83,top:433.33,width:349.42,height:48.48},{left:788.39,top:419.11,width:18.23,height:18.23}];
 const r=placeReadableHighlightPopup(icon,[{left:0,top:0,width:238,height:54},{left:0,top:0,width:164,height:54}],bounds,obstacles,'above',.745,undefined,54);
 for(const o of obstacles)assert.equal(overlaysOverlap(r,o),false);
 assert.ok(r.top<400 && r.left<650,JSON.stringify(r));assert.equal(r.height,54);
});

test('two readable previews cooperate when fixing the first frame leaves no space for the second',async()=>{
 const {fitHighlightPair}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:0,top:0,width:300,height:210},ia={left:260,top:10,width:20,height:20},ib={...ia,top:90};
 const a={left:30,top:80,width:220,height:70},b={left:30,top:120,width:220,height:80};
 const pair=fitHighlightPair({icon:ia,rect:a,sizes:[a],unit:1,minimum:70},{icon:ib,rect:b,sizes:[b],unit:1,minimum:80},bounds,[ia,ib],true);
 assert.ok(pair);assert.ok(pair.a.top<pair.b.top);assert.ok(pair.a.height>=70 && pair.b.height>=80);
 assert.equal(overlaysOverlap(pair.a,pair.b),false);
 for(const r of [pair.a,pair.b]){assert.ok(r.top>=0 && r.top+r.height<=210);assert.equal(overlaysOverlap(r,ia),false);assert.equal(overlaysOverlap(r,ib),false);}
});

test('a narrow shared layout keeps the wrapped header minimum rather than clipping its controls',async()=>{
 const {fitHighlightPair}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:0,top:0,width:267.5,height:147};
 const ia={left:74.5,top:-17.5,width:18.23,height:18.23},ib={left:152,top:7,width:18.23,height:18.23};
 const ink=[{left:37.6,top:-3.3,width:46,height:8.9},{left:37.1,top:21.5,width:124,height:17.2}];
 const a={left:93.5,top:43,width:164,height:54},b={left:0,top:79,width:164,height:68};
 const pair=fitHighlightPair({icon:ia,rect:a,sizes:[a,{left:0,top:0,width:90,height:80,minimumHeight:80}],unit:.745,minimum:54},
  {icon:ib,rect:b,sizes:[b],unit:.745,minimum:68},bounds,[ia,ib,...ink],true);
 assert.ok(pair);assert.equal(overlaysOverlap(pair.a,pair.b),false);assert.equal(pair.a.width,90);assert.ok(pair.a.height>=80 && pair.b.height>=68);
 for(const r of [pair.a,pair.b])for(const obstacle of [ia,ib,...ink])assert.equal(overlaysOverlap(r,obstacle),false);
});

test('readable placement never selects the 128px fallback below a measured header plus two lines',async()=>{
 const {placeReadableHighlightPopup}=await import('../src/utils/highlightPopupPlacement');
 for(const unit of [.6,.846,1,1.5]){
  const scale=(r:{left:number;top:number;width:number;height:number})=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v*unit])) as typeof r;
  const r=placeReadableHighlightPopup(scale({left:260,top:10,width:20,height:20}),
   [scale({left:0,top:0,width:220,height:200})],scale({left:0,top:0,width:300,height:300}),
   [scale({left:0,top:140,width:300,height:160})],'above',unit,undefined,170*unit);
  assert.ok(r.height>=170*unit,JSON.stringify(r));assert.ok(r.top+r.height<=300*unit);
 }
});

test('each width retains its own wrapped-header minimum during single and paired placement',async()=>{
 const {placeReadableHighlightPopup,fitHighlightPair}=await import('../src/utils/highlightPopupPlacement');
 const bounds={left:0,top:0,width:600,height:650},ia={left:550,top:10,width:20,height:20},ib={...ia,top:340};
 const sizes=[{left:0,top:0,width:120,height:90,minimumHeight:175}];
 const r=placeReadableHighlightPopup(ia,sizes,bounds,[ia,ib],'above',1,undefined,70);
 assert.ok(r.height>=175);
 const pair=fitHighlightPair({icon:ia,rect:{...r,top:50},sizes,unit:1,minimum:70},
  {icon:ib,rect:{...r,top:370},sizes,unit:1,minimum:70},bounds,[ia,ib],true);
 assert.ok(pair);assert.ok(pair.a.height>=175 && pair.b.height>=175);
 assert.equal(overlaysOverlap(pair.a,pair.b),false);assert.ok(pair.a.top<pair.b.top);
});

test('two previews keep owner proximity and reading order through gradual zoom-out and back',async()=>{
 const {fitHighlightPair}=await import('../src/utils/highlightPopupPlacement');
 const gap=(r:typeof page,i:typeof page)=>Math.hypot(Math.max(r.left-i.left-i.width,i.left-r.left-r.width,0),Math.max(r.top-i.top-i.height,i.top-r.top-r.height,0));
 for(const z of [1,.9,.8,.7,.6,.5,.4,.35,.4,.5,.6,.7,.8,.9,1,1.5,2,1]){
  const unit=.846*Math.max(.7,z**.4),bounds={left:100,top:100,width:600*z,height:800*z};
  const ia={left:100+480*z,top:100+80*z,width:23*unit,height:23*unit},ib={...ia,top:100+200*z};
  const sizes=[220,190,160,120].map(w=>({left:0,top:0,width:w*unit,height:100*unit,minimumHeight:80*unit}));
  const a={left:ia.left+ia.width-sizes[0].width,top:ia.top-106*unit,width:sizes[0].width,height:100*unit};
  const b={...a,top:ib.top+ib.height+6*unit};
  const pair=fitHighlightPair({icon:ia,rect:a,sizes,unit,minimum:80*unit},{icon:ib,rect:b,sizes,unit,minimum:80*unit},bounds,[ia,ib],true);
  assert.ok(pair,`zoom ${z}`);assert.ok(pair.a.top<pair.b.top);assert.equal(overlaysOverlap(pair.a,pair.b),false);
  for(const [r,i] of [[pair.a,ia],[pair.b,ib]]){
   assert.ok(gap(r,i)<=80*unit,`zoom ${z}: ${JSON.stringify(r)}`);
   assert.ok(r.left>=bounds.left && r.top>=bounds.top && r.left+r.width<=bounds.left+bounds.width+.01 && r.top+r.height<=bounds.top+bounds.height+.01);
   for(const icon of [ia,ib])assert.equal(overlaysOverlap(r,icon),false);
  }
 }
});
