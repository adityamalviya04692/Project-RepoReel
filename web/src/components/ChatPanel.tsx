import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Data } from '../lib/data';
import { warm as warmEmbedder } from '../lib/embedder';
import { ago, compact } from '../lib/format';
import type { BM25 } from '../lib/rank';
import type { ReelItem } from '../lib/reels';
import {
  abortChatGeneration,
  buildChatMessages,
  buildGreetingReply,
  buildInstantReply,
  generateWithBrowserAI,
  getChatModelState,
  isChitchat,
  onChatModelState,
  resolveReplyAttachments,
  retrieveForChat,
  warmChatModel,
  type ChatModelState,
  type ChatTurn,
} from '../lib/chat';

const STARTERS = [
  'Find the reel where AI applies to LinkedIn jobs',
  'I need a tool to scrape any website for my LLM',
  'Something in Python to chat with PDFs offline',
  'Show me an AI agent that controls my browser',
];

function renderFormatted(text: string) {
  // Lightweight inline formatting for **bold** and [R1]/[G1] citation pills.
  const parts = text.split(/(\*\*[^*]+\*\*|\[(?:R|G)\d+\])/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (/^\[(?:R|G)\d+\]$/.test(part)) {
      return <span key={i} className="chat-cite">{part}</span>;
    }
    return <span key={i}>{part}</span>;
  });
}

export default function ChatPanel({
  data,
  pool,
  bm25,
  open,
  onOpenChange,
  activeReelKey,
  onWatchReel,
  onOpenRepo,
}: {
  data: Data;
  pool: ReelItem[];
  bm25: BM25;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  activeReelKey: string | null;
  onWatchReel: (item: ReelItem) => void;
  onOpenRepo: (row: number) => void;
}) {
  const [modelState, setModelState] = useState<ChatModelState>(getChatModelState);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const seenReels = useRef<Set<string>>(new Set());
  const seenRepos = useRef<Set<string>>(new Set());

  useEffect(() => onChatModelState(setModelState), []);

  // Warm both MiniLM embeddings and the browser LLM lazily when the user opens the drawer.
  useEffect(() => {
    if (!open) return;
    warmEmbedder();
    warmChatModel();
    const timer = window.setTimeout(() => inputRef.current?.focus(), 180);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  // Auto-scroll to newest message / streamed token.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  const send = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text };
    const assistantId = `a-${Date.now() + 1}`;
    const historySnapshot = messages;

    setInput('');
    setBusy(true);

    // 1. Handle greetings / small talk cleanly without dumping random reels.
    if (isChitchat(text)) {
      setMessages((prev) => [
        ...prev,
        userTurn,
        {
          id: assistantId,
          role: 'assistant',
          text: buildGreetingReply(data, pool.length),
          mode: 'greeting',
        },
      ]);
      setBusy(false);
      return;
    }

    // Add user turn + placeholder assistant turn immediately.
    setMessages((prev) => [
      ...prev,
      userTurn,
      { id: assistantId, role: 'assistant', text: '', streaming: true },
    ]);

    try {
      // 2. Retrieve exact reels (including per-repo shards) & repos.
      const retrieval = await retrieveForChat(
        text,
        historySnapshot,
        pool,
        data,
        bm25,
        seenReels.current,
        seenRepos.current,
      );

      // Record effectiveQuery on the user turn so follow-ups inherit the topic.
      setMessages((prev) =>
        prev.map((m) => (m.id === userTurn.id ? { ...m, searchQuery: retrieval.effectiveQuery } : m)),
      );

      const currentModel = getChatModelState();

      // 3. If the on-device Qwen2.5-0.5B LLM is ready, stream a grounded conversational reply.
      if (currentModel.status === 'ready') {
        const promptMessages = buildChatMessages(text, historySnapshot, retrieval, data);
        const { text: replyText } = await generateWithBrowserAI(promptMessages, (partial) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, text: partial, streaming: true, mode: 'ai' } : m)),
          );
        });

        const finalReply = replyText.trim() || buildInstantReply(retrieval, data).text;
        const attached = resolveReplyAttachments(finalReply, retrieval);
        attached.reels.forEach((r) => seenReels.current.add(r.key));
        attached.repos.forEach((r) => seenRepos.current.add(r.repo.n.toLowerCase()));

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: finalReply,
                  reels: attached.reels,
                  repos: attached.repos,
                  mode: 'ai',
                  streaming: false,
                }
              : m,
          ),
        );
      } else {
        // 4. Instant zero-wait fallback while Qwen2.5-0.5B downloads (or if unavailable).
        const instant = buildInstantReply(retrieval, data);
        instant.reels.forEach((r) => seenReels.current.add(r.key));
        instant.repos.forEach((r) => seenRepos.current.add(r.repo.n.toLowerCase()));

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: instant.text,
                  reels: instant.reels,
                  repos: instant.repos,
                  mode: 'instant',
                  streaming: false,
                }
              : m,
          ),
        );
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: 'Something went wrong while searching. Try rephrasing your question in a few words.',
                mode: 'instant',
                streaming: false,
              }
            : m,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const clearChat = () => {
    abortChatGeneration();
    setBusy(false);
    setMessages([]);
    seenReels.current.clear();
    seenRepos.current.clear();
  };

  const watchFromChat = (item: ReelItem) => {
    onWatchReel(item);
    if (window.innerWidth < 1150) {
      onOpenChange(false);
    }
  };

  const statusBadge =
    modelState.status === 'ready'
      ? `● Qwen2.5 AI · ${modelState.device === 'webgpu' ? 'WebGPU' : 'CPU'}`
      : modelState.status === 'loading'
        ? `Loading on-device AI ${modelState.progress}% · Instant mode active`
        : modelState.status === 'error'
          ? 'Instant mode · 100% browser'
          : '100% browser AI · Free';

  return (
    <>
      {!open && (
        <button
          type="button"
          className="chat-fab"
          onClick={() => onOpenChange(true)}
          aria-label="Open RepoReel AI Chatbot"
        >
          <span className="chat-fab-dot" aria-hidden="true" />
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>Ask AI</span>
        </button>
      )}

      <AnimatePresence>
        {open && (
          <div className="chat-layer" role="dialog" aria-modal="true" aria-label="RepoReel AI Chatbot">
            <motion.div
              className="chat-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => onOpenChange(false)}
            />
            <motion.aside
              className="chat-drawer"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
            >
              <header className="chat-head">
                <div className="chat-head-title">
                  <span className="chat-avatar" aria-hidden="true">AI</span>
                  <div>
                    <b>RepoReel AI</b>
                    <small className={`chat-status ${modelState.status}`}>{statusBadge}</small>
                  </div>
                </div>
                <div className="chat-head-actions">
                  {messages.length > 0 && (
                    <button type="button" className="link" onClick={clearChat}>Clear</button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close AI chat"
                  >
                    ✕
                  </button>
                </div>
              </header>

              {modelState.status === 'loading' && (
                <div className="chat-progress" aria-label="Downloading browser AI model">
                  <div className="chat-progress-bar" style={{ width: `${modelState.progress}%` }} />
                </div>
              )}

              <div className="chat-body" ref={scrollRef}>
                {messages.length === 0 ? (
                  <div className="chat-empty">
                    <p className="eyebrow">Runs 100% in your browser · $0 API cost</p>
                    <h3>Ask in plain words.<br /><span className="grad">Get the exact reel &amp; repo.</span></h3>
                    <p className="chat-sub">
                      Describe a reel you remember or a tool you need. Ask follow-ups like <em>“only Python”</em> or <em>“show me another”</em>. Works instantly while the local Qwen2.5 model caches in your browser.
                    </p>
                    <div className="chat-starters">
                      {STARTERS.map((s) => (
                        <button key={s} type="button" className="chip" onClick={() => void send(s)}>
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`chat-msg ${m.role}`}>
                      <div className="chat-bubble">
                        {m.text ? (
                          <p>{renderFormatted(m.text)}{m.streaming && <span className="chat-cursor" aria-hidden="true">▍</span>}</p>
                        ) : (
                          <p className="chat-thinking"><i className="spin" aria-hidden="true" /> Finding the best reel &amp; repo…</p>
                        )}
                        {m.role === 'assistant' && m.mode === 'instant' && !m.streaming && modelState.status === 'loading' && (
                          <small className="chat-mode-note">Instant semantic match · Qwen2.5 AI finishing download ({modelState.progress}%)</small>
                        )}
                      </div>

                      {m.reels && m.reels.length > 0 && (
                        <div className="chat-cards">
                          {m.reels.map((item) => {
                            const repo = item.repoRow !== undefined ? data.repos[item.repoRow] : undefined;
                            const isPlaying = item.key === activeReelKey;
                            return (
                              <div key={item.key} className={`chat-card${isPlaying ? ' active' : ''}`}>
                                <div className="chat-card-top">
                                  <b>@{item.creator}</b>
                                  <span className="muted">{ago(item.posted)}</span>
                                </div>
                                {item.caption && (
                                  <p className="chat-card-cap">“{item.caption.slice(0, 120)}{item.caption.length > 120 ? '…' : ''}”</p>
                                )}
                                {repo ? (
                                  <div className="chat-card-repo">
                                    <b>{repo.n}</b>
                                    <small>★ {compact(repo.s)}{repo.l ? ` · ${repo.l}` : ''} · {repo.d.slice(0, 75)}{repo.d.length > 75 ? '…' : ''}</small>
                                  </div>
                                ) : item.repo ? (
                                  <div className="chat-card-repo">
                                    <b>{item.repo}</b>
                                  </div>
                                ) : null}
                                <div className="chat-card-actions">
                                  <button
                                    type="button"
                                    className={`btn small ${isPlaying ? 'ghost' : 'primary'}`}
                                    onClick={() => watchFromChat(item)}
                                  >
                                    {isPlaying ? '● Playing' : '▶ Watch in phone'}
                                  </button>
                                  {(repo || item.repo) && (
                                    <a
                                      className="btn small secondary"
                                      href={`https://github.com/${repo?.n ?? item.repo}`}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Open repo ↗
                                    </a>
                                  )}
                                  {repo && item.repoRow !== undefined && (
                                    <button type="button" className="link" onClick={() => onOpenRepo(item.repoRow!)}>
                                      Details
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {m.repos && m.repos.length > 0 && (
                        <div className="chat-cards">
                          {m.repos.map(({ row, repo, why }) => (
                            <div key={repo.n} className="chat-card repo-only">
                              <div className="chat-card-top">
                                <b>{repo.n}</b>
                                <span className="chat-star">★ {compact(repo.s)}</span>
                              </div>
                              <p className="chat-card-cap">{repo.d.slice(0, 115)}{repo.d.length > 115 ? '…' : ''}</p>
                              <div className="chat-card-meta">
                                {repo.l && <span>{repo.l}</span>}
                                {why.slice(0, 2).map((w) => <span key={w}>{w}</span>)}
                              </div>
                              <div className="chat-card-actions">
                                <a
                                  className="btn small primary"
                                  href={`https://github.com/${repo.n}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Open repo ↗
                                </a>
                                <button type="button" className="btn small ghost" onClick={() => onOpenRepo(row)}>
                                  Repo details
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                className="chat-foot"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  placeholder="Describe the reel or repo in plain words…"
                  aria-label="Ask RepoReel AI"
                  disabled={busy}
                />
                {busy ? (
                  <button type="button" className="btn small ghost" onClick={abortChatGeneration}>
                    Stop
                  </button>
                ) : (
                  <button type="submit" className="btn small primary" disabled={!input.trim()}>
                    Send
                  </button>
                )}
              </form>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
