/** Scroll containers have a zero intrinsic flex basis. Their bounding rectangle
 * alone is not the natural panel height. Measure chrome and actual content. */
export function measureAnnotationPanel(panel:HTMLElement,body:HTMLElement|null,scale=1) {
  const rect=panel.getBoundingClientRect();
  const area=body?.closest<HTMLElement>('[data-annotation-scroll-area]');
  const chrome=Math.max(0,rect.height-(area?.getBoundingClientRect().height || 0));
  const content=body?Math.max(body.scrollHeight,body.getBoundingClientRect().height/scale)*scale:0;
  return {height:Math.max(rect.height,chrome+content),chrome,content};
}

export type AnchoredPanel={dx:number;dy:number;width:number;height:number;unit:number;pageWidth:number;iconWidth:number;iconHeight:number};
/** Project attachment edges, rather than a popup's old top-left corner. Gaps
 * follow page geometry while text/UI size follows its gentler zoom curve. */
export function projectAnnotationPanel(previous:AnchoredPanel,icon:{left:number;top:number;width:number;height:number},size:{width:number;height:number},pageWidth:number) {
  const ratio=pageWidth/Math.max(1,previous.pageWidth),u=previous.unit*ratio;
  const left=previous.dx+previous.width<=0?icon.left+(previous.dx+previous.width)*u-size.width:
    previous.dx>=previous.iconWidth?icon.left+icon.width+(previous.dx-previous.iconWidth)*u:
    icon.left+icon.width+(previous.dx+previous.width-previous.iconWidth)*u-size.width;
  const top=previous.dy+previous.height<=0?icon.top+(previous.dy+previous.height)*u-size.height:
    previous.dy>=previous.iconHeight?icon.top+icon.height+(previous.dy-previous.iconHeight)*u:icon.top+previous.dy*u;
  return {left,top};
}

/** Measure a compact preview with wrapped controls without changing its live
 * reading pose. Each width carries its own minimum readable height. */
export function compactAnnotationPanel(popup:HTMLElement,width:number,unit:number,desiredHeight:number|undefined,pageHeight:number,maxLines=5) {
  const preview=popup.firstElementChild as HTMLElement|null,card=preview?.firstElementChild as HTMLElement|null;
  const body=popup.querySelector<HTMLElement>('[data-highlight-note-body]'),scrollTop=body?.scrollTop || 0,scrollLeft=body?.scrollLeft || 0;
  const nodes=[popup,preview,card].filter((e):e is HTMLElement=>!!e),styles=nodes.map(e=>e.style.cssText),zooms=nodes.map(e=>e.style.zoom),compact=popup.dataset.popupCompact,scrollable=popup.dataset.scrollable;
  try{
    preview?.style.setProperty('--highlight-ui-scale',String(unit));
    preview?.style.setProperty('--panel-ui-scale',String(unit));
    popup.dataset.popupCompact=String(width/unit<200);
    popup.dataset.scrollable='true';
    for(const e of nodes){e.style.zoom='1';e.style.width=`${width}px`;e.style.height='';e.style.maxHeight='none';}
    const m=measureAnnotationPanel(preview || popup,body);
    const minimumHeight=Math.min(pageHeight,m.chrome+Math.min(m.content || 36*unit,36*unit));
    return {left:0,top:0,width,height:Math.min(pageHeight,Math.max(desiredHeight ?? (m.chrome+Math.min(m.content,18*maxLines*unit)),minimumHeight)),minimumHeight,contentHeight:m.content,chromeHeight:m.chrome};
  }finally{nodes.forEach((e,i)=>{e.style.cssText=styles[i];e.style.zoom=zooms[i] || '';});if(compact===undefined)delete popup.dataset.popupCompact;else popup.dataset.popupCompact=compact;if(scrollable===undefined)delete popup.dataset.scrollable;else popup.dataset.scrollable=scrollable;if(body){body.scrollTop=scrollTop;body.scrollLeft=scrollLeft;}}
}
