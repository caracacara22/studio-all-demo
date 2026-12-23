import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultTools, insertAt, insertionIndex, library, matchToolPreset, readTools, slotHeight, storageKey, toolPresets } from '../app/@layout/workbench/tool-library';

const first = library[0]!, second = library[1]!, third = library[2]!;

describe('saved workbench shortcuts', () => {
  afterEach(() => vi.unstubAllGlobals());

  function readStored(value: string | null) {
    const getItem = vi.fn(() => value);
    vi.stubGlobal('localStorage', { getItem });
    const order = readTools();
    expect(getItem).toHaveBeenCalledWith(storageKey);
    return order;
  }

  it('returns a fresh copy of the defaults when storage is absent or blocked', () => {
    vi.stubGlobal('localStorage', undefined);
    const order = readTools();
    expect(order).toEqual(defaultTools);
    expect(order).not.toBe(defaultTools);
    vi.stubGlobal('localStorage', { getItem() { throw new Error('Storage disabled'); } });
    expect(readTools()).toEqual(defaultTools);
  });

  it.each([null, 'bad JSON', 'null', '{}', '"text"', '["unknown","__proto__","constructor",42,null]'])(
    'falls back to the defaults for missing or invalid data %j',
    value => expect(readStored(value)).toEqual(defaultTools),
  );

  it('preserves an intentionally empty rail', () => {
    expect(readStored('[]')).toEqual([]);
    expect(matchToolPreset(readStored('[]'))).toBeUndefined();
  });

  it('starts on General and recognizes each saved preset by its complete order', () => {
    expect(matchToolPreset(readStored(null))?.id).toBe('general');
    expect(toolPresets).toHaveLength(3);
    for (const preset of toolPresets) {
      expect(matchToolPreset(readStored(JSON.stringify(preset.tools)))).toBe(preset);
    }
  });

  it('treats additions, removals and reordering as custom until the exact layout is restored', () => {
    const extended = [...defaultTools, 'render' as const];
    expect(matchToolPreset(readStored(JSON.stringify(extended)))).toBeUndefined();
    expect(matchToolPreset(defaultTools.slice(1))).toBeUndefined();
    const moved = insertAt(defaultTools, 'image', 2);
    expect(matchToolPreset(moved)).toBeUndefined();
    expect(matchToolPreset(insertAt(moved, 'image', 0))?.id).toBe('general');
  });

  it('keeps the first occurrence of valid IDs in saved order', () => {
    const data = [third, 'unknown', null, first, third, '__proto__', 2, second, first];
    expect(readStored(JSON.stringify(data))).toEqual([third, first, second]);
  });
});

describe('workbench shortcut insertion and reordering', () => {
  it('inserts a new shortcut between neighbors and clamps drops outside the rail', () => {
    const order = [first, third];
    expect(insertAt([], second, 0)).toEqual([second]);
    expect(insertAt(order, second, 1)).toEqual([first, second, third]);
    expect(insertAt(order, second, -1)).toEqual([second, first, third]);
    expect(insertAt(order, second, 20)).toEqual([first, third, second]);
    expect(order).toEqual([first, third]);
  });

  it('moves an existing shortcut to its final index without duplicating it or mutating the input', () => {
    const order = [first, second, third];
    expect(insertAt(order, first, 2)).toEqual([second, third, first]);
    expect(insertAt(order, third, 0)).toEqual([third, first, second]);
    expect(insertAt(order, second, 1)).toEqual(order);
    expect(order).toEqual([first, second, third]);
  });

  it('bounds insertion at either end, including an empty rail', () => {
    for (const previous of [null, 0, 2]) {
      expect(insertionIndex(-slotHeight, 3, previous)).toBe(0);
      expect(insertionIndex(6 * slotHeight, 3, previous)).toBe(3);
    }
    expect(insertionIndex(slotHeight, 0, null)).toBe(0);
  });

  it('keeps a stationary pointer in its initial slot, including just beyond each midpoint', () => {
    for (const y of [0, 0.49, 0.5, 0.51, 0.75, 1.5, 1.9, 2.75]) {
      const expected = Math.round(y);
      let previous: number | null = null;
      for (let frame = 0; frame < 5; frame++) {
        previous = insertionIndex(y * slotHeight, 3, previous);
        expect(previous).toBe(expected);
      }
    }
  });

  it('holds a five-pixel margin on either side of the midpoint before switching slots', () => {
    const boundary = 1.5 * slotHeight;
    expect(insertionIndex(boundary + 5, 3, 1)).toBe(1);
    expect(insertionIndex(boundary + 6, 3, 1)).toBe(2);
    expect(insertionIndex(boundary - 5, 3, 2)).toBe(2);
    expect(insertionIndex(boundary - 6, 3, 2)).toBe(1);
  });

  it('follows rapid jumps across multiple slots in either direction', () => {
    const end = insertionIndex(4.8 * slotHeight, 5, 0);
    expect(end).toBe(5);
    expect(insertionIndex(0.7 * slotHeight, 5, end)).toBe(1);
  });
});
