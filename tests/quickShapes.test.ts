import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {DrawingStroke} from '../src/types';
import {quickGeometry,quickPoints,moveQuickHandle,translateQuickPoints,hitQuickShape,drawQuickShape} from '../src/utils/quickShapes';
import {TemporaryShapes,type TemporaryShape} from '../src/utils/temporaryShapes';
const shape:DrawingStroke={id:'arrow',createdAt:0,pageNumber:1,quickShape:'arrow',points:[{x:10,y:30},{x:40,y:15},{x:70,y:30}],color:'#ef4444',size:4,opacity:1,referenceScale:1};

test('quadratic middle handle lies on the visible curve and arrow follows the final tangent on different page aspect ratios',()=>{
  for(const [width,height,scale] of [[1000,800,1],[500,1400,.5],[2300,1300,2.3]]) {
    const g=quickGeometry(shape,width,height,scale),c=g.control!;
    assert.ok(Math.abs((g.start.x+2*c.x+g.end.x)/4-width*.4)<1e-9);
    assert.ok(Math.abs((g.start.y+2*c.y+g.end.y)/4-height*.15)<1e-9);
    const vector={x:g.end.x-c.x,y:g.end.y-c.y};
    const back={x:(g.arrow[0].x+g.arrow[2].x)/2-g.end.x,y:(g.arrow[0].y+g.arrow[2].y)/2-g.end.y};
    assert.ok(Math.abs(vector.x*back.y-vector.y*back.x)<1e-7);
    assert.ok(vector.x*back.x+vector.y*back.y<0);
    assert.equal(g.lineWidth,4*scale);
    assert.ok(hitQuickShape(shape,{x:40,y:15},width,height,scale));
    assert.equal(hitQuickShape(shape,{x:40,y:90},width,height,scale),false);
  }
});

test('Shift pins the initial endpoint horizontally; free rectangles retain their top-left anchor',()=>{
  const a={x:10,y:20},b={x:60,y:70};
  for(const kind of ['arrow','line'] as const) {
    const points=quickPoints(kind,a,b,true);
    assert.deepEqual(points[0],a);assert.deepEqual(points[2],{x:60,y:20});
    assert.deepEqual(quickPoints(kind,a,b,false)[2],b);
  }
  assert.deepEqual(quickPoints('rectangle',a,b,true),[a,b]);
  assert.deepEqual(quickPoints('rectangle',a,{x:5,y:15}),[a,a]);
  const edited=moveQuickHandle(shape,1,{x:50,y:60});
  assert.deepEqual(edited[0],shape.points[0]);assert.deepEqual(edited[2],shape.points[2]);assert.deepEqual(edited[1],{x:50,y:60});
  const moved=translateQuickPoints(shape.points,100,-100);
  assert.equal(Math.max(...moved.map(p=>p.x)),100);assert.equal(Math.min(...moved.map(p=>p.y)),0);
});

test('endpoint edits pin the opposite end and preserve the midpoint bend for arrows and lines',()=>{
  for(const kind of ['arrow','line'] as const) {
    const original={...shape,quickShape:kind};
    for(const index of [0,2]) {
      const before=original.points;
      const points=moveQuickHandle(original,index,{x:before[index].x+12,y:before[index].y-8});
      assert.deepEqual(points[2-index],before[2-index]);
      assert.deepEqual(points[1],{x:before[1].x+6,y:before[1].y-4});
      for(const axis of ['x','y'] as const)assert.equal(points[1][axis]-(points[0][axis]+points[2][axis])/2,
        before[1][axis]-(before[0][axis]+before[2][axis])/2);
    }
  }
});

test('temporary tools expire exactly 3 seconds after release; edits, page changes and other shapes do not restart the deadline',()=>{
  let now=1000,serial=0,latest:TemporaryShape[]=[];
  const jobs=new Map<number,{at:number;run:()=>void}>();
  const store=new TemporaryShapes({now:()=>now,schedule:(run,delay)=>{const id=++serial;jobs.set(id,{at:now+delay,run});return id;},cancel:id=>jobs.delete(id as number),changed:items=>{latest=items;}});
  const advance=(ms:number)=>{now+=ms;for(const [id,job] of [...jobs])if(job.at<=now){jobs.delete(id);job.run();}};
  store.add(shape,'doc-a');advance(2000);store.update(shape.id,{color:'#171717',points:translateQuickPoints(shape.points,5,5)});
  store.add({...shape,id:'second',pageNumber:2},'doc-b');
  assert.equal(latest[0].expiresAt,4000);advance(999);assert.equal(latest.length,2);
  advance(1);assert.deepEqual(latest.map(s=>s.id),['second']);
  store.update(shape.id,{color:'#fff'});assert.equal(latest.length,1);
  advance(2000);assert.equal(latest.length,0);
  store.add(shape,'doc-a');now+=4000;store.prune();assert.equal(latest.length,0);assert.equal(jobs.size,0);
  store.add(shape,'doc-a');store.clear();assert.equal(jobs.size,0);assert.equal(latest.length,0);
});

test('export uses the exact curve, terminal arrowhead and width of the on-page SVG, with dashed shaft and solid head',()=>{
  const calls:{name:string;args:any[]}[]=[];
  const ctx=new Proxy({} as CanvasRenderingContext2D,{get:(_,name)=> (...args:any[])=>calls.push({name:String(name),args}),set:(target,name,value)=>{(target as any)[name]=value;calls.push({name:String(name),args:[value]});return true;}});
  const dashed={...shape,dashStyle:'dashed' as const};
  const g=quickGeometry(dashed,1000,800,1.61);
  drawQuickShape(ctx,dashed,1000,800,1.61);
  assert.deepEqual(calls.find(c=>c.name==='quadraticCurveTo')!.args,[g.control!.x,g.control!.y,g.end.x,g.end.y]);
  assert.deepEqual(calls.filter(c=>c.name==='setLineDash').map(c=>c.args[0]),[[6*1.61,4*1.61],[]]);
  assert.equal(calls.filter(c=>c.name==='stroke').length,2);
  assert.deepEqual(calls.find(c=>c.name==='lineWidth')!.args,[4*1.61]);
});


test('0/3/5/7-second lifetimes start independently at release, survive edits and are removed for real',()=>{
  let now=1000,serial=0,latest:TemporaryShape[]=[];
  const jobs=new Map<number,{at:number;run:()=>void}>();
  const store=new TemporaryShapes({now:()=>now,schedule:(run,delay)=>{jobs.set(++serial,{at:now+delay,run});return serial;},cancel:id=>jobs.delete(id as number),changed:s=>latest=s});
  for(const seconds of [0,3,5,7] as const)store.add({...shape,id:String(seconds)},'doc',seconds);
  assert.equal(latest[0].fadeStartedAt,1000);assert.equal(latest[1].fadeStartedAt,undefined);
  store.add({...latest[0],id:'copy'},'doc',3);assert.equal(latest.at(-1)?.fadeStartedAt,undefined);store.remove('copy');
  assert.deepEqual(latest.map(s=>s.expiresAt),[3000,4000,6000,8000]);
  now=2500;for(const s of latest)store.update(s.id,{color:'#000'});
  assert.deepEqual(latest.map(s=>s.expiresAt),[3000,4000,6000,8000]);
  for(const deadline of [3000,4000,6000,8000]) {
    now=deadline;for(const [id,job] of [...jobs])if(job.at<=now){jobs.delete(id);job.run();}
    assert.ok(latest.every(s=>s.expiresAt>now));
  }
  store.prune();assert.equal(latest.length,0);assert.equal(jobs.size,0);
});

test('new quick shapes fit their visible curve, arrowhead and stroke inside the page',async()=>{
 const {fitQuickShape}=await import('../src/utils/quickShapes');
 for(const quickShape of ['line','arrow','rectangle'] as const)for(const size of [4,20]) {
  const fitted=fitQuickShape({...shape,quickShape,size,points:quickPoints(quickShape,{x:0,y:0},{x:100,y:100},false,true)},600,800,1);
  const g=quickGeometry(fitted,600,800,1),ink=[g.start,g.end,...g.arrow];
  if(g.control)for(let i=0;i<=200;i++){const t=i/200,u=1-t;ink.push({x:u*u*g.start.x+2*u*t*g.control.x+t*t*g.end.x,y:u*u*g.start.y+2*u*t*g.control.y+t*t*g.end.y});}
  assert.ok(ink.every(p=>p.x>=g.lineWidth/2-.1&&p.x<=600-g.lineWidth/2+.1&&p.y>=g.lineWidth/2-.1&&p.y<=800-g.lineWidth/2+.1));
  assert.equal(fitted.size,size);
 }
});

test('pointer-traced quick curves use the same samples for hit testing and export, with a terminal arrowhead',()=>{
 const trace:DrawingStroke={...shape,quickPath:'freehand',points:[{x:10,y:20},{x:15,y:10},{x:30,y:40},{x:50,y:20}]};
 const g=quickGeometry(trace,1000,800,1);
 assert.equal(g.control,null);assert.equal(g.samples!.length,4);assert.ok(g.shaft.includes('L 150 80'));
 assert.ok(hitQuickShape(trace,{x:15,y:10},1000,800,1,1));assert.ok(!hitQuickShape(trace,{x:80,y:80},1000,800,1,1));
 const calls:{name:string;args:any[]}[]=[];const ctx=new Proxy({} as CanvasRenderingContext2D,{get:(_,name)=>(...args:any[])=>calls.push({name:String(name),args}),set:()=>true});
 drawQuickShape(ctx,trace,1000,800,1);assert.equal(calls.filter(c=>c.name==='quadraticCurveTo').length,0);assert.equal(calls.filter(c=>c.name==='stroke').length,2);
 assert.deepEqual(calls.filter(c=>c.name==='lineTo').slice(0,3).map(c=>c.args),[[150,80],[300,320],[500,160]]);
 const moved=moveQuickHandle(trace,0,{x:5,y:15});assert.deepEqual(moved.at(-1),trace.points.at(-1));assert.equal(moved.length,trace.points.length);
 assert.equal(quickGeometry({...trace,quickShape:'line'},1000,800,1).head,'');
});

test('subpixel tail noise does not spin the arrowhead or change earlier shaft samples',()=>{
 const points=[{x:10,y:20},{x:20,y:20},{x:30,y:20}];
 for(let i=0;i<60;i++)points.push({x:30+(i%2?.02:-.02),y:20+(i%3?.015:-.015)});
 const g=quickGeometry({...shape,quickPath:'freehand',points},1000,800,1);
 const middle={x:(g.arrow[0].x+g.arrow[2].x)/2,y:(g.arrow[0].y+g.arrow[2].y)/2};
 assert.ok(Math.abs((g.end.y-middle.y)/(g.end.x-middle.x))<.01);assert.ok(g.shaft.startsWith('M 100 160 L 200 160 L 300 160'));
});

test('straight tools expose start, bend and end controls; traced curves retain only distinct endpoints',async()=>{
 const {quickHandleIndices}=await import('../src/utils/quickShapes');
 for(const quickShape of ['line','arrow'] as const){
  const shape={points:[{x:10,y:20},{x:30,y:25},{x:50,y:30}],quickShape};
  assert.deepEqual(quickHandleIndices(shape),[0,1,2]);
  assert.deepEqual(quickHandleIndices({...shape,quickPath:'freehand'}),[0,2]);
  assert.deepEqual(quickHandleIndices({...shape,quickPath:'freehand',points:[{x:10,y:20},{x:20,y:30},{x:10,y:20}]}),[0]);
 }
});

test('permanent and timed rectangles export sharp miter corners, while arrows retain round joins',()=>{
 for(const temporary of [false,true]){
  const ctx={lineWidth:0,lineJoin:'round',lineCap:'round',setLineDash(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){}} as unknown as CanvasRenderingContext2D;
  drawQuickShape(ctx,{...shape,quickShape:'rectangle',...(temporary?{expiresAt:1000}:{})},800,1000,1);
  assert.equal(ctx.lineJoin,'miter');assert.equal(ctx.lineCap,'butt');
 }
});
