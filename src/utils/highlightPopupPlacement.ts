import {overlaysOverlap,placeOverlayNear,type OverlayRect} from './overlayPlacement';

export type NoteSide = 'above' | 'below';
export type HighlightPreviewPlan={id:string;owner:OverlayRect;icon:OverlayRect;side:NoteSide;dock?:NoteSide;unit:number;sizes:(OverlayRect & {minimumHeight:number})[]};
const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(Math.max(min,max),value));

/** A reading popup owns a fixed footprint in PDF coordinates. Zoom only
 * projects that footprint; it never runs the placement search again. Above
 * reference size the UI grows gently inside its footprint, toward its icon.
 * Being a subset preserves page bounds and all collision guarantees. */
export function projectHighlightPreview(rect:OverlayRect,icon:OverlayRect,paper:{left:number;top:number},viewScale:number,panelScale:number,size?:{width:number;height:number}):OverlayRect {
 const scale=Math.min(viewScale,panelScale),width=size?.width ?? rect.width*scale,height=size?.height ?? rect.height*scale;
 const ax=clamp((icon.left+icon.width/2-rect.left)/Math.max(1,rect.width),0,1);
 const ay=clamp((icon.top+icon.height/2-rect.top)/Math.max(1,rect.height),0,1);
 return {left:paper.left+rect.left*viewScale+(rect.width*viewScale-width)*ax,
  top:paper.top+rect.top*viewScale+(rect.height*viewScale-height)*ay,width,height};
}

/** A page layout is a function of current document geometry and content only.
 * A bounded search can compact an earlier note to leave room for its neighbour,
 * without feeding rendered positions/sizes back into the next zoom frame. */
export function layoutHighlightPreviews(input:HighlightPreviewPlan[],page:OverlayRect,fixed:OverlayRect[],viewScale=1):Map<string,OverlayRect> {
 if(viewScale<1){
  const exact=(n:number)=>Math.round(n*1e6)/1e6;
  const rect=(r:OverlayRect)=>({left:exact((r.left-page.left)/viewScale),top:exact((r.top-page.top)/viewScale),width:exact(r.width/viewScale),height:exact(r.height/viewScale)});
  const canonical=layoutHighlightPreviews(input.map(p=>({...p,owner:rect(p.owner),icon:rect(p.icon),unit:exact(p.unit/viewScale),sizes:p.sizes.map(s=>({...rect(s),minimumHeight:exact(s.minimumHeight/viewScale)}))})),{left:0,top:0,width:exact(page.width/viewScale),height:exact(page.height/viewScale)},fixed.map(rect));
  return new Map([...canonical].map(([id,r])=>[id,{left:page.left+r.left*viewScale,top:page.top+r.top*viewScale,width:r.width*viewScale,height:r.height*viewScale}]));
 }
 const panels=[...input].sort((a,b)=>a.owner.top-b.owner.top || a.owner.left-b.owner.left || a.id.localeCompare(b.id));
 const distance=(a:OverlayRect,b:OverlayRect)=>Math.hypot(Math.max(a.left-b.left-b.width,b.left-a.left-a.width,0),Math.max(a.top-b.top-b.height,b.top-a.top-a.height,0));
 type Beam={rects:OverlayRect[];score:number};
 let beam:Beam[]=[{rects:[],score:0}];
 for(const panel of panels){
  const region=highlightOwnerLane(panel.owner,panels.filter(p=>p!==panel).map(p=>p.owner),page);
  const minimum=Math.min(...panel.sizes.map(s=>s.minimumHeight)),bleed=32*panel.unit;
  // Choose the attachment from the owner's normalized page position. It does
  // not change when another size happens to score better in a zoom frame.
  const above=panel.dock?panel.dock==='above':(panel.owner.top+panel.owner.height/2-page.top)/page.height>.8;
  const edge=above?panel.owner.top-2:panel.owner.top+panel.owner.height+2;
  const top=Math.max(page.top,Math.min(region.top-bleed,above?edge-minimum:region.top));
  const bottom=Math.min(page.top+page.height,Math.max(region.top+region.height+bleed,above?region.top:edge+minimum));
  const lane=bottom-top>=minimum?{...page,top,height:bottom-top}:page;
  const sizes=panel.sizes.filter(s=>s.minimumHeight<=lane.height).map(s=>({...s,height:Math.min(s.height,lane.height)}));
  const next:Beam[]=[];
  for(const path of beam){
   const obstacles=[...fixed,...path.rects].filter(o=>overlaysOverlap(o,lane,2)),last=path.rects.at(-1);
   const range={min:Math.max(lane.top,last?last.top+1:lane.top),max:lane.top+lane.height-minimum};
   const candidates=(sizes.length?sizes:panel.sizes).flatMap(size=>readableCandidates(panel.icon,[size],lane,obstacles,above?'above':'below',panel.unit,
    {left:panel.icon.left+panel.icon.width-size.width,top:above?edge-size.height:edge},minimum,range,1));
   const seen=new Set<string>();
   const ranked=candidates.filter(r=>{
    const key=[r.left,r.top,r.width,r.height].join(':');
    if(seen.has(key) || (last && r.top<=last.top) || obstacles.some(o=>overlaysOverlap(r,o)))return false;
    seen.add(key);return true;
   }).map(r=>{
    const ideal=panel.sizes[0],offSide=above?r.top+r.height>edge+.01:r.top<edge-.01;
    const attachmentGap=Math.abs((above?r.top+r.height:r.top)-edge);
    // A legal lateral slot beside the icon outranks a distant slot below a
    // different heading. Dock preference is secondary to owner proximity.
    return {r,score:distance(r,panel.icon)/panel.unit*8+Math.min(attachmentGap/panel.unit,40)*.25+Math.abs(1-r.width/ideal.width)*24+Math.max(0,1-r.height/ideal.height)*48+(offSide?4:0)};
   }).sort((a,b)=>a.score-b.score || a.r.top-b.r.top || a.r.left-b.r.left || b.r.width-a.r.width || b.r.height-a.r.height);
   // Keep alternatives for every width, rather than letting identical wide
   // poses crowd compact choices out of the search.
   const widths=new Set<number>(),choices=ranked.filter((c,i)=>{const first=!widths.has(c.r.width);widths.add(c.r.width);return i<8 || first;});
   for(const {r,score} of choices)next.push({rects:[...path.rects,r],score:path.score+score});
  }
  if(!next.length){
   const path=beam[0],last=path.rects.at(-1);
   const r=placeReadableHighlightPopup(panel.icon,panel.sizes,page,[...fixed,...path.rects],panel.side,panel.unit,undefined,minimum,last?{min:last.top+1,max:page.top+page.height-minimum}:undefined);
   next.push({rects:[...path.rects,r],score:path.score+1e9});
  }
  beam=next.sort((a,b)=>a.score-b.score).slice(0,16);
 }
 return new Map(panels.map((p,i)=>[p.id,beam[0].rects[i]]));
}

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
export function placeHighlightToolbar(rects:OverlayRect[],size:{width:number;height:number},page:OverlayRect,obstacles:OverlayRect[],gap:number,minimumHeight=84*gap/10,viewScale=1):OverlayRect {
  if(viewScale<1){
    const rect=(r:OverlayRect)=>({left:(r.left-page.left)/viewScale,top:(r.top-page.top)/viewScale,width:r.width/viewScale,height:r.height/viewScale});
    const r=placeHighlightToolbar(rects.map(rect),{width:size.width/viewScale,height:size.height/viewScale},{left:0,top:0,width:page.width/viewScale,height:page.height/viewScale},obstacles.map(rect),gap/viewScale,minimumHeight/viewScale);
    return {left:page.left+r.left*viewScale,top:page.top+r.top*viewScale,width:r.width*viewScale,height:r.height*viewScale};
  }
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
 const candidates=readableCandidates(icon,sizes,bounds,obstacles,side,unit,preferred,minimumHeight,topRange,gap);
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

function readableCandidates(icon:OverlayRect,sizes:(OverlayRect & {minimumHeight?:number})[],bounds:OverlayRect,obstacles:OverlayRect[],side:NoteSide,unit:number,preferred:{left:number;top:number}|undefined,minimumHeight:number,topRange:{min:number;max:number}|undefined,gap:number) {
 return sizes.flatMap(size=>{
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
   const localXs=[icon.left+icon.width+gap,icon.left-width-gap,icon.left+icon.width-width];
   const localYs=[icon.top,icon.top-height-gap,icon.top+icon.height+gap,bounds.top,bounds.top+bounds.height-height,
    ...obstacles.flatMap(o=>[o.top-height-gap,o.top+o.height+gap])];
   return [...localXs.flatMap(x=>localYs.map(y=>at(x,y))),at(target.left,target.top),at(target.left,icon.top+icon.height+gap),
    at(bounds.left,bounds.top),at(bounds.left+bounds.width-width,bounds.top),at(bounds.left,bounds.top+bounds.height-height),at(bounds.left+bounds.width-width,bounds.top+bounds.height-height),
    ...obstacles.flatMap(o=>[at(o.left-width-gap,target.top),at(o.left+o.width+gap,target.top),at(target.left,o.top-height-gap),at(target.left,o.top+o.height+gap),
      at(o.left-width-gap,icon.top),at(o.left+o.width+gap,icon.top),
      at(o.left-width-gap,icon.top+icon.height+gap),at(o.left+o.width+gap,icon.top+icon.height+gap),
      at(o.left-width-gap,icon.top-height-gap),at(o.left+o.width+gap,icon.top-height-gap),at(icon.left+icon.width-width,o.top-height-gap),at(icon.left+icon.width-width,o.top+o.height+gap)])];
  });
 });
}
