import {
  siAnthropic, siClaude, siRust, siApacheparquet, siCloudflare, siDuckdb, siGithub, siGithubactions, siGithubpages,
  siHuggingface, siInstagram, siJavascript, siJson, siMeta, siNodedotjs, siNpm, siOnnx, siPydantic, siPython,
  siCss, siGraphql, siHtml5, siMarkdown, siNumpy, siPytest, siReact, siSvg, siTypescript, siVite,
  siVitest, siWebassembly, siYaml, siYcombinator,
} from 'simple-icons';
import { Meter } from './Interactions';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Data } from '../lib/data';

const panels = [
  ['Data tools', [
    ['Python', siPython.path], ['DuckDB', siDuckdb.path],
    ['Apache Parquet', siApacheparquet.path], ['Pydantic', siPydantic.path],
    ['JSONL', siJson.path], ['HTTPX', siGithub.path],
    ['NumPy', siNumpy.path], ['PyYAML', siYaml.path], ['pytest', siPytest.path], ['pytz', siGithub.path],
    ['pathlib', siGithub.path], ['datetime', siGithub.path], ['Incremental ETL', siGithub.path],
    ['DuckDB SQL', siDuckdb.path], ['JSON', siJson.path],
  ]],
  ['Web stack', [
    ['React', siReact.path], ['TypeScript', siTypescript.path], ['Vite', siVite.path],
    ['Motion', siGithub.path],
    ['JavaScript', siJavascript.path], ['npm', siNpm.path],
    ['HTML5', siHtml5.path], ['CSS', siCss.path], ['Vitest', siVitest.path], ['Web Workers', siGithub.path],
    ['SVG', siSvg.path], ['Web Storage', siGithub.path], ['Fetch API', siGithub.path],
    ['IntersectionObserver', siGithub.path], ['CSS Grid', siCss.path],
  ]],
  ['Search and OCR', [
    ['MiniLM', siGithub.path], ['ONNX', siOnnx.path],
    ['Transformers.js', siHuggingface.path],
    ['Tesseract.js', siGithub.path],
    ['fastembed', siGithub.path], ['WebAssembly', siWebassembly.path],
    ['BM25', siGithub.path], ['Local OCR', siGithub.path],
    ['Semantic search', siGithub.path], ['Repo matching', siGithub.path],
    ['Qwen 2.5', siGithub.path], ['WebGPU', siGithub.path], ['Canvas 2D', siGithub.path],
    ['Tokenization', siGithub.path], ['Cosine similarity', siGithub.path],
  ]],
  ['Reels and creators', [
    ['Instagram', siInstagram.path], ['Meta Graph API', siMeta.path],
    ['Creator directory', siGithub.path],
    ['Reel embeds', 'M2 4h20v16H2Zm8 4v8l6-4Z'],
    ['Hashtag Search', siMeta.path], ['Business Discovery', siMeta.path],
    ['Creator feeds', siInstagram.path], ['Reel submissions', siGithub.path],
    ['Caption matching', siGithub.path], ['Tagged creators', siInstagram.path],
    ['Creator vetting', siGithub.path], ['Reel covers', siInstagram.path], ['Reel history', siInstagram.path],
    ['Engagement signals', siGithub.path], ['Caption OCR', siGithub.path],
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

type Resource = { name: string; icon: string };

const featuredRepos = ['morluto/rea', 'walidboulanouar/freefall', 'stablyai/orca', 'lymvista/deskdive'];

function resourcesFromReels(data: Data | null): Resource[] {
  if (!data) return [];
  const repos = new Map<string, Resource>();
  let hasRust = false;
  let hasAnthropic = false;
  for (const reel of data.reels.reels) {
    for (const ref of [reel.repo, ...(reel.inferred_repos ?? [])]) {
      if (!ref || !/^[\w.-]+\/[\w.-]+$/.test(ref)) continue;
      const key = ref.toLowerCase();
      if (repos.has(key)) continue;
      const row = data.byName.get(key);
      const repo = row === undefined ? undefined : data.repos[row];
      const [owner, project] = (repo?.n ?? ref).split('/');
      const anthropic = owner.toLowerCase() === 'anthropics';
      hasAnthropic ||= anthropic;
      hasRust ||= repo?.l === 'Rust';
      const icon = key === 'anthropics/claude-code'
        ? siClaude.path
        : anthropic ? siAnthropic.path : siGithub.path;
      repos.set(key, { name: project, icon });
    }
  }
  const featured = featuredRepos.flatMap((key) => {
    const item = repos.get(key);
    repos.delete(key);
    return item ? [item] : [];
  });
  return [
    ...featured,
    ...(hasAnthropic ? [{ name: 'Anthropic', icon: siAnthropic.path }] : []),
    ...(hasRust ? [{ name: 'Rust', icon: siRust.path }] : []),
    ...repos.values(),
  ];
}

function ResourceIcon({ resource }: { resource: Resource }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={resource.icon} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

function packResources(
  resources: Resource[],
  layout: { width: number; font: string; em: number; gap: number; rows: number },
) {
  const context = document.createElement('canvas').getContext('2d');
  if (!context || layout.width <= 0) return [resources.slice(0, 4)];
  context.font = layout.font;
  const pages: Resource[][] = [];
  let page: Resource[] = [];
  let used = 0;
  let row = 1;
  for (const resource of resources) {
    const width = Math.min(layout.width, Math.ceil(context.measureText(resource.name).width + 1.65 * layout.em));
    const gap = used ? layout.gap : 0;
    if (used + gap + width > layout.width) {
      used = 0;
      row += 1;
      if (row > layout.rows) {
        pages.push(page);
        page = [];
        row = 1;
      }
    }
    used += (used ? gap : 0) + width;
    page.push(resource);
  }
  if (page.length) pages.push(page);
  return pages;
}

export default function PipelineBand({ start = 0, data }: { start?: number; data: Data | null }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ width: 0, font: '12px monospace', em: 12, gap: 0, rows: 1 });
  useEffect(() => {
    const element = viewport.current!;
    const measure = () => {
      const style = getComputedStyle(element);
      setLayout({
        width: element.clientWidth - parseFloat(style.paddingRight),
        font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        em: parseFloat(style.fontSize),
        gap: parseFloat(getComputedStyle(element.firstElementChild!).columnGap),
        rows: matchMedia('(max-width: 700px)').matches ? 2 : 1,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, []);
  const reelResources = useMemo(() => resourcesFromReels(data), [data]);
  const [position, setPosition] = useState(0);
  const stage = (Math.max(0, start) + position % panels.length) % panels.length;
  const [label] = panels[stage];
  const packed = useMemo(() => panels.map(([, tools]) => packResources([
    ...reelResources,
    ...tools.map(([name, icon]) => ({ name, icon })),
  ], layout)), [reelResources, layout]);
  const pages = packed[stage];
  const page = Math.floor(position / panels.length) % pages.length;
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
      <span key={'label-' + stage} className="band-stage">{label}</span>
      <div className="band-resources" ref={viewport}>
        <div key={stage + ':' + page} className="band-resource-items band-stage">
          {pages[page].map((resource, index) => (
            <span key={index} title={resource.name}>
              <ResourceIcon resource={resource} />
              <span className="band-resource-name">{resource.name}</span>
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}
