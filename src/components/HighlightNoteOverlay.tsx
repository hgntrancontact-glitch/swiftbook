import {compactAnnotationPanel,measureAnnotationPanel,projectAnnotationPanel,type AnchoredPanel} from '../utils/annotationPanelSize';
import {overlaysOverlap,type OverlayRect} from '../utils/overlayPlacement';
import {fitHighlightPair,highlightOwnerLane,highlightPopupDropPage,highlightPopupScale,placeReadableHighlightPopup} from '../utils/highlightPopupPlacement';
import { snapUiPixel } from '../utils/annotationSharpness';
import { initialNoteSide, pageNoteGeometry, type PagePoint } from '../utils/pageNoteGeometry';
import { routeAnnotationWheel } from '../utils/annotationWheel';
import { HIGHLIGHT_NOTE_SIZE, HIGHLIGHT_NOTE_ICON_SIZE, HIGHLIGHT_NOTE_GLYPH_SIZE, noteUiZoom, getAnnotationZoom } from '../utils/annotationUi';
import type {HighlightAnnotation} from '../types';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  anchorId: string;
  bottomAnchorId: string;
  side?: 'above'|'below';
  popupScale?: number;
  onSideChange: (side:'above'|'below')=>void;
  scopeId: string;
  owner: string;
  highlightId: string;
  mode: 'auto' | 'pinned' | 'transparent';
  showPopup: boolean;
  onEnter: () => void;
  onLeave: () => void;
  toolbarOpen?: boolean;
  popupFirst?:boolean;
  onPosition?:(layout:NonNullable<HighlightAnnotation['notePopupLayout']>)=>void;
  layout?: HighlightAnnotation['notePopupLayout'];
  onLayoutChange?:(layout:HighlightAnnotation['notePopupLayout'])=>void;
  children: React.ReactNode;
}

let popupOpenOrder=0;
const bodyText=(popup:HTMLElement)=>popup.querySelector('[data-highlight-note-body]')?.textContent || '';

// Page-relative dimensions, calibrated at document zoom 100%.
const ICON_SIZE = HIGHLIGHT_NOTE_ICON_SIZE;
const ICON_GLYPH_SIZE = HIGHLIGHT_NOTE_GLYPH_SIZE;
const POPUP_WIDTH = 236;
const POPUP_GAP = 6;
// Full-page coordinates follow scrolling without refitting to the visible slice.
export function HighlightNoteOverlay({ anchorId, bottomAnchorId, side, popupScale=1, onSideChange, scopeId, owner, highlightId, mode, showPopup, onEnter, onLeave, toolbarOpen=false,popupFirst=false,onPosition, layout, onLayoutChange, children }: Props) {
  const [iconSide,setIconSide]=useState(side || 'above');
  // Keep a stable portal host when a popup is dropped onto another page. Moving
  // this host preserves the editor draft while keeping scrolling fully native.
  const [popupHost]=useState(()=>{const e=document.createElement('div');e.className='absolute inset-0 pointer-events-none z-[91000]';return e;});
  useLayoutEffect(()=>()=>popupHost.remove(),[popupHost]);
  const stable=useRef<(AnchoredPanel & {key:string;page:number})|null>(null);
  const readingSize=useRef<{key:string;width:number;pageWidth:number;pose:AnchoredPanel}|null>(null);
  const cooperative=useRef<{key:string;x:number;y:number;width:number;height:number;pageWidth:number;unit:number}|null>(null);
  const focused=useRef<{x:number;y:number}|null>(null);
  const interactionPending=useRef(false);
  const layoutRef=useRef(layout);
  if(!interactionPending.current)layoutRef.current=layout;
  const interaction=useRef<{pointer:number;corner?:number;x:number;y:number;rect:DOMRect;page:DOMRect;unit:number}|null>(null);
  const callbacks=useRef({onPosition,onLayoutChange});callbacks.current={onPosition,onLayoutChange};
  const settleRef=useRef(false);
  const actualLayout=useRef<HighlightAnnotation['notePopupLayout']>(undefined);
  const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  React.useEffect(()=>()=>{if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
  const moveSide=()=>{
    if(anchorId===bottomAnchorId)return;
    const next=directionRef.current==='above'?'below':'above';
    sideRef.current.side=next;placementRef.current=null;stable.current=null;cooperative.current=null;directionRef.current=next;
    layoutRef.current=undefined;callbacks.current.onLayoutChange?.(undefined);
    setIconSide(next);onSideChange(next);positionRef.current?.();
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const sideRef=useRef({side,onSideChange});
  sideRef.current={side,onSideChange};

  const popupRef = useRef<HTMLDivElement>(null);
  const positionedRef=useRef('');
  const positionRef = useRef<(() => void) | null>(null);
  const bridgeRef = useRef<HTMLDivElement>(null);
  const directionRef = useRef<'above' | 'below'>('above');
  const placementRef = useRef<{direction:'above'|'below'} | null>(null);
  const [portalTarget,setPortalTarget]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=> {
    const scope=document.getElementById(scopeId)?.closest('[data-page-container="true"]') || document;
    const anchor=scope.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    setPortalTarget(anchor?.closest<HTMLElement>('[data-pdf-page-slot="true"]') || null);
  },[anchorId,scopeId]);
  useLayoutEffect(() => {
    const scope = document.getElementById(scopeId)?.closest('[data-page-container="true"]') || document;
    const anchor = scope.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    const bottomAnchor=scope.querySelector<HTMLElement>(`#${CSS.escape(bottomAnchorId)}`) || anchor;
    const icon = iconRef.current;
    if (!anchor || !icon || !portalTarget) return;
    let frame=0;
    const position = () => {
      if(frame) cancelAnimationFrame(frame);frame=0;
      const paper=anchor.closest<HTMLElement>('[data-page-container]')?.getBoundingClientRect();
      const uiZoom=noteUiZoom(getAnnotationZoom(anchor),!!paper && paper.height>paper.width);
      const firstRect=anchor.getBoundingClientRect();
      const lastRect=bottomAnchor!.getBoundingClientRect();
      const slot=portalTarget.getBoundingClientRect();
      const layoutWidth=parseFloat(portalTarget.style.getPropertyValue('--pdf-page-width')) || slot.width;
      const live=slot.width/Math.max(1,layoutWidth);
      const factor=uiZoom/Math.max(.01,live);
      const dpr=window.devicePixelRatio || 1;
      const sized=(pixels:number)=>`${pixels*live}px`;
      const aligned=(point:PagePoint)=>({
        left:`${snapUiPixel(slot.width*point.x/100+point.dx*live,dpr)}px`,
        top:`${snapUiPixel(slot.height*point.y/100+point.dy*live,dpr)}px`,
      });
      const iconSize=ICON_SIZE*factor;
      if(rootRef.current) rootRef.current.dataset.highlightNoteScale=String(factor*live);
      icon.style.width=icon.style.height=icon.style.minWidth=icon.style.maxWidth=sized(iconSize);
      icon.style.borderWidth=sized(2*factor);
      icon.style.boxShadow=`0 ${sized(2*factor)} ${sized(4*factor)} rgba(0,0,0,.16)`;
      const badge=badgeRef.current;
      if(badge) {
        badge.style.width=sized(iconSize);badge.style.height=sized(iconSize);
        badge.style.gap='0px';
      }
      for(const glyph of icon.querySelectorAll('svg'))glyph.style.width=glyph.style.height=sized(ICON_GLYPH_SIZE*factor);
      const popup=popupRef.current;if(!popup)return;
      if(slot.width<=0 || slot.height<=0)return;
      // Freezing a pinned default preview must not convert its icon anchor to
      // a manual page position. Those coordinate systems scale differently.
      const saved=layoutRef.current;
      const custom=saved?.anchorMode==='icon' || (saved?.automatic && !saved.anchorMode)?undefined:saved;
      const ownerPage=anchor.closest<HTMLElement>('[data-page-container]')!;
      const pages=[...((anchor.closest('[data-workspace-doc]') || scope).querySelectorAll<HTMLElement>('[data-page-container]'))];
      const popupPage=pages.find(el=>custom?.pageNumber!==undefined && Number(el.dataset.pageNumber)===custom.pageNumber) || ownerPage;
      const popupPaper=popupPage.getBoundingClientRect();
      const targetSlot=popupPage.closest<HTMLElement>('[data-pdf-page-slot]') || portalTarget;
      if(popupHost.parentElement!==targetSlot)targetSlot.appendChild(popupHost);
      popupHost.dataset.highlightNoteOpen=String(showPopup);
      const bounds={left:popupPaper.left+4,top:popupPaper.top+4,width:Math.max(1,popupPaper.width-8),height:Math.max(1,popupPaper.height-8)};
      const baseUnit=uiZoom*HIGHLIGHT_NOTE_SIZE*popupScale;
      // Fit the UI unit, rather than wrapping the same large text into an ever
      // narrower column at small zooms. The card keeps its layout and its side.
      let unit=highlightPopupScale(baseUnit,180,bounds.width);
      const gap=POPUP_GAP*factor;
      let direction=anchorId===bottomAnchorId?'above':sideRef.current.side || placementRef.current?.direction || directionRef.current;
      if(!placementRef.current) {
        direction=anchorId===bottomAnchorId?'above':sideRef.current.side || initialNoteSide(firstRect.top,lastRect.bottom,bounds.top,bounds.top+bounds.height,(iconSize+gap)*live+80*unit);
        placementRef.current={direction};
        if(!sideRef.current.side || (anchorId===bottomAnchorId && sideRef.current.side!=='above'))sideRef.current.onSideChange(direction);
      }
      if(directionRef.current!==direction)setIconSide(direction);
      directionRef.current=direction;
      unit=interaction.current?.unit || highlightPopupScale(baseUnit,180,bounds.width);
      const end=direction==='above'?anchor:bottomAnchor!;
      popup.dataset.popupOwnerAnchor=anchorId;popup.dataset.popupManual=String(!!custom && !custom.automatic);
      const geometry=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,
        width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},factor,direction==='above',0,0);
      if(badge){Object.assign(badge.style,aligned(geometry.icon));badge.style.visibility='visible';}
      icon.style.visibility='visible';icon.dataset.popupDirection=direction;
      const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
      const iconY=slot.top+slot.height*geometry.icon.y/100+geometry.icon.dy*live;
      const iconBounds={left:iconX,top:iconY,width:iconSize*live,height:iconSize*live};
      icon.style.visibility='visible';if(badge)badge.style.visibility='visible';
      if(!showPopup && !interaction.current){delete popup.dataset.popupOpenOrder;popup.style.visibility='hidden';if(bridgeRef.current)bridgeRef.current.style.visibility='hidden';return;}
      if(!popup.dataset.popupOpenOrder)popup.dataset.popupOpenOrder=String(++popupOpenOrder);
      const card=popup.firstElementChild as HTMLElement|null,inner=card?.firstElementChild as HTMLElement|null;
      popup.dataset.popupUnit=String(unit);popup.dataset.popupBaseUnit=String(baseUnit);
      popup.dataset.popupCompact=String((custom?.width || POPUP_WIDTH)<200);
      popup.style.borderRadius=`${12*unit}px`;popup.style.overflow='visible';
      if(card){
        card.style.zoom='1';card.style.maxWidth='none';
        card.style.setProperty('--highlight-ui-scale',String(unit));
        card.style.setProperty('--panel-ui-scale',String(unit));
      }
      let cardWidth=Math.min(bounds.width,(custom?.width || POPUP_WIDTH)*unit);
      const body=popup.querySelector<HTMLElement>('[data-highlight-note-body]');
      let chrome=48*unit;
      const measure=(width:number)=>{
        popup.style.width=`${width}px`;popup.style.height='';popup.style.maxHeight='none';
        if(card){card.style.width=`${width}px`;card.style.height='';card.style.maxHeight='none';}
        if(inner){inner.style.height='';inner.style.maxHeight='none';}
        const editor=popup.querySelector<HTMLTextAreaElement>('textarea');
        if(editor){editor.style.height='0px';editor.style.height=`${Math.max(80,editor.scrollHeight)}px`;}
        const measured=measureAnnotationPanel(card || popup,body);
        chrome=measured.chrome || chrome;
        return {height:measured.height || 112*unit,minimumHeight:Math.min(bounds.height,chrome+Math.min(measured.content || 36*unit,36*unit))};
      };
      const editing=!!popup.querySelector('[data-note-editing]'),expanded=!!popup.querySelector('[data-note-expanded]');
      const previous=stable.current;
      if(expanded && !focused.current){
        const r=popup.getBoundingClientRect();focused.current={x:(r.left-popupPaper.left)/popupPaper.width,y:(r.top-popupPaper.top)/popupPaper.height};
      }
      if(!expanded)focused.current=null;
      popup.dataset.popupTransient=String(expanded);popupHost.style.zIndex=expanded?'93000':'91000';
      const key=[popupScale,direction,bodyText(popup)].join('|');
      const held=cooperative.current?.key===key && Math.abs(cooperative.current.pageWidth-popupPaper.width)<.5 && Math.abs(cooperative.current.unit-unit)<.001?cooperative.current:null;
      const reuseSize=!expanded && previous?.key===key && !interaction.current;
      const sizes:(OverlayRect & {minimumHeight?:number})[]=reuseSize?
        [{left:0,top:0,width:Math.min(previous.width*unit,bounds.width),height:Math.min(previous.height*unit,bounds.height)}]:
        [...new Set([cardWidth,...(!custom?[Math.min(220*unit,bounds.width),Math.min(320*unit,bounds.width),Math.min(380*unit,bounds.width)]:[])])]
          .map(width=>{const measured=measure(width);return {left:0,top:0,width,minimumHeight:measured.minimumHeight,height:Math.min(custom?Math.max(1,custom.height)*unit:measured.height,320*unit,bounds.height)};});
      if(expanded && !interaction.current){const wide=Math.min((editing?420:320)*unit,bounds.width),measured=measure(wide);sizes.splice(0,sizes.length,{left:0,top:0,width:wide,minimumHeight:measured.minimumHeight,height:Math.min(measured.height,360*unit,bounds.height)});}
      // Keep a real two-line reading area before resorting to scrolling.
      if(reuseSize)sizes[0].minimumHeight=measure(sizes[0].width).minimumHeight;
      let minimumHeight=sizes[0].minimumHeight!;
      for(const size of sizes)size.height=Math.max(size.minimumHeight!,size.height);
      if(held && !expanded && !interaction.current){const width=held.width*unit,measured=measure(width);sizes.splice(0,sizes.length,{left:0,top:0,width,minimumHeight:measured.minimumHeight,height:Math.max(measured.minimumHeight,held.height*unit)});}
      let height=sizes[0].height;
      let preferred=custom?(custom.pageNumber!==undefined?
        {left:popupPaper.left+custom.x*popupPaper.width/100,top:popupPaper.top+custom.y*popupPaper.height/100}:
        custom.anchorX!==undefined && custom.anchorY!==undefined?{left:iconX+custom.anchorX*unit,top:iconY+custom.anchorY*unit}:undefined):undefined;
      if(previous && previous.page===Number(popupPage.dataset.pageNumber || 1) && (!custom || custom.automatic))preferred=projectAnnotationPanel(previous,iconBounds,sizes[0],popupPaper.width);
      const toolbar=document.querySelector<HTMLElement>(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`);
      const toolbarRect=toolbarOpen && toolbar?toolbar.getBoundingClientRect():null;
      const dragging=!!interaction.current;
      const manual=!!custom && !custom.automatic;
      const obstacles=expanded?[]:[iconBounds,...[...document.querySelectorAll<HTMLElement>('[data-highlight-height],[data-highlight-note-icon],[data-highlight-toolbar],[data-highlight-note-popup-frame]')]
        .filter(el=>el!==popup && (!manual || !el.hasAttribute('data-highlight-height')) && el.dataset.popupTransient!=='true' && (!el.hasAttribute('data-highlight-note-popup-frame') || settleRef.current || Number(el.dataset.popupOpenOrder || 0)<Number(popup.dataset.popupOpenOrder)) && !(el===toolbar && popupFirst && !settleRef.current) &&
          (!el.hasAttribute('data-highlight-note-popup-frame') || el.closest<HTMLElement>('[data-highlight-note-open]')?.dataset.highlightNoteOpen==='true'))
        .map(el=>el.getBoundingClientRect())
        .filter(r=>r.width>0 && r.height>0 && r.right>bounds.left && r.left<bounds.left+bounds.width && r.bottom>bounds.top && r.top<bounds.top+bounds.height)]
        .map(r=>({left:r.left-1,top:r.top-1,width:r.width+2,height:r.height+2}));
      if(reuseSize && previous && !manual && !expanded && (Math.abs(previous.pageWidth-popupPaper.width)>.5 || Math.abs(previous.unit-unit)>.001)){
        // The old width may no longer fit between two badges even though the
        // projected anchor is close. Try a compact readable width before moving.
        for(const width of [220,320,380].map(w=>Math.min(w*unit,bounds.width)))if(!sizes.some(s=>Math.abs(s.width-width)<1))
          {const measured=measure(width);sizes.push({left:0,top:0,width,minimumHeight:measured.minimumHeight,height:Math.max(measured.minimumHeight,Math.min(measured.height,previous.height*unit,bounds.height))});}
      }
      if(preferred && !manual && !expanded && (!previous || previous.key!==key || Math.abs(previous.pageWidth-popupPaper.width)>.5 || Math.abs(previous.unit-unit)>.001)){
        const gapToOwner=Math.hypot(Math.max(preferred.left-iconX-iconBounds.width,iconX-preferred.left-sizes[0].width,0),Math.max(preferred.top-iconY-iconBounds.height,iconY-preferred.top-sizes[0].height,0));
        if(gapToOwner>80*unit){
          preferred=undefined;
          for(const width of [220,320,380].map(w=>Math.min(w*unit,bounds.width)))if(!sizes.some(s=>Math.abs(s.width-width)<1)){const measured=measure(width);sizes.push({left:0,top:0,width,minimumHeight:measured.minimumHeight,height:Math.max(measured.minimumHeight,Math.min(measured.height,reuseSize?previous!.height*unit:320*unit,bounds.height))});}
        }
      }
      let placementBounds=bounds;
      const ownerPeers:DOMRect[]=[];
      if(!manual && !expanded){
        for(const peer of document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')){
          if(peer===popup || peer.dataset.highlightNoteOpen!=='true' || peer.dataset.popupManual==='true' || peer.dataset.popupTransient==='true')continue;
          const ink=document.getElementById(peer.dataset.popupOwnerAnchor || '');if(!ink || ink.closest('[data-page-container]')!==ownerPage)continue;
          ownerPeers.push(ink.getBoundingClientRect());
        }
        const region=highlightOwnerLane(firstRect,ownerPeers,bounds);
        // Allow a small shared strip for side-by-side packing. Actual panel
        // rectangles still enforce non-overlap; text keeps its readable size.
        const bleed=Math.min(32*unit,minimumHeight*.4);
        const lane={...region,top:Math.max(bounds.top,region.top-bleed),height:0};
        lane.height=Math.min(bounds.top+bounds.height,region.top+region.height+bleed)-lane.top;
        const fitting=sizes.filter(size=>(size.minimumHeight ?? minimumHeight)<=lane.height);
        if(ownerPeers.length && fitting.length){
          placementBounds=lane;
          sizes.splice(0,sizes.length,...fitting);minimumHeight=sizes[0].minimumHeight!;
          for(const size of sizes)size.height=Math.min(size.height,lane.height);
          // Try the actual horizontal room beside the icon before moving the
          // panel. Widths follow geometry continuously instead of fixed steps.
          const widths=[iconX-bounds.left-6*unit,bounds.left+bounds.width-iconX-iconBounds.width-6*unit];
          for(const width of widths)if(width>=100*unit && width<sizes[0].width){
            const measured=measure(width);
            if(measured.minimumHeight<=lane.height)sizes.push({left:0,top:0,width,minimumHeight:measured.minimumHeight,height:Math.min(lane.height,Math.max(measured.minimumHeight,sizes[0].height))});
          }
          for(const width of [160,120,100].map(w=>w*unit))if(width<sizes[0].width){
            const compact=compactAnnotationPanel(popup,width,unit,sizes[0].height,bounds.height);
            if(compact.minimumHeight<=lane.height)sizes.push(compact);
          }
        }
      }
      if(held && !manual && !expanded && !dragging){
        placementBounds=bounds;
        const width=held.width*unit,measured=measure(width);minimumHeight=measured.minimumHeight;
        sizes.splice(0,sizes.length,{left:0,top:0,width,minimumHeight,height:Math.max(minimumHeight,held.height*unit)});
      }
      const topRange={min:placementBounds.top,max:placementBounds.top+placementBounds.height-minimumHeight};
      const reading=readingSize.current;
      if(!held && !manual && !expanded && !dragging && reading?.key===key){
        const cap=Math.min(bounds.width,reading.width*Math.max(1,popupPaper.width/reading.pageWidth));
        for(let i=sizes.length-1;i>=0;i--)if(sizes[i].width>cap+.01){
          if(i)sizes.splice(i,1);
          else {const measured=measure(cap);sizes[0]={left:0,top:0,width:cap,minimumHeight:measured.minimumHeight,height:Math.min(placementBounds.height,Math.max(measured.minimumHeight,sizes[0].height))};}
        }
        preferred=projectAnnotationPanel(reading.pose,iconBounds,sizes[0],popupPaper.width);
      }
      minimumHeight=sizes[0].minimumHeight ?? minimumHeight;
      if(placementBounds.height<minimumHeight)placementBounds=bounds;
      topRange.min=placementBounds.top;topRange.max=placementBounds.top+placementBounds.height-minimumHeight;
      if(placementBounds===bounds && held && !manual && !expanded)preferred={left:popupPaper.left+held.x*popupPaper.width,top:popupPaper.top+held.y*popupPaper.height};
      const requested=preferred?{...preferred,width:sizes[0].width,height:sizes[0].height}:null;
      const fit=(r:OverlayRect)=>({...r,left:Math.max(bounds.left,Math.min(bounds.left+bounds.width-r.width,r.left)),top:Math.max(placementBounds.top,Math.min(placementBounds.top+placementBounds.height-r.height,r.top))});
      let fitted=requested?fit(requested):null;
      if(fitted && !manual && !expanded && previous && (Math.abs(previous.pageWidth-popupPaper.width)>.5 || Math.abs(previous.unit-unit)>.001)){
        const gap=Math.hypot(Math.max(fitted.left-iconX-iconBounds.width,iconX-fitted.left-fitted.width,0),Math.max(fitted.top-iconY-iconBounds.height,iconY-fitted.top-fitted.height,0));
        if(gap>80*unit){preferred=undefined;fitted=null;}
      }
      const reusable=fitted && (manual || expanded || (fitted.top>=topRange.min && fitted.top<=topRange.max)) && !obstacles.some(o=>overlaysOverlap(fitted,o,0));
      let placed:OverlayRect,paired=false;
      if(placementBounds===bounds && held && reusable && !manual && !expanded && !dragging)placed=fit({...sizes[0],left:preferred!.left,top:preferred!.top});
      else if(dragging && preferred)placed={...preferred,width:cardWidth,height};
      else if(expanded && focused.current){
        const point=focused.current;
        const top=Math.max(bounds.top,Math.min(bounds.top+bounds.height-(editing?Math.max(minimumHeight,140*unit):sizes[0].height),popupPaper.top+point.y*popupPaper.height));
        placed={...sizes[0],left:Math.max(bounds.left,Math.min(bounds.left+bounds.width-sizes[0].width,popupPaper.left+point.x*popupPaper.width)),top,height:Math.min(sizes[0].height,bounds.top+bounds.height-top)};
      }else placed=reusable?fitted!:placeReadableHighlightPopup(iconBounds,sizes,placementBounds,obstacles,direction,unit,preferred,minimumHeight,manual?undefined:topRange,placementBounds===bounds?6*unit:2);
      if((!held || !reusable) && !manual && !expanded && !dragging){
        const collision=obstacles.some(o=>overlaysOverlap(placed,o,0));
        const ownerGap=Math.hypot(Math.max(placed.left-iconX-iconBounds.width,iconX-placed.left-placed.width,0),Math.max(placed.top-iconY-iconBounds.height,iconY-placed.top-placed.height,0));
        if(collision || ownerGap>80*unit || (preferred && Math.abs(placed.top-preferred.top)>24)){
          const peer=[...document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')].find(e=>e!==popup && e.dataset.highlightNoteOpen==='true' && e.dataset.popupTransient!=='true' && e.dataset.popupManual!=='true' && e.dataset.popupPage===popup.dataset.popupPage && Number(e.dataset.popupOpenOrder)<Number(popup.dataset.popupOpenOrder));
          const peerIcon=peer && document.querySelector<HTMLElement>(`[data-highlight-note-icon="${CSS.escape(peer.dataset.highlightNotePopupFrame!)}"]`);
          if(peer && peerIcon){
            const pr=peer.getBoundingClientRect(),pu=Number(peer.dataset.popupUnit || 1),pi=peerIcon.getBoundingClientRect();
            const pbody=peer.querySelector<HTMLElement>('[data-highlight-note-body]'),area=pbody?.closest<HTMLElement>('[data-annotation-scroll-area]');
            const pchrome=pr.height-(area?.getBoundingClientRect().height || 0),pmin=pchrome+Math.min(pbody?.scrollHeight || 36*pu,36*pu);
            const statics=[...document.querySelectorAll<HTMLElement>('[data-highlight-height],[data-highlight-note-icon],[data-highlight-toolbar],[data-highlight-note-popup-frame]')]
              .filter(e=>e!==popup && e!==peer && e.dataset.popupTransient!=='true' && (!e.hasAttribute('data-highlight-note-popup-frame') || e.dataset.highlightNoteOpen==='true'))
              .map(e=>e.getBoundingClientRect()).filter(r=>r.width>0 && r.height>0 && r.right>bounds.left && r.left<bounds.left+bounds.width && r.bottom>bounds.top && r.top<bounds.top+bounds.height);
            const variants=[220,200,190,160,120,100].map(w=>compactAnnotationPanel(peer,Math.min(w*pu,pr.width,bounds.width),pu,pr.height,bounds.height));
            const ink=document.getElementById(peer.dataset.popupOwnerAnchor || '');
            const ownVariants=[200,190,160,120,100].map(w=>compactAnnotationPanel(popup,Math.min(w*unit,sizes[0].width,bounds.width),unit,Math.min(placed.height,160*unit),bounds.height));
            const pair=fitHighlightPair({icon:pi,rect:pr,sizes:[pr,...variants],unit:pu,minimum:pmin},{icon:iconBounds,rect:fitted || placed,sizes:[...sizes,...ownVariants],unit,minimum:minimumHeight},bounds,statics,(ink?.getBoundingClientRect().top || pi.top)<firstRect.top);
            if(pair){paired=true;window.dispatchEvent(new CustomEvent('highlight-popup-fit',{detail:{id:peer.dataset.highlightNotePopupFrame,rect:pair.a,page:popupPaper,unit:pu}}));placed=pair.b;cooperative.current={key,x:(placed.left-popupPaper.left)/popupPaper.width,y:(placed.top-popupPaper.top)/popupPaper.height,width:placed.width/unit,height:placed.height/unit,pageWidth:popupPaper.width,unit};}
          }
        }
      }
      if(!manual && !expanded && !dragging && (placementBounds!==bounds || !held) && !paired){
        const ownerGap=Math.hypot(Math.max(placed.left-iconX-iconBounds.width,iconX-placed.left-placed.width,0),Math.max(placed.top-iconY-iconBounds.height,iconY-placed.top-placed.height,0));
        if(ownerGap>80*unit){
          const compact=[200,190,160,120].map(w=>compactAnnotationPanel(popup,Math.min(w*unit,bounds.width),unit,Math.min(placed.height,160*unit),bounds.height));
          const near=placeReadableHighlightPopup(iconBounds,[...sizes,...compact],placementBounds,obstacles,direction,unit,undefined,minimumHeight,topRange,placementBounds===bounds?6*unit:2);
          if(!obstacles.some(o=>overlaysOverlap(near,o,0)))placed=near;
        }
      }
      // Expanded views are temporary; do not save their size or position as the
      // reading layout. A dropped panel explicitly starts a new attachment.
      if(!dragging && !expanded && !manual)readingSize.current={key,width:placed.width,pageWidth:popupPaper.width,pose:{dx:(placed.left-iconX)/unit,dy:(placed.top-iconY)/unit,width:placed.width/unit,height:placed.height/unit,unit,pageWidth:popupPaper.width,iconWidth:iconBounds.width/unit,iconHeight:iconBounds.height/unit}};
      if(!dragging && !expanded && previous?.key!==key)
        stable.current={key,width:placed.width/unit,height:placed.height/unit,dx:(placed.left-iconX)/unit,dy:(placed.top-iconY)/unit,page:Number(popupPage.dataset.pageNumber || 1),pageWidth:popupPaper.width,unit,iconWidth:iconBounds.width/unit,iconHeight:iconBounds.height/unit};
      else if(!dragging && !expanded && previous && viewport?.dataset.zoomGesture!=='true' && Math.abs(previous.unit-unit)<.001 && Math.abs(previous.pageWidth-popupPaper.width)<.5){
        // A neighbour may require less reading height. Keep that settled height
        // when it disappears, without overwriting the owner's attachment point.
        const next=Math.min(previous.height,placed.height/unit);
        if(previous.dy+previous.height<=0)previous.dy+=previous.height-next;
        previous.height=next;
      }
      const docked=!custom && !!toolbarRect;
      settleRef.current=false;
      popup.dataset.popupDocked=String(docked || !!custom?.automatic);
      popup.dataset.popupPage=popupPage.dataset.pageNumber || '';
      const basis=custom?.uiWidth || POPUP_WIDTH;
      popup.dataset.popupBasisWidth=String(basis);
      const placedLayout={x:(placed.left-popupPaper.left)/popupPaper.width*100,y:(placed.top-popupPaper.top)/popupPaper.height*100,
        pageNumber:Number(popupPage.dataset.pageNumber || ownerPage.dataset.pageNumber || 1),pageWidth:popupPaper.width/unit*popupScale,anchorMode:(!custom && !docked?'icon':'page') as 'icon'|'page',width:placed.width/unit,height:placed.height/unit,
        anchorX:(placed.left-iconX)/unit,anchorY:(placed.top-iconY)/unit,automatic:docked || custom?.automatic || false,uiScale:unit/baseUnit,uiWidth:basis};
      actualLayout.current=placedLayout;callbacks.current.onPosition?.(placedLayout);
      if(docked && !custom && !expanded){layoutRef.current=placedLayout;callbacks.current.onLayoutChange?.(placedLayout);}
      geometry.popup={x:0,y:0,dx:(placed.left-slot.left)/live,dy:(placed.top-slot.top)/live};
      height=placed.height/live;cardWidth=placed.width/live;
      popup.dataset.popupCompact=String(placed.width/unit<200);
      popup.style.width=sized(cardWidth);popup.style.height=sized(height);popup.style.maxHeight=sized(height);
      popup.style.setProperty('--highlight-popup-height',sized(height));
      if(card){card.style.width=sized(cardWidth);card.style.height='100%';card.style.maxHeight='100%';card.style.overflow='hidden';}
      if(inner){inner.style.height='100%';inner.style.maxHeight='100%';inner.style.overflow='hidden';}
      const popupSlot=targetSlot.getBoundingClientRect();
      popup.style.left=`${snapUiPixel(placed.left-popupSlot.left,dpr)}px`;popup.style.top=`${snapUiPixel(placed.top-popupSlot.top,dpr)}px`;
      popup.style.visibility=showPopup?'visible':'hidden';popup.dataset.popupDirection=direction;
      popup.dataset.scrollable=String(!!body && body.scrollHeight>body.clientHeight+1);
      // Opening order decides which panel yields; publish only changed geometry.
      const positioned=[showPopup,placed.left,placed.top,placed.width,placed.height,iconX,iconY].join(':');
      if(positionedRef.current!==positioned){positionedRef.current=positioned;window.dispatchEvent(new CustomEvent('highlight-popup-positioned',{detail:{highlightId}}));}
      const bridge=bridgeRef.current;
      if(bridge) {
        const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
        const cardX=slot.left+slot.width*geometry.popup.x/100+geometry.popup.dx*live;
        const popupY=slot.top+slot.height*geometry.popup.y/100+geometry.popup.dy*live;
        const iconRight=iconX+iconSize*live,iconBottom=iconY+iconSize*live;
        const cardRight=cardX+cardWidth*live,cardBottom=popupY+height*live;
        // Connect the facing edges on every side, including lateral placement.
        // Otherwise a small horizontal gap closes auto-preview before it is reached.
        const points=cardBottom<=iconY?[[cardX,cardBottom],[cardRight,cardBottom],[iconRight,iconY],[iconX,iconY]]:
          popupY>=iconBottom?[[iconX,iconBottom],[iconRight,iconBottom],[cardRight,popupY],[cardX,popupY]]:
          cardRight<=iconX?[[cardRight,popupY],[iconX,iconY],[iconX,iconBottom],[cardRight,cardBottom]]:
          [[iconRight,iconY],[cardX,popupY],[cardX,cardBottom],[iconRight,iconBottom]];
        const bridgeLeft=Math.min(...points.map(p=>p[0]))-1,bridgeTop=Math.min(...points.map(p=>p[1]))-1;
        const bridgeWidth=Math.max(...points.map(p=>p[0]))-bridgeLeft+1,bridgeHeight=Math.max(...points.map(p=>p[1]))-bridgeTop+1;
        bridge.style.left=`${bridgeLeft-slot.left}px`;bridge.style.top=`${bridgeTop-slot.top}px`;
        bridge.style.width=sized(bridgeWidth/live);bridge.style.height=sized(bridgeHeight/live);
        bridge.style.clipPath=`polygon(${points.map(p=>`${(p[0]-bridgeLeft)/bridgeWidth*100}% ${(p[1]-bridgeTop)/bridgeHeight*100}%`).join(',')})`;
        bridge.style.visibility=showPopup && popupPage===ownerPage && icon.style.visibility==='visible'?'visible':'hidden';
      }
    };
    positionRef.current = position;
    // Keep wheel/pinch routing identical while hovering the note body.
    const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
    const wheel = (event: WheelEvent) => {
      if (viewport) routeAnnotationWheel(event, viewport, popupRef.current,!!popupRef.current?.contains(event.target as Node));
    };
    viewport?.addEventListener('pdf-zoom-end', position);
    viewport?.addEventListener('pdf-zoom-frame', position);
    const pan=()=>{if(viewport?.dataset.zoomGesture!=='true') position();};
    viewport?.addEventListener('pdf-viewport-pan', pan);
    const root = rootRef.current;
    root?.addEventListener('wheel', wheel, { passive: false });popupHost.addEventListener('wheel',wheel,{passive:false});
    const schedule=()=> {if(!frame) frame=requestAnimationFrame(()=>{frame=0;position();});};
    popupRef.current?.addEventListener('input',schedule);

    const body=popupRef.current?.querySelector('[data-highlight-note-body]');
    const resize = new ResizeObserver(schedule);
    resize.observe(portalTarget);
    if(body) resize.observe(body);
    const mutation = new MutationObserver(schedule);
    const wrapper = anchor.closest('[data-scale]');
    if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['data-user-zoom'] });

    mutation.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    if(bottomAnchor!==anchor) mutation.observe(bottomAnchor!, { attributes: true, attributeFilter: ['style'] });
    if (popupRef.current) mutation.observe(popupRef.current, { childList: true, characterData: true, subtree: true,attributes:true,attributeFilter:['data-note-editing','data-note-expanded'] });
    const toolbarPositioned=(event:Event)=>{if((event as CustomEvent).detail?.highlightId===highlightId && !interaction.current)schedule();};
    const peerPositioned=(event:Event)=>{const other=(event as CustomEvent).detail?.highlightId;if(!other || other===highlightId)return;
      const peer=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(other)}"]`);
      if(peer && !interaction.current)schedule();
    };
    const fittedPeer=(event:Event)=>{const d=(event as CustomEvent).detail;if(d?.id!==highlightId)return;
      cooperative.current={key:stable.current?.key || '',x:(d.rect.left-d.page.left)/d.page.width,y:(d.rect.top-d.page.top)/d.page.height,width:d.rect.width/d.unit,height:d.rect.height/d.unit,pageWidth:d.page.width,unit:d.unit};position();
    };
    const reset=(event:Event)=>{if((event as CustomEvent).detail?.highlightId!==highlightId)return;
      layoutRef.current=undefined;stable.current=null;readingSize.current=null;cooperative.current=null;popupRef.current!.dataset.popupDocked='false';
      callbacks.current.onLayoutChange?.(undefined);position();
    };
    window.addEventListener('annotation-toolbar-positioned',toolbarPositioned);window.addEventListener('highlight-popup-positioned',peerPositioned);
    window.addEventListener('highlight-popup-reset',reset);window.addEventListener('highlight-popup-fit',fittedPeer);
    window.addEventListener('resize', schedule);
    position();
    return () => {
      positionRef.current = null;
      viewport?.removeEventListener('pdf-zoom-end', position);
      viewport?.removeEventListener('pdf-zoom-frame', position);
      viewport?.removeEventListener('pdf-viewport-pan', pan);
      viewport?.removeEventListener('scroll',schedule);
      root?.removeEventListener('wheel', wheel);popupHost.removeEventListener('wheel',wheel);
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      popupRef.current?.removeEventListener('input',schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('annotation-toolbar-positioned',toolbarPositioned);window.removeEventListener('highlight-popup-positioned',peerPositioned);window.removeEventListener('highlight-popup-reset',reset);window.removeEventListener('highlight-popup-fit',fittedPeer);
    };
  }, [anchorId, bottomAnchorId, scopeId, mode, showPopup,portalTarget,popupScale,layout,toolbarOpen,popupFirst]);

  // React commits the final page dimensions before paint. Rebase HTML zoom in
  // that same commit rather than leaving one frame with the old live ratio.
  useLayoutEffect(() => { positionRef.current?.(); });

  const startPopup=(event:React.PointerEvent,corner?:number)=>{
    if(event.button!==0 || !popupRef.current)return;
    const target=event.target as Element;
    if(corner===undefined && (!target.closest('[data-highlight-note-header]') || target.closest('button,input,textarea,a')))return;
    const ownerPage=portalTarget?.querySelector<HTMLElement>('[data-page-container]');
    const pages=[...(ownerPage?.closest('[data-workspace-doc]') || document).querySelectorAll<HTMLElement>('[data-page-container]')];
    const page=(pages.find(el=>Number(el.dataset.pageNumber)===layoutRef.current?.pageNumber) || ownerPage)?.getBoundingClientRect();if(!page)return;
    event.preventDefault();event.stopPropagation();
    cooperative.current=null;interactionPending.current=true;
    interaction.current={pointer:event.pointerId,corner,x:event.clientX,y:event.clientY,rect:popupRef.current.getBoundingClientRect(),page,unit:Number(popupRef.current.dataset.popupUnit || 1)};
    rootRef.current?.setAttribute('data-highlight-note-interacting','true');
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePopup=(event:React.PointerEvent)=>{
    const own=interaction.current;if(!own || own.pointer!==event.pointerId)return;
    event.preventDefault();event.stopPropagation();
    const {rect:r,page,corner,unit}=own,dx=event.clientX-own.x,dy=event.clientY-own.y;
    let left=r.left,top=r.top,right=r.right,bottom=r.bottom;
    if(corner===undefined){left+=dx;right+=dx;top+=dy;bottom+=dy;}
    else {if(corner===0 || corner===3)left=Math.min(right-236*unit,left+dx);else right=Math.max(left+236*unit,right+dx);
      if(corner<2)top=Math.min(bottom-88*unit,top+dy);else bottom=Math.max(top+88*unit,bottom+dy);}
    const width=right-left,height=bottom-top;
    const icon=iconRef.current!.getBoundingClientRect();
    const next={pageNumber:actualLayout.current?.pageNumber,pageWidth:page.width/unit*popupScale,anchorMode:'page' as const,x:(left-page.left)/page.width*100,y:(top-page.top)/page.height*100,width:width/unit,height:height/unit,anchorX:(left-icon.left)/unit,anchorY:(top-icon.top)/unit,uiScale:unit/Number(popupRef.current!.dataset.popupBaseUnit || unit),uiWidth:Number(popupRef.current!.dataset.popupBasisWidth || width/unit)};
    layoutRef.current=next;positionRef.current?.();

  };
  const finishPopup=(event:React.PointerEvent,cancel=false)=>{
    if(interaction.current?.pointer!==event.pointerId)return;
    if(!cancel)movePopup(event);
    interaction.current=null;interactionPending.current=false;rootRef.current?.removeAttribute('data-highlight-note-interacting');
    if(!cancel){
      const owner=portalTarget?.querySelector<HTMLElement>('[data-page-container]');
      const pageElements=[...(owner?.closest('[data-workspace-doc]') || document).querySelectorAll<HTMLElement>('[data-page-container]')];
      const pages=pageElements.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height,pageNumber:Number(el.dataset.pageNumber || 1)};});
      const current=pages.find(p=>p.pageNumber===layoutRef.current?.pageNumber) || pages.find(p=>p.pageNumber===Number(owner?.dataset.pageNumber || 1));
      const rect=popupRef.current!.getBoundingClientRect();
      if(current && layoutRef.current){const page=highlightPopupDropPage(rect,current,pages);
        layoutRef.current={...layoutRef.current,pageNumber:page.pageNumber,x:(rect.left-page.left)/page.width*100,y:(rect.top-page.top)/page.height*100};
      }
      if(focused.current && layoutRef.current)focused.current={x:layoutRef.current.x/100,y:layoutRef.current.y/100};
      stable.current=null;settleRef.current=true;positionRef.current?.();if(actualLayout.current){layoutRef.current=actualLayout.current;onLayoutChange?.(actualLayout.current);}
    }
    if(cancel){layoutRef.current=layout;positionRef.current?.();}
    event.stopPropagation();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return portalTarget ? createPortal(
    <div ref={rootRef} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} className="absolute inset-0 pointer-events-none z-[91000]" onMouseLeave={event => {
      if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`))return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest('.sticky-note-paper'))return;
      const popup=popupRef.current?.getBoundingClientRect();
      if(showPopup && popup && event.clientX>=popup.left-12 && event.clientX<=popup.right+12 && event.clientY>=popup.top-12 && event.clientY<=popup.bottom+12)return;
      if(interaction.current)return;
      onLeave();
    }}>
      <div ref={badgeRef} data-highlight-note-badge={highlightId}
        className="absolute flex items-center pointer-events-auto z-[90000]"
        style={{visibility:'hidden',width:ICON_SIZE,height:ICON_SIZE}}>
      <button ref={iconRef} type="button" data-highlight-note-icon={highlightId}
        className="relative before:absolute before:-inset-1.5 before:content-[''] flex shrink-0 items-center justify-center bg-[#f5c41a] hover:bg-[#e5b512] text-neutral-950 rounded-full border-2 border-white cursor-pointer"
        style={{visibility: 'hidden', boxSizing:'border-box', flexShrink: 0, transform: 'none', zoom: 1 }} title="Xem/Sửa ghi chú"
        onMouseEnter={onEnter}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation();if(e.detail===2)return;
          if(clickTimer.current)clearTimeout(clickTimer.current);
          clickTimer.current=setTimeout(()=>{clickTimer.current=null;moveSide();},240);
        }}
        onDoubleClick={e => {
          e.stopPropagation();e.preventDefault();
          if(clickTimer.current)clearTimeout(clickTimer.current);clickTimer.current=null;
          moveSide();
        }}
        onContextMenu={e => { e.stopPropagation(); e.preventDefault(); }}>
        {iconSide==='above'?<ChevronDown className="highlight-note-direction" size={ICON_GLYPH_SIZE}/>:<ChevronUp className="highlight-note-direction" size={ICON_GLYPH_SIZE}/>}
        <MessageSquare size={ICON_GLYPH_SIZE} className="highlight-note-glyph fill-neutral-950 stroke-neutral-950"/>
      </button>
      </div>
      {<>
        <div ref={bridgeRef} className="absolute z-[89999]" style={{ visibility: 'hidden', pointerEvents: 'none' }} />
        {createPortal(<div ref={popupRef} data-highlight-note-popup-frame={highlightId} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} onMouseEnter={onEnter} onMouseLeave={onLeave} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onPointerDown={event=>startPopup(event)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)} className="absolute rounded-xl z-[90001]" style={{ left: 0, top: 0, visibility: 'hidden', pointerEvents: mode === 'transparent' ? 'none' : 'auto' }}>
          {children}
          {[0,1,2,3].map(corner=><div key={corner} data-highlight-popup-resize={corner} aria-label={`Đổi kích thước popup góc ${corner+1}`}
            style={{position:'absolute',width:16,height:16,zIndex:2,left:corner===0 || corner===3?-7:undefined,right:corner===1 || corner===2?-7:undefined,top:corner<2?-7:undefined,bottom:corner>=2?-7:undefined,pointerEvents:'auto',cursor:corner%2?'nesw-resize':'nwse-resize',touchAction:'none'}}
            onPointerDown={event=>startPopup(event,corner)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)}/>)}
        </div>,popupHost)}
      </>}
    </div>, portalTarget
  ) : null;
}
