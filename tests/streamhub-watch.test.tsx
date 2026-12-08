import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('demo watch page labels fictional video and accepts a local file',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://aurora.test/watch?video=demo-1'});
 const old=new Map<string,PropertyDescriptor|undefined>();
 for(const [name,value] of Object.entries({window:dom.window,self:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,location:dom.window.location,HTMLElement:dom.window.HTMLElement,SVGElement:dom.window.SVGElement,MutationObserver:dom.window.MutationObserver,File:dom.window.File,requestAnimationFrame:(fn:FrameRequestCallback)=>setTimeout(fn,0)})){old.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value})}
 const previousCreate=URL.createObjectURL,previousRevoke=URL.revokeObjectURL;
 URL.createObjectURL=()=> 'blob:local-test';URL.revokeObjectURL=()=>{};
 try{
  const React=await import('react');const {render,screen,cleanup,waitFor}=await import('@testing-library/react');const user=(await import('@testing-library/user-event')).default.setup({document:dom.window.document});const Watch=(await import('../components/streamhub/watch')).default;
  const view=render(React.createElement(Watch));
  assert.ok(await screen.findByRole('heading',{name:'Small hours, slow sounds'}));
  assert.ok(screen.getByLabelText('StreamHub generated sample video'));assert.ok(view.container.querySelector('track[src="/demo/streamhub-sample.en.vtt"]'));assert.ok(screen.getByLabelText('Buffered video'));
  assert.equal((screen.getByRole('button',{name:'Play'}) as HTMLButtonElement).disabled,false);
  await user.click(screen.getByRole('button',{name:'Watch later'}));
  assert.ok(JSON.parse(dom.window.localStorage.getItem('streamhub-ui')||'{}').saved.includes('demo-1'));
  await user.type(screen.getByLabelText('Add a demo comment'),'Hello demo');
  await user.click(screen.getByRole('button',{name:'Comment'}));
  assert.ok(screen.getByText('Hello demo'));await user.click(screen.getByRole('button',{name:'like comment: Hello demo'}));assert.equal(JSON.parse(dom.window.localStorage.getItem('streamhub-watch-demo')||'{}').commentVotes['demo-1']['Hello demo'],'like');
  await user.click(screen.getByRole('button',{name:'Reply / show replies'}));
  await user.type(screen.getByLabelText('Reply to comment'),'A reply');
  await user.click(screen.getByRole('button',{name:'Add local reply'}));
  assert.ok(screen.getByText(/A reply/));
  const input=view.container.querySelector('input[type=file]') as HTMLInputElement;
  await user.upload(input,new dom.window.File(['video'], 'my-video.mp4',{type:'video/mp4'}));
  await waitFor(()=>assert.ok(screen.getByLabelText('Your local video')));
  assert.equal((screen.getByRole('button',{name:'Play'}) as HTMLButtonElement).disabled,false);
  cleanup();
 }finally{URL.createObjectURL=previousCreate;URL.revokeObjectURL=previousRevoke;dom.window.close();for(const [name,descriptor] of old){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name)}}
});
