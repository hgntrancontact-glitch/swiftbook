import {overlaysOverlap,placeOverlayNear,type OverlayRect} from './overlayPlacement';

export type NoteSide = 'above' | 'below';
const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(Math.max(min,max),value));

/** Reserve space by the owners' document positions, never by other popups'
 * last rendered positions. These boundaries move continuously with the page. */
export function highlightOwnerLane(owner:OverlayRect,peers:OverlayRect[],page:OverlayRect):OverlayRect {
 const center=owner.top+owner.height/2;
 let top=page.top,bottom=page.top+page.height;
 for(const peer of peers){
  const y=peer.top+peer.height/2;
  if(y<center-.01)top=Math.max(top,(center+y)/2);
  else if(y>center+.01)bottom=Math.min(bottom,(center+y)/2);
 }
 top=clamp(top,page.top,page.top+page.height);bottom=clamp(bottom,top,page.top+page.height);
 return {...page,top,height:bottom-top};
}

/** The icon owns the side. Lack of room changes the card size, never its side. */
export function highlightPopupRoom(icon:OverlayRect, bounds:OverlayRect, side:NoteSide, gap:number) {
  return Math.max(1, side==='above' ? icon.top-gap-bounds.top : bounds.top+bounds.height-icon.top-icon.height-gap);
}

export function placeHighlightPopup(icon:OverlayRect, size:{width:number;height:number}, bounds:OverlayRect,
  side:NoteSide, gap:number, preferred?:{left:number;top:number}):OverlayRect {
  const width=Math.min(size.width,Math.max(1,bounds.width));
  const height=Math.min(size.height,highlightPopupRoom(icon,bounds,side,gap));
  const adjacent=side==='above'?icon.top-gap-height:icon.top+icon.height+gap;
  return {width,height,
    left:clamp(preferred?.left ?? icon.left+icon.width-width,bounds.left,bounds.left+bounds.width-width),
    top:side==='above'?clamp(preferred?.top ?? adjacent,Math.min(bounds.top,adjacent),adjacent):
      clamp(preferred?.top ?? adjacent,adjacent,bounds.top+bounds.height-height)};
}

/** Keep the same text layout while the paper becomes narrow during zoom-out. */
export function highlightPopupScale(uiScale:number, width:number, availableWidth:number) {
  return Math.min(uiScale,Math.max(1,availableWidth)/Math.max(1,width));
}

/** Reading order comes from geometry, not PDF text-stream/DOM order. */
export function highlightEdgeRows(rects:Array<OverlayRect>) {
  const sorted=[...rects].sort((a,b)=>a.top-b.top || a.left-b.left);
  const row=(at:OverlayRect)=>{
    const parts=sorted.filter(r=>Math.abs(r.top-at.top)<=Math.max(1,Math.min(r.height,at.height)*.4));
    const left=Math.min(...parts.map(r=>r.left)),top=Math.min(...parts.map(r=>r.top));
    return {left,top,width:Math.max(...parts.map(r=>r.left+r.width))-left,height:Math.max(...parts.map(r=>r.top+r.height))-top};
  };
  return {first:row(sorted[0]),last:row(sorted[sorted.length-1])};
}

export function highlightRows(rects:OverlayRect[]) {
  const remaining=[...rects],rows:OverlayRect[]=[];
  while(remaining.length){const row=highlightEdgeRows(remaining).first;rows.push(row);
    for(let i=remaining.length-1;i>=0;i--)if(Math.abs(remaining[i].top-row.top)<=Math.max(1,Math.min(remaining[i].height,row.height)*.4))remaining.splice(i,1);
  }
  return rows;
}

/** Prefer below-left, even for a left-hand icon. Only try another line when
 * the actual toolbar cannot fit there without covering ink or another panel. */
export function placeHighlightToolbar(rects:OverlayRect[],size:{width:number;height:number},page:OverlayRect,obstacles:OverlayRect[],gap:number,minimumHeight=84*gap/10) {
  const rows=highlightRows(rects),last=rows.at(-1)!;
  const width=Math.min(size.width,page.width),height=Math.min(size.height,page.height);
  const candidate=(x:number,y:number)=>({left:clamp(x,page.left,page.left+page.width-width),top:y,width,height});
  const preferred=candidate(last.left,last.top+last.height+gap);
  const fits=(r:OverlayRect)=>r.top>=page.top && r.top+r.height<=page.top+page.height && ![...rects,...obstacles].some(o=>overlaysOverlap(r,o,4));
  if(fits(preferred))return preferred;
  for(const row of [...rows].reverse()){
    const beside=candidate(row.left+row.width+gap,row.top+row.height+gap);
    if(fits(beside))return beside;
  }
  return placeOverlayNear(last,{width,height},page,[...obstacles,...rects],preferred,4,true,{width,height:minimumHeight});
}

/** A drop can change the popup's page, but only a strict majority transfers it.
 * Never use the visible viewport or a union of pages as a placement boundary. */
export function highlightPopupDropPage<T extends OverlayRect>(popup:OverlayRect,current:T,pages:T[]):T {
  const area=Math.max(1,popup.width*popup.height);
  return pages.find(p=>Math.max(0,Math.min(p.left+p.width,popup.left+popup.width)-Math.max(p.left,popup.left))*
    Math.max(0,Math.min(p.top+p.height,popup.top+popup.height)-Math.max(p.top,popup.top))/area>.5) || current;
}

/** Keep readable UI and search near the owner before sacrificing proximity.
 * Header/footer stay intact; only the body loses height and becomes scrollable. */
export function placeReadableHighlightPopup(icon:OverlayRect,sizes:(OverlayRect & {minimumHeight?:number})[],bounds:OverlayRect,obstacles:OverlayRect[],side:NoteSide,unit:number,preferred?:{left:number;top:number},minimumHeight=112*unit,topRange?:{min:number;max:number},gap=6*unit) {
 const distance=(a:OverlayRect,b:OverlayRect)=>Math.hypot(Math.max(a.left-b.left-b.width,b.left-a.left-a.width,0),Math.max(a.top-b.top-b.height,b.top-a.top-a.height,0));
 const candidates=sizes.flatMap(size=>{
  const minHeight=Math.min(size.minimumHeight ?? minimumHeight,bounds.height);
  const room=highlightPopupRoom(icon,bounds,side,gap);
  const desiredHeight=Math.max(minHeight,Math.min(size.height,bounds.height));
  const heights=[desiredHeight,Math.max(minHeight,Math.min(desiredHeight,room)),Math.max(minHeight,Math.min(desiredHeight,128*unit)),minHeight];
  return [...new Set(heights)].flatMap(height=>{
   const width=Math.min(size.width,bounds.width);height=Math.min(height,bounds.height);
   const target=preferred || {left:icon.left+icon.width-width,top:side==='above'?icon.top-gap-height:icon.top+icon.height+gap};
   const at=(left:number,top:number)=>({left:clamp(left,bounds.left,bounds.left+bounds.width-width),top:clamp(top,Math.min(bounds.top+bounds.height-height,Math.max(bounds.top,topRange?.min ?? bounds.top)),Math.min(bounds.top+bounds.height-height,topRange?.max ?? bounds.top+bounds.height-height)),width,height});
   // Search obstacle edges directly. A Cartesian grid for every width/height
   // made several pinned notes stall a live zoom frame for seconds.
   return [at(target.left,target.top),at(icon.left+icon.width+gap,icon.top),at(icon.left-width-gap,icon.top),at(target.left,icon.top+icon.height+gap),
    at(bounds.left,bounds.top),at(bounds.left+bounds.width-width,bounds.top),at(bounds.left,bounds.top+bounds.height-height),at(bounds.left+bounds.width-width,bounds.top+bounds.height-height),
    ...obstacles.flatMap(o=>[at(o.left-width-gap,target.top),at(o.left+o.width+gap,target.top),at(target.left,o.top-height-gap),at(target.left,o.top+o.height+gap),
      at(o.left-width-gap,icon.top),at(o.left+o.width+gap,icon.top),
      at(o.left-width-gap,icon.top+icon.height+gap),at(o.left+o.width+gap,icon.top+icon.height+gap),
      at(o.left-width-gap,icon.top-height-gap),at(o.left+o.width+gap,icon.top-height-gap),at(icon.left+icon.width-width,o.top-height-gap),at(icon.left+icon.width-width,o.top+o.height+gap)])];
  });
 });
 const desired=sizes[0];
 const score=(r:OverlayRect)=>{
  const collision=obstacles.reduce((sum,o)=>sum+Math.max(0,Math.min(r.left+r.width,o.left+o.width)-Math.max(r.left,o.left))*Math.max(0,Math.min(r.top+r.height,o.top+o.height)-Math.max(r.top,o.top)),0);
  const offSide=side==='above'?r.top+r.height>icon.top:r.top<icon.top+icon.height;
  const sizeLoss=Math.max(0,1-r.height/Math.max(1,desired.height));
  return collision*1e7+(preferred?Math.hypot(r.left-preferred.left,3*(r.top-preferred.top)):distance(r,icon))*100+
    (offSide?20:0)+sizeLoss*25+Math.abs(r.width-desired.width)*.03+Math.hypot(r.left+r.width-icon.left-icon.width,r.top+r.height/2-icon.top)*.01;
 };
 return candidates.sort((a,b)=>score(a)-score(b))[0];
}

/** Refit two automatic previews together when keeping the first panel fixed
 * leaves no readable slot for the second. This is a bounded local search. */
export function fitHighlightPair(a:{icon:OverlayRect;rect:OverlayRect;sizes:(OverlayRect & {minimumHeight?:number})[];unit:number;minimum:number},
 b:{icon:OverlayRect;rect:OverlayRect;sizes:(OverlayRect & {minimumHeight?:number})[];unit:number;minimum:number},bounds:OverlayRect,obstacles:OverlayRect[],aFirst:boolean) {
 const distance=(r:OverlayRect,i:OverlayRect)=>Math.hypot(Math.max(r.left-i.left-i.width,i.left-r.left-r.width,0),Math.max(r.top-i.top-i.height,i.top-r.top-r.height,0));
 const candidates=(panel:typeof a)=>{
  const result=new Map<string,OverlayRect>(),gap=4*panel.unit;
  for(const size of panel.sizes)for(const height of new Set([Math.max(size.height,size.minimumHeight ?? panel.minimum),size.minimumHeight ?? panel.minimum])){
   const width=Math.min(size.width,bounds.width),h=Math.min(height,bounds.height);
   const xs=[bounds.left,bounds.left+bounds.width-width,panel.rect.left,panel.icon.left+panel.icon.width+gap,panel.icon.left-width-gap,
     ...obstacles.flatMap(o=>[o.left-width-gap,o.left+o.width+gap])];
   const ys=[bounds.top,bounds.top+bounds.height-h,panel.rect.top,panel.icon.top-h-gap,panel.icon.top+panel.icon.height+gap,
     ...obstacles.flatMap(o=>[o.top-h-gap,o.top+o.height+gap])];
   for(const x of xs)for(const y of ys){
    const r={left:clamp(x,bounds.left,bounds.left+bounds.width-width),top:clamp(y,bounds.top,bounds.top+bounds.height-h),width,height:h};
    if(!obstacles.some(o=>overlaysOverlap(r,o,1)))result.set([r.left,r.top,r.width,r.height].join(':'),r);
   }
  }
  return [...result.values()].map(r=>({r,score:distance(r,panel.icon)/panel.unit+.35*Math.hypot(r.left-panel.rect.left,r.top-panel.rect.top)/panel.unit})).sort((x,y)=>x.score-y.score);
 };
 const firsts=candidates(a).slice(0,40),seconds=candidates(b);
 let best:{a:OverlayRect;b:OverlayRect;score:number}|null=null;
 for(const first of firsts)for(const second of seconds){
  if(best && first.score+second.score>=best.score)break;
  if(overlaysOverlap(first.r,second.r,1) || (aFirst?first.r.top>=second.r.top:first.r.top<=second.r.top))continue;
  best={a:first.r,b:second.r,score:first.score+second.score};break;
 }
 return best;
}
