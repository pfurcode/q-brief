import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface PillMetrics {
  left: number;
  width: number;
  ready: boolean;
}

/**
 * Tracks the active button's horizontal bounds inside a relative segmented control
 * so an animated pill background can glide smoothly between options.
 */
export function useSlidingPill<T extends string>(activeKey: T, depsKey?: string | number) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<T, HTMLElement>>(new Map());
  const [metrics, setMetrics] = useState<PillMetrics>({ left: 0, width: 0, ready: false });

  const registerItem = useCallback(
    (key: T) => (el: HTMLElement | null) => {
      if (el) {
        itemRefs.current.set(key, el);
      } else {
        itemRefs.current.delete(key);
      }
    },
    [],
  );

  const measure = useCallback(() => {
    const activeEl = itemRefs.current.get(activeKey);
    if (!activeEl) {
      setMetrics((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setMetrics((prev) =>
      prev.ready && prev.left === left && prev.width === width
        ? prev
        : { left, width, ready: width > 0 },
    );
  }, [activeKey]);

  useLayoutEffect(() => {
    measure();
  }, [measure, depsKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  return { containerRef, registerItem, metrics };
}
