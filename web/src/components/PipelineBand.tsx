import { Meter } from './Interactions';
import { useEffect, useState } from 'react';
const stages = [
  [
    'Live view / pipeline',
    'reels.filter(reel => reel.repo)   ·   tokens = searchText(query)   ·   candidates = rankReels(items, query)   ·   repo = catalog.get(name)',
  ],
  [
    'Search / index',
    'query → tokens → BM25   ·   semantic similarity   ·   popularity × momentum   ·   match → repository',
  ],
  [
    'Snap / OCR',
    'screenshot → text   ·   owner / project   ·   search catalog   ·   resolve repository   ·   open on GitHub',
  ],
  [
    'Creator / signals',
    'creator.handle   ·   accuracy   ·   consistency   ·   engagement   ·   recency   ·   trust',
  ],
  [
    'Trending / stats',
    'stars   ·   forks   ·   pushed_at   ·   health   ·   momentum   ·   freshness   ·   ranking',
  ],
  [
    'Output / reel',
    'reel.creator   ·   reel.summary   ·   reel.url   ·   reel.repo   ·   repository → README   ·   open source',
  ],
];

export default function PipelineBand({ start = 0 }: { start?: number }) {
  const [stage, setStage] = useState(start);
  const advance = () => setStage((v) => (v + 1) % stages.length);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setStage((value) => (value + 1) % stages.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [stage]);
  return (
    <button className="band" onClick={advance} aria-label="Next pipeline stage">
      <strong>
        <Meter value={String(stage + 1).padStart(3, '0')} />
      </strong>
      <span key={'label-' + stage} className="band-stage">{stages[stage][0]}</span>
      <div key={'belt-' + stage} className="belt band-stage">
        <div>
          {[0, 1, 2].map((i) => (
            <b key={i}>{stages[stage][1]} &nbsp; · &nbsp; </b>
          ))}
        </div>
      </div>
    </button>
  );
}
