import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CanvasSelectIntent,supportsSelectIntent} from '../src/utils/canvasSelectIntent';

test('two short nearby clicks switch tool; valid drags, slow or distant clicks reset the sequence',()=>{
 const i=new CanvasSelectIntent();
 const click=(x:number,time:number,duration=70)=>{i.start(x,30,time,1);return i.finish(x,30,time+duration,1);};
 assert.equal(click(20,0),false);assert.equal(click(23,200),true);
 click(20,1000);i.start(20,30,1200,1);i.move(29,30,1);assert.equal(i.finish(20,30,1250,1),false);
 assert.equal(click(20,1400),false);assert.equal(click(20,1600,600),false);assert.equal(click(20,2400),false);
 assert.equal(click(80,2400),false);assert.equal(click(80,3700),false);assert.equal(click(80,3900),true);
});
test('light clicks tolerate release drift and normal press duration; a real drag still cancels',()=>{
 const i=new CanvasSelectIntent();
 i.start(100,100,0,1);i.move(104,103,1);assert.equal(i.finish(104,103,350,1),false);
 i.start(102,101,450,1);i.move(107,104,1);assert.equal(i.finish(107,104,780,1),true);
 i.start(100,100,1000,1);i.move(112,100,1);assert.equal(i.finish(100,100,1100,1),false);
});
test('all creating and erasing tools share Select intent; valid Text/Note creation is filtered by the controller',()=>{
 assert.equal(supportsSelectIntent('select'),false);
 for(const tool of ['text','sticky','eraser','quick_eraser','pen','smart_pen','highlighter','smart_highlighter','box','quick_line','quick_arrow_temporary','quick_rectangle'] as const)assert.equal(supportsSelectIntent(tool),true);
});
