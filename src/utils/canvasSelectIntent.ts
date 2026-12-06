import type {ActiveTool} from '../types';

// CSS pixels: ordinary mouse/trackpad clicks can drift a few pixels on release.
const CLICK_SLOP=8,CLICK_DURATION=500;

/** Only repeated empty taps express a tool change. A real drag starts a new sequence. */
export class CanvasSelectIntent {
  private clicks:{x:number;y:number;time:number}[]=[];
  private down:{x:number;y:number;time:number;pointer:number}|null=null;
  reset(){this.clicks=[];this.down=null;}
  start(x:number,y:number,time:number,pointer:number){this.down={x,y,time,pointer};}
  move(x:number,y:number,pointer:number){if(this.down?.pointer===pointer && Math.hypot(x-this.down.x,y-this.down.y)>CLICK_SLOP)this.reset();}
  finish(x:number,y:number,time:number,pointer:number){
    const down=this.down;this.down=null;
    if(!down || down.pointer!==pointer)return false;
    if(time-down.time>CLICK_DURATION || Math.hypot(x-down.x,y-down.y)>CLICK_SLOP){this.reset();return false;}
    const first=this.clicks[0];
    if(first && (time-first.time>1050 || Math.hypot(x-first.x,y-first.y)>24))this.clicks=[];
    this.clicks.push({x,y,time});
    if(this.clicks.length<2)return false;
    this.reset();return true;
  }
}
export const supportsSelectIntent=(tool:ActiveTool)=>tool!=='select';
