import { useCycle } from '../lib/useCycle';
import { Decode, Meter, CopyRepo } from '../components/Interactions';
import PipelineBand from '../components/PipelineBand';
import Logo from '../components/Logo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { CatalogIndex, ReelMap } from '../components/CatalogVisuals';
import Phone from '../components/Phone';
import { buildItems, loadLocal, type ReelItem } from '../lib/reels';
import { compact } from '../lib/format';
import type { Data } from '../lib/data';

const github = 'https://github.com/adityamalviya04692/Project-RepoReel';
const features = [
  [
    '01',
    'Search by task',
    'Search',
    'Describe what you want to build. RepoReel pairs matching GitHub projects with reels that show how they work.',
    'Discover reels',
    'discover',
  ],
  [
    '02',
    'Snap a reel',
    'OCR',
    'Have a screenshot? Extract the text in your browser and look up the repository behind the demo.',
    'Choose a screenshot',
    'snap',
  ],
  [
    '03',
    'Meet creators',
    'Directory',
    'Check who made the demo, how often they post and which repositories they cover.',
    'Creator hub',
    'creators',
  ],
];
const steps = [
  'Describe a task',
  'Watch a reel',
  'Read the repository',
  'Check activity',
  'Explore topics',
  'Find a creator',
  'Scan a screenshot',
  'See the pipeline',
];
const stepTags = [
  'Semantic search',
  'Official embeds',
  'README & metadata',
  '7-day velocity',
  'Topic graph',
  'Trust gates',
  'Local OCR',
  'Bronze → Gold',
];
const stepRoutes = [
  'discover',
  'discover',
  'discover',
  'pipeline',
  'discover',
  'creators',
  'snap',
  'pipeline',
];
const pad = (i: number) => String(i).padStart(3, '0');

function SourceStack() {
  return (
    <div className="source-stack">
      <svg
        id="source-drawing"
        viewBox="0 0 260 264"
        role="img"
        aria-label="A reel, code and Git branch connected in three layers"
      >
        <defs>
          <pattern id="mesh" width="16" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 0 16 8M0 8 16 0" stroke="currentColor" strokeWidth=".55" opacity=".32" />
          </pattern>
        </defs>
        <g stroke="#666" strokeDasharray="2 4">
          {[34, 130, 226].map((x) => (
            <path key={x} d={`M${x} 58v148`} />
          ))}
        </g>
        {[2, 1, 0].map((layer) => (
          <g key={layer} transform={`translate(130 ${57 + layer * 72})`}>
            <g className="stack-plate" color={layer === 1 ? 'var(--signal)' : '#eee'}>
              <path d="M-96 0v7L0 55 96 7V0" fill="#131313" stroke="currentColor" />
              <path d="M0 48v7" stroke="currentColor" />
              <path d="M0-48 96 0 0 48-96 0Z" stroke="currentColor" strokeWidth="1.5" fill="#080808" />
              <path d="M0-48 96 0 0 48-96 0Z" fill="url(#mesh)" />
              <path
                className="edge-pulse"
                d="M-96 0 0 48 96 0"
                stroke="var(--signal)"
                strokeWidth="3"
                fill="none"
              />
              <g
                transform="scale(1 .62) rotate(-27)"
                stroke="currentColor"
                fill="#080808"
                strokeWidth="5"
                strokeLinejoin="round"
              >
                {layer === 0 ? (
                  <path d="M-15-27 33 0-15 27Z" fill="currentColor" />
                ) : layer === 1 ? (
                  <path d="M-17-16-36 0-17 16M17-16 36 0 17 16M9-25-9 25" fill="none" strokeWidth="7" />
                ) : (
                  <>
                    <path d="M-17-25v50M-17 12Q-17 0 0 0T19-19" fill="none" />
                    <circle cx="-17" cy="-25" r="7" />
                    <circle cx="-17" cy="25" r="7" />
                    <circle cx="19" cy="-19" r="7" />
                  </>
                )}
              </g>
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}

/* Geometric cutout graphic for the right side of each scroll-driven walkthrough step. */
function WalkCutout({ step }: { step: number }) {
  return (
    <svg className="walk-cutout" viewBox="0 0 280 280" fill="none" aria-hidden="true">
      <defs>
        <pattern id="walk-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" stroke="currentColor" strokeOpacity="0.09" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="280" height="280" fill="url(#walk-grid)" />
      <g stroke="currentColor" strokeWidth="1.5">
        {step === 0 && (
          <>
            <circle cx="140" cy="140" r="88" strokeOpacity="0.25" strokeDasharray="4 6" />
            <circle cx="128" cy="128" r="46" stroke="var(--signal)" strokeWidth="2" />
            <path d="M161 161 206 206" stroke="var(--signal)" strokeWidth="3" strokeLinecap="round" />
            <path d="M108 128h40M128 108v40" strokeOpacity="0.55" />
          </>
        )}
        {step === 1 && (
          <>
            <rect x="76" y="42" width="128" height="196" rx="18" strokeOpacity="0.4" />
            <rect x="88" y="64" width="104" height="152" rx="6" stroke="var(--signal)" strokeWidth="2" />
            <path d="M126 118 164 140 126 162Z" fill="var(--signal)" stroke="var(--signal)" />
            <path d="M118 52h44" strokeOpacity="0.6" strokeLinecap="round" />
          </>
        )}
        {step === 2 && (
          <>
            <path d="M104 88 54 140l50 52M176 88l50 52-50 52" stroke="var(--signal)" strokeWidth="2.5" />
            <path d="M156 72 124 208" strokeOpacity="0.7" strokeWidth="2" />
            <rect x="34" y="48" width="212" height="184" strokeOpacity="0.2" strokeDasharray="3 5" />
          </>
        )}
        {step === 3 && (
          <>
            <path d="M36 208h208" strokeOpacity="0.35" />
            <path
              d="M40 184 86 154 128 168 176 94 238 66"
              stroke="var(--signal)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {[40, 86, 128, 176, 238].map((cx, i) => (
              <circle
                key={cx}
                cx={cx}
                cy={[184, 154, 168, 94, 66][i]}
                r={i === 4 ? 5 : 3.5}
                fill={i === 4 ? 'var(--signal)' : 'currentColor'}
                stroke="none"
              />
            ))}
          </>
        )}
        {step === 4 && (
          <>
            {[
              [140, 70],
              [72, 176],
              [208, 176],
              [140, 146],
            ].map(([cx, cy], i) => (
              <g key={i}>
                <line x1="140" y1="146" x2={cx} y2={cy} strokeOpacity="0.45" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={i === 3 ? 16 : 10}
                  stroke={i === 3 ? 'var(--signal)' : 'currentColor'}
                  fill={i === 3 ? 'var(--signal)' : '#0d0d0d'}
                  fillOpacity={i === 3 ? 0.2 : 1}
                />
              </g>
            ))}
            <circle cx="140" cy="146" r="82" strokeOpacity="0.22" strokeDasharray="5 5" />
          </>
        )}
        {step === 5 && (
          <>
            <circle cx="140" cy="140" r="76" stroke="var(--signal)" strokeWidth="2" />
            <circle cx="140" cy="116" r="24" strokeOpacity="0.85" />
            <path d="M96 188c10-26 78-26 88 0" strokeOpacity="0.85" strokeLinecap="round" />
            <path d="M188 78l10 10 20-22" stroke="var(--signal)" strokeWidth="2.5" />
          </>
        )}
        {step === 6 && (
          <>
            <path d="M64 96V64h32M184 64h32v32M216 184v32h-32M96 216H64v-32" stroke="var(--signal)" strokeWidth="2.5" />
            <path d="M56 140h168" stroke="var(--signal)" strokeWidth="2" strokeDasharray="6 4" />
            <path d="M96 108h88M96 172h64" strokeOpacity="0.45" />
          </>
        )}
        {step === 7 && (
          <>
            {[52, 122, 192].map((x, i) => (
              <g key={x}>
                <rect
                  x={x}
                  y={104}
                  width="36"
                  height="72"
                  stroke={i === 1 ? 'var(--signal)' : 'currentColor'}
                  fill={i === 1 ? 'var(--signal)' : 'none'}
                  fillOpacity={0.14}
                />
                {i < 2 && <path d={`M${x + 36} 140h34`} stroke="var(--signal)" strokeWidth="2" />}
              </g>
            ))}
            <path d="M52 204h176" strokeOpacity="0.25" strokeDasharray="3 4" />
          </>
        )}
      </g>
    </svg>
  );
}

function PlatformMetricsBox({ data }: { data: Data | null }) {
  const stats = useMemo(() => {
    if (!data) return null;
    const { creators, gates } = data.creators;
    const eligible = creators.filter((c) => c.eligible).length;
    const pending = creators.filter((c) => !c.eligible).length;
    const linked = data.reels.reels.filter((r) => r.repo).length;
    const movers = data.repos.filter((r) => (r.mo.d7 ?? 0) > 0 && !r.a);
    const gained = movers.reduce((sum, r) => sum + (r.mo.d7 ?? 0), 0);
    return {
      reels: data.reels.reels.length,
      linked,
      eligible,
      pending,
      gate: `${compact(gates.min_followers)}+`,
      rising: movers.length,
      gained: `+${compact(gained)}`,
    };
  }, [data]);

  return (
    <div className="source-metrics" aria-label="Platform metrics">
      <div className="sm-head">
        <span>Live index pulse</span>
        <span>Creators · Trending</span>
      </div>
      <div className="sm-grid">
        <a href="#/creators">
          <small>Vetted</small>
          <b>{stats ? <Meter value={String(stats.eligible)} /> : '—'}</b>
        </a>
        <a href="#/creators">
          <small>Pending</small>
          <b>{stats ? <Meter value={String(stats.pending)} /> : '—'}</b>
        </a>
        <a href="#/creators">
          <small>Reels indexed</small>
          <b>{stats ? <Meter value={String(stats.reels)} /> : '—'}</b>
        </a>
        <a href="#/creators">
          <small>Follow gate</small>
          <b>{stats ? stats.gate : '—'}</b>
        </a>
        <a href="#/pipeline">
          <small>Rising · 7d</small>
          <b>{stats ? <Meter value={stats.rising.toLocaleString()} /> : '—'}</b>
        </a>
        <a href="#/pipeline" className="sm-accent">
          <small>Stars · 7d</small>
          <b>{stats ? stats.gained : '—'}</b>
        </a>
      </div>
    </div>
  );
}

function Device({ data, items }: { data: Data | null; items: ReelItem[] }) {
  const shell = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(shell.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="device" ref={shell}>
      {visible && data && items.length > 0 ? (
        <Phone
          compactView
          items={items}
          data={data}
          activeKey={active ?? items[0].key}
          onActive={setActive}
          autoplay
          onAdd={() => {
            location.hash = '#/discover';
          }}
        />
      ) : (
        <a className="device-placeholder" href="#/discover">
          Discover reels ↗
        </a>
      )}
    </div>
  );
}

export default function Landing({ data, onOpen }: { data: Data | null; onOpen: (row: number) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const walkRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<ReelItem[]>([]);
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void buildItems(data, loadLocal()).then((feed) => {
      if (!cancelled) setItems(feed);
    });
    return () => {
      cancelled = true;
    };
  }, [data]);

  const [step, setStep] = useState(0);
  const [walkProgress, setWalkProgress] = useState(0);
  const [feature, setFeature] = useState(0);
  const [resource, setResource] = useState(0);
  const featureCycle = useCycle<HTMLElement>(() => setFeature((i) => (i + 1) % features.length), 4500);
  const resourceCycle = useCycle<HTMLElement>(() => setResource((i) => (i + 1) % 3), 4500);

  const { scrollYProgress: walkScroll } = useScroll({
    target: walkRef,
    offset: ['start 110px', 'end end'],
  });
  useMotionValueEvent(walkScroll, 'change', (latest) => {
    if (innerWidth <= 760) return;
    const progress = Math.max(0, Math.min(1, latest));
    setWalkProgress(progress);
    const nextStep = Math.min(steps.length - 1, Math.floor(progress * steps.length));
    setStep((prev) => (prev === nextStep ? prev : nextStep));
  });

  // Scroll-driven hero parallax + reveal animations
  useEffect(() => {
    const el = root.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add('shown');
        }),
      { threshold: 0.01, rootMargin: '0px 0px -20px 0px' },
    );
    el.querySelectorAll('.appear').forEach((x) => observer.observe(x));

    const updateScroll = () => {
      const h = innerHeight;
      const p = Math.min(1, scrollY / h);
      el.style.setProperty('--shift', reduced ? '0px' : `${Math.min(scrollY * 0.78, h * 0.46)}px`);
      const heroDev = el.querySelector<HTMLElement>('.hero-device');
      if (heroDev) heroDev.hidden = !reduced && p >= 1 / 2.25;
      el.style.setProperty('--fade', String(reduced ? 1 : Math.max(0, 1 - p * 2.25)));
      el.style.setProperty(
        '--smear',
        reduced ? '0px' : `${Math.sin(Math.min(1, 2.25 * p) * Math.PI) * 7}px`,
      );
    };

    updateScroll();
    addEventListener('scroll', updateScroll, { passive: true });
    addEventListener('resize', updateScroll, { passive: true });
    return () => {
      observer.disconnect();
      removeEventListener('scroll', updateScroll);
      removeEventListener('resize', updateScroll);
    };
  }, [data]);

  const repos = useMemo(
    () =>
      data?.repos
        .filter((r) => data.reelsByRepo.has(r.n.toLowerCase()))
        .sort((a, b) => b.s - a.s)
        .slice(0, 8) ?? [],
    [data],
  );
  const repo = repos[step];

  const jumpToStep = (index: number) => {
    setStep(index);
    const walkEl = walkRef.current;
    if (!walkEl || innerWidth <= 760 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const header = document.querySelector<HTMLElement>('.work-header');
    const mast = header ? header.getBoundingClientRect().height : 100;
    const top = walkEl.getBoundingClientRect().top + scrollY - mast;
    const scrollable = Math.max(1, walkEl.offsetHeight - (innerHeight - mast));
    const target = top + ((index + 0.5) / steps.length) * scrollable;
    window.scrollTo({ top: target, behavior: 'smooth' });
  };

  const scrollToId = (id: string) =>
    document.getElementById(id)?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    });

  return (
    <div className="studio" ref={root}>
      <section className="cover">
        <div className="plate">
          <div className="legend">
            <span>001 / Discovery system</span>
            <span>GitHub / RepoReel</span>
            <span>Reel → Code → Repo</span>
          </div>
          <div className="identity">
            <div className="hero-logo-wrap" aria-hidden="true">
              <Logo size={86} />
            </div>
            <p className="type">Open source project finder.</p>
            <h1 aria-label="RepoReel">
              {[...'REPOREEL'].map((c, i) => (
                <span aria-hidden="true" key={i} style={{ animationDelay: i * 60 + 'ms' }}>
                  {c}
                </span>
              ))}
            </h1>
            <div className="ruler" />
          </div>
          <div className="source-panel">
            <SourceStack />
            <div className="caption">
              <p>
                Find the tool you saw
                <br />
                in a reel. Go straight
                <br />
                to the source.
              </p>
              <br />
              <p>
                <a href="#/discover">Search the catalog ↗</a>
              </p>
            </div>
            <PlatformMetricsBox data={data} />
          </div>
          <div className="hero-device">
            <Device data={data} items={items} />
          </div>
          <PipelineBand data={data} />
          <div className="cue">
            <a href="#/snap">Snap a reel ↗</a>
            <button onClick={() => scrollToId('view')}>Scroll to explore ↓</button>
          </div>
          <h2>
            See it in a reel. Find the <br />
            code on GitHub.
          </h2>
        </div>
      </section>
      <CatalogIndex data={data} />
      <section className="split">
        <div className="appear">
          <small>The finder</small>
          <h2>
            From demo
            <br />
            to source.
          </h2>
          <p>
            You remember what the tool did. You lost the link. Describe the task or drop in a screenshot
            from the reel.
          </p>
          <p>Check the README, language and recent activity before you try the project.</p>
          <a href="#/discover">Search the catalog ↗</a>
        </div>
        <div className="showcase appear">
          <Device data={data} items={items} />
        </div>
      </section>
      <section ref={featureCycle} className="rack feature-rack">
        <p>RepoReel / Three ways in</p>
        <div>
          {features.map(([id, name, category, copy, label, path], i) => (
            <a className="appear" data-featured={i === feature} key={id} href={'#/' + path}>
              <small>
                Fig. {id} / {category}
              </small>
              <h2>{name}</h2>
              <p>{copy}</p>
              <b>{label} ↗</b>
            </a>
          ))}
        </div>
      </section>
      <ReelMap data={data} onOpen={onOpen} />
      <div ref={walkRef} className="walkthrough">
        <section className="split">
          <div className="walk-nav">
            <div className="walk-header">
              <small>03 / In use</small>
              <span className="walk-count">
                0{step + 1} / 0{steps.length}
              </span>
            </div>
            <h2>
              Explore the
              <br />
              catalog.
            </h2>
            <div className="walk-rail" aria-hidden="true">
              <i style={{ transform: `scaleX(${Math.max(walkProgress, (step + 1) / steps.length)})` }} />
            </div>
            <div className="walk-steps">
              {steps.map((label, i) => (
                <button key={label} aria-pressed={step === i} onClick={() => jumpToStep(i)}>
                  <span className="walk-num">0{i + 1}</span>
                  <span className="walk-label">
                    <Decode text={label} />
                  </span>
                  <span className="walk-tag">{stepTags[i]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="showcase walk-stage">
            <div className="walk-cutout-wrap" aria-hidden="true">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`cut-${step}`}
                  className="walk-cutout-inner"
                  initial={{ opacity: 0, scale: 0.9, rotate: -6 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, scale: 1.08, rotate: 4 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                >
                  <WalkCutout step={step} />
                </motion.div>
              </AnimatePresence>
            </div>
            <AnimatePresence mode="wait">
              {repo && (
                <motion.article
                  key={`card-${step}`}
                  className="walk-card"
                  initial={{ opacity: 0, y: 24, rotateX: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -20, rotateX: 6, scale: 0.97 }}
                  transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                >
                  <small>
                    {pad(step + 1)} / {repo.l} · ★ <Meter value={repo.s.toLocaleString()} />
                  </small>
                  <h2>{repo.n.split('/')[1]}</h2>
                  <p>{repo.d}</p>
                  <div className="walk-actions">
                    <button onClick={() => onOpen(data!.repos.indexOf(repo))}>Inspect repository ↗</button>
                    <CopyRepo name={repo.n} />
                    <a href={'#/' + stepRoutes[step]}>{steps[step]} ↗</a>
                  </div>
                </motion.article>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>
      <section ref={resourceCycle} className="rack end">
        <p>04 / Resources</p>
        <div>
          {[
            ['Trending pipeline', '#/pipeline'],
            ['Source code', github],
            ['Aditya Malviya', 'https://adityamalviya04692.github.io/Portfolio/'],
          ].map(([label, url], i) => (
            <a className="appear" data-featured={i === resource} href={url} key={url}>
              <h2>{label} ↗</h2>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
