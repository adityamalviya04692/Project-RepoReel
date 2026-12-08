/* Browser-only RAG + conversational assistant for RepoReel.
   1. Understands plain/basic language & multi-turn follow-ups.
   2. Retrieves exact reels (including per-repo shards) and exact GitHub repos via MiniLM + BM25.
   3. Streams grounded replies from Qwen2.5-0.5B-Instruct in a Web Worker, with instant zero-wait
      fallback while the model downloads or on low-memory devices. */

import { reelsForRepo, type Data, type Repo } from './data';
import { embedQuery } from './embedder';
import { compact } from './format';
import { aiLabel, BM25, rank, tokens, type Facets } from './rank';
import { cleanCaption, itemsFromShard, rankReels, type ReelHit, type ReelItem } from './reels';
import type { ChatMessageParam } from './chat.worker';

export type ChatModelState =
  | { status: 'idle'; progress: 0; device?: undefined; dtype?: undefined; error?: undefined }
  | { status: 'loading'; progress: number; device?: 'webgpu' | 'wasm'; dtype?: string; error?: undefined }
  | { status: 'ready'; progress: 100; device: 'webgpu' | 'wasm'; dtype: string; error?: undefined }
  | { status: 'error'; progress: 0; device?: undefined; dtype?: undefined; error: string };

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reels?: ReelItem[];
  repos?: Array<{ row: number; repo: Repo; why: string[] }>;
  searchQuery?: string;
  mode?: 'ai' | 'instant' | 'greeting';
  streaming?: boolean;
}

export interface RetrievalResult {
  effectiveQuery: string;
  facets: Facets;
  reels: ReelHit[];
  repos: Array<{ row: number; repo: Repo; why: string[]; score: number }>;
  exactRepoMatch: number | null;
}

const MATCH_MIN = 0.28;
const CHITCHAT_RE = /^(?:hi+|hello+|hey+|yo+|hola|namaste|sup|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|thx|ok(?:ay)?|cool|nice|great|bye|help|what\s+can\s+you\s+do\??|who\s+are\s+you\??)[!.\s?]*$/i;
const DIFFERENT_RE = /\b(another|different|other|more|else|next|alternative|alternatives|not\s+that|something\s+else)\b/i;
const FOLLOWUP_START_RE = /^(?:and|but|or|also|what\s+about|how\s+about|any|something|anything|only|just|in|for|with|without|on|using|prefer|make\s+it|show\s+me\s+(?:more|another|other)|which\s+(?:repo|one)|that\s+one|free|open\s+source|offline|local)\b/i;

export function isChitchat(text: string): boolean {
  return CHITCHAT_RE.test(text.trim());
}

export function wantsDifferent(text: string): boolean {
  return DIFFERENT_RE.test(text);
}

export function isFollowUp(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  const words = clean.split(/\s+/);
  return FOLLOWUP_START_RE.test(clean) || (words.length <= 4 && wantsDifferent(clean));
}

/** Builds an effective search query from the current message + prior user topic when refining. */
export function buildSearchQuery(history: ChatTurn[], currentMessage: string): string {
  const clean = currentMessage.trim();
  if (!clean) return '';
  if (!isFollowUp(clean)) return clean;

  // Find the most recent substantive user query (not chitchat and not purely "another/more").
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== 'user') continue;
    const prev = turn.text.trim();
    if (!prev || isChitchat(prev)) continue;
    if (wantsDifferent(clean) && clean.split(/\s+/).length <= 4) {
      return turn.searchQuery || prev;
    }
    const base = turn.searchQuery || prev;
    // Avoid duplicating words already in base
    if (base.toLowerCase().includes(clean.toLowerCase())) return base;
    return `${base} ${clean}`.trim();
  }
  return clean;
}

/** Finds direct owner/repo or exact repo-name matches mentioned in the user's text. */
export function findDirectRepoMatch(query: string, data: Data): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  // 1. Direct owner/name pattern (e.g. "browser-use/browser-use" or github.com/owner/name)
  const slugMatch = q.match(/(?:github\.com\/)?([a-z0-9_.-]+\/[a-z0-9_.-]+)/i);
  if (slugMatch) {
    const idx = data.byName.get(slugMatch[1].toLowerCase().replace(/\/+$/, ''));
    if (idx !== undefined) return idx;
  }

  // 2. Exact repo short-name match on distinctive names (>= 3 chars)
  const qTokens = new Set((q.match(/[a-z0-9][a-z0-9_-]{2,}/g) ?? []).map((t) => t.toLowerCase()));
  if (!qTokens.size) return null;

  let bestRow: number | null = null;
  let bestStars = -1;
  for (let i = 0; i < data.repos.length; i++) {
    const shortName = data.repos[i].n.split('/')[1]?.toLowerCase();
    if (!shortName || shortName.length < 3) continue;
    if (qTokens.has(shortName) && data.repos[i].s > bestStars) {
      bestRow = i;
      bestStars = data.repos[i].s;
    }
  }
  return bestRow;
}

/** Finds a creator handle if the user explicitly asks for reels by @creator. */
export function findCreatorMention(query: string, data: Data): string | null {
  const m = query.match(/@([a-z0-9._]{2,30})/i);
  if (!m) return null;
  const handle = m[1].toLowerCase();
  for (const h of data.creatorByHandle.keys()) {
    if (h.toLowerCase() === handle) return h;
  }
  return handle;
}

/** Full client-side retrieval across curated reels, local reels, per-repo shards, and 4,000+ repos. */
export async function retrieveForChat(
  message: string,
  history: ChatTurn[],
  pool: ReelItem[],
  data: Data,
  bm25: BM25,
  seenReelKeys: Set<string>,
  seenRepoNames: Set<string>,
): Promise<RetrievalResult> {
  const effectiveQuery = buildSearchQuery(history, message);
  const preferFresh = wantsDifferent(message);
  const directRepoRow = findDirectRepoMatch(effectiveQuery, data);
  const creatorMention = findCreatorMention(effectiveQuery, data);

  // Embed with MiniLM if available (non-fatal if still downloading / offline).
  let qvec: Float32Array | null = null;
  try {
    qvec = await Promise.race([
      embedQuery(effectiveQuery),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    qvec = null;
  }

  const ranked = rank(effectiveQuery, qvec, data, bm25, 8);
  const topRepoNames = ranked.results.map((r) => data.repos[r.i].n);
  if (directRepoRow !== null) {
    const directName = data.repos[directRepoRow].n;
    if (!topRepoNames.includes(directName)) topRepoNames.unshift(directName);
  }

  // Pull deeper per-repo reel shards so older reels for the exact repo are never missed.
  let shardItems: ReelItem[] = [];
  if (topRepoNames.length) {
    try {
      const lists = await Promise.all(topRepoNames.slice(0, 6).map(reelsForRepo));
      shardItems = itemsFromShard(lists.flat(), data);
    } catch {
      shardItems = [];
    }
  }

  const haveUrl = new Set(pool.map((i) => i.url));
  const fullPool = shardItems.length
    ? [...pool, ...shardItems.filter((i) => !haveUrl.has(i.url) && haveUrl.add(i.url))]
    : pool;

  let reelHits = rankReels(effectiveQuery, qvec, fullPool, data);

  // Boost reels that match an exact mentioned repo or @creator.
  const directRepoName = directRepoRow !== null ? data.repos[directRepoRow].n.toLowerCase() : null;
  if (directRepoName || creatorMention) {
    reelHits = reelHits
      .map((h) => {
        let boost = 0;
        let rel = h.relevance;
        if (directRepoName && h.item.repo?.toLowerCase() === directRepoName) {
          boost += 0.45;
          rel = Math.max(rel, 0.92);
        }
        if (creatorMention && h.item.creator.toLowerCase() === creatorMention.toLowerCase()) {
          boost += 0.35;
          rel = Math.max(rel, 0.8);
        }
        return boost ? { ...h, score: h.score + boost, relevance: rel } : h;
      })
      .sort((a, b) => b.score - a.score);
  }

  // If user asked for "another" / "different" / "more", push unseen reels & repos ahead.
  if (preferFresh && seenReelKeys.size > 0) {
    const unseen = reelHits.filter((h) => !seenReelKeys.has(h.item.key));
    const seen = reelHits.filter((h) => seenReelKeys.has(h.item.key));
    reelHits = [...unseen, ...seen];
  }

  const strongReels = reelHits.filter((h) => h.relevance >= MATCH_MIN).slice(0, 4);
  const finalReels = strongReels.length
    ? strongReels
    : reelHits.filter((h) => h.relevance > 0.12).slice(0, 3);

  // Build repo list (direct match first, then ranked repos).
  const repoCandidates: Array<{ row: number; repo: Repo; why: string[]; score: number }> = [];
  const addedRows = new Set<number>();

  if (directRepoRow !== null) {
    addedRows.add(directRepoRow);
    repoCandidates.push({
      row: directRepoRow,
      repo: data.repos[directRepoRow],
      why: ['Exact repo match'],
      score: 1.5,
    });
  }

  for (const r of ranked.results) {
    if (addedRows.has(r.i)) continue;
    addedRows.add(r.i);
    repoCandidates.push({
      row: r.i,
      repo: data.repos[r.i],
      why: r.why,
      score: r.score,
    });
  }

  let finalRepos = repoCandidates;
  if (preferFresh && seenRepoNames.size > 0) {
    const unseen = finalRepos.filter((r) => !seenRepoNames.has(r.repo.n.toLowerCase()));
    const seen = finalRepos.filter((r) => seenRepoNames.has(r.repo.n.toLowerCase()));
    finalRepos = [...unseen, ...seen];
  }

  return {
    effectiveQuery,
    facets: ranked.facets,
    reels: finalReels,
    repos: finalRepos.slice(0, 4),
    exactRepoMatch: directRepoRow,
  };
}

function cleanSnippet(text: string, maxLen: number): string {
  const s = text.replace(/\s+/g, ' ').trim();
  return s.length <= maxLen ? s : `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

/** Builds a compact, strictly grounded message array for Qwen2.5-0.5B-Instruct. */
export function buildChatMessages(
  userMessage: string,
  history: ChatTurn[],
  retrieval: RetrievalResult,
  data: Data,
): ChatMessageParam[] {
  const lines: string[] = [];

  if (retrieval.reels.length > 0) {
    lines.push('MATCHING REELS:');
    retrieval.reels.forEach((hit, idx) => {
      const repo = hit.item.repoRow !== undefined ? data.repos[hit.item.repoRow] : undefined;
      const repoPart = repo
        ? `repo=${repo.n} (${compact(repo.s)} stars${repo.l ? `, ${repo.l}` : ''}) - ${cleanSnippet(repo.d, 90)}`
        : hit.item.repo
          ? `repo=${hit.item.repo}`
          : hit.item.inferredRepos?.length
            ? `likely_repos=${hit.item.inferredRepos.join(', ')}`
            : 'repo=not named in caption';
      const rawText = hit.item.summary || cleanCaption(hit.item.caption);
      const cap = rawText ? ` | summary="${cleanSnippet(rawText, 120)}"` : '';
      lines.push(`[R${idx + 1}] @${hit.item.creator} | ${repoPart}${cap}`);
    });
  } else {
    lines.push('MATCHING REELS: None found in the current reel index.');
  }

  if (retrieval.repos.length > 0) {
    lines.push('MATCHING GITHUB REPOS:');
    retrieval.repos.slice(0, 3).forEach((r, idx) => {
      lines.push(
        `[G${idx + 1}] ${r.repo.n} (${compact(r.repo.s)} stars${r.repo.l ? `, ${r.repo.l}` : ''}) - ${cleanSnippet(r.repo.d, 100)}`,
      );
    });
  }

  const systemPrompt = [
    'You are RepoReel AI, a concise assistant helping users pick the best Instagram reel and GitHub repo from the retrieved options.',
    'Rules:',
    '1. Recommend ONLY from the reels [R1]-[R4] and repos [G1]-[G3] listed below. Never invent names or URLs.',
    '2. Write 2 short, clear sentences in plain English explaining why the top match fits.',
    '3. Cite reels like [R1] and repos like [G1], including the exact owner/name.',
    '4. If no reel matches, recommend the closest GitHub repo from [G1]-[G3].',
    '',
    'Options:',
    ...lines,
  ].join('\n');

  const messages: ChatMessageParam[] = [{ role: 'system', content: systemPrompt }];

  // Include at most 2 recent prior turns to keep prompt small and fast for 0.5B inference.
  const recent = history.filter((t) => !t.streaming && t.text.trim()).slice(-4);
  for (const turn of recent) {
    messages.push({ role: turn.role, content: cleanSnippet(turn.text, 220) });
  }
  const hasCandidates = retrieval.reels.length > 0 || retrieval.repos.length > 0;
  const userPrompt = hasCandidates
    ? `User search: "${userMessage.trim()}"\nReply in 2 concise sentences recommending the best reel(s) and repo(s) using [R1]/[G1] citations.`
    : userMessage.trim();
  messages.push({ role: 'user', content: userPrompt });
  return messages;
}

/** Detects degenerate repetition loops common in small 0.5B quantized models. */
export function hasRepetitionLoop(text: string): boolean {
  if (/(\b[\w[\]]+(?:\s+[\w[\]]+){1,4})\s+(?:\1\s*){2,}/i.test(text)) return true;
  const words = text.toLowerCase().match(/[a-z0-9[\]]+/g) ?? [];
  if (words.length >= 18) {
    const trigrams = new Map<string, number>();
    for (let i = 0; i <= words.length - 3; i++) {
      const g = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
      const n = (trigrams.get(g) ?? 0) + 1;
      if (n >= 3) return true;
      trigrams.set(g, n);
    }
  }
  return false;
}

/** Rejects degenerate ultra-short or looping 0.5B completions so the user gets a grounded answer. */
export function isWeakAiReply(replyText: string, retrieval: RetrievalResult): boolean {
  const clean = replyText.replace(/\s+/g, ' ').trim();
  if (clean.length < 28 || hasRepetitionLoop(clean)) return true;
  if (!retrieval.reels.length && !retrieval.repos.length) return false;
  const hasCitation = /\[(?:R|G)\d+\]/i.test(clean);
  const lower = clean.toLowerCase();
  const mentionsCandidate =
    retrieval.reels.some((h) => (h.item.repo && lower.includes(h.item.repo.toLowerCase())) || (h.item.creator && lower.includes(h.item.creator.toLowerCase()))) ||
    retrieval.repos.some((r) => lower.includes(r.repo.n.toLowerCase()) || lower.includes(r.repo.n.split('/')[1].toLowerCase()));
  return !hasCitation && !mentionsCandidate;
}

/** Extracts verified ReelItems and Repos cited by the LLM, with a safety net if tags were omitted. */
export function resolveReplyAttachments(
  replyText: string,
  retrieval: RetrievalResult,
): { reels: ReelItem[]; repos: Array<{ row: number; repo: Repo; why: string[] }> } {
  const lower = replyText.toLowerCase();

  // 1. Parse explicit [R1], [R2] tags or creator/repo mentions
  const pickedReels: ReelItem[] = [];
  const pickedReelKeys = new Set<string>();

  for (const m of replyText.matchAll(/\[R(\d+)\]/gi)) {
    const idx = Number(m[1]) - 1;
    const hit = retrieval.reels[idx];
    if (hit && !pickedReelKeys.has(hit.item.key)) {
      pickedReelKeys.add(hit.item.key);
      pickedReels.push(hit.item);
    }
  }

  if (!pickedReels.length) {
    for (const hit of retrieval.reels) {
      const repoMatch = hit.item.repo && lower.includes(hit.item.repo.toLowerCase());
      const creatorMatch = hit.item.creator && lower.includes(`@${hit.item.creator.toLowerCase()}`);
      if ((repoMatch || creatorMatch) && !pickedReelKeys.has(hit.item.key)) {
        pickedReelKeys.add(hit.item.key);
        pickedReels.push(hit.item);
      }
    }
  }

  // Safety net: always show top verified reels if we had strong retrieval matches.
  if (!pickedReels.length && retrieval.reels.length > 0) {
    for (const hit of retrieval.reels.slice(0, 3)) {
      pickedReels.push(hit.item);
    }
  }

  const reelRepoNames = new Set(pickedReels.map((r) => r.repo?.toLowerCase()).filter(Boolean));

  // 2. Parse [G1], [G2] repo tags or repo mentions (especially useful when no reels match)
  const pickedRepos: Array<{ row: number; repo: Repo; why: string[] }> = [];
  const pickedRepoRows = new Set<number>();

  for (const m of replyText.matchAll(/\[G(\d+)\]/gi)) {
    const idx = Number(m[1]) - 1;
    const cand = retrieval.repos[idx];
    if (cand && !pickedRepoRows.has(cand.row) && !reelRepoNames.has(cand.repo.n.toLowerCase())) {
      pickedRepoRows.add(cand.row);
      pickedRepos.push({ row: cand.row, repo: cand.repo, why: cand.why });
    }
  }

  // Always include top repo-only matches if no reels were found, or if an exact repo was named without a reel.
  if (!pickedReels.length || (retrieval.exactRepoMatch !== null && !pickedReels.some((r) => r.repoRow === retrieval.exactRepoMatch))) {
    for (const cand of retrieval.repos) {
      if (pickedRepoRows.has(cand.row) || reelRepoNames.has(cand.repo.n.toLowerCase())) continue;
      pickedRepoRows.add(cand.row);
      pickedRepos.push({ row: cand.row, repo: cand.repo, why: cand.why });
      if (pickedRepos.length >= 3) break;
    }
  }

  return { reels: pickedReels.slice(0, 3), repos: pickedRepos.slice(0, 3) };
}

/** Zero-wait deterministic response while the browser LLM downloads or if WebGPU/WASM fails. */
export function buildInstantReply(
  retrieval: RetrievalResult,
  data: Data,
): { text: string; reels: ReelItem[]; repos: Array<{ row: number; repo: Repo; why: string[] }> } {
  const { reels, repos, facets } = retrieval;
  const facetNotes: string[] = [];
  if (facets.platforms.length) facetNotes.push(facets.platforms.join(', '));
  if (facets.language) facetNotes.push(facets.language);
  if (facets.ai.length) facetNotes.push(facets.ai.map(aiLabel).join(', '));
  const contextNote = facetNotes.length ? ` (${facetNotes.join(' · ')})` : '';

  if (reels.length > 0) {
    const top = reels[0].item;
    const topRepo = top.repoRow !== undefined ? data.repos[top.repoRow] : undefined;
    const repoMention = topRepo
      ? ` covering **${topRepo.n}** (${compact(topRepo.s)}★)`
      : top.repo
        ? ` covering **${top.repo}**`
        : '';
    const extra = reels.length > 1 ? ` I also pulled ${reels.length - 1} more close match${reels.length > 2 ? 'es' : ''} below.` : '';
    const text = `Closest reel${contextNote} is from @${top.creator}${repoMention}.${extra} Tap **▶ Watch** to play it or **Repo ↗** to jump straight to GitHub.`;

    const shownReels = reels.slice(0, 3).map((h) => h.item);
    const reelRepoNames = new Set(shownReels.map((r) => r.repo?.toLowerCase()).filter(Boolean));
    const extraRepos =
      retrieval.exactRepoMatch !== null && !shownReels.some((r) => r.repoRow === retrieval.exactRepoMatch)
        ? repos.filter((r) => !reelRepoNames.has(r.repo.n.toLowerCase())).slice(0, 2)
        : [];

    return {
      text,
      reels: shownReels,
      repos: extraRepos.map(({ row, repo, why }) => ({ row, repo, why })),
    };
  }

  if (repos.length > 0) {
    const top = repos[0].repo;
    const text = `No reel in the catalog covers this exact topic yet${contextNote}, so here are the closest GitHub repos — starting with **${top.n}** (${compact(top.s)}★): ${cleanSnippet(top.d, 110)}`;
    return {
      text,
      reels: [],
      repos: repos.slice(0, 3).map(({ row, repo, why }) => ({ row, repo, why })),
    };
  }

  return {
    text: `I couldn't find a matching reel or repo for "${retrieval.effectiveQuery}". Try describing the task in a few plain words (like "scrape websites for AI" or "automate LinkedIn job applications").`,
    reels: [],
    repos: [],
  };
}

export function buildGreetingReply(data: Data, reelCount: number): string {
  return `Hey! Tell me in plain language what you're looking for (e.g., "the reel where AI applies to jobs" or "a Python tool to chat with PDFs") and I'll find the exact reel and GitHub repo from ${reelCount.toLocaleString()} reels and ${data.repos.length.toLocaleString()} repos.`;
}

/* ==================== Worker lifecycle & streaming ==================== */

let worker: Worker | null = null;
let seq = 0;
let activeId: number | null = null;
let modelState: ChatModelState = { status: 'idle', progress: 0 };
const statusListeners = new Set<(s: ChatModelState) => void>();

function setStatus(next: ChatModelState) {
  modelState = next;
  statusListeners.forEach((fn) => fn(next));
}

export function getChatModelState(): ChatModelState {
  return modelState;
}

export function onChatModelState(fn: (s: ChatModelState) => void): () => void {
  statusListeners.add(fn);
  fn(modelState);
  return () => {
    statusListeners.delete(fn);
  };
}

function bootWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./chat.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (e: MessageEvent) => {
    const d = e.data;
    if (d.type === 'status' && d.phase === 'loading') {
      setStatus({ status: 'loading', progress: modelState.status === 'loading' ? modelState.progress : 1, device: d.device, dtype: d.dtype });
    } else if (d.type === 'load') {
      setStatus({
        status: 'loading',
        progress: Math.max(1, Math.min(99, d.progress ?? 0)),
        device: modelState.device,
        dtype: modelState.dtype,
      });
    } else if (d.type === 'ready') {
      setStatus({ status: 'ready', progress: 100, device: d.device, dtype: d.dtype });
    } else if (d.type === 'init_error') {
      setStatus({ status: 'error', progress: 0, error: d.message || 'Model failed to load' });
    }
  });
  worker.addEventListener('error', (err) => {
    setStatus({ status: 'error', progress: 0, error: err.message || 'Chat worker error' });
  });
  return worker;
}

/** Starts downloading & initializing Qwen2.5-0.5B-Instruct in the background (cached in browser). */
export function warmChatModel() {
  if (modelState.status === 'ready' || modelState.status === 'loading') return;
  const w = bootWorker();
  setStatus({ status: 'loading', progress: 1 });
  w.postMessage({ type: 'init' });
}

export function abortChatGeneration() {
  if (worker && activeId !== null) {
    worker.postMessage({ type: 'abort', id: activeId });
  }
}

export function generateWithBrowserAI(
  messages: ChatMessageParam[],
  onToken: (fullText: string) => void,
  maxNewTokens = 140,
): Promise<{ text: string; aborted: boolean }> {
  const w = bootWorker();
  if (activeId !== null) w.postMessage({ type: 'abort', id: activeId });
  const id = ++seq;
  activeId = id;

  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      if (e.data.type === 'token') {
        onToken(e.data.text);
      } else if (e.data.type === 'done') {
        w.removeEventListener('message', onMsg);
        if (activeId === id) activeId = null;
        resolve({ text: e.data.text, aborted: !!e.data.aborted });
      } else if (e.data.type === 'error') {
        w.removeEventListener('message', onMsg);
        if (activeId === id) activeId = null;
        reject(new Error(e.data.message));
      }
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ type: 'generate', id, messages, maxNewTokens });
  });
}

// Re-export tokens for tests/diagnostics
export { tokens };
