/** Measure ink, not the deliberately oversized transparent pointer targets. */
export type ScreenBounds={left:number;top:number;right:number;bottom:number;width:number;height:number};
export function unionBounds(rects:ReadonlyArray<Pick<ScreenBounds,'left'|'top'|'right'|'bottom'>>):ScreenBounds|null {
  if(!rects.length)return null;
  const left=Math.min(...rects.map(r=>r.left)),top=Math.min(...rects.map(r=>r.top));
  const right=Math.max(...rects.map(r=>r.right)),bottom=Math.max(...rects.map(r=>r.bottom));
  return {left,top,right,bottom,width:right-left,height:bottom-top};
}
export function annotationInkElements(element:Element):Element[] {
  if(element instanceof element.ownerDocument.defaultView!.SVGElement) {
    const paths=element.matches('path')?[element]:Array.from(element.querySelectorAll('path'));
    return paths.filter(path=>{
      const style=path.ownerDocument.defaultView!.getComputedStyle(path);
      return style.display!=='none' && (path.getAttribute('stroke') || style.stroke)!=='transparent' &&
        (path.getAttribute('stroke') || style.stroke)!=='none';
    });
  }
  // Native CSS zoom changes the paper's visual bounds independently of its wrapper.
  return [element.querySelector('[data-note-paper],[data-sticky-note-icon]') || element];
}
function screenStrokeRatio(path:SVGGraphicsElement,style:CSSStyleDeclaration):number {
  if((path.getAttribute('vector-effect') || style.vectorEffect)==='non-scaling-stroke') {
    // SVG vector-effect removes viewBox scaling, but not an outer live CSS pinch.
    const svg=path.ownerSVGElement;
    return svg && svg.clientWidth>0?svg.getBoundingClientRect().width/svg.clientWidth:1;
  }
  const matrix=path.getScreenCTM?.();
  return matrix?Math.max(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d)):1;
}
export function annotationInkBounds(elements:Element[]):ScreenBounds|null {
  const rects=elements.flatMap(element=>annotationInkElements(element).map(ink=>{
    let rect=ink.getBoundingClientRect();
    // Browser path client rects may include conservative stroke/miter padding.
    // Start from SVG geometry, then add the actual visible stroke exactly once.
    if(ink.tagName.toLowerCase()==='path') {
      const path=ink as SVGGraphicsElement,matrix=path.getScreenCTM?.();
      if(matrix && path.getBBox){const b=path.getBBox();const corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]].map(([x,y])=>({left:matrix.a*x+matrix.c*y+matrix.e,top:matrix.b*x+matrix.d*y+matrix.f}));
        const bounds=unionBounds(corners.map(p=>({...p,right:p.left,bottom:p.top})));if(bounds)rect={...rect,...bounds};}
    }
    if(!rect.width && !rect.height)return null;
    let pad=0;
    if(ink.tagName.toLowerCase()==='path') {
      const path=ink as SVGGraphicsElement,style=ink.ownerDocument.defaultView!.getComputedStyle(ink);
      const ratio=screenStrokeRatio(path,style);
      pad=Number.parseFloat(ink.getAttribute('stroke-width') || style.strokeWidth || '0')*ratio/2;
    }
    return {left:rect.left-pad,top:rect.top-pad,right:rect.right+pad,bottom:rect.bottom+pad};
  }).filter((r):r is NonNullable<typeof r>=>!!r));
  return unionBounds(rects);
}
export function intersectsBounds(a:Pick<ScreenBounds,'left'|'top'|'right'|'bottom'>,b:Pick<ScreenBounds,'left'|'top'|'right'|'bottom'>):boolean {
  return a.left<=b.right && a.right>=b.left && a.top<=b.bottom && a.bottom>=b.top;
}
/** The scrolling document column, not the app header or the neighbouring PDF. */
export function annotationViewLimits(anchor:Element,withinPage=true):ScreenBounds {
  const page=withinPage?anchor.closest('[data-page-container]')?.getBoundingClientRect():undefined;
  const view=anchor.closest('.pdf-viewport-container')?.getBoundingClientRect();
  const column=anchor.closest('[data-workspace-doc]');
  const columnHeader=column?.querySelector('[data-document-tabs]')?.getBoundingClientRect();
  const header=anchor.ownerDocument.getElementById('app-header')?.getBoundingClientRect();
  const win=anchor.ownerDocument.defaultView!;
  const left=Math.max(4,view?.left || 0,page?.left || 0),right=Math.min(win.innerWidth-4,view?.right ?? win.innerWidth,page?.right ?? win.innerWidth);
  const top=Math.max(4,view?.top || 0,header?.bottom || 0,columnHeader?.bottom || 0,page?.top || 0);
  const bottom=Math.min(win.innerHeight-4,view?.bottom ?? win.innerHeight,page?.bottom ?? win.innerHeight);
  return {left,right,top,bottom,width:Math.max(1,right-left),height:Math.max(1,bottom-top)};
}
export function clipAnnotationFrame(frame:HTMLElement,limits:ScreenBounds):void {
  const r=frame.getBoundingClientRect();
  frame.style.clipPath=`inset(${Math.max(-12,limits.top-r.top)}px ${Math.max(-12,r.right-limits.right)}px ${Math.max(-12,r.bottom-limits.bottom)}px ${Math.max(-12,limits.left-r.left)}px)`;
}

/** A curve's empty bounding-box corners are not selectable ink. */
export function annotationIntersectsRegion(elements:Element[],region:Pick<ScreenBounds,'left'|'top'|'right'|'bottom'>):boolean {
  return elements.some(element=>annotationInkElements(element).some(ink=>{
    const bounds=annotationInkBounds([ink]);
    if(!bounds || !intersectsBounds(region,bounds))return false;
    const path=ink as SVGPathElement;
    if(ink.tagName.toLowerCase()!=='path' || !path.getTotalLength || !path.getScreenCTM)return true;
    const matrix=path.getScreenCTM();if(!matrix)return false;
    const style=ink.ownerDocument.defaultView!.getComputedStyle(ink);
    const ratio=screenStrokeRatio(path,style);
    const pad=Number.parseFloat(ink.getAttribute('stroke-width') || style.strokeWidth || '0')*ratio/2;
    const r={left:region.left-pad,right:region.right+pad,top:region.top-pad,bottom:region.bottom+pad};
    const length=path.getTotalLength(),steps=Math.max(2,Math.min(600,Math.ceil((bounds.width+bounds.height)/3)));
    const screen=(distance:number)=>{const p=path.getPointAtLength(distance);return {x:matrix.a*p.x+matrix.c*p.y+matrix.e,y:matrix.b*p.x+matrix.d*p.y+matrix.f};};
    const inside=(p:{x:number;y:number})=>p.x>=r.left && p.x<=r.right && p.y>=r.top && p.y<=r.bottom;
    let previous=screen(0);if(inside(previous))return true;
    for(let i=1;i<=steps;i++) {
      const next=screen(length*i/steps);
      let low=0,high=1;
      for(const [start,delta,min,max] of [[previous.x,next.x-previous.x,r.left,r.right],[previous.y,next.y-previous.y,r.top,r.bottom]]) {
        if(Math.abs(delta)<1e-9) {if(start<min || start>max)high=-1;}
        else {const a=(min-start)/delta,b=(max-start)/delta;low=Math.max(low,Math.min(a,b));high=Math.min(high,Math.max(a,b));}
      }
      if(low<=high)return true;
      previous=next;
    }
    const fill=ink.getAttribute('fill') || style.fill;
    if(fill && fill!=='none' && fill!=='transparent' && path.isPointInFill) {
      const inverse=matrix.inverse(),x=(region.left+region.right)/2,y=(region.top+region.bottom)/2;
      const point=path.ownerSVGElement!.createSVGPoint();point.x=inverse.a*x+inverse.c*y+inverse.e;point.y=inverse.b*x+inverse.d*y+inverse.f;
      return path.isPointInFill(point);
    }
    return false;
  }));
}
