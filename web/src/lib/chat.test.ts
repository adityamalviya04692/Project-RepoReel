import { describe, expect, it } from 'vitest';
import type { Data, Repo } from './data';
import { cleanCaption, type ReelItem } from './reels';
import {
  buildChatMessages,
  buildInstantReply,
  buildSearchQuery,
  findDirectRepoMatch,
  isChitchat,
  isFollowUp,
  isWeakAiReply,
  resolveReplyAttachments,
  wantsDifferent,
  type ChatTurn,
  type RetrievalResult,
} from './chat';

const makeRepo = (n: string, d: string, s = 5000, l = 'Python'): Repo => ({
  n, d, t: [], l, lic: 'MIT', s, f: 100, p: '2026-10-20', c: '2024-01-01', a: false, hp: '', rel: '', x: '',
  cat: ['automation'], ai: ['claude'], mo: { d7: 120, d30: 400, est: false }, hn: null,
  sc: { health: 0.9, momentum: 0.7, social: 0.5, fresh: 0.9, pop: 0.6 },
});

const makeReel = (key: string, creator: string, repo: string | null, repoRow?: number): ReelItem => ({
  key, url: `https://www.instagram.com/reel/${key}/`, shortcode: key, creator, posted: '2026-10-20',
  caption: `Check out ${repo ?? 'this awesome tool'} for automating tasks!`,
  repo, repoRow, source: 'curated', verified: true, badge: 'verified', trust: 0.85, vec: null,
});

const mockData = {
  repos: [
    makeRepo('browser-use/browser-use', 'Make websites accessible for AI agents', 42000, 'Python'),
    makeRepo('unclecode/crawl4ai', 'Open-source LLM friendly web crawler and scraper', 31000, 'Python'),
  ],
  byName: new Map([
    ['browser-use/browser-use', 0],
    ['unclecode/crawl4ai', 1],
  ]),
  creatorByHandle: new Map(),
} as unknown as Data;

describe('chat query helpers', () => {
  it('detects greetings and chitchat cleanly', () => {
    expect(isChitchat('hi')).toBe(true);
    expect(isChitchat('Hello!')).toBe(true);
    expect(isChitchat('what can you do?')).toBe(true);
    expect(isChitchat('find me a python web scraper')).toBe(false);
  });

  it('detects follow-ups and merges with prior topic', () => {
    expect(isFollowUp('in Python')).toBe(true);
    expect(isFollowUp('show me another')).toBe(true);
    expect(wantsDifferent('something else please')).toBe(true);

    const history: ChatTurn[] = [
      { id: '1', role: 'user', text: 'AI agent to control my browser', searchQuery: 'AI agent to control my browser' },
      { id: '2', role: 'assistant', text: 'Try browser-use/browser-use.' },
    ];
    expect(buildSearchQuery(history, 'in Python')).toBe('AI agent to control my browser in Python');
    expect(buildSearchQuery(history, 'another one')).toBe('AI agent to control my browser');
    expect(buildSearchQuery(history, 'scrape websites into markdown')).toBe('scrape websites into markdown');
  });

  it('finds direct owner/repo and exact repo short-name mentions', () => {
    expect(findDirectRepoMatch('show me reels for unclecode/crawl4ai', mockData)).toBe(1);
    expect(findDirectRepoMatch('what is crawl4ai?', mockData)).toBe(1);
    expect(findDirectRepoMatch('https://github.com/browser-use/browser-use', mockData)).toBe(0);
    expect(findDirectRepoMatch('something totally unrelated', mockData)).toBeNull();
  });
});

describe('chat grounding & citation resolution', () => {
  const r1 = makeReel('abc1', 'techcreator', 'browser-use/browser-use', 0);
  const r2 = makeReel('abc2', 'aicoder', 'unclecode/crawl4ai', 1);
  const retrieval: RetrievalResult = {
    effectiveQuery: 'AI browser agent',
    facets: { ai: [], platforms: [], language: 'Python', location: null, categories: [] },
    reels: [
      { item: r1, score: 0.9, relevance: 0.85 },
      { item: r2, score: 0.7, relevance: 0.6 },
    ],
    repos: [
      { row: 0, repo: mockData.repos[0], why: ['Python'], score: 0.9 },
      { row: 1, repo: mockData.repos[1], why: ['Python'], score: 0.7 },
    ],
    exactRepoMatch: null,
  };

  it('builds grounded system messages with [R1]/[G1] tags', () => {
    const msgs = buildChatMessages('AI agent for browser', [], retrieval, mockData);
    expect(msgs[0].role).toBe('system');
    expect(msgs[0].content).toContain('[R1] @techcreator');
    expect(msgs[0].content).toContain('browser-use/browser-use');
    expect(msgs[0].content).toContain('[G1] browser-use/browser-use');
    expect(msgs[msgs.length - 1].role).toBe('user');
    expect(msgs[msgs.length - 1].content).toContain('AI agent for browser');
  });

  it('flags degenerate ultra-short and looping 0.5B replies so fallback triggers', () => {
    expect(isWeakAiReply('AI Agent', retrieval)).toBe(true);
    expect(isWeakAiReply('This looks helpful for your project.', retrieval)).toBe(true);
    expect(
      isWeakAiReply(
        '"AI Agents" Recommendation based on [R1] citation of CANDIATEDs in R1 section of R1 section of R1 section of R1 section',
        retrieval,
      ),
    ).toBe(true);
    expect(isWeakAiReply('Check out [R1] by @techcreator covering browser-use/browser-use.', retrieval)).toBe(false);
  });

  it('strips multi-line engagement-bait CTAs in cleanCaption', () => {
    const raw1 = 'Share and save before this is deleted. 👀\n\nA free tool on GitHub that cuts the “no” out of an AI.';
    expect(cleanCaption(raw1)).toBe('A free tool on GitHub that cuts the “no” out of an AI.');
    const raw2 = 'Comment “RUST” for the repo link + my free Rust playbook\n\nScared to rewrite your app?';
    expect(cleanCaption(raw2)).toBe('Scared to rewrite your app?');
  });

  it('resolves explicit [R1] tags to verified reel items', () => {
    const out = resolveReplyAttachments('Watch [R1] by @techcreator for browser-use/browser-use.', retrieval);
    expect(out.reels.map((r) => r.key)).toEqual(['abc1']);
  });

  it('falls back to top verified reels if small model omits tags', () => {
    const out = resolveReplyAttachments('Here is a great browser automation tool you can try.', retrieval);
    expect(out.reels.length).toBe(2);
    expect(out.reels[0].key).toBe('abc1');
  });

  it('falls back to repo cards when no reels match', () => {
    const repoOnlyRetrieval: RetrievalResult = { ...retrieval, reels: [] };
    const instant = buildInstantReply(repoOnlyRetrieval, mockData);
    expect(instant.reels).toHaveLength(0);
    expect(instant.repos).toHaveLength(2);
    expect(instant.text).toContain('browser-use/browser-use');
  });
});
