import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

test('demo search, filters, Watch Later, hide/restore, theme and unavailable actions', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {url:'https://aurora.test/streamhub'});
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries({window:dom.window,self:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,location:dom.window.location,HTMLElement:dom.window.HTMLElement,SVGElement:dom.window.SVGElement,MutationObserver:dom.window.MutationObserver,requestAnimationFrame:(fn:FrameRequestCallback)=>setTimeout(fn,0)})) {
    originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
  }
  try {
    const React=await import('react');
    const {render,screen,waitFor,cleanup}=await import('@testing-library/react');
    const user=(await import('@testing-library/user-event')).default.setup({document:dom.window.document});
    const Home=(await import('../components/streamhub/home')).default;
    const view=render(React.createElement(Home));
    await screen.findByRole('button',{name:'Watch demo: Small hours, slow sounds'});
    const input=screen.getByRole('combobox',{name:'Search demo videos'});
    await user.type(input,'quiet');
    assert.ok(screen.getByRole('listbox'));
    await user.keyboard('{Enter}');
    assert.match(screen.getByText(/Results for/).textContent||'',/3 videos/);
    await user.click(screen.getByRole('button',{name:'Music',pressed:false}));
    assert.match(screen.getByText(/Results for/).textContent||'',/2 videos/);
    await user.click(screen.getByRole('button',{name:'Clear filters'}));
    await user.click(screen.getByRole('button',{name:'More options for Small hours, slow sounds'}));
    await user.click(screen.getByRole('menuitem',{name:'Save to Watch later'}));
    await waitFor(()=>assert.ok(dom.window.localStorage.getItem('streamhub-ui')?.includes('demo-1')));
    view.unmount();
    render(React.createElement(Home));
    await screen.findByRole('button',{name:'Watch later'});
    await user.click(screen.getByRole('button',{name:'Watch later'}));
    assert.ok(await screen.findByRole('button',{name:'Watch demo: Small hours, slow sounds'}));
    await user.click(screen.getByRole('button',{name:'More options for Small hours, slow sounds'}));
    await user.click(screen.getByRole('menuitem',{name:'Not interested'}));
    assert.ok(screen.getByText(/No visible saved videos/));
    await user.click(screen.getByRole('button',{name:'Restore hidden videos'}));
    assert.ok(screen.getByRole('button',{name:'Watch demo: Small hours, slow sounds'}));
    await user.click(screen.getByRole('button',{name:'Switch to dark theme'}));
    await waitFor(()=>assert.equal(dom.window.document.documentElement.dataset.shTheme,'dark'));
    await user.click(screen.getByRole('button',{name:'Collapse sidebar'}));
    assert.equal(screen.getByRole('button',{name:'Expand sidebar'}).getAttribute('aria-expanded'),'false');
    await waitFor(()=>assert.equal(JSON.parse(dom.window.localStorage.getItem('streamhub-ui')||'{}').collapsed,true));
    assert.ok(screen.getAllByRole('link',{name:'Shorts'}).every(link=>link.getAttribute('href')==='/shorts'));
    cleanup();
  } finally {
    dom.window.close();
    for(const [name,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else Reflect.deleteProperty(globalThis,name)}
  }
});
