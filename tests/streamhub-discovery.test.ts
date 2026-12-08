import test from 'node:test';
import assert from 'node:assert/strict';
import {channelByHandle,durationSeconds,relativeDays,searchVideos} from '../lib/streamhub/discovery';

test('search combines category, duration and date filters',()=>{
 const result=searchVideos({query:'',category:'Music',duration:'long',date:'week',sort:'relevance',hidden:[]});
 assert.ok(result.length>0);assert.ok(result.every(v=>v.category==='Music'&&durationSeconds(v.duration)>=1800&&relativeDays(v.uploaded)<=7));
});
test('sorting, hidden videos and invalid channels work correctly',()=>{
 const result=searchVideos({query:'',category:'All',duration:'all',date:'all',sort:'newest',hidden:['demo-1']});
 assert.equal(result.some(x=>x.id==='demo-1'),false);assert.ok(result.every((v,i)=>i===0||relativeDays(result[i-1].uploaded)<=relativeDays(v.uploaded)));
 assert.equal(channelByHandle('@quietcurrent')?.name,'Quiet Current');assert.equal(channelByHandle('@unknown'),null);
});
