import { useEffect, useRef } from 'react';

export default function Logo({ size = 28 }: { size?: number }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current!;
    const host = svg.closest('a, button, .identity, .ai-card') ?? svg;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer = 0;
    function replay() {
      window.clearTimeout(timer);
      svg.classList.add('is-chopping');
      for (const animation of svg.getAnimations({ subtree: true })) {
        animation.currentTime = 0;
      }
      timer = window.setTimeout(() => svg.classList.remove('is-chopping'), 700);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!reduced.matches && entry.intersectionRatio >= 0.5) replay();
    }, { threshold: 0.5 });
    observer.observe(svg);
    // Replay when moving from the wordmark onto the icon itself.
    svg.addEventListener('pointerenter', replay);
    const events = ['pointerenter', 'pointerdown', 'focusin'];
    events.forEach(event => host.addEventListener(event, replay));
    return () => {
      observer.disconnect();
      svg.removeEventListener('pointerenter', replay);
      window.clearTimeout(timer);
      events.forEach(event => host.removeEventListener(event, replay));
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="reporeel-logo"
      aria-hidden="true"
    >
      <path
        className="rr-tab rr-tab-left"
        d="M19 6.5h12.2c1.1 0 2 .6 2.5 1.5l2.5 4.8H14V11.5C14 8.7 16.2 6.5 19 6.5Z"
        fill="currentColor"
      />
      <path
        className="rr-tab rr-tab-right"
        d="M40 6.5h5c2.8 0 5 2.2 5 5v1.3H37.8l-1.4-2.8c-.9-1.7.3-3.5 2.2-3.5H40Z"
        fill="currentColor"
      />
      <rect x="6" y="16" width="52" height="41" rx="12.5" fill="currentColor" />
      <g className="rr-play">
        <path
          d="M25.5 26.2 43.2 36.5 25.5 46.8V26.2Z"
          fill="#ff3600"
          stroke="#ff3600"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
