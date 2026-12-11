import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearQueryCache,
  getCachedValue,
  invalidateCachePrefix,
  setCachedValue,
  useDebouncedValue,
} from '../lib/query-cache';

describe('query-cache and useDebouncedValue', () => {
  afterEach(() => {
    clearQueryCache();
    vi.useRealTimers();
  });

  it('stores, retrieves, and invalidates cached entries by prefix', () => {
    setCachedValue('events:p1', [{ id: '1' }]);
    setCachedValue('bookings:mine', [{ id: 'b1' }]);

    expect(getCachedValue<Array<{ id: string }>>('events:p1')).toEqual([{ id: '1' }]);

    invalidateCachePrefix('events:');
    expect(getCachedValue('events:p1')).toBeUndefined();
    expect(getCachedValue('bookings:mine')).toEqual([{ id: 'b1' }]);
  });

  it('debounces rapid value changes', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ val }) => useDebouncedValue(val, 200),
      { initialProps: { val: 'a' } },
    );

    expect(result.current).toBe('a');
    rerender({ val: 'ab' });
    rerender({ val: 'abc' });
    expect(result.current).toBe('a');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('abc');
  });
});
