import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('search and channel pages show demo results and honest unavailable sections',async()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://aurora.test/search?q=quiet'});
 const originals=new Map<string,PropertyDescriptor|undefined>();
 for(const [name,value] of Object.entries({window:dom.window,self:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,location:dom.window.location,history:dom.window.history,HTMLElement:dom.window.HTMLElement,SVGElement:dom.window.SVGElement,MutationObserver:dom.window.MutationObserver,requestAnimationFrame:(fn:FrameRequestCallback)=>setTimeout(fn,0)})){originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value})}
 try{
  const React=await import('react');const {render,screen,cleanup}=await import('@testing-library/react');const user=(await import('@testing-library/user-event')).default.setup({document:dom.window.document});const SearchPage=(await import('../components/streamhub/search-page')).default;const ChannelPage=(await import('../components/streamhub/channel-page')).default;
  const view=render(React.createElement(SearchPage));assert.ok(await screen.findByText(/3 demo results/));
  await user.selectOptions(screen.getByLabelText('Category'),'Music');assert.ok(screen.getByText(/2 demo results/));assert.equal(new URL(dom.window.location.href).searchParams.get('category'),'Music');view.unmount();render(React.createElement(SearchPage));assert.equal((await screen.findByLabelText('Category') as unknown as HTMLSelectElement).value,'Music');cleanup();
  dom.window.history.replaceState(null,'','/channel?handle=%40quietcurrent');render(React.createElement(ChannelPage));assert.ok(await screen.findByRole('heading',{name:'Quiet Current'}));
  await user.click(screen.getByRole('button',{name:'Subscribe · local demo'}));assert.equal(JSON.parse(dom.window.localStorage.getItem('streamhub-watch-demo')||'{}').subscriptions['@quietcurrent'],true);await user.click(screen.getByRole('tab',{name:'Videos'}));assert.ok(screen.getByLabelText('Sort videos'));await user.click(screen.getByRole('tab',{name:'Shorts'}));assert.ok(screen.getByRole('heading',{name:'Shorts coming soon'}));
  cleanup();
 }finally{dom.window.close();for(const [name,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name)}}
});
