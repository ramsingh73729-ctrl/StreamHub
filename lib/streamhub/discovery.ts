import {videos, type Category, type Video} from './data';

export type SearchOptions = {query:string;category:Category;duration:'all'|'short'|'medium'|'long';date:'all'|'week'|'month';sort:'relevance'|'newest'|'views';hidden:string[]};
export function durationSeconds(value:string):number {return value.split(':').reduce((total,part)=>total*60+Number(part),0)}
export function relativeDays(value:string):number {const n=Number.parseInt(value,10);return n*(value.includes('month')?30:value.includes('week')?7:1)}
export function views(value:string):number {return Number.parseFloat(value)*(value.toUpperCase().endsWith('K')?1000:value.toUpperCase().endsWith('M')?1000000:1)}
export function searchVideos(options:SearchOptions):Video[]{
 const words=options.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const results=videos.filter(v=>{const length=durationSeconds(v.duration);return !options.hidden.includes(v.id)&&(options.category==='All'||options.category===v.category)&&words.every(word=>`${v.title} ${v.channel} ${v.handle} ${v.category}`.toLowerCase().includes(word))&&(options.duration==='all'||options.duration==='short'&&length<600||options.duration==='medium'&&length>=600&&length<1800||options.duration==='long'&&length>=1800)&&(options.date==='all'||relativeDays(v.uploaded)<=(options.date==='week'?7:30))});
 if(options.sort==='newest')return results.sort((a,b)=>relativeDays(a.uploaded)-relativeDays(b.uploaded));
 if(options.sort==='views')return results.sort((a,b)=>views(b.views)-views(a.views));
 return results;
}
export function channelByHandle(handle:string):{name:string;handle:string;videos:Video[]}|null {const matching=videos.filter(v=>v.handle.toLowerCase()===handle.trim().toLowerCase());return matching.length?{name:matching[0].channel,handle:matching[0].handle,videos:matching}:null}
