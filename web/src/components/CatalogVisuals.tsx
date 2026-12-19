import { motion } from 'motion/react';
import { CopyRepo, Decode, Meter } from './Interactions';
import { useCycle } from '../lib/useCycle';
import { type CSSProperties, useMemo, useState } from 'react';
import type { Data } from '../lib/data';

const digits = (n: number) => n.toLocaleString('en-US');
const dimensions = ['Languages', 'Topics', 'Creators'] as const;
function top(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
}

export function CatalogIndex({ data }: { data: Data | null }) {
  const [tab, setTab] = useState(0);
  const series = useMemo(
    () =>
      data
        ? [
            top(data.repos.map((r) => r.l)),
            top(data.repos.flatMap((r) => r.t)),
            top(data.reels.reels.map((r) => r.creator)),
          ]
        : [[], [], []],
    [data],
  );
  const rows = series[tab];
  const cycle = useCycle<HTMLElement>(
    () => setTab((i) => (i + 1) % dimensions.length),
    3000,
    !!data,
    true,
  );
  return (
    <section ref={cycle} id="view" className="index-board appear" aria-label="Repository index">
      <aside>
        <small>01 / Repository index</small>
        <h2>
          {data ? <Meter value={digits(data.repos.length)} /> : '…'}
          <span>Projects</span>
        </h2>
        <h2>
          {data ? <Meter value={digits(data.reels.reels.length)} /> : '…'}
          <span>Reels</span>
        </h2>
        <div className="index-options">
          {dimensions.map((name, i) => (
            <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>
              0{i + 1}　<Decode text={name} />
            </button>
          ))}
        </div>
      </aside>
      <div className="index-plot">
        <div key={tab} className="plot-head">
          <span>Top {dimensions[tab]}</span>
          <span>{tab === 2 ? 'Reels' : 'Repositories'}</span>
        </div>
        <div className="plot-rows">
          {rows.map(([name, n], i) => (
            <div key={i} className="plot-row" style={{ "--lag": i * 35 + "ms" } as CSSProperties}>
              <div key={tab}>
                <b>
                  {tab === 2 ? '@' : ''}
                  {name}
                </b>
                <strong>
                  <Meter value={digits(n)} />
                </strong>
              </div>
              <div className="plot-track">
                <i style={{ width: (n / rows[0][1]) * 100 + '%' }} />
              </div>
            </div>
          ))}
        </div>
        <div className="plot-foot">
          <span key={tab}>
            {tab === 1
              ? 'A project can have several topics.'
              : tab === 2
                ? 'Ranked by indexed reels.'
                : 'Ranked by primary language.'}
          </span>
          <a href={tab === 2 ? '#/creators' : '#/discover'}>
            {tab === 2 ? 'Creator hub' : 'Search the catalog'} ↗
          </a>
        </div>
      </div>
    </section>
  );
}

export function ReelMap({ data, onOpen }: { data: Data | null; onOpen: (row: number) => void }) {
  const [current, setCurrent] = useState(0);
  const examples = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    return data.reels.reels.flatMap((reel) => {
      const row = reel.repo ? data.byName.get(reel.repo.toLowerCase()) : undefined;
      if (row === undefined || seen.has(reel.creator) || seen.size >= 5) return [];
      seen.add(reel.creator);
      return [{ reel, row, repo: data.repos[row] }];
    });
  }, [data]);
  const move = (direction: number) =>
    setCurrent((i) => (i + direction + examples.length) % examples.length);
  const cycle = useCycle<HTMLElement>(() => move(1), 6500, examples.length > 1);
  const match = examples[current];
  if (!match) return null;
  return (
    <section ref={cycle} className="match-board appear">
      <div className="plot-head">
        <span>02 / From reel to repository</span>
        <span>GitHub × Instagram</span>
      </div>
      <div className="match-lines">
        <div className="match-inputs">
          {examples.map(({ reel }, i) => (
            <button key={reel.url} onClick={() => setCurrent(i)} aria-pressed={i === current}>
              <i />@{reel.creator}
            </button>
          ))}
        </div>
        <svg preserveAspectRatio="none" viewBox="0 0 200 300" aria-hidden="true">
          {examples.map(({ reel }, i) => (
            <path
              key={reel.url}
              className={current === i ? 'lit' : ''}
              d={`M0 ${30 + i * 60} H35 C100 ${30 + i * 60} 95 150 155 150 H200`}
            />
          ))}
        </svg>
        <div className="depth-stack">
          <motion.div
            className="match-output"
            key={current}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.42}
            initial={{ opacity: 0, rotateX: -9, scale: 0.94, y: 15 }}
            animate={{ opacity: 1, rotateX: 0, scale: 1, y: 0 }}
            whileDrag={{
              scale: 1.04,
              rotateZ: -1.5,
              boxShadow: '0 18px 40px #0007',
              cursor: 'grabbing',
            }}
            transition={{ type: 'spring', stiffness: 310, damping: 28 }}
            onDragEnd={(_, info) => {
              if (Math.abs(info.offset.x) > 45 || Math.abs(info.velocity.x) > 500)
                move(info.offset.x < 0 ? 1 : -1);
            }}
          >
            <small>
              {match.repo.l}　/　★ {digits(match.repo.s)}
            </small>
            <h2>{match.repo.n}</h2>
            <p>{match.repo.d}</p>
            <div>
              <button onClick={() => onOpen(match.row)}>Inspect repo ↗</button>
              <CopyRepo name={match.repo.n} />
              <a href={match.reel.url} target="_blank" rel="noreferrer">
                Watch reel ↗
              </a>
            </div>
          </motion.div>
          <div className="deck-controls">
            <button onClick={() => move(-1)} aria-label="Previous match">
              ←
            </button>
            <span>
              Swipe · 0{current + 1} / 0{examples.length}
            </span>
            <button onClick={() => move(1)} aria-label="Next match">
              →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
