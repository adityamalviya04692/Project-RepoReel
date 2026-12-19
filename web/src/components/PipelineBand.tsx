import {
  siApacheparquet, siCloudflare, siDuckdb, siGithub, siGithubactions, siGithubpages,
  siHuggingface, siInstagram, siJavascript, siJson, siMeta, siNodedotjs, siNpm, siOnnx, siPydantic, siPython,
  siReact, siTypescript, siVite, siWebassembly,
} from 'simple-icons';
import { Meter } from './Interactions';
import { useEffect, useState } from 'react';
const panels = [
  ['Data tools', [
    ['Python', siPython.path], ['DuckDB', siDuckdb.path],
    ['Apache Parquet', siApacheparquet.path], ['Pydantic', siPydantic.path],
    ['JSONL', siJson.path], ['HTTPX', siPython.path],
  ]],
  ['Web stack', [
    ['React', siReact.path], ['TypeScript', siTypescript.path], ['Vite', siVite.path],
    ['Motion', 'M2 17 8 7h4L6 17Zm7 0 6-10h4l-6 10Zm7 0 6-10h2l-6 10Z'],
    ['JavaScript', siJavascript.path], ['npm', siNpm.path],
  ]],
  ['Search and OCR', [
    ['MiniLM', siHuggingface.path], ['ONNX', siOnnx.path],
    ['Transformers.js', siHuggingface.path],
    ['Tesseract.js', 'M2 3h6v2H4v4H2Zm14 0h6v6h-2V5h-4ZM2 15h2v4h4v2H2Zm18 0h2v6h-6v-2h4ZM7 8h10v2h-4v7h-2v-7H7Z'],
    ['fastembed', siPython.path], ['WebAssembly', siWebassembly.path],
  ]],
  ['Reels and creators', [
    ['Instagram', siInstagram.path], ['Meta Graph API', siMeta.path],
    ['Creator directory', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 5 0 0 1 16 0v2Z'],
    ['Reel embeds', 'M2 4h20v16H2Zm8 4v8l6-4Z'],
    ['Hashtag Search', siMeta.path], ['Business Discovery', siMeta.path],
  ]],
  ['GitHub resources', [
    ['GitHub', siGithub.path], ['GitHub API', siGithub.path],
    ['GitHub Actions', siGithubactions.path], ['GitHub Pages', siGithubpages.path],
    ['Node.js', siNodedotjs.path], ['Cloudflare Workers', siCloudflare.path],
  ]],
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
    <button className="band resource-band" onClick={advance} aria-label="Next resource panel">
      <strong>
        <Meter value={String(stage + 1).padStart(3, '0')} />
      </strong>
      <span key={'label-' + stage} className="band-stage">{panels[stage][0]}</span>
      <div key={'resources-' + stage} className="band-resources band-stage">
        {panels[stage][1].map(([resource, path]) => (
          <span key={resource}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={path} fill="currentColor" fillRule="evenodd" />
            </svg>
            {resource}
          </span>
        ))}
      </div>
    </button>
  );
}
