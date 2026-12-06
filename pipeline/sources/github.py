"""GitHub source: discovery through the Search API, enrichment through batched GraphQL."""
from __future__ import annotations

import re
import time
import json
from pathlib import Path
from typing import Iterable, Optional

from ..config import CATEGORIES, SEARCH_PAGES
from ..http import gh_headers, request

SEARCH = "https://api.github.com/search/repositories"
GRAPHQL = "https://api.github.com/graphql"
_GH_SLUG_RE = re.compile(r"^[A-Za-z0-9._-]+$")


def _safe_http_url(raw: Optional[str]) -> str:
    val = str(raw or "").strip()
    return val if re.match(r"^https?://", val, re.IGNORECASE) else ""


def discover(log=print) -> dict[str, dict]:
    """Runs every category query. Returns node_id → {full_name, categories, source}."""
    found: dict[str, dict] = {}
    for cat, spec in CATEGORIES.items():
        for q in spec["queries"]:
            for page in range(1, SEARCH_PAGES + 1):
                r = request("GET", SEARCH, headers=gh_headers(), params={"q": q, "sort": "stars", "order": "desc", "per_page": 100, "page": page})
                if r.status_code == 422:  # query beyond the 1,000-result window or invalid
                    break
                r.raise_for_status()
                items = r.json().get("items", [])
                for it in items:
                    rec = found.setdefault(it["node_id"], {"full_name": it["full_name"], "categories": set(), "source": "search"})
                    rec["categories"].add(cat)
                time.sleep(2.2)  # search API: 30 requests/minute
                if len(items) < 100:
                    break
        log(f"  discover {cat:<12} catalog size {len(found)}")
    return found


_FIELDS = """
  ... on Repository {
    id nameWithOwner description url homepageUrl stargazerCount forkCount isArchived isFork
    createdAt pushedAt
    primaryLanguage { name }
    licenseInfo { spdxId }
    repositoryTopics(first: 12) { nodes { topic { name } } }
    openIssues: issues(states: OPEN) { totalCount }
    latestRelease { publishedAt }
    r1: object(expression: "HEAD:README.md") { ... on Blob { text } }
    r2: object(expression: "HEAD:readme.md") { ... on Blob { text } }
    r3: object(expression: "HEAD:README.rst") { ... on Blob { text } }
  }
"""


def _flatten(n: dict) -> dict:
    readme = next((x["text"] for x in (n.get("r1"), n.get("r2"), n.get("r3")) if x and x.get("text")), "") or ""
    return {
        "repo_id": n["id"],
        "full_name": n["nameWithOwner"],
        "description": n.get("description") or "",
        "url": _safe_http_url(n.get("url")),
        "homepage": _safe_http_url(n.get("homepageUrl")),
        "stars": n["stargazerCount"],
        "forks": n["forkCount"],
        "archived": n["isArchived"],
        "fork": n["isFork"],
        "created_at": n["createdAt"],
        "pushed_at": n["pushedAt"],
        "language": (n.get("primaryLanguage") or {}).get("name") or "",
        "license": (n.get("licenseInfo") or {}).get("spdxId") or "",
        "topics": [t["topic"]["name"] for t in (n.get("repositoryTopics") or {}).get("nodes", [])],
        "open_issues": (n.get("openIssues") or {}).get("totalCount", 0),
        "latest_release": (n.get("latestRelease") or {}).get("publishedAt") or "",
        "readme": readme[:12000],
    }


def _graphql(query: str, variables: dict) -> dict:
    # These are read-only queries. A truncated successful response is safe to retry.
    for attempt in range(3):
        r = request("POST", GRAPHQL, headers=gh_headers(), json={"query": query, "variables": variables})
        r.raise_for_status()
        try:
            body = r.json()
        except (ValueError, UnicodeError):
            if attempt == 2:
                raise RuntimeError("GitHub returned malformed JSON after three read attempts") from None
            time.sleep(2 ** attempt)
            continue
        if body.get("errors") and not body.get("data"):
            raise RuntimeError(body["errors"][0].get("message"))
        return body.get("data") or {}
    return {}


def enrich(node_ids: Iterable[str], batch: int = 40, log=print, checkpoint: Optional[Path] = None) -> list[dict]:
    """Full metadata and README for each repo, 40 per GraphQL call."""
    ids = list(dict.fromkeys(node_ids))
    cached = [json.loads(line) for line in checkpoint.read_text().splitlines() if line.strip()] if checkpoint and checkpoint.exists() else []
    by_id = {r["repo_id"]: r for r in cached}
    wanted = set(ids)
    out: list[dict] = [r for rid, r in by_id.items() if rid in wanted]
    ids = [rid for rid in ids if rid not in by_id]
    q = f"query($ids: [ID!]!) {{ nodes(ids: $ids) {{ {_FIELDS} }} }}"
    for i in range(0, len(ids), batch):
        data = _graphql(q, {"ids": ids[i : i + batch]})
        out.extend(_flatten(n) for n in data.get("nodes", []) if n)
        if checkpoint:
            checkpoint.parent.mkdir(parents=True, exist_ok=True)
            temporary = checkpoint.with_suffix('.tmp')
            temporary.write_text(''.join(json.dumps(r) + '\n' for r in out))
            temporary.replace(checkpoint)
        if (i // batch) % 10 == 0:
            log(f"  enrich {min(i + batch, len(ids))}/{len(ids)}")
    return out


def lookup(full_names: Iterable[str]) -> list[dict]:
    """Enriches repos known only by name (from Hacker News or curated reels). Missing repos are skipped."""
    names = []
    for raw in dict.fromkeys(full_names):
        if raw.count("/") != 1:
            continue
        owner, repo = raw.split("/", 1)
        if _GH_SLUG_RE.match(owner) and _GH_SLUG_RE.match(repo):
            names.append((owner, repo))
    out: list[dict] = []
    for i in range(0, len(names), 25):
        parts = []
        for j, (owner, repo) in enumerate(names[i : i + 25]):
            parts.append(f"r{j}: repository(owner: {json.dumps(owner)}, name: {json.dumps(repo)}) {{ {_FIELDS} }}")
        try:
            data = _graphql("query { " + " ".join(parts) + " }", {})
        except RuntimeError:
            data = {}
        out.extend(_flatten(v) for v in data.values() if v)
    return out


def search_name(name: str) -> Optional[dict]:
    """Best repository whose name matches `name` (used by the matcher as a fallback)."""
    r = request("GET", SEARCH, headers=gh_headers(), params={"q": f"{name} in:name", "sort": "stars", "per_page": 5})
    if r.status_code != 200:
        return None
    items = r.json().get("items", [])
    time.sleep(2.2)
    return {"full_name": items[0]["full_name"], "stars": items[0]["stargazers_count"]} if items else None
