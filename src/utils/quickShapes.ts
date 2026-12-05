import type {ActiveTool,DrawingPoint,DrawingStroke,QuickShapeKind,QuickShapeTool} from '../types';

export interface QuickShapeSettings {color:string;size:number;dashStyle:'solid'|'dashed'}
export const DEFAULT_QUICK_SHAPE_SETTINGS:QuickShapeSettings={color:'#ef4444',size:4,dashStyle:'solid'};
export function isDrawingHighlighter(tool:ActiveTool):boolean {return tool==='highlighter' || tool==='smart_highlighter';}
export function isQuickShapeTool(tool:ActiveTool):tool is QuickShapeTool {return tool.startsWith('quick_');}
export function quickToolKind(tool:QuickShapeTool):QuickShapeKind {
  return tool.includes('rectangle')?'rectangle':tool.includes('line')?'line':'arrow';
}
export function quickPoints(kind:QuickShapeKind,start:DrawingPoint,end:DrawingPoint,shift=false,curved=false):DrawingPoint[] {
  const last={x:Math.max(0,Math.min(100,end.x)),y:Math.max(0,Math.min(100,end.y))};
  if(kind==='rectangle') return [{...start},{x:Math.max(start.x,last.x),y:Math.max(start.y,last.y)}];
  if(shift) last.y=start.y;
  return [{...start},{x:(start.x+last.x)/2-(curved?(last.y-start.y)*.2:0),y:(start.y+last.y)/2+(curved?(last.x-start.x)*.2:0)},last];
}
export function quickGeometry(stroke:Pick<DrawingStroke,'points'|'quickShape'|'size'|'referenceScale'|'quickPath'>,width:number,height:number,scale:number) {
  const px=(p:DrawingPoint)=>({x:p.x/100*width,y:p.y/100*height});
  const start=px(stroke.points[0]),end=px(stroke.points[stroke.points.length-1]);
  const unit=scale/(stroke.referenceScale || 1),lineWidth=stroke.size*unit;
  if(stroke.quickShape==='rectangle') {
    const left=Math.min(start.x,end.x),top=Math.min(start.y,end.y),right=Math.max(start.x,end.x),bottom=Math.max(start.y,end.y);
    return {start,end,control:null,arrow:[] as DrawingPoint[],lineWidth,unit,
      path:`M ${left} ${top} L ${right} ${top} L ${right} ${bottom} L ${left} ${bottom} Z`,
      shaft:`M ${left} ${top} L ${right} ${top} L ${right} ${bottom} L ${left} ${bottom} Z`,head:''};
  }
  const mid=px(stroke.points[1] || {x:(stroke.points[0].x+stroke.points.at(-1)!.x)/2,y:(stroke.points[0].y+stroke.points.at(-1)!.y)/2});
  // The middle handle lies ON the curve, rather than on an invisible control point.
  const control={x:2*mid.x-(start.x+end.x)/2,y:2*mid.y-(start.y+end.y)/2};
  const samples=stroke.quickPath==='freehand'?stroke.points.map(px):undefined;
  // Derive the head from a short tail arc, rather than the last sub-pixel
  // sample whose direction can flip while a mouse is almost stationary.
  let previous:DrawingPoint|undefined;
  if(samples){const span=Math.max(10*unit,lineWidth*2.5);let farthest=0;for(let i=samples.length-2;i>=0;i--){const distance=Math.hypot(end.x-samples[i].x,end.y-samples[i].y);if(distance>farthest){farthest=distance;previous=samples[i];}if(distance>=span){previous=samples[i];break;}}}
  let dx=end.x-(previous?.x ?? control.x),dy=end.y-(previous?.y ?? control.y);
  if(Math.hypot(dx,dy)<1e-6) {dx=end.x-start.x;dy=end.y-start.y;}
  const length=Math.max(12*unit,lineWidth*3),angle=Math.atan2(dy,dx);
  const arrow=stroke.quickShape==='arrow' && Math.hypot(dx,dy)>1e-6?[{x:end.x-length*Math.cos(angle-Math.PI/6),y:end.y-length*Math.sin(angle-Math.PI/6)},end,
    {x:end.x-length*Math.cos(angle+Math.PI/6),y:end.y-length*Math.sin(angle+Math.PI/6)}]:[];
  const head=arrow.length?` M ${arrow[0].x} ${arrow[0].y} L ${end.x} ${end.y} L ${arrow[2].x} ${arrow[2].y}`:'';
  const shaft=samples?samples.map((p,i)=>`${i?'L':'M'} ${p.x} ${p.y}`).join(' '):`M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`;
  return {start,end,control:samples?null:control,samples,arrow,lineWidth,unit,path:shaft+head,shaft,head};
}
export function quickHandles(stroke:Pick<DrawingStroke,'points'|'quickShape'>):DrawingPoint[] {
  if(stroke.quickShape!=='rectangle') return stroke.points;
  const [a,b]=stroke.points;
  return [a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}];
}
export function quickHandleIndices(stroke:Pick<DrawingStroke,'points'|'quickShape'|'quickPath'>):number[] {
  const handles=quickHandles(stroke),last=handles.length-1;
  const candidates=stroke.quickShape==='rectangle'?handles.map((_,i)=>i):stroke.quickPath==='freehand'?[0,last]:[0,1,last];
  return [...new Set(candidates)].filter((index,i,indices)=>handles[index] && !indices.slice(0,i).some(prior=>handles[prior] && Math.hypot(handles[prior].x-handles[index].x,handles[prior].y-handles[index].y)<1e-6));
}
export function moveQuickHandle(stroke:DrawingStroke,index:number,point:DrawingPoint):DrawingPoint[] {
  if(stroke.quickShape!=='rectangle') {
    if(stroke.quickPath==='freehand') {
      const dx=point.x-stroke.points[index].x,dy=point.y-stroke.points[index].y,last=stroke.points.length-1;
      return stroke.points.map((p,i)=>{const weight=index===0?1-i/last:i/last;return {x:p.x+dx*weight,y:p.y+dy*weight};});
    }
    if(index===1)return stroke.points.map((p,i)=>i===index?point:p);
    const dx=point.x-stroke.points[index].x,dy=point.y-stroke.points[index].y;
    // Keep the opposite endpoint pinned. Moving the midpoint by half the
    // endpoint delta preserves its bend relative to the chord midpoint.
    return stroke.points.map((p,i)=>i===index?point:i===1?
      {...p,x:Math.max(0,Math.min(100,p.x+dx/2)),y:Math.max(0,Math.min(100,p.y+dy/2))}:p);
  }
  const [a,b]=stroke.points;
  return index===0?[point,b]:index===2?[a,point]:index===1?[{x:a.x,y:point.y},{x:point.x,y:b.y}]:[{x:point.x,y:a.y},{x:b.x,y:point.y}];
}
export function translateQuickPoints(points:DrawingPoint[],dx:number,dy:number) {
  const x=Math.max(-Math.min(...points.map(p=>p.x)),Math.min(100-Math.max(...points.map(p=>p.x)),dx));
  const y=Math.max(-Math.min(...points.map(p=>p.y)),Math.min(100-Math.max(...points.map(p=>p.y)),dy));
  return points.map(p=>({x:p.x+x,y:p.y+y}));
}
export function hitQuickShape(stroke:DrawingStroke,point:DrawingPoint,width:number,height:number,scale:number,radius=12):boolean {
  const g=quickGeometry(stroke,width,height,scale),p={x:point.x/100*width,y:point.y/100*height};
  const distance=(a:DrawingPoint,b:DrawingPoint)=>{
    const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)<=radius+g.lineWidth/2;
  };
  if(g.samples) return g.samples.slice(1).some((b,i)=>distance(g.samples![i],b)) || g.arrow.slice(1).some((b,i)=>distance(g.arrow[i],b));
  if(!g.control) {
    const [a,b]=[g.start,g.end],corners=[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y},a];
    return corners.slice(1).some((b,i)=>distance(corners[i],b));
  }
  let previous=g.start;
  for(let i=1;i<=48;i++) {
    const t=i/48,u=1-t,current={x:u*u*g.start.x+2*u*t*g.control.x+t*t*g.end.x,y:u*u*g.start.y+2*u*t*g.control.y+t*t*g.end.y};
    if(distance(previous,current)) return true;previous=current;
  }
  return g.arrow.slice(1).some((b,i)=>distance(g.arrow[i],b));
}
/** Canvas exports replay the exact same curve/arrow geometry as the SVG overlay. */
export function drawQuickShape(ctx:CanvasRenderingContext2D,stroke:DrawingStroke,width:number,height:number,scale:number) {
  const g=quickGeometry(stroke,width,height,scale);
  ctx.lineJoin=stroke.quickShape==='rectangle'?'miter':'round';ctx.lineCap=stroke.quickShape==='rectangle'?'butt':'round';
  ctx.lineWidth=g.lineWidth;ctx.setLineDash(stroke.dashStyle==='dashed'?[6*g.unit,4*g.unit]:[]);
  ctx.beginPath();ctx.moveTo(g.start.x,g.start.y);
  if(g.samples)g.samples.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));
  else if(g.control) ctx.quadraticCurveTo(g.control.x,g.control.y,g.end.x,g.end.y);
  else {ctx.lineTo(g.end.x,g.start.y);ctx.lineTo(g.end.x,g.end.y);ctx.lineTo(g.start.x,g.end.y);ctx.closePath();}
  ctx.stroke();
  if(g.arrow.length) {
    ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(g.arrow[0].x,g.arrow[0].y);ctx.lineTo(g.arrow[1].x,g.arrow[1].y);ctx.lineTo(g.arrow[2].x,g.arrow[2].y);ctx.stroke();
  }
}

/** Fit the visible shaft and head, including round stroke caps, into the paper. */
export function fitQuickShape(stroke:DrawingStroke,width:number,height:number,scale:number):DrawingStroke {
  let result=stroke;
  for(let pass=0;pass<3;pass++) {
    const g=quickGeometry(result,width,height,scale),points=[g.start,g.end,...g.arrow,...(g.samples || [])];
    if(g.control)for(let i=1;i<48;i++){const t=i/48,u=1-t;points.push({x:u*u*g.start.x+2*u*t*g.control.x+t*t*g.end.x,y:u*u*g.start.y+2*u*t*g.control.y+t*t*g.end.y});}
    const pad=g.lineWidth/2,left=Math.min(...points.map(p=>p.x))-pad,right=Math.max(...points.map(p=>p.x))+pad;
    const top=Math.min(...points.map(p=>p.y))-pad,bottom=Math.max(...points.map(p=>p.y))+pad;
    const ratio=Math.min(1,Math.max(1,width-2*pad)/Math.max(1,right-left),Math.max(1,height-2*pad)/Math.max(1,bottom-top));
    const dx=Math.max(0,-left)-Math.max(0,right-width),dy=Math.max(0,-top)-Math.max(0,bottom-height);
    if(ratio===1 && Math.abs(dx)+Math.abs(dy)<.001)return result;
    result={...result,points:result.points.map(p=>({x:((p.x/100*width-left)*ratio+Math.max(pad,left+dx))/width*100,y:((p.y/100*height-top)*ratio+Math.max(pad,top+dy))/height*100}))};
  }
  return result;
}
