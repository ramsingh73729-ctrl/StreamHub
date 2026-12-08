export const categories = ['All','Music','Gaming','Live','News','Podcasts','Coding','Learning','Travel','Food','Art'] as const;
export type Category = typeof categories[number];
export type Video = { id:string; title:string; channel:string; handle:string; category:Category; duration:string; views:string; uploaded:string; colors:[string,string]; label:string };
const entries: [string,string,Category,string,string,string,string,[string,string]][] = [
 ['Small hours, slow sounds','Quiet Current','Music','42:18','24K','2 days ago','SLOW MORNINGS',['#323c37','#c9a579']],
 ['Building a tiny world, one block at a time','Pixel Camp','Gaming','18:42','8.4K','5 days ago','PIXEL CAMP',['#214e3c','#a5c78a']],
 ['A better way to learn anything','Open Notebook','Learning','12:06','16K','1 week ago','THE LEARNING EDIT',['#38655a','#c0d0b9']],
 ['Rain on the window, code on the screen','Night Shift','Coding','36:12','42K','3 weeks ago','NIGHT SHIFT',['#2d405d','#91aaa7']],
 ['The stories behind everyday streets','City Atlas','Travel','16:34','11K','3 days ago','CITY NOTES',['#864d40','#daa387']],
 ['A room for conversations that matter','Common Room','Podcasts','54:09','6.2K','1 week ago','COMMON ROOM',['#865f58','#d6ad87']],
 ['A quiet hour in the mountains','Little Elsewhere','Travel','22:08','31K','2 weeks ago','GO SLOW',['#3d5851','#a8b9a2']],
 ['Five meals for a calmer week','Table Club','Food','14:25','13K','4 days ago','AT THE TABLE',['#ac5c43','#edbd91']],
 ['Making a sketchbook from scratch','Paper and Shape','Art','19:52','7.8K','1 month ago','PAPER & SHAPE',['#70566a','#d4aaa4']],
 ['An honest guide to creative projects','Studio Sunday','Learning','11:30','9.1K','6 days ago','FIRST DRAFT',['#4d6573','#d4ab82']],
 ['Soft focus: instrumental for deep work','Quiet Current','Music','58:12','52K','1 month ago','DEEP FOCUS',['#4d5974','#c89890']],
 ['What makes a great game world?','Pixel Camp','Gaming','24:16','18K','2 weeks ago','WORLD BUILDING',['#423d55','#d8b07b']],
 ['The weekly briefing, made simple','Daybreak Desk','News','08:32','5.8K','1 day ago','DAYBREAK',['#395a66','#a7c2ac']],
 ['Behind the scenes of a small live session','Room Sessions','Live','31:04','3.1K','6 days ago','ROOM SESSIONS',['#8a574d','#d5a785']],
 ['Make a personal website feel like you','Night Shift','Coding','28:10','14K','1 week ago','MAKE IT YOURS',['#354659','#8ebcb0']],
 ['A long walk with no destination','Little Elsewhere','Travel','25:46','19K','2 months ago','OUTSIDE, SLOWLY',['#4c645b','#c0ae83']],
 ['Finding your own pace','Common Room','Podcasts','47:21','4.7K','4 weeks ago','TAKE YOUR TIME',['#594a62','#c5978c']],
 ['The perfect cup is a small ritual','Table Club','Food','09:18','12K','1 week ago','SLOW RITUALS',['#885c47','#dfb68e']],
 ['A beginner’s guide to visual notes','Open Notebook','Learning','17:12','10K','2 weeks ago','VISUAL NOTES',['#7b906c','#d7c8a0']],
 ['From blank page to a little illustration','Paper and Shape','Art','21:43','6.9K','3 weeks ago','MAKE SOMETHING',['#88675c','#e2b296']],
 ['An evening mix for the way home','Room Sessions','Music','39:10','21K','5 days ago','THE WAY HOME',['#714d56','#d2917e']],
 ['A live desk session with independent makers','Studio Sunday','Live','45:38','2.8K','2 weeks ago','AT THE DESK',['#5d606d','#c9a78e']],
 ['A simple explanation of today’s big story','Daybreak Desk','News','10:07','7.3K','8 days ago','THE EXPLAINER',['#49636b','#acc4b3']],
 ['Designing an interface that feels calm','Studio Sunday','Coding','23:56','15K','3 weeks ago','LESS, BUT BETTER',['#776b5f','#d3c1a0']],
];
export const videos:Video[] = entries.map((x,i)=>({id:`demo-${i+1}`,title:x[0],channel:x[1],handle:`@${x[1].toLowerCase().replace(/\s/g,'')}`,category:x[2],duration:x[3],views:x[4],uploaded:x[5],label:x[6],colors:x[7]}));
export function filterVideos(query:string,category:Category,hidden:string[],savedOnly:boolean,saved:string[]){const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);return videos.filter(v=>!hidden.includes(v.id)&&(!savedOnly||saved.includes(v.id))&&(category==='All'||v.category===category)&&words.every(w=>`${v.title} ${v.channel} ${v.category}`.toLowerCase().includes(w)))}
