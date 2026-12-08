"""Automated reel audit: clean 1-2 sentence summaries + missing-repo inference.

Runs during the nightly pipeline (`pipeline/cli.py`) on new or unaudited reels and caches results
directly on the history rows (`data/history/reels/YYYY-MM.json`) under `summary`, `summary_v`, and
`inferred_repos`.

Free by design:
- Optional GitHub Models API (`gpt-4o-mini`) via the existing `GITHUB_TOKEN` (free tier on GitHub
  Actions when `models: read` is granted), strictly capped per run.
- Automatic zero-cost deterministic fallback (CTA stripping + repo metadata + keyword synthesis)
  that works offline, in `--replay`, and whenever the API is unavailable or rate-limited.
"""
from __future__ import annotations

import json
import os
import re
from typing import Callable, Optional

import httpx
import numpy as np

from .config import GITHUB_TOKEN
from .rank import BM25, search_text, tokens

SUMMARY_VERSION = 2
GITHUB_MODELS_URL = "https://models.github.ai/inference/chat/completions"
GITHUB_MODELS_MODEL = os.environ.get("REPOREEL_SUMMARY_MODEL", "openai/gpt-4o-mini")
LLM_BUDGET_PER_RUN = int(os.environ.get("REPOREEL_SUMMARY_LLM_MAX", "60"))

# Engagement-bait / CTA patterns common on Instagram repo reels.
_CTA_LEAD = re.compile(
    r"^(?:comment|drop|type|reply|write|dm|send|text)\s+[\"“”'`*]?[A-Za-z0-9_+]{1,20}[\"“”'`*]?"
    r"(?:\s+(?:below|down\s+below|here|now|and|to|for)\b[^.!?\n]{0,60}?\b(?:repo\s+links|repo\s+link|links|link|repos|repo|list|dm|bio|playbook|tools|tool|guide|code|access|prompts|prompt)(?:\s*[+&]\s*[^.!?\n]{0,60}?\b(?:playbook|guide|list|links|repos)\b)?[.!?]?)?\s*",
    re.I,
)
_CTA_SENTENCE = re.compile(
    r"\b(comment\s+[\"“”']?\w+|dm\s+(me|you)|send\s+you\s+(the\s+|all\s+)?\d*\s*(link|links|repo|repos)|"
    r"link\s+in\s+(my\s+)?bio|follow\s+(me|for\s+more)|save\s+this\s+(reel|post)|share\s+this\s+with|"
    r"share\s+and\s+save|save\s*(&|and)\s*send|before\s+this\s+(?:is\s+deleted|gets\s+deleted))\b",
    re.I,
)
_URLS_TAGS = re.compile(r"https?://\S+|#[A-Za-z0-9_]+|@[A-Za-z0-9._]+")
_EMOJI_NOISE = re.compile(r"[\U00010000-\U0010ffff]+")
_WS = re.compile(r"\s+")


def strip_cta(caption: str) -> str:
    """Removes engagement-bait CTAs ('Comment TOP for all 10 links...'), hashtags, URLs, and clutter."""
    if not caption:
        return ""
    text = _EMOJI_NOISE.sub(" ", caption)
    text = _URLS_TAGS.sub(" ", text)
    # Process line-by-line first so unpunctuated leading/trailing CTA lines ('Comment "RUST" ... + playbook\n\n...') drop cleanly.
    kept: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip(" :-–—|•·\t")
        if not line:
            continue
        for _ in range(3):
            cleaned = _CTA_LEAD.sub("", line).strip(" :-–—|•·\t")
            if cleaned == line:
                break
            line = cleaned
        if not line:
            continue
        for part in re.split(r"(?<=[.!?])\s+", line):
            p = part.strip(" :-–—|•·")
            if len(p) >= 8 and not _CTA_SENTENCE.search(p):
                kept.append(p)
    return _WS.sub(" ", " ".join(kept)).strip()


def _trim_sentence(text: str, max_len: int = 240) -> str:
    t = _WS.sub(" ", text or "").strip()
    if len(t) <= max_len:
        return t
    cut = t[: max_len - 1].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return f"{cut}…" if not cut.endswith((".", "!", "?")) else cut


def _first_sentences(text: str, n: int = 2, max_len: int = 220) -> str:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text or "") if len(p.strip()) >= 8]
    if not parts:
        return _trim_sentence(text, max_len)
    joined = " ".join(parts[:n])
    return _trim_sentence(joined, max_len)


def infer_repos_from_catalog(
    caption: str,
    ocr_text: str,
    repos: list[dict],
    vecs: np.ndarray,
    bm25: BM25,
    embed_fn: Callable[[list[str]], np.ndarray],
    max_repos: int = 3,
) -> list[dict]:
    """Finds the closest catalog repos for a reel whose caption did not explicitly name owner/repo."""
    clean = strip_cta(caption)
    query = _WS.sub(" ", f"{clean} {ocr_text or ''}").strip()
    if len(query) < 12 or not repos:
        return []

    qvec = embed_fn([query])[0]
    q_tok_list = tokens(query)
    q_tokens = set(q_tok_list)
    kw_raw = bm25.scores(q_tok_list)
    kw_max = float(kw_raw.max()) if len(kw_raw) else 0.0
    sem_all = (vecs @ qvec).astype(np.float32) if vecs.shape[0] == len(repos) else np.zeros(len(repos), dtype=np.float32)
    kw_norm = (kw_raw / kw_max) if kw_max > 0 else kw_raw
    blended = 0.70 * sem_all + 0.30 * kw_norm
    top_idx = np.argsort(-blended)[:8]

    out: list[dict] = []
    for idx_np in top_idx:
        idx = int(idx_np)
        r = repos[idx]
        sim = float(sem_all[idx])
        r_tokens = set(tokens(f"{r['full_name'].split('/')[1].replace('-', ' ')} {r.get('description', '')} {' '.join(r.get('topics', []))}"))
        overlap = len(q_tokens & r_tokens)
        # Require strong semantic similarity + at least minimal lexical grounding to avoid wild guesses.
        if sim >= 0.46 and (overlap >= 2 or sim >= 0.58):
            out.append({"full_name": r["full_name"], "description": r.get("description") or "", "sim": round(sim, 3), "row": idx})
        if len(out) >= max_repos:
            break
    return out


def deterministic_summary(
    caption: str,
    repo: Optional[dict],
    inferred: list[dict],
) -> str:
    """Produces a clean 1-2 sentence keyword-rich summary without any external API call."""
    clean = strip_cta(caption)

    if repo:
        name = repo["full_name"]
        desc = (repo.get("description") or "").strip().rstrip(".")
        lang = (repo.get("language") or "").strip()
        topics = [t for t in (repo.get("topics") or [])[:4] if t]
        tag_str = f" ({lang})" if lang else ""
        if desc:
            s1 = f"{name}{tag_str} — {desc}."
        else:
            s1 = f"Covers {name}{tag_str}."

        # Add a concise keyword/context second sentence if helpful.
        if topics and len(s1) < 155:
            s2 = f"Key topics: {', '.join(topics)}."
            return _trim_sentence(f"{s1} {s2}", 240)
        if clean and name.split("/")[1].lower() not in clean.lower() and len(s1) < 150:
            return _trim_sentence(f"{s1} {_first_sentences(clean, 1, 100)}", 240)
        return _trim_sentence(s1, 240)

    if inferred:
        top = inferred[0]
        top_name = top["full_name"]
        top_desc = (top.get("description") or "").strip().rstrip(".")
        others = [x["full_name"] for x in inferred[1:3]]
        if len(inferred) > 1 and re.search(r"\b(\d+|top|best|repos|tools|list)\b", clean, re.I):
            lead = _first_sentences(clean, 1, 115).rstrip(".")
            also = ", ".join([top_name, *others])
            return _trim_sentence(f"{lead}. Featured/related repos: {also}.", 240)
        if top_desc:
            return _trim_sentence(f"Showcases {top_name} — {top_desc}.", 240)
        return _trim_sentence(f"Showcases {top_name}. {_first_sentences(clean, 1, 140)}", 240)

    if clean:
        return _first_sentences(clean, 2, 230)
    return ""


def _llm_summary(
    caption: str,
    ocr_text: str,
    repo: Optional[dict],
    inferred: list[dict],
    token: str,
) -> tuple[Optional[str], bool]:
    """Calls GitHub Models (free with GITHUB_TOKEN) for a crisp 1-2 sentence summary.

    Returns `(summary, auth_fatal)` where `auth_fatal` is True only on 401/403.
    """
    if not token:
        return None, True
    context_parts = []
    if repo:
        context_parts.append(
            f"Matched repo: {repo['full_name']} ({repo.get('language') or 'unknown'}) — {repo.get('description') or ''}. "
            f"Topics: {', '.join((repo.get('topics') or [])[:6])}."
        )
    elif inferred:
        inf_str = "; ".join(f"{x['full_name']} ({x.get('description', '')[:80]})" for x in inferred[:3])
        context_parts.append(f"Likely catalog repos: {inf_str}.")
    if ocr_text:
        context_parts.append(f"On-screen text: {ocr_text[:200]}")
    context_parts.append(f"Raw creator caption: {(caption or '')[:500]}")

    payload = {
        "model": GITHUB_MODELS_MODEL,
        "temperature": 0.2,
        "max_tokens": 120,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You write concise 1-2 sentence descriptions for developer Instagram reels about GitHub repositories. "
                    "Rules: (1) Remove all engagement bait like 'Comment X for link', 'Share and save', or 'DM me'. "
                    "(2) Clearly state what the tool/repo does with key technical keywords so developers understand it immediately. "
                    "(3) Always include the exact owner/repo name if provided in Matched repo or Likely catalog repos. "
                    "(4) Return strict JSON: {\"summary\": \"...\"} under 220 characters."
                ),
            },
            {"role": "user", "content": "\n".join(context_parts)},
        ],
    }
    try:
        r = httpx.post(
            GITHUB_MODELS_URL,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=15,
        )
        if r.status_code in (401, 403):
            return None, True
        if r.status_code != 200:
            return None, False
        content = r.json()["choices"][0]["message"]["content"]
        summary = _WS.sub(" ", str(json.loads(content).get("summary") or "")).strip()
        if not summary or len(summary) < 15 or _CTA_SENTENCE.search(summary):
            return None, False
        # Guarantee the exact owner/repo name appears when known/inferred.
        required_name = repo["full_name"] if repo else (inferred[0]["full_name"] if inferred else None)
        if required_name and required_name.lower() not in summary.lower():
            short = required_name.split("/")[1].lower()
            if short not in summary.lower():
                summary = f"{required_name}: {summary}"
        return _trim_sentence(summary, 240), False
    except Exception:
        return None, False


def audit_reels(
    reels: list[dict],
    history_by_url: dict[str, dict],
    ocr_text: dict[str, str],
    repos: list[dict],
    vecs: np.ndarray,
    index: dict[str, int],
    embed_fn: Callable[[list[str]], np.ndarray],
    *,
    allow_llm: bool = True,
    llm_budget: int = LLM_BUDGET_PER_RUN,
    token: str = "",
) -> dict[str, int]:
    """Audits new/unaudited reels: infers missing repos, writes 1-2 sentence summaries, caches on history."""
    bm25 = BM25([tokens(search_text(r)) for r in repos]) if repos else None
    api_token = token or os.environ.get("GITHUB_MODELS_TOKEN") or GITHUB_TOKEN
    llm_left = llm_budget if (allow_llm and api_token) else 0
    llm_disabled = False
    transient_failures = 0

    stats = {"audited": 0, "cached": 0, "llm": 0, "fallback": 0, "inferred_repos": 0}

    for r in reels:
        url = r.get("url") or ""
        h = history_by_url.get(url)

        # Reuse cached audit if version matches and summary is already present.
        if h and h.get("summary") and h.get("summary_v") == SUMMARY_VERSION:
            r["summary"] = h["summary"]
            if h.get("inferred_repos"):
                r["inferred_repos"] = h["inferred_repos"]
            stats["cached"] += 1
            continue

        repo_row = index.get((r.get("repo") or "").lower())
        repo = repos[repo_row] if repo_row is not None else None
        ocr_str = ocr_text.get(url, "")

        # Step 1: Infer missing repos when caption didn't name owner/repo explicitly.
        inferred: list[dict] = []
        if repo is None and bm25 is not None:
            inferred = infer_repos_from_catalog(r.get("caption") or "", ocr_str, repos, vecs, bm25, embed_fn)
            if inferred:
                r["inferred_repos"] = [x["full_name"] for x in inferred]
                stats["inferred_repos"] += 1

        # Step 2: Generate concise 1-2 sentence summary (GitHub Models free tier → deterministic fallback).
        summary: Optional[str] = None
        if llm_left > 0 and not llm_disabled:
            summary, auth_fatal = _llm_summary(r.get("caption") or "", ocr_str, repo, inferred, api_token)
            if summary:
                llm_left -= 1
                transient_failures = 0
                stats["llm"] += 1
            elif auth_fatal:
                llm_disabled = True
            else:
                transient_failures += 1
                if transient_failures >= 3:
                    llm_disabled = True

        if not summary:
            summary = deterministic_summary(r.get("caption") or "", repo, inferred)
            stats["fallback"] += 1

        r["summary"] = summary
        stats["audited"] += 1

        # Persist onto the history row so future nightly runs reuse it immediately.
        if h is not None:
            h["summary"] = summary
            h["summary_v"] = SUMMARY_VERSION
            if inferred:
                h["inferred_repos"] = [x["full_name"] for x in inferred]

    return stats
