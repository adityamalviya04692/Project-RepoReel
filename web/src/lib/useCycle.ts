import { useEffect, useRef, useState } from 'react';

// A selection holds until the visitor leaves that group. Never advance a hidden
// panel, a background tab, or the content behind a dialog.
export function useCycle<T extends HTMLElement>(advance: () => void, delay = 6000, enabled = true, allowReducedMotion = false) {
  const [node, ref] = useState<T | null>(null);
  const next = useRef(advance);
  next.current = advance;
  useEffect(() => {
    if (!node || !enabled) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false,
      held = false,
      timer = 0;
    function schedule() {
      clearTimeout(timer);
      if (!visible || held || (motion.matches && !allowReducedMotion) || document.hidden) return;
      timer = window.setTimeout(() => {
        if (!document.querySelector('dialog[open], [aria-modal=true]')) next.current();
        schedule();
      }, delay);
    }
    const pause = () => {
      held = true;
      schedule();
    };
    const resume = () => {
      held = false;
      schedule();
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') resume();
    };
    const blur = (event: FocusEvent) => {
      if (event.relatedTarget && !node.contains(event.relatedTarget as Node)) resume();
    };
    const outside = (event: PointerEvent) => {
      if (held && !node.contains(event.target as Node)) resume();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (!visible) held = false;
        schedule();
      },
      { rootMargin: '-95px 0px 0px' },
    );
    observer.observe(node);
    node.addEventListener('pointerdown', pause, true);
    node.addEventListener('click', pause, true);
    node.addEventListener('keydown', pause, true);
    node.addEventListener('focusin', pause);
    node.addEventListener('focusout', blur);
    node.addEventListener('pointerleave', leave);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('visibilitychange', schedule);
    motion.addEventListener('change', schedule);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      node.removeEventListener('pointerdown', pause, true);
      node.removeEventListener('click', pause, true);
      node.removeEventListener('keydown', pause, true);
      node.removeEventListener('focusin', pause);
      node.removeEventListener('focusout', blur);
      node.removeEventListener('pointerleave', leave);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('visibilitychange', schedule);
      motion.removeEventListener('change', schedule);
    };
  }, [node, delay, enabled, allowReducedMotion]);
  return ref;
}
