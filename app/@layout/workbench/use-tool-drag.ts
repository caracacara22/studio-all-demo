import { computed, onBeforeUnmount, shallowRef, type Ref } from 'vue';
import { insertionIndex, slotHeight, type ToolId } from './tool-library';

type Point = { x: number; y: number };
type Origin = 'library' | 'rail';
interface Gesture {
  pointer: number;
  id: ToolId;
  origin: Origin;
  start: Point;
  source: HTMLElement;
  grabY: number;
}
interface Drag {
  id: ToolId;
  origin: Origin;
  slot: number | null;
  phase: 'drag' | 'land' | 'return';
}

export function useToolDrag(
  rail: Readonly<Ref<HTMLElement | null>>,
  order: Ref<ToolId[]>,
  drop: (id: ToolId, index: number) => void,
) {
  const drag = shallowRef<Drag | null>(null);
  const point = shallowRef<Point>({ x: 0, y: 0 });
  const pending = shallowRef(false);
  const moving = computed(() => drag.value?.phase === 'drag');
  let gesture: Gesture | null = null;
  let pointer: Point = { x: 0, y: 0 };
  let frame = 0, lastTime = 0, endTimer = 0;

  function start(event: PointerEvent, id: ToolId, origin: Origin) {
    if (gesture || moving.value || event.button !== 0 || !event.isPrimary) return;
    if (origin === 'library' && order.value.includes(id)) return;
    clearAnimation();
    const source = event.currentTarget as HTMLElement;
    const grabY = origin === 'rail' ? event.clientY - source.getBoundingClientRect().top : 0;
    gesture = { id, origin, source, grabY, pointer: event.pointerId, start: { x: event.clientX, y: event.clientY } };
    pending.value = true;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    window.addEventListener('keydown', onKey, true);
  }

  function move(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!moving.value) {
      const { id, start, source, origin, pointer: pointerId } = gesture;
      if (Math.hypot(pointer.x - start.x, pointer.y - start.y) <= 5) return;
      try { source.setPointerCapture(pointerId); }
      catch { cancel(); return; }
      source.addEventListener('lostpointercapture', cancel);
      drag.value = { id, origin, slot: origin === 'rail' ? order.value.indexOf(id) : null, phase: 'drag' };
      window.addEventListener('wheel', swallow, { capture: true, passive: false });
      lastTime = performance.now();
      frame = requestAnimationFrame(autoScroll);
    }
    swallow(event);
    preview();
  }

  function preview() {
    const el = rail.value, current = drag.value;
    if (!el || !current) return;
    const rect = el.getBoundingClientRect();
    const { x, y } = pointer;
    const inside = x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
    let slot: number | null = null;
    let position = pointer;
    if (inside) {
      const count = order.value.length - Number(current.origin === 'rail');
      slot = insertionIndex(y - rect.top + el.scrollTop - (gesture?.grabY ?? 0), count, current.slot);
      const center = slotCenter(el, slot);
      // Gently pull the copy toward the open slot without taking it away
      // from the cursor, even when hovering over the empty end of the rail.
      position = { x: x + (center.x - x) * 0.32, y: y + Math.max(-9, Math.min(9, (center.y - y) * 0.24)) };
    }
    if (slot !== current.slot) drag.value = { ...current, slot };
    point.value = position;
  }

  function slotCenter(el: HTMLElement, slot: number): Point {
    const rect = el.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + (slot + 0.5) * slotHeight - el.scrollTop };
  }

  function autoScroll(time: number) {
    const el = rail.value;
    if (!moving.value || !el) return;
    const dt = Math.min(32, time - lastTime);
    lastTime = time;
    if (drag.value?.slot !== null && el.scrollHeight > el.clientHeight) {
      const rect = el.getBoundingClientRect();
      const edge = Math.min(44, rect.height / 4);
      const speed = Math.max(0, 1 - (rect.bottom - pointer.y) / edge) - Math.max(0, 1 - (pointer.y - rect.top) / edge);
      if (speed) {
        const previous = el.scrollTop;
        el.scrollTop += Math.sign(speed) * Math.max(1, Math.abs(speed) * 0.58 * dt);
        if (el.scrollTop !== previous) preview();
      }
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function release(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    if (moving.value) {
      swallow(event);
      pointer = { x: event.clientX, y: event.clientY };
      preview();
    }
    finish(true);
  }

  function cancel(event?: Event) {
    if (event && 'pointerId' in event && event.pointerId !== gesture?.pointer) return;
    finish(false);
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') { swallow(event); cancel(); }
  }

  function finish(accept: boolean) {
    if (!gesture) return;
    const { source, origin, id } = gesture, current = drag.value, el = rail.value;
    cleanup();
    if (!current || !el) return;
    // A captured pointer can synthesize a click on the original plus or
    // shortcut even on release outside the rail.
    window.addEventListener('click', suppressClick, true);
    window.addEventListener('pointerdown', allowClick, { capture: true, once: true });
    const target = accept ? current.slot : null;
    let position: Point;
    if (target !== null) {
      position = slotCenter(el, target);
      drop(id, target);
    } else if (origin === 'rail') {
      position = slotCenter(el, order.value.indexOf(id));
    } else {
      const rect = source.getBoundingClientRect();
      position = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    drag.value = { ...current, slot: null, phase: target === null ? 'return' : 'land' };
    point.value = position;
    endTimer = window.setTimeout(clearAnimation, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 220);
  }

  function swallow(event: Event) { event.preventDefault(); event.stopImmediatePropagation(); }
  function suppressClick(event: MouseEvent) { if (event.detail) swallow(event); }
  function allowClick() {
    window.removeEventListener('click', suppressClick, true);
    window.removeEventListener('pointerdown', allowClick, true);
  }
  function clearAnimation() { window.clearTimeout(endTimer); drag.value = null; }
  function cleanup() {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('wheel', swallow, true);
    const prior = gesture;
    gesture = null;
    pending.value = false;
    prior?.source.removeEventListener('lostpointercapture', cancel);
    if (prior?.source.hasPointerCapture(prior.pointer)) prior.source.releasePointerCapture(prior.pointer);
  }
  onBeforeUnmount(() => {
    cleanup();
    clearAnimation();
    allowClick();
  });
  return { drag, point, pending, moving, start, cancel };
}
