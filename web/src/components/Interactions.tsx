import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function ThemeToggle() {
  const [light, setLight] = useState(() => {
    try {
      return localStorage.getItem('reporeel-theme') === 'light';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('paper', light);
  }, [light]);
  const wiping = useRef(false);
  async function change(button: HTMLButtonElement) {
    if (wiping.current) return;
    const root = document.documentElement;
    const update = () => {
      root.classList.toggle('paper', !light);
      setLight(!light);
      try {
        localStorage.setItem('reporeel-theme', light ? 'dark' : 'light');
      } catch {
        /* Storage may be disabled. */
      }
    };
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 2;
    const fill = document.createElement('div');
    fill.className = 'theme-fill';
    fill.style.backgroundColor = light ? '#000' : '#f6f5f1';
    fill.setAttribute('aria-hidden', 'true');
    document.body.append(fill);
    wiping.current = true;
    const reducedMotion = reduced();
    try {
      await fill.animate(
        reducedMotion
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${radius}px at ${x}px ${y}px)` }],
        { duration: reducedMotion ? 160 : 520, easing: 'cubic-bezier(.25,.7,.2,1)', fill: 'both' },
      ).finished;
      update();
      await fill.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, easing: 'ease-out', fill: 'forwards' }).finished;
    } finally {
      fill.remove();
      wiping.current = false;
    }
  }
  const label = light ? 'Switch to dark mode' : 'Switch to light mode';
  return (
    <button
      className="theme-toggle"
      title={label}
      aria-label={label}
      onClick={(e) => change(e.currentTarget)}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        {light ? (
          <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d="M12 1v3" transform={`rotate(${i * 45} 12 12)`} />
            ))}
          </>
        )}
      </svg>
    </button>
  );
}

export function Decode({ text }: { text: string }) {
  const [value, setValue] = useState(text);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const target = el.current!.parentElement!;
    let timer = 0;
    const play = () => {
      if (reduced()) return;
      clearInterval(timer);
      let tick = 0;
      timer = window.setInterval(() => {
        tick++;
        const symbols = '01345789#%+<>/';
        setValue(
          [...text]
            .map((c, i) =>
              i < (text.length * tick) / 10 || c === ' '
                ? c
                : symbols[Math.floor(Math.random() * symbols.length)],
            )
            .join(''),
        );
        if (tick >= 10) clearInterval(timer);
      }, 28);
    };
    target.addEventListener('pointerenter', play);
    target.addEventListener('focus', play);
    return () => {
      clearInterval(timer);
      target.removeEventListener('pointerenter', play);
      target.removeEventListener('focus', play);
    };
  }, [text]);
  return (
    <span ref={el} className="decode">
      <span aria-hidden="true">{value}</span>
      <span className="spoken">{text}</span>
    </span>
  );
}

export function Meter({ value }: { value: string }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('rolling');
        observer.disconnect();
      }
    });
    observer.observe(el.current!);
    return () => observer.disconnect();
  }, [value]);
  return (
    <span ref={el} className="odometer" key={value}>
      <span className="spoken">{value}</span>
      {[...value].map((c, i) => (
        <span aria-hidden="true" key={i}>
          {/\d/.test(c) ? (
            <span style={{ animationDelay: i * 45 + 'ms' }}>
              {[4, 3, 2, 1, 0].map((n) => (
                <span key={n}>{(Number(c) - n + 10) % 10}</span>
              ))}
            </span>
          ) : (
            c
          )}
        </span>
      ))}
    </span>
  );
}

export function Check() {
  return (
    <svg className="draw-check" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m4 12 5 5L20 6" pathLength="1" />
    </svg>
  );
}
let serial = 0;
type Notice = { id: number; message: string; success: boolean };
export function notify(message: string, success = true) {
  window.dispatchEvent(new CustomEvent('repo-notice', { detail: { id: ++serial, message, success } }));
}
export function CopyRepo({ name }: { name: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText('https://github.com/' + name);
      setDone(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1800);
      notify('Copied ' + name);
    } catch {
      notify('Clipboard unavailable. Copy the GitHub link directly.', false);
    }
  }
  return (
    <button className="copy-repo" onClick={copy}>
      {done ? (
        <>
          <Check /> Copied
        </>
      ) : (
        'Copy link'
      )}
    </button>
  );
}
export function Notices() {
  const [items, setItems] = useState<Notice[]>([]);
  function dismiss(id: number) {
    setItems((old) => old.filter((item) => item.id !== id));
  }
  useEffect(() => {
    const timers = new Set<number>();
    function push(e: Event) {
      const item = (e as CustomEvent<Notice>).detail;
      setItems((old) => [...old.slice(-2), item]);
      const timer = window.setTimeout(() => {
        dismiss(item.id);
        timers.delete(timer);
      }, 4000);
      timers.add(timer);
    }
    window.addEventListener('repo-notice', push);
    return () => {
      window.removeEventListener('repo-notice', push);
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);
  return (
    <div className="notice-stack" role="status">
      <AnimatePresence>
        {items.map((item) => (
          <motion.div
            layout
            key={item.id}
            className="notice"
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.72}
            onDragEnd={(_, info) => {
              if (Math.abs(info.offset.x) > 55) dismiss(item.id);
            }}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.24 }}
          >
            {item.success ? <Check /> : '!'}
            <span>{item.message}</span>
            <button aria-label="Dismiss notification" onClick={() => dismiss(item.id)}>
              ×
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
