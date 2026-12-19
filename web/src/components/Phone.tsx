import { useCycle } from '../lib/useCycle';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Data } from '../lib/data';
import { ago, compact } from '../lib/format';
import { cleanCaption, type ReelItem } from '../lib/reels';

/* A phone that scrolls reels like Instagram does: vertical, one reel per screen, snapping.
   The reel in view (and the next one, preloaded) shows Instagram's official embed straight away;
   every slide carries a bottom bar with the repo and a direct "Open repo" link.
   Instagram's embed can't be autoplayed, muted or asked when a video ends, so an idle feed advances
   on a timer instead; tapping a reel plays it with sound in Instagram's own player, and a reel that
   is playing (the embed has focus) holds the feed until the visitor moves on. */

const ADVANCE_MS = 4500;

export default function Phone({
  items, data, activeKey, onActive, autoplay, onAdd, searching = false, compactView = false,
}: {
  items: ReelItem[];
  data: Data;
  activeKey: string | null;
  onActive: (key: string) => void;
  autoplay: boolean;
  onAdd: () => void;
  searching?: boolean;
  compactView?: boolean;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<Set<string>>(new Set()); // embeds that finished loading
  const [playing, setPlaying] = useState<string | null>(null); // the reel the visitor tapped into

  const [paused, setPaused] = useState(false);
  const [transition, setTransition] = useState<{ from: string; to: string } | null>(null);
  const fromScroll = useRef(false);
  const touchStart = useRef<number | null>(null);
  const index = Math.max(0, items.findIndex((i) => i.key === activeKey));

  // Instagram lays out a 400 × 500 player below a 54px profile row.
  // Scale its central portrait area to the phone, leaving the embed intact for taps.
  useLayoutEffect(() => {
    const viewport = screen.current!;
    const resize = new ResizeObserver(([entry]) => {
      viewport.style.setProperty('--reel-zoom', String(entry.contentRect.width / 279));
    });
    resize.observe(viewport);
    return () => resize.disconnect();
  }, []);

  const step = useCallback((direction: number) => {
    if (items.length < 2 || transition) return;
    const to = items[(index + direction + items.length) % items.length].key;
    if (activeKey) {
      // Keep catalog order while sliding the next preview down from above.
      setTransition({ from: activeKey, to });
    }
    onActive(to);
  }, [items, index, activeKey, onActive, transition]);

  // Treat each wheel gesture as one change, including trackpad momentum.
  const lastWheel = useRef(0);
  useEffect(() => {
    const phone = screen.current?.parentElement;
    if (!phone || items.length < 2) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const now = performance.now();
      if (now - lastWheel.current > 170 && Math.abs(event.deltaY) >= 1) step(Math.sign(event.deltaY));
      lastWheel.current = now;
    };
    phone.addEventListener('wheel', wheel, { passive: false });
    return () => phone.removeEventListener('wheel', wheel);
  }, [items.length, step]);

  // Position the real scrollport first, then animate just two adjacent frames.
  // At the loop boundary this skips hundreds of intervening slides.
  useLayoutEffect(() => {
    if (fromScroll.current) {
      fromScroll.current = false;
      return;
    }
    const root = screen.current;
    if (!root) return;
    const slide = (key: string) => root.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    const incoming = activeKey && slide(activeKey);
    const outgoing = transition && slide(transition.from);
    if (!incoming) {
      if (transition) setTransition(null);
      return;
    }
    const top = root.getBoundingClientRect().top + root.clientTop;
    if (transition && outgoing && transition.to === activeKey) {
      root.style.scrollSnapType = 'none';
      root.style.overflowY = 'hidden';
    }
    root.scrollTop += incoming.getBoundingClientRect().top - top;
    if (!transition) return;
    if (!outgoing || transition.to !== activeKey) {
      setTransition(null);
      return;
    }
    const distance = -root.clientHeight;
    const offset = top - outgoing.getBoundingClientRect().top;
    const move = (element: HTMLElement, start: number) => element.animate(
      [start, start - distance].map(y => ({ transform: `translate3d(0,${y}px,0)` })),
      { duration: 610, easing: 'cubic-bezier(.32,.03,.16,1)', fill: 'both' }
    );
    const exit = move(outgoing, offset);
    const enter = move(incoming, distance);
    enter.onfinish = () => setTransition(null);
    return () => {
      enter.cancel();
      exit.cancel();
      root.style.overflowY = '';
      root.style.scrollSnapType = '';
    };
  }, [activeKey, transition]);

  // Scrolling inside the phone → the snapped reel becomes active.
  useEffect(() => {
    const root = screen.current;
    if (!root || transition) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.6) {
            const key = (e.target as HTMLElement).dataset.key!;
            if (key !== activeKey) {
              fromScroll.current = true;
              onActive(key);
            }
          }
        }
      },
      { root, threshold: [0.6] },
    );
    root.querySelectorAll('[data-key]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [items, activeKey, onActive, transition]);

  // Tapping into an embed moves focus into its iframe: that's the only signal Instagram gives us.
  useEffect(() => {
    const onBlur = () => setTimeout(() => {
      const f = document.activeElement;
      if (f instanceof HTMLIFrameElement && screen.current?.contains(f)) setPlaying(f.closest<HTMLElement>('[data-key]')?.dataset.key ?? null);
    });
    addEventListener('blur', onBlur);
    return () => removeEventListener('blur', onBlur);
  }, []);
  useEffect(() => setPlaying((p) => (p === activeKey ? p : null)), [activeKey]);

  const cycle = useCycle<HTMLDivElement>(() => {
    if (!transition && playing !== activeKey) step(1);
  }, ADVANCE_MS, autoplay && !paused && items.length > 1, true);

  const nextKey = items.length > 1 ? items[(index + 1) % items.length].key : null;


  // A previously visited embed must load again after it leaves the preload window.
  useEffect(() => {
    if (transition) return;
    setReady(old => {
      const kept = new Set([...old].filter(k => k === activeKey || k === nextKey));
      return kept.size === old.size ? old : kept;
    });
  }, [activeKey, nextKey, transition]);

  return (
    <div className="phone-wrap" ref={cycle}>
      {!compactView && <img className="phone-hand" src={`${import.meta.env.BASE_URL}images/phone-hand.png`} alt="" aria-hidden="true" />}
      <div className="phone" role="region" aria-label="Reels" onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          step(event.key === 'ArrowDown' ? 1 : -1);
        }
      }}>
        {!compactView && <div className="phone-status" aria-hidden="true">
          <span>9:41</span>
          <i className="island" />
          <span className="sig">●●● ▮</span>
        </div>}
        <div className="phone-top">
          {items[index]?.creator ? <a className="reel-author" target="_blank" rel="noreferrer" href={items[index].url}>@{items[index].creator}</a> : <b>Reels</b>}
          {activeKey && ready.has(activeKey) && playing !== activeKey && (
            <span key={activeKey} className="sound-hint">
              <svg viewBox="0 0 24 24" width="13" height="13"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" /><path d="m17 9 5 6m0-6-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              Tap to play
            </span>
          )}
          {autoplay && items.length > 1 && (
            <button type="button" className="reel-cycle" onClick={() => setPaused(value => !value)}
              aria-label={paused ? 'Resume auto-scroll' : 'Pause auto-scroll'}>
              <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14">
                <path fill="currentColor" d={paused ? 'M4 2L14 8L4 14Z' : 'M3 2H7V14H3ZM9 2H13V14H9Z'} />
              </svg>
            </button>
          )}
          <span>{items.length ? `${index + 1} / ${items.length}` : ''}</span>
        </div>
        <div
          className="phone-screen"
          ref={screen}
          onTouchStart={(event) => {
            touchStart.current = event.touches.length === 1 ? event.touches[0].clientY : null;
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (start === null || event.touches.length) return;
            const distance = event.changedTouches[0].clientY - start;
            if (Math.abs(distance) >= 36) step(distance > 0 ? 1 : -1);
          }}
        >
          {items.length === 0 && (
            <div className="slide empty">
              <div>
                <span className="empty-glyph" aria-hidden="true">▶</span>
                <b>{searching ? 'No matching reel yet' : 'No reels indexed yet'}</b>
                <p>{searching ? 'Try another search, or open one of the matching repositories.' : 'Search the repository catalog, or add a reel you know. Connected discovery sources add reels after a successful pipeline run.'}</p>
                <button className="link on-dark" onClick={onAdd}>Know a reel? Add it</button>
              </div>
            </div>
          )}
          {/* Place the next reel above the current one for native touch scrolling. */}
          {items.slice().reverse().map((it, reversePosition) => {
            const position = items.length - 1 - reversePosition;
            // Keep scroll snapping across the catalog without building hundreds of offscreen cards.
            if (compactView && Math.abs(position - index) > 1 && it.key !== nextKey && it.key !== transition?.from) {
              return <section key={it.key} className="slide" data-key={it.key} aria-hidden="true" />;
            }
            const repo = it.repoRow !== undefined ? data.repos[it.repoRow] : undefined;
            const isOn = it.key === activeKey;
            const mounted = isOn || it.key === nextKey || it.key === transition?.from; // the reel in view, plus the next one preloaded
            const live = mounted && ready.has(it.key);
            return (
              <section key={it.key} className={`slide${isOn ? ' on' : ''}`} data-key={it.key}>
                <div className="slide-media">
                  <div className={`poster${live ? ' gone' : ''}`} aria-hidden={live}>
                    <span className="poster-play" aria-hidden="true">{mounted ? <i className="spin" /> : '▶'}</span>
                    <span className="poster-meta">
                      <b>{it.creator ? `@${it.creator}` : 'Instagram reel'}</b>
                      <small>{ago(it.posted)}{it.badge === 'top' ? ' · Top creator' : it.badge === 'verified' ? ' · Verified' : it.badge === 'local' ? ' · added by you' : it.badge === 'live' ? ' · live result' : ''}</small>
                      {(it.summary || it.caption) && <em>{(it.summary || cleanCaption(it.caption)).slice(0, 120)}</em>}
                    </span>
                  </div>
                  {mounted && (
                    <iframe scrolling="no"
                      title={`Reel by @${it.creator}`}
                      src={`https://www.instagram.com/reel/${it.shortcode}/embed/`}
                      allow="autoplay; encrypted-media; picture-in-picture; clipboard-write"
                      className={live ? 'live' : ''}
                      onLoad={() => setReady((s) => (s.has(it.key) ? s : new Set(s).add(it.key)))}
                    />
                  )}
                </div>
                {!compactView && (it.likes != null || it.comments != null) && (
                  <div className="rail-actions" aria-label="Engagement">
                    {it.likes != null && <span><i>♥</i>{compact(it.likes)}</span>}
                    {it.comments != null && <span><i>💬</i>{compact(it.comments)}</span>}
                    <span><a href={it.url} target="_blank" rel="noreferrer" aria-label="Open on Instagram"><i>↗</i></a></span>
                  </div>
                )}
                <div className="slide-repo">
                  {repo ? (
                    <>
                      <img className="avatar" src={`https://github.com/${repo.n.split('/')[0]}.png?size=64`} alt="" width="32" height="32" loading="lazy" />
                      <span className="sr-text">
                        <b>{repo.n.split('/')[1]}</b>
                        <small>★ {compact(repo.s)}{repo.mo.d7 ? ` · +${compact(Math.max(0, repo.mo.d7))}/wk` : ''}</small>
                      </span>
                      <a className="btn primary small" href={`https://github.com/${repo.n}`} target="_blank" rel="noreferrer">Open repo</a>
                    </>
                  ) : it.repo ? (
                    <>
                      <span className="sr-text"><b>{it.repo.split('/')[1]}</b><small>{it.repo.split('/')[0]}</small></span>
                      <a className="btn primary small" href={`https://github.com/${it.repo}`} target="_blank" rel="noreferrer">Open repo</a>
                    </>
                  ) : it.inferredRepos?.length ? (
                    <>
                      <img className="avatar" src={`https://github.com/${it.inferredRepos[0].split('/')[0]}.png?size=64`} alt="" width="32" height="32" loading="lazy" />
                      <span className="sr-text">
                        <b>{it.inferredRepos[0].split('/')[1]}</b>
                        <small>{it.inferredRepos[0].split('/')[0]} · matched from reel</small>
                      </span>
                      <a className="btn primary small" href={`https://github.com/${it.inferredRepos[0]}`} target="_blank" rel="noreferrer">Open repo</a>
                    </>
                  ) : (
                    <span className="sr-text"><small>Repo not identified yet</small></span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
        {items.length > 1 && (
          <button type="button" className="reel-hint" onClick={() => step(1)} aria-label="Show next reel. Use up and down keys to change reels.">
            <i aria-hidden="true" />
            <span>Scroll for more</span><span>Swipe down</span>
          </button>
        )}
        <i className="home-bar" aria-hidden="true" />
      </div>
    </div>
  );
}
