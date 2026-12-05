import {overlaysOverlap,type OverlayRect} from '../utils/overlayPlacement';
import {highlightPopupDropPage,highlightPopupScale,placeReadableHighlightPopup} from '../utils/highlightPopupPlacement';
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
  const stable=useRef<{key:string;width:number;height:number;dx:number;dy:number;page:number;pageWidth:number;unit:number}|null>(null);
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
    sideRef.current.side=next;placementRef.current=null;stable.current=null;directionRef.current=next;
    layoutRef.current=undefined;callbacks.current.onLayoutChange?.(undefined);
    setIconSide(next);onSideChange(next);positionRef.current?.();
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const [hovered,setHovered]=useState(false);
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
      const glyph=icon.querySelector('svg');
      if(glyph) glyph.style.width=glyph.style.height=sized(ICON_GLYPH_SIZE*factor);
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
      let unit=highlightPopupScale(baseUnit,POPUP_WIDTH,bounds.width);
      const gap=POPUP_GAP*factor;
      let direction=anchorId===bottomAnchorId?'above':sideRef.current.side || placementRef.current?.direction || directionRef.current;
      if(!placementRef.current) {
        direction=anchorId===bottomAnchorId?'above':sideRef.current.side || initialNoteSide(firstRect.top,lastRect.bottom,bounds.top,bounds.top+bounds.height,(iconSize+gap)*live+80*unit);
        placementRef.current={direction};
        if(!sideRef.current.side || (anchorId===bottomAnchorId && sideRef.current.side!=='above'))sideRef.current.onSideChange(direction);
      }
      if(directionRef.current!==direction)setIconSide(direction);
      directionRef.current=direction;
      unit=interaction.current?.unit || highlightPopupScale(baseUnit,POPUP_WIDTH,bounds.width);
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
      popup.style.borderRadius=`${12*unit}px`;popup.style.overflow='visible';
      if(card){
        card.style.zoom='1';card.style.maxWidth='none';
        card.style.setProperty('--highlight-ui-scale',String(unit));
        card.style.setProperty('--panel-ui-scale',String(unit));
      }
      let cardWidth=Math.min(bounds.width,Math.max(POPUP_WIDTH,custom?.width || POPUP_WIDTH)*unit);
      const measure=(width:number)=>{
        popup.style.width=`${width}px`;popup.style.height='';popup.style.maxHeight='none';
        if(card){card.style.width=`${width}px`;card.style.height='';card.style.maxHeight='none';}
        if(inner){inner.style.height='';inner.style.maxHeight='none';}
        return card?.getBoundingClientRect().height || 100*unit;
      };
      const editing=!!popup.querySelector('[data-note-editing]');
      const key=[popupScale,direction,editing,popup.querySelector('textarea')?.value || bodyText(popup),popup.querySelector('[data-highlight-popup-palette]')?'palette':'',popup.querySelector('[data-highlight-delete-confirm]')?'delete':''].join('|');
      const previous=stable.current;
      // Peer deletion and zoom must not remeasure this note into a different
      // column. Reflow only its own content/UI state, or an explicit resize.
      const reuseSize=previous?.key===key && !interaction.current;
      const sizes:OverlayRect[]=reuseSize?
        [{left:0,top:0,width:Math.min(previous.width*unit,bounds.width),height:Math.min(previous.height*unit,bounds.height)}]:
        [...new Set([cardWidth,...(!custom?[Math.min(320*unit,bounds.width),Math.min(380*unit,bounds.width)]:[])])]
          .map(width=>({left:0,top:0,width,height:Math.min(custom?Math.max(88,custom.height)*unit:measure(width),(editing?360:320)*unit,bounds.height)}));
      if(editing && !reuseSize && !interaction.current){const wide=Math.min(420*unit,bounds.width);sizes.splice(0,sizes.length,{left:0,top:0,width:wide,height:Math.min(measure(wide),360*unit,bounds.height)});}
      let height=sizes[0].height;
      const body=popup.querySelector<HTMLElement>('[data-highlight-note-body]');
      let preferred=custom?(custom.pageNumber!==undefined?
        {left:popupPaper.left+custom.x*popupPaper.width/100,top:popupPaper.top+custom.y*popupPaper.height/100}:
        custom.anchorX!==undefined && custom.anchorY!==undefined?{left:iconX+custom.anchorX*unit,top:iconY+custom.anchorY*unit}:undefined):undefined;
      if(previous && (previous.key===key || editing) && previous.page===Number(popupPage.dataset.pageNumber || 1) && (!custom || custom.automatic)){preferred={left:iconX+previous.dx*unit,top:iconY+previous.dy*unit};}
      const toolbar=document.querySelector<HTMLElement>(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`);
      const toolbarRect=toolbarOpen && toolbar?toolbar.getBoundingClientRect():null;
      const dragging=!!interaction.current;
      const obstacles=[iconBounds,...[...document.querySelectorAll<HTMLElement>('[data-highlight-height],[data-highlight-note-icon],[data-highlight-toolbar],[data-highlight-note-popup-frame]')]
        .filter(el=>el!==popup && (!el.hasAttribute('data-highlight-note-popup-frame') || settleRef.current || Number(el.dataset.popupOpenOrder || 0)<Number(popup.dataset.popupOpenOrder)) && !(el===toolbar && popupFirst && !settleRef.current) &&
          (!el.hasAttribute('data-highlight-note-popup-frame') || el.closest<HTMLElement>('[data-highlight-note-open]')?.dataset.highlightNoteOpen==='true'))
        .map(el=>el.getBoundingClientRect())
        .filter(r=>r.width>0 && r.height>0 && r.right>bounds.left && r.left<bounds.left+bounds.width && r.bottom>bounds.top && r.top<bounds.top+bounds.height)];
      // Keep automatic panels in their owner's reading band during zoom.
      // Ink anchors already have the new page transform; peer panels may still
      // be on the preceding frame. Reserve enough height for header/body/footer.
      let placementBounds={...bounds};
      if((!custom || custom.automatic) && (!previous || Math.abs(previous.pageWidth-popupPaper.width)>.5)){
        const ownY=firstRect.top+firstRect.height/2;
        let top=bounds.top,bottom=bounds.top+bounds.height;
        for(const peer of document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')){
          if(peer===popup || peer.dataset.highlightNoteOpen!=='true' || peer.dataset.popupManual==='true')continue;
          const ink=document.getElementById(peer.dataset.popupOwnerAnchor || '');
          if(!ink || ink.closest('[data-page-container]')!==ownerPage)continue;
          const r=ink.getBoundingClientRect(),otherY=r.top+r.height/2,mid=(ownY+otherY)/2;
          if(otherY<ownY-1)top=Math.max(top,mid);else if(otherY>ownY+1)bottom=Math.min(bottom,mid);
        }
        if(bottom-top<88*unit){const missing=88*unit-(bottom-top);if(top===bounds.top)bottom=Math.min(bounds.top+bounds.height,bottom+missing);else top=Math.max(bounds.top,top-missing);}
        placementBounds={...bounds,top,height:Math.max(1,bottom-top)};
        for(const size of sizes)size.height=Math.min(size.height,placementBounds.height);
      }
      if(preferred && previous && Math.abs(previous.pageWidth-popupPaper.width)>.5 && (!custom || custom.automatic) && !editing){
        const distance=Math.hypot(Math.max(preferred.left-iconX-iconBounds.width,iconX-preferred.left-sizes[0].width,0),Math.max(preferred.top-iconY-iconBounds.height,iconY-preferred.top-sizes[0].height,0));
        if(distance>60*unit)preferred=undefined;
      }
      const requested=preferred?{...preferred,width:sizes[0].width,height:sizes[0].height}:null;
      const fitted=requested?{...requested,left:Math.max(bounds.left,Math.min(bounds.left+bounds.width-requested.width,requested.left)),top:Math.max(placementBounds.top,Math.min(placementBounds.top+placementBounds.height-requested.height,requested.top))}:null;
      const reusable=fitted && !obstacles.some(o=>overlaysOverlap(fitted,o,0));
      let placed:OverlayRect=dragging && preferred?{...preferred,width:cardWidth,height}:reusable?fitted!:
        placeReadableHighlightPopup(iconBounds,sizes,placementBounds,obstacles,direction,unit,preferred);
      if(!dragging && previous?.key!==key)stable.current={key,width:placed.width/unit,height:placed.height/unit,dx:(placed.left-iconX)/unit,dy:(placed.top-iconY)/unit,page:Number(popupPage.dataset.pageNumber || 1),pageWidth:popupPaper.width,unit};
      else if(!dragging && previous && viewport?.dataset.zoomGesture!=='true' && Math.abs(previous.unit-unit)<.001 && Math.abs(previous.pageWidth-popupPaper.width)<.5){previous.width=placed.width/unit;previous.height=placed.height/unit;previous.dx=(placed.left-iconX)/unit;previous.dy=(placed.top-iconY)/unit;}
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
      if(docked && !custom){layoutRef.current=placedLayout;callbacks.current.onLayoutChange?.(placedLayout);}
      geometry.popup={x:0,y:0,dx:(placed.left-slot.left)/live,dy:(placed.top-slot.top)/live};
      height=placed.height/live;cardWidth=placed.width/live;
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

    const body=popupRef.current?.querySelector('[data-highlight-note-body]');
    const resize = new ResizeObserver(schedule);
    resize.observe(portalTarget);
    if(body) resize.observe(body);
    const mutation = new MutationObserver(schedule);
    const wrapper = anchor.closest('[data-scale]');
    if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['data-user-zoom'] });

    mutation.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    if(bottomAnchor!==anchor) mutation.observe(bottomAnchor!, { attributes: true, attributeFilter: ['style'] });
    if (popupRef.current) mutation.observe(popupRef.current, { childList: true, characterData: true, subtree: true,attributes:true,attributeFilter:['data-note-editing'] });
    const toolbarPositioned=(event:Event)=>{if((event as CustomEvent).detail?.highlightId===highlightId && !interaction.current)schedule();};
    const peerPositioned=(event:Event)=>{const other=(event as CustomEvent).detail?.highlightId;if(!other || other===highlightId)return;
      const peer=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(other)}"]`);
      if(Number(peer?.dataset.popupOpenOrder || 0)<Number(popupRef.current?.dataset.popupOpenOrder || 0) && !interaction.current)schedule();
    };
    const reset=(event:Event)=>{if((event as CustomEvent).detail?.highlightId!==highlightId)return;
      layoutRef.current=undefined;stable.current=null;popupRef.current!.dataset.popupDocked='false';
      callbacks.current.onLayoutChange?.(undefined);position();
    };
    window.addEventListener('annotation-toolbar-positioned',toolbarPositioned);window.addEventListener('highlight-popup-positioned',peerPositioned);
    window.addEventListener('highlight-popup-reset',reset);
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
      window.removeEventListener('resize', schedule);
      window.removeEventListener('annotation-toolbar-positioned',toolbarPositioned);window.removeEventListener('highlight-popup-positioned',peerPositioned);window.removeEventListener('highlight-popup-reset',reset);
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
    interactionPending.current=true;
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
