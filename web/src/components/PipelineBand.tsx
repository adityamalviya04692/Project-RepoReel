import { Meter } from './Interactions';
import { useEffect, useState } from 'react';
const panels = [
  ['Data tools', ['Python', 'DuckDB', 'Apache Parquet', 'Pydantic']],
  ['Web stack', ['React', 'TypeScript', 'Vite', 'Motion']],
  ['Search and OCR', ['MiniLM', 'ONNX', 'Transformers.js', 'Tesseract.js']],
  ['Reels and creators', ['Instagram', 'Meta Graph API', 'Creator directory', 'Reel embeds']],
  ['GitHub resources', ['GitHub', 'GitHub API', 'GitHub Actions', 'GitHub Pages']],
] as const;

export default function PipelineBand({ start = 0 }: { start?: number }) {
  const [stage, setStage] = useState(Math.max(0, start) % panels.length);
  const advance = () => setStage((v) => (v + 1) % panels.length);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setStage((value) => (value + 1) % panels.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [stage]);
  return (
    <button className="band" onClick={advance} aria-label="Next resource panel">
      <strong>
        <Meter value={String(stage + 1).padStart(3, '0')} />
      </strong>
      <span key={'label-' + stage} className="band-stage">{panels[stage][0]}</span>
      <div key={'resources-' + stage} className="band-resources band-stage">
        {panels[stage][1].map((resource) => (
          <span key={resource}>{resource}</span>
        ))}
      </div>
    </button>
  );
}
