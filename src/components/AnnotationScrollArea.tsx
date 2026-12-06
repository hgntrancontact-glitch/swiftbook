import React,{useId,useLayoutEffect,useRef,useState} from 'react';

/** A visible scrollbar independent of macOS's auto-hiding native scrollbars. */
export function AnnotationScrollArea({children,bodyProps,...props}:React.HTMLAttributes<HTMLDivElement> & {bodyProps?:React.HTMLAttributes<HTMLDivElement>}) {
  const id=useId(),body=useRef<HTMLDivElement>(null),track=useRef<HTMLDivElement>(null);
  const [metrics,setMetrics]=useState({top:0,height:0,total:0});
  const drag=useRef<{pointer:number;y:number;top:number}|null>(null);
  const measure=()=>{const e=body.current;if(!e)return;const next={top:e.scrollTop,height:e.clientHeight,total:e.scrollHeight};setMetrics(old=>old.top===next.top && old.height===next.height && old.total===next.total?old:next);};
  useLayoutEffect(()=>{
    const e=body.current;if(!e)return;
    const resize=new ResizeObserver(measure);
    const watch=()=>{resize.disconnect();resize.observe(e);for(const child of e.children){resize.observe(child);for(const editor of child.querySelectorAll('textarea'))resize.observe(editor);}};
    const mutation=new MutationObserver(()=>{watch();measure();});mutation.observe(e,{subtree:true,childList:true,characterData:true});
    watch();
    measure();return()=>{resize.disconnect();mutation.disconnect();};
  },[]);
  const overflow=metrics.total>metrics.height+1,max=Math.max(0,metrics.total-metrics.height);
  const thumb=Math.max(18,metrics.height*metrics.height/Math.max(1,metrics.total));
  const travel=Math.max(1,metrics.height-thumb),top=metrics.top/Math.max(1,max)*travel;
  return <div {...props} data-annotation-scroll-area className={`annotation-scroll-area ${props.className || ''}`}>
    <div {...bodyProps} id={id} ref={body} data-annotation-scroll-body className={`annotation-scroll-body ${bodyProps?.className || ''}`} onScroll={event=>{measure();bodyProps?.onScroll?.(event);}}>{children}</div>
    {overflow && <div ref={track} className="annotation-scroll-track" role="scrollbar" aria-label="Cuộn nội dung" aria-controls={id} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(metrics.top)} tabIndex={0}
      onKeyDown={e=>{const n=body.current!;const amount=e.key==='ArrowDown'?24:e.key==='ArrowUp'?-24:e.key==='PageDown'?n.clientHeight:e.key==='PageUp'?-n.clientHeight:0;if(amount || e.key==='Home' || e.key==='End'){e.preventDefault();e.stopPropagation();n.scrollTop=e.key==='Home'?0:e.key==='End'?max:n.scrollTop+amount;measure();}}}
      onPointerDown={e=>{e.preventDefault();e.stopPropagation();const n=body.current!;
        if(!(e.target as Element).hasAttribute('data-scroll-thumb')){const r=e.currentTarget.getBoundingClientRect();n.scrollTop=(e.clientY-r.top-thumb/2)/travel*max;}
        drag.current={pointer:e.pointerId,y:e.clientY,top:n.scrollTop};e.currentTarget.setPointerCapture(e.pointerId);measure();}}
      onPointerMove={e=>{const d=drag.current;if(d?.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();body.current!.scrollTop=d.top+(e.clientY-d.y)*max/travel;measure();}}
      onPointerUp={e=>{if(drag.current?.pointer===e.pointerId){drag.current=null;e.stopPropagation();e.currentTarget.releasePointerCapture(e.pointerId);}}}
      onPointerCancel={()=>{drag.current=null;}}>
      <div data-scroll-thumb className="annotation-scroll-thumb" style={{height:Math.min(metrics.height,thumb),transform:`translateY(${top}px)`}}/>
    </div>}
  </div>;
}
