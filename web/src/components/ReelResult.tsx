import { motion } from 'motion/react';
import type { Data } from '../lib/data';
import { ago, compact } from '../lib/format';
import { captionQuery, cleanCaption, type ReelItem } from '../lib/reels';

const BADGE: Record<ReelItem['badge'], [string, string]> = {
  top: ['top', 'Top creator'],
  verified: ['vetted', 'Vetted'],
  pending: ['new', 'New creator'],
  local: ['', 'Added by you'],
  live: ['live', 'Live from Instagram'],
};
const initials = (h: string) => h.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';

/* One reel answer: who posted it, a clean 1-2 sentence summary (with CTA spam removed),
   and the repo(s) it mentions, with "Watch" and "Open repo". */
export default function ReelResult({ it, data, n, active, onWatch, onDetails, onSearch }: { it: ReelItem; data: Data; n: number; active: boolean; onWatch: () => void; onDetails: (row: number) => void; onSearch?: (q: string) => void }) {
  const repo = it.repoRow !== undefined ? data.repos[it.repoRow] : undefined;
  const [cls, label] = BADGE[it.badge];
  const displayCaption = it.summary || cleanCaption(it.caption);
  const inferred = !repo && !it.repo && it.inferredRepos?.length ? it.inferredRepos : [];
  return (
    <motion.article
      className={`reel-result${active ? ' active' : ''}`}
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', bounce: 0, duration: 0.4, delay: Math.min(n, 6) * 0.04 }}
      onClick={onWatch}
    >
      <span className="rr-n" aria-hidden="true"><span>{initials(it.creator)}</span></span>
      <div className="rr-body">
        <div className="rr-who">
          <b>@{it.creator}</b>
          <span className={`trust ${cls}`}>{label}</span>
          <span className="muted">{ago(it.posted)}</span>
        </div>
        {displayCaption && (
          <p className="rr-caption">
            {it.summary ? displayCaption : `“${displayCaption.slice(0, 200)}${displayCaption.length > 200 ? '…' : ''}”`}
          </p>
        )}
        {repo ? (
          <div className="rr-repo">
            <img className="avatar" src={`https://github.com/${repo.n.split('/')[0]}.png?size=64`} alt="" width="28" height="28" loading="lazy" />
            <span>
              <b>{repo.n}</b>
              <small>{repo.d.slice(0, 110)}</small>
              <small className="rr-facts"><span className="star">★ {compact(repo.s)}</span> · pushed {ago(repo.p)}{repo.lic && repo.lic !== 'NOASSERTION' ? ` · ${repo.lic}` : ''}{repo.l ? ` · ${repo.l}` : ''}</small>
            </span>
            {repo.mo.d7 ? <em className="rr-vel">+{compact(Math.max(0, repo.mo.d7))} this week</em> : null}
          </div>
        ) : it.repo ? (
          <div className="rr-repo"><span><b>{it.repo}</b><small>Not in our catalog yet</small></span></div>
        ) : inferred.length > 0 ? (
          <div className="rr-repo inferred" onClick={(e) => e.stopPropagation()}>
            <span>
              <b>Matched repos from reel content</b>
              <small>Extracted automatically from the reel description &amp; catalog:</small>
              <div className="rr-inferred-list">
                {inferred.map((full) => {
                  const row = data.byName.get(full.toLowerCase());
                  return row !== undefined ? (
                    <button key={full} type="button" className="chip" onClick={() => onDetails(row)}>
                      {full}
                    </button>
                  ) : (
                    <a key={full} className="chip" href={`https://github.com/${full}`} target="_blank" rel="noreferrer">
                      {full} ↗
                    </a>
                  );
                })}
              </div>
            </span>
          </div>
        ) : (
          <div className="rr-repo pending" onClick={(e) => e.stopPropagation()}>
            <span>
              <b>Repo not named in the caption</b>
              <small>The creator shows it in the video. Watch the reel, or look for repos that match what it describes.</small>
            </span>
            {onSearch && captionQuery(it.summary || it.caption) && <button className="btn small ghost" onClick={() => onSearch(captionQuery(it.summary || it.caption))}>Find matching repos</button>}
          </div>
        )}
        <div className="rr-actions" onClick={(e) => e.stopPropagation()}>
          <button className={`btn small ${active ? 'ghost' : 'primary'}`} onClick={onWatch}>{active ? '● Playing in phone' : '▶ Watch reel'}</button>
          {(repo || it.repo) && <a className="btn small secondary" href={`https://github.com/${repo?.n ?? it.repo}`} target="_blank" rel="noreferrer">Open repo ↗</a>}
          {repo && it.repoRow !== undefined && <button className="link" onClick={() => onDetails(it.repoRow!)}>Repo details</button>}
          <span className="rr-stats">
            {it.likes != null && <span>♥ {compact(it.likes)}</span>}
            {it.comments != null && <span>💬 {compact(it.comments)}</span>}
            <a className="link" href={it.url} target="_blank" rel="noreferrer">Instagram ↗</a>
          </span>
        </div>
      </div>
    </motion.article>
  );
}
