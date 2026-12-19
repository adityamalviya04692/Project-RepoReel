import { useEffect, useRef } from 'react';

const finePointer = '(hover: hover) and (pointer: fine)';
const prefersReduced = '(prefers-reduced-motion: reduce)';

export default function ShutterCursor() {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cursor = ring.current;
    if (!cursor) return;
    const lens = cursor.querySelector('svg') as SVGSVGElement;
    const root = document.documentElement;
    const enabled = matchMedia(finePointer);
    const reducedMotion = matchMedia(prefersReduced);

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let prevX = 0;
    let prevY = 0;
    let angle = 0;
    let targetAngle = 0;
    let frame = 0;
    let inside = false;
    let initialized = false;
    let activeMode = 'idle';
    let activeTone = 'dark';
    let imageEl: Element | null = null;

    function hide() {
      inside = false;
      initialized = false;
      root.classList.remove('shutter-on');
      cursor!.classList.remove('pressed');
    }

    function detectState() {
      const hit = document.elementFromPoint(tx, ty);
      if (!hit || hit.closest('iframe,textarea,input,select,dialog,[contenteditable=true]')) {
        root.classList.remove('shutter-on');
        return false;
      }

      const image = hit.closest('.source-stack svg');
      imageEl = image;

      const mode = image
        ? 'zoom'
        : hit.closest('.match-output,.grabber')
          ? 'drag'
          : hit.closest('.rack a,.rise-card,.repo-card,.reel-result,.source-metrics,.walk-card')
            ? 'card'
            : hit.closest('button,a,label,summary,[role=button]')
              ? 'action'
              : hit.closest('h1,h2')
                ? 'type'
                : 'idle';

      const onSignal =
        Boolean(
          hit.closest(
            '.band,.btn.primary,.rack a[data-featured="true"],.rack a:hover,.work-header form,.slide-repo a',
          ),
        ) && !root.classList.contains('paper');
      const onLightSurface =
        root.classList.contains('paper') &&
        !hit.closest('.device,.phone,.reel-hint,.btn.secondary,.btn.ghost,.notice,.band');
      const tone = onSignal ? 'signal' : onLightSurface ? 'light' : 'dark';

      if (activeMode !== mode) {
        activeMode = mode;
        cursor!.dataset.mode = mode;
      }
      if (activeTone !== tone) {
        activeTone = tone;
        cursor!.dataset.tone = tone;
      }
      return true;
    }

    function tick() {
      frame = 0;
      if (!inside || !enabled.matches) return;

      const visible = detectState();
      const lerp = reducedMotion.matches ? 1 : 0.24;
      const dx = tx - cx;
      const dy = ty - cy;
      cx += dx * lerp;
      cy += dy * lerp;

      const vx = tx - prevX;
      const vy = ty - prevY;
      const speed = Math.hypot(vx, vy);
      if (!reducedMotion.matches && speed > 0.35) {
        targetAngle += Math.min(speed * 0.42, 16);
        prevX = tx;
        prevY = ty;
      }
      angle += (targetAngle - angle) * (reducedMotion.matches ? 1 : 0.18);

      if (imageEl && activeMode === 'zoom') {
        const rect = imageEl.getBoundingClientRect();
        const scale = 1.68;
        lens.style.width = `${rect.width * scale}px`;
        lens.style.height = `${rect.height * scale}px`;
        lens.style.transform = `translate(${(rect.left - cx) * scale}px, ${(rect.top - cy) * scale}px)`;
      }

      cursor!.style.setProperty('--shutter-rot', `${angle.toFixed(2)}deg`);
      cursor!.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;

      if (visible) {
        root.classList.add('shutter-on');
      }

      if (Math.abs(tx - cx) > 0.15 || Math.abs(ty - cy) > 0.15 || Math.abs(targetAngle - angle) > 0.15) {
        frame = requestAnimationFrame(tick);
      }
    }

    function wake() {
      if (inside && !frame) frame = requestAnimationFrame(tick);
    }

    function updatePosition(clientX: number, clientY: number) {
      if (!enabled.matches) {
        hide();
        return;
      }
      tx = clientX;
      ty = clientY;
      if (!initialized) {
        cx = tx;
        cy = ty;
        prevX = tx;
        prevY = ty;
        initialized = true;
      }
      inside = true;
      wake();
    }

    function onPointerMove(e: PointerEvent) {
      if (e.pointerType === 'touch') {
        hide();
        return;
      }
      updatePosition(e.clientX, e.clientY);
    }

    function onMouseMove(e: MouseEvent) {
      updatePosition(e.clientX, e.clientY);
    }

    function onDown(e: MouseEvent) {
      updatePosition(e.clientX, e.clientY);
      cursor!.classList.add('pressed');
    }

    function onUp() {
      cursor!.classList.remove('pressed');
    }

    function onLeaveWindow() {
      hide();
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    document.addEventListener('mouseleave', onLeaveWindow);
    window.addEventListener('blur', hide);
    window.addEventListener('scroll', wake, { passive: true, capture: true });
    window.addEventListener('hashchange', wake);
    enabled.addEventListener('change', hide);

    return () => {
      hide();
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('mouseleave', onLeaveWindow);
      window.removeEventListener('blur', hide);
      window.removeEventListener('scroll', wake, true);
      window.removeEventListener('hashchange', wake);
      enabled.removeEventListener('change', hide);
    };
  }, []);

  return (
    <div className="shutter" ref={ring} data-mode="idle" data-tone="dark" aria-hidden="true">
      <div className="shutter-face">
        <svg viewBox="0 0 260 264">
          <use href="#source-drawing" />
        </svg>
      </div>
    </div>
  );
}
