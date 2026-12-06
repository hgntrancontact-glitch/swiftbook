import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CanvasSelectIntent,supportsSelectIntent} from '../src/utils/canvasSelectIntent';

test('two short nearby clicks switch tool; valid drags, slow or distant clicks reset the sequence',()=>{
 const i=new CanvasSelectIntent();
 const click=(x:number,time:number,duration=70)=>{i.start(x,30,time,1);return i.finish(x,30,time+duration,1);};
 assert.equal(click(20,0),false);assert.equal(click(23,200),true);
 click(20,1000);i.start(20,30,1200,1);i.move(24,30,1);assert.equal(i.finish(20,30,1250,1),false);
 assert.equal(click(20,1400),false);assert.equal(click(20,1600,400),false);assert.equal(click(20,2200),false);
 assert.equal(click(80,2400),false);assert.equal(click(80,3700),false);assert.equal(click(80,3900),true);
});
test('all creating and erasing tools share Select intent; valid Text/Note creation is filtered by the controller',()=>{
 assert.equal(supportsSelectIntent('select'),false);
 for(const tool of ['text','sticky','eraser','quick_eraser','pen','smart_pen','highlighter','smart_highlighter','box','quick_line','quick_arrow_temporary','quick_rectangle'] as const)assert.equal(supportsSelectIntent(tool),true);
});
