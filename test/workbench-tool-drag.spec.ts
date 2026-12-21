import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRenderer, defineComponent, shallowRef } from 'vue';
import { insertAt, library, slotHeight, type ToolId } from '../app/@layout/workbench/tool-library';
import { useToolDrag } from '../app/@layout/workbench/use-tool-drag';

const [first, second, third, fourth] = library as [ToolId, ToolId, ToolId, ToolId, ...ToolId[]];
const pointerId = 1;
const railTop = 100, railX = 25;

// Node's EventTarget treats a bare boolean differently from the DOM when
// removing a capture listener. Normalize the browser form in our harness.
class BrowserEvents extends EventTarget {
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    super.addEventListener(type, listener, typeof options === 'boolean' ? { capture: options } : options);
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    super.removeEventListener(type, listener, typeof options === 'boolean' ? { capture: options } : options);
  }
}

function pointerEvent(type: string, x: number, y: number, id = pointerId) {
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX: x, clientY: y, pointerId: id, button: 0,
    buttons: type === 'pointerup' ? 0 : 1, isPrimary: id === pointerId, pointerType: 'mouse',
  });
}

class Source extends BrowserEvents {
  top = 150;
  left = 160;
  capture: number | null = null;
  getBoundingClientRect() {
    return { left: this.left, top: this.top, right: this.left + 120, bottom: this.top + slotHeight, width: 120, height: slotHeight };
  }
  setPointerCapture = vi.fn((id: number) => { this.capture = id; });
  hasPointerCapture(id: number) { return this.capture === id; }
  loseCapture(id: number) {
    this.capture = null;
    this.dispatchEvent(pointerEvent('lostpointercapture', 0, 0, id));
  }
  releasePointerCapture = vi.fn((id: number) => this.loseCapture(id));
}

type Node = { parent?: Node; text?: string };
const renderer = createRenderer<Node, Node>({
  patchProp: () => {}, insert: (child, parent) => { child.parent = parent; }, remove: child => { delete child.parent; },
  createElement: () => ({}), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text; }, setElementText: (node, text) => { node.text = text; },
  parentNode: node => node.parent ?? null, nextSibling: () => null,
});

let teardown: (() => void) | undefined;
afterEach(() => {
  teardown?.();
  teardown = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup({ height = 4 * slotHeight, scrollHeight = height, order = [first, second, third] } = {}) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const windowEvents = Object.assign(new BrowserEvents(), { setTimeout, clearTimeout });
  const frames = new Map<number, FrameRequestCallback>();
  let lastFrame = 0;
  vi.stubGlobal('window', windowEvents);
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++lastFrame, fn); return lastFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  function frame(ms = 16) {
    vi.advanceTimersByTime(ms);
    const callbacks = [...frames.values()];
    frames.clear();
    for (const fn of callbacks) fn(performance.now());
  }

  let scrollTop = 0;
  const rail = {
    get scrollTop() { return scrollTop; },
    set scrollTop(value: number) { scrollTop = Math.min(scrollHeight - height, Math.max(0, value)); },
    clientHeight: height, scrollHeight,
    getBoundingClientRect: () => ({ left: 0, right: 54, top: railTop, bottom: railTop + height, width: 54, height }),
  };
  const tools = shallowRef(order);
  const drop = vi.fn((id: ToolId, index: number) => { tools.value = insertAt(tools.value, id, index); });
  let api!: ReturnType<typeof useToolDrag>;
  const app = renderer.createApp(defineComponent({
    setup() {
      api = useToolDrag(shallowRef(rail as unknown as HTMLElement), tools, drop);
      return () => null;
    },
  }));
  app.mount({});
  function unmount() { app.unmount(); teardown = undefined; }
  teardown = unmount;
  const source = new Source();
  function dispatch(event: Event, target = windowEvents) {
    target.dispatchEvent(event);
    return event;
  }
  function start(id: ToolId, origin: 'library' | 'rail', x: number, y: number) {
    source.addEventListener('pointerdown', event => api.start(event as PointerEvent, id, origin), { once: true });
    const event = pointerEvent('pointerdown', x, y);
    windowEvents.dispatchEvent(event);
    source.dispatchEvent(event);
  }
  return {
    api, tools, drop, source, rail, frames, frame, unmount, start, dispatch,
    move: (x: number, y: number, id = pointerId) => dispatch(pointerEvent('pointermove', x, y, id)),
    release: (x: number, y: number, id = pointerId) => dispatch(pointerEvent('pointerup', x, y, id)),
    click: (detail: number) => dispatch(Object.assign(new Event('click', { cancelable: true }), { detail })),
  };
}

describe('workbench drag gesture', () => {
  it('waits until movement exceeds 5 px and ignores other pointers', () => {
    const { api, start, source, move, release, drop, click } = setup();
    start(fourth, 'library', 170, 160);
    expect(api.pending.value).toBe(true);
    expect(move(166, 163).defaultPrevented).toBe(false);
    move(110, 170, 2);
    release(110, 170, 2);
    expect(api.pending.value).toBe(true);
    expect(api.moving.value).toBe(false);
    expect(source.setPointerCapture).not.toHaveBeenCalled();
    expect(release(166, 163).defaultPrevented).toBe(false);
    expect(click(1).defaultPrevented).toBe(false);
    expect(api.pending.value).toBe(false);
    expect(drop).not.toHaveBeenCalled();

    start(fourth, 'library', 170, 160);
    expect(move(164, 160).defaultPrevented).toBe(true);
    expect(api.moving.value).toBe(true);
    expect(source.setPointerCapture).toHaveBeenCalledWith(pointerId);
  });

  it('adds into the preview slot and suppresses only the trailing pointer click', () => {
    const { api, start, move, release, click, drop, tools, source, frame } = setup();
    start(fourth, 'library', 170, 160);
    const y = railTop + slotHeight;
    move(railX, y);
    expect(api.drag.value?.slot).toBe(1);
    expect(api.point.value).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    expect(tools.value).toEqual([first, second, third]);
    release(railX, y);
    expect(drop).toHaveBeenCalledExactlyOnceWith(fourth, 1);
    expect(tools.value).toEqual([first, fourth, second, third]);
    expect(source.hasPointerCapture(pointerId)).toBe(false);
    expect(api.pending.value).toBe(false);
    expect(api.drag.value?.phase).toBe('land');
    expect(click(1).defaultPrevented).toBe(true);
    expect(click(0).defaultPrevented).toBe(false);
    start(fourth, 'library', 170, 160);
    expect(click(1).defaultPrevented).toBe(false);
    frame(300);
    expect(api.drag.value).toBeNull();
  });

  it('holds a slot as rows shift and reorders an existing shortcut on release', () => {
    const { api, start, source, move, release, tools, drop } = setup();
    source.left = 0;
    source.top = railTop;
    const grab = 26;
    start(first, 'rail', railX, railTop + grab);
    const y = railTop + grab + 2 * slotHeight;
    move(railX, y);
    expect(api.drag.value?.slot).toBe(2);
    const dragging = api.drag.value;
    const ghost = api.point.value;
    source.top = railTop + 2 * slotHeight;
    for (let i = 0; i < 3; i++) move(railX, y);
    move(railX + 4, y - 1);
    expect(api.drag.value).toBe(dragging);
    expect(api.point.value).not.toEqual(ghost);
    expect(api.drag.value?.slot).toBe(2);
    expect(tools.value).toEqual([first, second, third]);
    release(railX, y);
    expect(drop).toHaveBeenCalledExactlyOnceWith(first, 2);
    expect(tools.value).toEqual([second, third, first]);
  });

  it.each(['outside', 'Escape', 'lostpointercapture', 'pointercancel', 'blur', 'resize'] as const)(
    'cancels on %s and allows a new gesture',
    action => {
      const { api, start, source, move, release, dispatch, frame, frames, tools, drop } = setup();
      start(fourth, 'library', 170, 160);
      move(railX, railTop + slotHeight);
      expect(api.drag.value?.slot).toBe(1);
      expect(dispatch(new Event('wheel', { cancelable: true })).defaultPrevented).toBe(true);
      if (action === 'outside') release(130, railTop + slotHeight);
      else if (action === 'Escape') dispatch(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
      else if (action === 'lostpointercapture') source.loseCapture(pointerId);
      else if (action === 'pointercancel') dispatch(pointerEvent(action, railX, railTop + slotHeight));
      else dispatch(new Event(action));
      expect(api.pending.value).toBe(false);
      expect(api.moving.value).toBe(false);
      expect(source.hasPointerCapture(pointerId)).toBe(false);
      expect(frames.size).toBe(0);
      expect(dispatch(new Event('wheel', { cancelable: true })).defaultPrevented).toBe(false);
      release(railX, railTop + slotHeight);
      expect(drop).not.toHaveBeenCalled();
      expect(tools.value).toEqual([first, second, third]);
      frame(300);
      expect(api.drag.value).toBeNull();

      start(fourth, 'library', 170, 160);
      move(railX, railTop + slotHeight);
      release(railX, railTop + slotHeight);
      expect(drop).toHaveBeenCalledExactlyOnceWith(fourth, 1);
    },
  );

  it('auto-scrolls at the rail edge and recalculates the slot under a stationary pointer', () => {
    const { api, rail, start, move, release, frame, drop } = setup({ height: 80, scrollHeight: 4 * slotHeight });
    start(fourth, 'library', 170, 160);
    const y = railTop + rail.clientHeight - 2;
    move(railX, y);
    expect(api.drag.value?.slot).toBe(1);
    for (let i = 0; i < 24; i++) frame();
    expect(rail.scrollTop).toBeGreaterThan(slotHeight);
    expect(api.drag.value?.slot).toBe(3);

    rail.scrollTop = slotHeight * 1.5;
    move(120, y);
    const previous = rail.scrollTop;
    frame();
    expect(rail.scrollTop).toBe(previous);
    move(railX, y);
    release(railX, y);
    expect(drop).toHaveBeenCalledExactlyOnceWith(fourth, 3);
  });

  it('resets a gesture if the browser rejects pointer capture', () => {
    const { api, start, source, move, frames, drop } = setup();
    source.setPointerCapture.mockImplementationOnce(() => { throw new Error('Pointer is no longer active'); });
    start(fourth, 'library', 170, 160);
    move(railX, railTop + slotHeight);
    expect(api.pending.value).toBe(false);
    expect(api.moving.value).toBe(false);
    expect(api.drag.value).toBeNull();
    expect(frames.size).toBe(0);
    expect(drop).not.toHaveBeenCalled();
  });

  it('cleans up a live gesture when its workbench unmounts', () => {
    const { start, move, unmount, frames, source, dispatch, release, drop } = setup();
    start(fourth, 'library', 170, 160);
    move(railX, railTop + slotHeight);
    expect(frames.size).toBe(1);
    unmount();
    expect(frames.size).toBe(0);
    expect(source.hasPointerCapture(pointerId)).toBe(false);
    expect(dispatch(new Event('wheel', { cancelable: true })).defaultPrevented).toBe(false);
    expect(release(railX, railTop + slotHeight).defaultPrevented).toBe(false);
    expect(drop).not.toHaveBeenCalled();
  });
});
