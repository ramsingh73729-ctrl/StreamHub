export type Draft={id:string;title:string;description:string;category:string;tags:string;language:string;audience:string;visibility:string;schedule:string;updated:string};
const key='streamhub-demo-drafts';
export function readDrafts():Draft[]{const value=localStorage.getItem(key);if(!value)return [];const parsed:unknown=JSON.parse(value);if(!Array.isArray(parsed))throw new Error('Invalid saved draft data');return parsed.filter((x):x is Draft=>typeof x==='object'&&x!==null&&typeof (x as Draft).id==='string'&&typeof (x as Draft).title==='string')}
export function writeDraft(draft:Draft){const existing=readDrafts();localStorage.setItem(key,JSON.stringify([draft,...existing.filter(x=>x.id!==draft.id)]))}
export function deleteDraft(id:string){localStorage.setItem(key,JSON.stringify(readDrafts().filter(x=>x.id!==id)))}
export function fileError(file:Pick<File,'type'|'size'|'name'>){
 const types:Record<string,string>={'video/mp4':'.mp4','video/webm':'.webm','video/quicktime':'.mov'};
 const extension=types[file.type];
 if(!extension||!file.name.toLowerCase().endsWith(extension))return 'Choose an MP4, WebM or MOV file with a matching extension and declared type.';
 if(file.size>200*1024*1024)return 'Demo limit is 200 MB.';
 if(file.size===0)return 'Choose a non-empty file.';
 return '';
}
