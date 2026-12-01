import type {DrawingStroke} from '../types';
export type TemporaryShape=DrawingStroke & {fileId:string;expiresAt:number;fadeStartedAt?:number};
type Options={now:()=>number;schedule:(callback:()=>void,delay:number)=>unknown;cancel:(timer:unknown)=>void;changed:(shapes:TemporaryShape[])=>void};
/** Timers belong to the workspace, so scrolling/unmounting a page cannot restart a deadline. */
export class TemporaryShapes {
  private shapes=new Map<string,TemporaryShape>();
  private timers=new Map<string,unknown>();
  constructor(private options:Options) {}
  private emit(){this.options.changed([...this.shapes.values()]);}
  add(shape:DrawingStroke,fileId:string,seconds:0|3|5|7=3) {
    this.remove(shape.id,false);
    const duration=seconds===0?2000:seconds*1000,now=this.options.now();
    const {expiresAt:oldExpiry,fadeStartedAt:oldFade,...payload}=shape as TemporaryShape;
    this.shapes.set(shape.id,{...payload,fileId,expiresAt:now+duration,...(seconds===0?{fadeStartedAt:now}:{})});
    this.timers.set(shape.id,this.options.schedule(()=>this.remove(shape.id),duration));this.emit();
  }
  update(id:string,patch:Partial<DrawingStroke>) {
    const old=this.shapes.get(id);if(!old) return;
    this.shapes.set(id,{...old,...patch,id:old.id,fileId:old.fileId,expiresAt:old.expiresAt,fadeStartedAt:old.fadeStartedAt});this.emit();
  }
  remove(id:string,notify=true) {
    if(this.timers.has(id)) this.options.cancel(this.timers.get(id));
    this.timers.delete(id);const removed=this.shapes.delete(id);if(removed && notify)this.emit();
  }
  prune() {
    let changed=false;
    for(const shape of this.shapes.values()) if(shape.expiresAt<=this.options.now()) {this.remove(shape.id,false);changed=true;}
    if(changed)this.emit();
  }
  clear(notify=true) {
    for(const timer of this.timers.values()) this.options.cancel(timer);
    this.timers.clear();this.shapes.clear();if(notify)this.emit();
  }
}
