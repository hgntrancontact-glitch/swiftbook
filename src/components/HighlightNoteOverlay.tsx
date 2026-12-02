import {placeOverlayNear} from '../utils/overlayPlacement';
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
  onEdit: () => void;
  toolbarOpen?: boolean;
  layout?: HighlightAnnotation['notePopupLayout'];
  onLayoutChange?:(layout:NonNullable<HighlightAnnotation['notePopupLayout']>)=>void;
  children: React.ReactNode;
}

// Page-relative dimensions, calibrated at document zoom 100%.
const ICON_SIZE = HIGHLIGHT_NOTE_ICON_SIZE;
const ICON_GLYPH_SIZE = HIGHLIGHT_NOTE_GLYPH_SIZE;
const POPUP_WIDTH = 236;
const POPUP_GAP = 6;


// Page-local overlays scroll natively; dimensions follow document zoom.
export function HighlightNoteOverlay({ anchorId, bottomAnchorId, side, popupScale=1, onSideChange, scopeId, owner, highlightId, mode, showPopup, onEnter, onLeave, onEdit, toolbarOpen=false, layout, onLayoutChange, children }: Props) {
  const [iconSide,setIconSide]=useState(side || 'above');
  const [draftLayout,setDraftLayout]=useState<HighlightAnnotation['notePopupLayout']>();
  const layoutRef=useRef(layout);layoutRef.current=draftLayout || layout;
  const interaction=useRef<{pointer:number;corner?:number;x:number;y:number;rect:DOMRect;page:DOMRect;unit:number}|null>(null);
  const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  React.useEffect(()=>()=>{if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
  const moveSide=()=>{
    const next=directionRef.current==='above'?'below':'above';
    sideRef.current.side=next;placementRef.current=null;directionRef.current=next;
    setIconSide(next);onSideChange(next);positionRef.current?.();
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const [hovered,setHovered]=useState(false);
  const sideRef=useRef({side,onSideChange});
  sideRef.current={side,onSideChange};

  const popupRef = useRef<HTMLDivElement>(null);
  const popupHeightRef = useRef<number | null>(null);
  const positionRef = useRef<(() => void) | null>(null);
  const bridgeRef = useRef<HTMLDivElement>(null);
  const directionRef = useRef<'above' | 'below'>('above');
  const placementRef = useRef<{direction:'above'|'below';offsetX:number} | null>(null);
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
        left:`${snapUiPixel(slot.left+slot.width*point.x/100+point.dx*live,dpr)-slot.left}px`,
        top:`${snapUiPixel(slot.top+slot.height*point.y/100+point.dy*live,dpr)-slot.top}px`,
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
      const glyph=icon.querySelector('svg');
      if(glyph) glyph.style.width=glyph.style.height=sized(ICON_GLYPH_SIZE*factor);
      const viewport=anchor.closest('.pdf-viewport-container')?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!popup) return;
      const screenLeft = 8, screenRight = window.innerWidth - 8;
      const screenTop = Math.max(8, (document.getElementById('app-header')?.getBoundingClientRect().bottom || 0) + 4);
      const screenBottom = window.innerHeight - 8;
      const iconTop = Math.max(screenTop, (viewport?.top || 0) + 4,slot.top+4);
      const iconBottom = Math.min(screenBottom, (viewport?.bottom || window.innerHeight) - 4,slot.bottom-4);
      const iconLeft = Math.max(screenLeft, (viewport?.left || 0) + 4,slot.left+4);
      const iconRight = Math.min(screenRight, (viewport?.right || window.innerWidth) - 4,slot.right-4);
      // Retained/virtual pages can mount far outside the view. Choose a side
      // only when the note first reaches its real, measured visible page.
      if(!placementRef.current && !sideRef.current.side &&
        (slot.width<=0 || slot.height<=0 || lastRect.bottom<iconTop || firstRect.top>iconBottom)) {
        icon.style.visibility='hidden';
        if(badge) badge.style.visibility='hidden';

        popup.style.visibility='hidden';
        if(bridgeRef.current) bridgeRef.current.style.visibility='hidden';
        return;
      }
      // Scale the entire card once. Its base width and maximum body height
      // are document-space values, not a viewport-dependent size negotiation.
      const popupFactor=factor*HIGHLIGHT_NOTE_SIZE*popupScale;
      const text=popup.querySelector('[data-highlight-note-text]')?.textContent || '';
      const preferredWidth=Math.max(POPUP_WIDTH,Math.min(460,Math.max(...text.split('\n').map(line=>line.length))*6.5+24));
      const custom=layoutRef.current;
      let cardWidth=Math.min((custom?.width || preferredWidth)*popupFactor,Math.max(40,((paper?.width || slot.width)-8)/live));
      const maxHeight=Math.min(420*popupFactor,Math.max(40,((paper?.height || slot.height)-iconSize*live-16)/live));
      popup.style.width=sized(cardWidth);
      popup.style.maxHeight=sized(maxHeight);
      popup.style.setProperty('--highlight-popup-height',sized(maxHeight));
      popup.style.borderRadius=sized(12*popupFactor);
      popup.style.overflow='visible';
      popup.dataset.popupUnit=String(popupFactor*live);
      const card=popup.firstElementChild as HTMLElement|null;
      if(card && (showPopup || popupHeightRef.current===null)) {
        // Layout text at its actual size. Fractional CSS zoom below 1 can
        // retain a compositor bitmap instead of repainting small glyphs.
        card.style.zoom='1';card.style.maxWidth='none';card.style.width=sized(cardWidth);
        card.style.setProperty('--highlight-ui-scale',String(popupFactor*live));
        card.style.setProperty('--panel-ui-scale',String(popupFactor*live));
      }
      if(popupHeightRef.current===null) popupHeightRef.current=(card?.getBoundingClientRect().height || popup.getBoundingClientRect().height)/(popupFactor*live);
      let height=Math.min(custom?custom.height*popupFactor:popupHeightRef.current*popupFactor,maxHeight);
      const gap=POPUP_GAP*factor;
      let direction=sideRef.current.side || placementRef.current?.direction || directionRef.current;
      if(!placementRef.current) {
        direction=sideRef.current.side || initialNoteSide(firstRect.top,lastRect.bottom,iconTop,iconBottom,(iconSize+gap+height)*live);
        const r=direction==='above'?firstRect:lastRect;
        const requested=r.right+(iconSize/2-cardWidth)*live;
        const initialX=cardWidth*live<=iconRight-iconLeft?Math.max(iconLeft,Math.min(iconRight-cardWidth*live,requested)):requested;
        placementRef.current={direction,offsetX:(initialX-requested)/(factor*live)};
        if(!sideRef.current.side) sideRef.current.onSideChange(direction);
      }

      if(directionRef.current!==direction)setIconSide(direction);
      directionRef.current=direction;
      const end=direction==='above'?anchor:bottomAnchor!;
      let geometry=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,
        width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},
        factor,direction==='above',height,cardWidth,placementRef.current?.offsetX || 0);
      // Keep the icon on the same ink endpoint; only the card shifts at view edges.
      const popupX=slot.left+slot.width*geometry.popup.x/100+geometry.popup.dx*live;
      const fittedX=Math.max(iconLeft,Math.min(Math.max(iconLeft,iconRight-cardWidth*live),popupX));
      if(fittedX!==popupX)geometry=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,
        width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},
        factor,direction==='above',height,cardWidth,(placementRef.current?.offsetX || 0)+(fittedX-popupX)/(factor*live));
      if(badge) {Object.assign(badge.style,aligned(geometry.icon));badge.style.visibility='visible';}
      icon.style.visibility='visible';icon.dataset.popupDirection=direction;
      const iconY=slot.top+slot.height*geometry.icon.y/100+geometry.icon.dy*live;
      const pageTop=paper?.top ?? slot.top,pageBottom=paper?.bottom ?? slot.bottom;
      const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
      const iconBounds={left:iconX,top:iconY,width:iconSize*live,height:iconSize*live};
      const toolbar=document.querySelector<HTMLElement>(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`);
      const highlightRects=[...scope.querySelectorAll<HTMLElement>('[data-highlight-height]')].map(el=>el.getBoundingClientRect());
      const obstacles=[iconBounds,...highlightRects];if(toolbarOpen && toolbar?.style.visibility==='visible')obstacles.push(toolbar.getBoundingClientRect());
      height=custom?Math.min(custom.height*popupFactor,maxHeight):height;
      const preferred=custom && paper?(custom.anchorX!==undefined && custom.anchorY!==undefined?{left:iconX+custom.anchorX*popupFactor*live,top:iconY+custom.anchorY*popupFactor*live}:interaction.current?{left:paper.left+custom.x/100*paper.width,top:paper.top+custom.y/100*paper.height}:undefined):undefined;
      const placed=placeOverlayNear(iconBounds,{width:cardWidth*live,height:height*live},
        {left:(paper?.left ?? slot.left)+4,top:pageTop+4,width:(paper?.width ?? slot.width)-8,height:pageBottom-pageTop-8},obstacles,custom?preferred:undefined,Math.max(4,gap*live),true);
      geometry.popup={x:0,y:0,dx:(placed.left-slot.left)/live,dy:(placed.top-slot.top)/live};
      height=placed.height/live;cardWidth=placed.width/live;popup.style.width=sized(cardWidth);if(card)card.style.width=sized(cardWidth);
      popup.style.maxHeight=sized(height);popup.style.setProperty('--highlight-popup-height',sized(height));
      popup.style.height=custom?sized(height):'';
      if(card){card.style.height=custom?'100%':'';const inner=card.firstElementChild as HTMLElement|null;if(inner){inner.style.height=custom?'100%':'';inner.style.maxHeight='100%';}}
      Object.assign(popup.style,aligned(geometry.popup));
      popup.style.visibility=showPopup?'visible':'hidden';popup.dataset.popupDirection=direction;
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
        bridge.style.left=sized((bridgeLeft-slot.left)/live);bridge.style.top=sized((bridgeTop-slot.top)/live);
        bridge.style.width=sized(bridgeWidth/live);bridge.style.height=sized(bridgeHeight/live);
        bridge.style.clipPath=`polygon(${points.map(p=>`${(p[0]-bridgeLeft)/bridgeWidth*100}% ${(p[1]-bridgeTop)/bridgeHeight*100}%`).join(',')})`;
        bridge.style.visibility=showPopup?'visible':'hidden';
      }
    };
    positionRef.current = position;
    // Keep wheel/pinch routing identical while hovering the note body.
    const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
    const wheel = (event: WheelEvent) => {
      if (viewport) routeAnnotationWheel(event, viewport, popupRef.current);
    };
    viewport?.addEventListener('pdf-zoom-end', position);
    viewport?.addEventListener('pdf-zoom-frame', position);
    const pan=()=>{if(viewport?.dataset.zoomGesture!=='true') position();};
    viewport?.addEventListener('pdf-viewport-pan', pan);
    const root = rootRef.current;
    root?.addEventListener('wheel', wheel, { passive: false });
    const schedule=()=> {if(!frame) frame=requestAnimationFrame(()=>{frame=0;position();});};
    viewport?.addEventListener('scroll',schedule,{passive:true});
    const body=popupRef.current?.querySelector('[data-highlight-note-body]');
    const resize = new ResizeObserver(entries=>{
      if(entries.some(entry=>entry.target===body)) popupHeightRef.current=null;
      schedule();
    });
    resize.observe(portalTarget);
    if(body) resize.observe(body);
    const mutation = new MutationObserver(records => {
      if (records.some(record => record.type === 'childList' || record.type === 'characterData')) popupHeightRef.current = null;
      schedule();
    });
    const wrapper = anchor.closest('[data-scale]');
    if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['data-user-zoom'] });

    mutation.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    if(bottomAnchor!==anchor) mutation.observe(bottomAnchor!, { attributes: true, attributeFilter: ['style'] });
    if (popupRef.current) mutation.observe(popupRef.current, { childList: true, characterData: true, subtree: true });
    const toolbarPositioned=(event:Event)=>{if((event as CustomEvent).detail?.anchorId?.includes(highlightId))position();};
    window.addEventListener('annotation-toolbar-positioned',toolbarPositioned);
    window.addEventListener('resize', schedule);
    position();
    return () => {
      positionRef.current = null;
      viewport?.removeEventListener('pdf-zoom-end', position);
      viewport?.removeEventListener('pdf-zoom-frame', position);
      viewport?.removeEventListener('pdf-viewport-pan', pan);
      viewport?.removeEventListener('scroll',schedule);
      root?.removeEventListener('wheel', wheel);
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      window.removeEventListener('annotation-toolbar-positioned',toolbarPositioned);
      window.removeEventListener('resize', schedule);
    };
  }, [anchorId, bottomAnchorId, scopeId, mode, showPopup,portalTarget,popupScale,layout,draftLayout,toolbarOpen]);

  // React commits the final page dimensions before paint. Rebase HTML zoom in
  // that same commit rather than leaving one frame with the old live ratio.
  useLayoutEffect(() => { positionRef.current?.(); });

  const startPopup=(event:React.PointerEvent,corner?:number)=>{
    if(event.button!==0 || !popupRef.current)return;
    const target=event.target as Element;
    if(corner===undefined && (!target.closest('[data-highlight-note-header]') || target.closest('button,input,textarea,a')))return;
    const page=portalTarget?.querySelector<HTMLElement>('[data-page-container]')?.getBoundingClientRect();if(!page)return;
    event.preventDefault();event.stopPropagation();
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
    else {if(corner===0 || corner===3)left=Math.min(right-160*unit,left+dx);else right=Math.max(left+160*unit,right+dx);
      if(corner<2)top=Math.min(bottom-70*unit,top+dy);else bottom=Math.max(top+70*unit,bottom+dy);}
    const width=Math.min(page.width-8,right-left),height=Math.min(page.height-8,bottom-top);
    left=Math.max(page.left+4,Math.min(page.right-width-4,left));top=Math.max(page.top+4,Math.min(page.bottom-height-4,top));
    const icon=iconRef.current!.getBoundingClientRect();
    const next={x:(left-page.left)/page.width*100,y:(top-page.top)/page.height*100,width:width/unit,height:height/unit,anchorX:(left-icon.left)/unit,anchorY:(top-icon.top)/unit};
    layoutRef.current=next;setDraftLayout(next);
  };
  const finishPopup=(event:React.PointerEvent,cancel=false)=>{
    if(interaction.current?.pointer!==event.pointerId)return;
    if(!cancel)movePopup(event);
    interaction.current=null;rootRef.current?.removeAttribute('data-highlight-note-interacting');
    if(!cancel && layoutRef.current)onLayoutChange?.(layoutRef.current);
    setDraftLayout(undefined);event.stopPropagation();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return portalTarget ? createPortal(
    <div ref={rootRef} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} className="absolute inset-0 pointer-events-none z-[90000]" onMouseLeave={event => {
      if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`))return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest('.sticky-note-paper'))return;
      const popup=popupRef.current?.getBoundingClientRect();
      if(showPopup && popup && event.clientX>=popup.left-12 && event.clientX<=popup.right+12 && event.clientY>=popup.top-12 && event.clientY<=popup.bottom+12)return;
      if(interaction.current)return;
      setHovered(false);onLeave();
    }}>
      <div ref={badgeRef} data-highlight-note-badge={highlightId}
        className="absolute flex items-center pointer-events-auto z-[90000]"
        style={{visibility:'hidden',width:ICON_SIZE,height:ICON_SIZE}}>
      <button ref={iconRef} type="button" data-highlight-note-icon={highlightId}
        className="relative before:absolute before:-inset-1.5 before:content-[''] flex shrink-0 items-center justify-center bg-[#f5c41a] hover:bg-[#e5b512] text-neutral-950 rounded-full border-2 border-white cursor-pointer"
        style={{visibility: 'hidden', boxSizing:'border-box', flexShrink: 0, transform: 'none', zoom: 1 }} title="Xem/Sửa ghi chú"
        onMouseEnter={()=>{setHovered(true);onEnter();}}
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
        {hovered ? (iconSide==='above'?<ChevronDown size={ICON_GLYPH_SIZE}/>:<ChevronUp size={ICON_GLYPH_SIZE}/>) : <MessageSquare size={ICON_GLYPH_SIZE} className="fill-neutral-950 stroke-neutral-950"/>}
      </button>
      </div>
      {<>
        <div ref={bridgeRef} className="absolute z-[89999]" style={{ visibility: 'hidden', pointerEvents: mode === 'auto' ? 'auto' : 'none' }} />
        <div ref={popupRef} data-highlight-note-popup-frame={highlightId} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onPointerDown={event=>startPopup(event)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)} className="absolute rounded-xl z-[90001]" style={{ left: 0, top: 0, visibility: 'hidden', pointerEvents: mode === 'transparent' ? 'none' : 'auto' }}>
          {children}
          {[0,1,2,3].map(corner=><div key={corner} data-highlight-popup-resize={corner} aria-label={`Đổi kích thước popup góc ${corner+1}`}
            style={{position:'absolute',width:16,height:16,zIndex:2,left:corner===0 || corner===3?-7:undefined,right:corner===1 || corner===2?-7:undefined,top:corner<2?-7:undefined,bottom:corner>=2?-7:undefined,pointerEvents:'auto',cursor:corner%2?'nesw-resize':'nwse-resize',touchAction:'none'}}
            onPointerDown={event=>startPopup(event,corner)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)}/>)}
        </div>
      </>}
    </div>, portalTarget
  ) : null;
}
