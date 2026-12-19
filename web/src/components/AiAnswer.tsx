import { motion } from 'motion/react';
import Logo from './Logo';
import type { Data, Repo } from '../lib/data';
import { compact } from '../lib/format';
import type { ChatModelState } from '../lib/chat';
import type { ReelItem } from '../lib/reels';

function renderFormatted(text: string) {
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

export default function AiAnswer({
  modelState,
  text,
  streaming,
  reels,
  repos,
  data,
  activeReelKey,
  onStop,
  onWatchReel,
  onOpenRepo,
}: {
  modelState: ChatModelState;
  text: string;
  streaming: boolean;
  reels: ReelItem[];
  repos: Array<{ row: number; repo: Repo; why: string[] }>;
  data: Data;
  activeReelKey: string | null;
  onStop: () => void;
  onWatchReel: (item: ReelItem) => void;
  onOpenRepo: (row: number) => void;
}) {
  // Show a clear loading notice when the user searches before the browser AI finishes loading.
  if (modelState.status === 'loading' && !text) {
    return (
      <motion.div
        className="ai-card loading"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
      >
        <div className="ai-card-head">
          <span className="chat-avatar chat-avatar-logo" aria-hidden="true">
          <Logo size={20} />
        </span>
          <div className="ai-card-meta">
            <b>{modelState.progress > 0 ? `Browser AI is loading (${modelState.progress}%)` : 'Browser AI is loading…'}</b>
            <small>Downloading Qwen2.5-0.5B once to your browser cache — instant matches are shown below and the AI answer will appear automatically when ready.</small>
          </div>
        </div>
        <div className="chat-progress" aria-label="Downloading browser AI model">
          <div className="chat-progress-bar" style={{ width: `${modelState.progress}%` }} />
        </div>
      </motion.div>
    );
  }

  if (!text && !streaming) return null;

  return (
    <motion.div
      className="ai-card"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="ai-card-head">
        <span className="chat-avatar chat-avatar-logo" aria-hidden="true">
          <Logo size={20} />
        </span>
        <div className="ai-card-meta">
          <b>RepoReel AI</b>
          <small className={`chat-status ${modelState.status}`}>
            {modelState.status === 'ready'
              ? `● Qwen2.5-0.5B · ${modelState.device === 'webgpu' ? 'WebGPU' : 'CPU'} · 100% in-browser`
              : 'Instant semantic match'}
          </small>
        </div>
        {streaming && (
          <button type="button" className="btn small ghost" onClick={onStop}>
            Stop
          </button>
        )}
      </div>

      <div className="ai-card-body">
        {text ? (
          <p>
            {renderFormatted(text)}
            {streaming && <span className="chat-cursor" aria-hidden="true">▍</span>}
          </p>
        ) : (
          <p className="chat-thinking">
            <i className="spin" aria-hidden="true" /> Analyzing matching reels &amp; repos…
          </p>
        )}
      </div>

      {!streaming && (reels.length > 0 || repos.length > 0) && (
        <div className="ai-picks">
          {reels.map((item) => {
            const repo = item.repoRow !== undefined ? data.repos[item.repoRow] : undefined;
            const isPlaying = item.key === activeReelKey;
            return (
              <div key={item.key} className={`ai-pick${isPlaying ? ' active' : ''}`}>
                <span className="ai-pick-info">
                  <b>@{item.creator}</b>
                  <small>{repo ? `${repo.n} · ★ ${compact(repo.s)}` : item.repo ?? 'Watch reel'}</small>
                </span>
                <div className="ai-pick-actions">
                  <button
                    type="button"
                    className={`btn small ${isPlaying ? 'ghost' : 'primary'}`}
                    onClick={() => onWatchReel(item)}
                  >
                    {isPlaying ? '● Playing' : '▶ Watch'}
                  </button>
                  {(repo || item.repo) && (
                    <a
                      className="btn small secondary"
                      href={`https://github.com/${repo?.n ?? item.repo}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Repo ↗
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
          {repos.map(({ row, repo }) => (
            <div key={repo.n} className="ai-pick">
              <span className="ai-pick-info">
                <b>{repo.n}</b>
                <small>★ {compact(repo.s)}{repo.l ? ` · ${repo.l}` : ''} · no reel yet</small>
              </span>
              <div className="ai-pick-actions">
                <a className="btn small primary" href={`https://github.com/${repo.n}`} target="_blank" rel="noreferrer">
                  Open repo ↗
                </a>
                <button type="button" className="btn small ghost" onClick={() => onOpenRepo(row)}>
                  Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
