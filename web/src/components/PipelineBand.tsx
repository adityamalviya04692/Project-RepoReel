import {
  siApacheparquet, siCloudflare, siDuckdb, siGithub, siGithubactions, siGithubpages,
  siHuggingface, siInstagram, siJavascript, siJson, siMeta, siNodedotjs, siNpm, siOnnx, siPydantic, siPython,
  siCss, siGraphql, siHtml5, siMarkdown, siNumpy, siPytest, siReact, siSvg, siTypescript, siVite,
  siVitest, siWebassembly, siYaml, siYcombinator,
} from 'simple-icons';
import { Meter } from './Interactions';
import { useEffect, useState } from 'react';
const panels = [
  ['Data tools', [
    ['Python', siPython.path], ['DuckDB', siDuckdb.path],
    ['Apache Parquet', siApacheparquet.path], ['Pydantic', siPydantic.path],
    ['JSONL', siJson.path], ['HTTPX', siPython.path],
    ['NumPy', siNumpy.path], ['PyYAML', siYaml.path], ['pytest', siPytest.path], ['pytz', siPython.path],
    ['pathlib', siPython.path], ['datetime', siPython.path], ['Incremental ETL', siDuckdb.path],
    ['DuckDB SQL', siDuckdb.path], ['JSON', siJson.path],
  ]],
  ['Web stack', [
    ['React', siReact.path], ['TypeScript', siTypescript.path], ['Vite', siVite.path],
    ['Motion', 'M2 17 8 7h4L6 17Zm7 0 6-10h4l-6 10Zm7 0 6-10h2l-6 10Z'],
    ['JavaScript', siJavascript.path], ['npm', siNpm.path],
    ['HTML5', siHtml5.path], ['CSS', siCss.path], ['Vitest', siVitest.path], ['Web Workers', siJavascript.path],
    ['SVG', siSvg.path], ['Web Storage', siHtml5.path], ['Fetch API', siJavascript.path],
    ['IntersectionObserver', siJavascript.path], ['CSS Grid', siCss.path],
  ]],
  ['Search and OCR', [
    ['MiniLM', siHuggingface.path], ['ONNX', siOnnx.path],
    ['Transformers.js', siHuggingface.path],
    ['Tesseract.js', 'M2 3h6v2H4v4H2Zm14 0h6v6h-2V5h-4ZM2 15h2v4h4v2H2Zm18 0h2v6h-6v-2h4ZM7 8h10v2h-4v7h-2v-7H7Z'],
    ['fastembed', siPython.path], ['WebAssembly', siWebassembly.path],
    ['BM25', siJson.path], ['Local OCR', siJavascript.path],
    ['Semantic search', siHuggingface.path], ['Repo matching', siGithub.path],
    ['Qwen 2.5', siHuggingface.path], ['WebGPU', siOnnx.path], ['Canvas 2D', siHtml5.path],
    ['Tokenization', siHuggingface.path], ['Cosine similarity', siNumpy.path],
  ]],
  ['Reels and creators', [
    ['Instagram', siInstagram.path], ['Meta Graph API', siMeta.path],
    ['Creator directory', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 5 0 0 1 16 0v2Z'],
    ['Reel embeds', 'M2 4h20v16H2Zm8 4v8l6-4Z'],
    ['Hashtag Search', siMeta.path], ['Business Discovery', siMeta.path],
    ['Creator feeds', siInstagram.path], ['Reel submissions', siInstagram.path],
    ['Caption matching', siMeta.path], ['Tagged creators', siInstagram.path],
    ['Creator vetting', siInstagram.path], ['Reel covers', siInstagram.path], ['Reel history', siInstagram.path],
    ['Engagement signals', siMeta.path], ['Caption OCR', siInstagram.path],
  ]],
  ['GitHub resources', [
    ['GitHub', siGithub.path], ['GitHub API', siGithub.path],
    ['GitHub Actions', siGithubactions.path], ['GitHub Pages', siGithubpages.path],
    ['Node.js', siNodedotjs.path], ['Cloudflare Workers', siCloudflare.path],
    ['GitHub Search', siGithub.path], ['GraphQL', siGraphql.path],
    ['GitHub Releases', siGithub.path], ['Hacker News', siYcombinator.path],
    ['Repository topics', siGithub.path], ['READMEs', siMarkdown.path], ['Star snapshots', siGithub.path],
    ['Fork counts', siGithub.path], ['Cloudflare KV', siCloudflare.path],
  ]],
] as const;

export default function PipelineBand({ start = 0 }: { start?: number }) {
  const compactQuery = '(max-width: 1050px)';
  const [compact, setCompact] = useState(() => matchMedia(compactQuery).matches);
  useEffect(() => {
    const query = matchMedia(compactQuery);
    const update = () => setCompact(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const groups = compact ? [[0, 4], [4, 8], [8, 12], [12, 15]] : [[0, 5], [5, 10], [10, 15]];
  const [position, setPosition] = useState(0);
  const stage = (Math.max(0, start) + Math.floor(position / groups.length)) % panels.length;
  const [first, last] = groups[position % groups.length];
  const advance = () => setPosition((value) => value + 1);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setPosition((value) => value + 1);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [position]);
  return (
    <button className="band resource-band" onClick={advance} aria-label="Next resource panel">
      <strong>
        <Meter value={String(stage + 1).padStart(3, '0')} />
      </strong>
      <span key={'label-' + stage} className="band-stage">{panels[stage][0]}</span>
      <div key={stage + ':' + first} className="band-resources band-stage">
        {panels[stage][1].slice(first, last).map(([resource, path]) => (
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
