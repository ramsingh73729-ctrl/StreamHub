export type DemoShort={id:string;title:string;channel:string;handle:string;avatar:string;source:string;duration:number};
export const shorts:DemoShort[]=[
 {id:'short-1',title:'A little colour for your day',channel:'Quiet Current',handle:'@quietcurrent',avatar:'QC',source:'/demo/streamhub-vertical.mp4',duration:12},
 {id:'short-2',title:'A quick creative break',channel:'Pixel Camp',handle:'@pixelcamp',avatar:'PC',source:'/demo/streamhub-vertical.mp4',duration:12},
 {id:'short-3',title:'A moment to reset',channel:'Open Notebook',handle:'@opennotebook',avatar:'ON',source:'/demo/streamhub-vertical.mp4',duration:12},
];
export function shortLink(origin:string,id:string){const url=new URL('/shorts',origin);url.searchParams.set('video',id);return url.toString()}
