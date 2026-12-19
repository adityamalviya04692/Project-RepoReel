import {
  siAnthropic, siRust, siApacheparquet, siCloudflare, siDuckdb, siGithub, siGithubactions, siGithubpages,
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

type Resource = { name: string; icon: string; owner?: string };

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
      repos.set(key, { name: project, icon: anthropic ? siAnthropic.path : siGithub.path, owner: anthropic ? undefined : owner });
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
  const [failed, setFailed] = useState(false);
  if (resource.owner && !failed) {
    return <img src={`https://github.com/${resource.owner}.png?size=40`} alt="" onError={() => setFailed(true)} />;
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={failed ? siGithub.path : resource.icon} fill="currentColor" fillRule="evenodd" />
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
