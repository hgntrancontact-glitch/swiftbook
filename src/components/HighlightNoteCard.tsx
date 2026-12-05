import React,{useLayoutEffect,useRef,useState} from 'react';
import {Edit3,Eye,MessageSquare,Pin,PinOff,RotateCcw,Trash2,X} from 'lucide-react';
import {HighlightAnnotation,HighlightColor,HIGHLIGHT_COLORS} from '../types';
import {AnnotationScrollArea} from './AnnotationScrollArea';
import {HighlightNoteText} from './HighlightNoteText';
import {PanelSizeControls} from './PanelSizeControls';
import {noteSizeMultiplier} from '../utils/stickyNoteGeometry';

type Props={highlight:HighlightAnnotation;open:boolean;mode:'auto'|'pinned'|'transparent';onMode:()=>void;onReset:()=>void;onClose:()=>void;onDelete:()=>void;
  onSave:(note:string)=>void;onColor:(color:HighlightColor)=>void;onUpdate:(updates:Partial<HighlightAnnotation>)=>void;onInteraction:(active:boolean)=>void};
export function HighlightNoteCard({highlight:hl,open,mode,onMode,onReset,onClose,onDelete,onSave,onColor,onUpdate,onInteraction}:Props){
  const [editing,setEditing]=useState(false),[palette,setPalette]=useState(false),[draft,setDraft]=useState(hl.note || '');
  const editor=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>{onInteraction(open && (editing || palette));});
  const beginEdit=()=>{setDraft(hl.note || '');setEditing(true);onInteraction(true);};
  const endEdit=()=>{setEditing(false);onInteraction(palette);};
  useLayoutEffect(()=>{
    const e=editor.current;if(!editing || !e)return;
    const fit=()=>{e.style.height='0px';e.style.height=`${Math.max(80,e.scrollHeight)}px`;};fit();
    const resize=new ResizeObserver(fit);resize.observe(e);return()=>resize.disconnect();
  },[editing,draft]);
  const iconStyle={width:'calc(12px * var(--highlight-ui-scale, 1))',height:'calc(12px * var(--highlight-ui-scale, 1))'};
  const button=(label:string,action:()=>void,icon:React.ReactNode,extra='')=><button type="button" aria-label={label} title={label} className={`highlight-note-action ${extra}`} onClick={e=>{e.stopPropagation();action();}}>{icon}</button>;
  return <div className="highlight-note-preview w-full pointer-events-auto font-['Inter',sans-serif] cursor-default"
    data-highlight-note-preview={hl.id} data-preview-mode={mode}
    style={{fontSize:'calc(12px * var(--highlight-ui-scale, 1))',maxHeight:'var(--highlight-popup-height)',display:'flex',flexDirection:'column',pointerEvents:mode==='transparent'?'none':'auto'}}
    onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <div className={`highlight-note-card rounded-xl border flex flex-col min-h-0 ${mode==='transparent'?'text-neutral-950 border-neutral-700/30 shadow-md':'bg-neutral-900 text-white border-neutral-700/60 shadow-2xl'}`}
      style={{padding:'calc(10px * var(--highlight-ui-scale, 1))',borderWidth:'calc(1px * var(--highlight-ui-scale, 1))',borderRadius:'calc(12px * var(--highlight-ui-scale, 1))',...(mode==='transparent'?{backgroundColor:'rgba(255,255,255,.16)'}:{})}}>
      <div data-highlight-note-header className="highlight-note-header cursor-move flex items-center shrink-0 font-bold text-[#f5c41a] border-b border-neutral-700/60 pointer-events-auto"
        style={{fontSize:'calc(11px * var(--highlight-ui-scale, 1))',gap:'calc(4px * var(--highlight-ui-scale, 1))',marginBottom:'calc(5px * var(--highlight-ui-scale, 1))',paddingBottom:'calc(4px * var(--highlight-ui-scale, 1))'}}>
        {palette?<><div data-highlight-popup-palette className="flex items-center gap-2 flex-1">{(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map(color=><button key={color} type="button" title={`Đổi sang màu ${HIGHLIGHT_COLORS[color].name}`} aria-label={`Đổi sang màu ${HIGHLIGHT_COLORS[color].name}`} aria-pressed={hl.color===color}
          className="highlight-popup-color" style={{backgroundColor:HIGHLIGHT_COLORS[color].hex,outline:hl.color===color?'1px solid currentColor':undefined}} onClick={()=>onColor(color)}/>)}</div>
          {button('Đóng chọn màu',()=>{setPalette(false);onInteraction(editing);},<X style={iconStyle}/>)}</>:
          <><MessageSquare className="fill-current" style={iconStyle}/><span>Ghi chú</span>
            {button('Đặt lại vị trí popup',onReset,<RotateCcw style={iconStyle}/>,'ml-auto')}
            {button('Xoá Highlight',onDelete,<Trash2 style={iconStyle}/>)}
            {button('Chỉnh sửa ghi chú',beginEdit,<Edit3 style={iconStyle}/>)}
            {button('Đổi màu Highlight',()=>{setPalette(true);onInteraction(true);},<span className="highlight-popup-color" style={{backgroundColor:HIGHLIGHT_COLORS[hl.color].hex}}/>)}
            {button(mode==='auto'?'Ghim hiển thị':mode==='pinned'?'Ghim trong suốt':'Tự thu gọn',onMode,mode==='auto'?<Pin style={iconStyle}/>:mode==='pinned'?<PinOff style={iconStyle}/>:<Eye style={iconStyle}/>)}
            {button('Đóng ghi chú',onClose,<X style={iconStyle}/>)}
          </>}
      </div>
      <AnnotationScrollArea style={{pointerEvents:'auto'}} bodyProps={{'data-highlight-note-body':true,'aria-label':'Nội dung ghi chú Highlight',tabIndex:0} as React.HTMLAttributes<HTMLDivElement>}>
        {editing?<textarea ref={editor} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Nhập nội dung ghi chú..." aria-label="Chỉnh sửa nội dung ghi chú" autoFocus className="highlight-note-editor"/>:
          <><HighlightNoteText text={hl.note || ''} style={{fontSize:'inherit'}} className={mode==='transparent'?'text-neutral-950':'text-neutral-200'}/>
          <div className="text-neutral-400 text-right italic" style={{fontSize:'calc(10px * var(--highlight-ui-scale, 1))',marginTop:'calc(6px * var(--highlight-ui-scale, 1))'}}>Nhấn Chỉnh sửa để sửa ghi chú</div></>}
      </AnnotationScrollArea>
      {editing && <div className="flex justify-end gap-2 shrink-0 mt-2"><button type="button" className="highlight-note-action" onClick={endEdit}>Hủy</button><button type="button" className="highlight-note-action" onClick={()=>{onSave(draft);endEdit();}}>Lưu</button></div>}
      <div data-highlight-note-footer className="flex justify-between items-center shrink-0" style={{marginTop:'calc(4px * var(--highlight-ui-scale, 1))'}}>
        <span data-highlight-scroll-hint style={{fontSize:'calc(10px * var(--highlight-ui-scale, 1))'}} className="text-neutral-400">Cuộn để xem thêm ↓</span>
        <PanelSizeControls open={hl.notePopupControlsOpen ?? true} onOpenChange={notePopupControlsOpen=>onUpdate({notePopupControlsOpen})} value={noteSizeMultiplier(hl.notePopupScale)} label="popup ghi chú" onChange={notePopupScale=>onUpdate({notePopupScale})}/>
      </div>
    </div>
  </div>;
}
