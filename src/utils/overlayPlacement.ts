export type OverlayRect={left:number;top:number;width:number;height:number};
const right=(r:OverlayRect)=>r.left+r.width,bottom=(r:OverlayRect)=>r.top+r.height;
export function overlaysOverlap(a:OverlayRect,b:OverlayRect,gap=0){return a.left<right(b)+gap && right(a)+gap>b.left && a.top<bottom(b)+gap && bottom(a)+gap>b.top;}
/** Search all free sides, keeping the icon (first obstacle) accessible. Popup
 * cards may wrap/shrink when no full-sized card fits near the anchor. */
export function placeOverlayNear(anchor:OverlayRect,size:{width:number;height:number},limits:OverlayRect,obstacles:OverlayRect[],preferred?:{left:number;top:number},gap=5,allowResize=false,minimum={width:120,height:40}):OverlayRect {
 const width=Math.min(size.width,limits.width),height=Math.min(size.height,limits.height);
 const sizes=[{width,height}];
 if(allowResize)for(const o of obstacles){
  for(const available of [o.left-limits.left-gap,right(limits)-right(o)-gap])if(available>=Math.min(minimum.width,width))sizes.push({width:Math.min(width,available),height});
  for(const available of [o.top-limits.top-gap,bottom(limits)-bottom(o)-gap])if(available>=Math.min(minimum.height,height))sizes.push({width,height:Math.min(height,available)});
 }
 const candidates=sizes.flatMap(size=>{
  const {width,height}=size,clampX=(x:number)=>Math.max(limits.left,Math.min(right(limits)-width,x)),clampY=(y:number)=>Math.max(limits.top,Math.min(bottom(limits)-height,y));
  const xs=[limits.left,right(limits)-width,anchor.left,anchor.left+(anchor.width-width)/2,right(anchor)-width,...obstacles.flatMap(o=>[o.left-width-gap,right(o)+gap])];
  const ys=[limits.top,bottom(limits)-height,anchor.top,anchor.top+(anchor.height-height)/2,bottom(anchor)-height,...obstacles.flatMap(o=>[o.top-height-gap,bottom(o)+gap])];
  if(preferred){xs.push(preferred.left);ys.push(preferred.top);}
  return xs.flatMap(x=>ys.map(y=>({left:clampX(x),top:clampY(y),width,height})));
 });
 const quarter=(value:number)=>Math.round(value*4)/4;
 const score=(r:OverlayRect)=>{
  const overlap=obstacles.reduce((sum,o,index)=>sum+Math.max(0,Math.min(right(r),right(o)+gap)-Math.max(r.left,o.left-gap))*Math.max(0,Math.min(bottom(r),bottom(o)+gap)-Math.max(r.top,o.top-gap))*(index===0?1000:1),0);
  const distance=preferred?Math.hypot(r.left-preferred.left,r.top-preferred.top):Math.hypot(Math.max(anchor.left-right(r),r.left-right(anchor),0),Math.max(anchor.top-bottom(r),r.top-bottom(anchor),0));
  const loss=1-r.width*r.height/Math.max(1,width*height);
  return overlap*1e6+quarter(distance)*100+loss*(preferred?100000:3000)+quarter(Math.hypot(r.left+r.width/2-anchor.left-anchor.width/2,r.top+r.height/2-anchor.top-anchor.height/2));
 };
 return candidates.sort((a,b)=>score(a)-score(b))[0];
}
