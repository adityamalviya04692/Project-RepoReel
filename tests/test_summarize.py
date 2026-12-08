import numpy as np

from pipeline.summarize import SUMMARY_VERSION, audit_reels, deterministic_summary, strip_cta


def test_strip_cta_removes_comment_spam():
    cap1 = (
        'Comment “TOP” for all 10 repo links Running stock Claude Code? '
        "You're missing the repos everyone starred this month. These are the 10 fastest growing Claude repos this month."
    )
    cleaned1 = strip_cta(cap1)
    assert "comment" not in cleaned1.lower()
    assert "Claude Code" in cleaned1
    assert "10 fastest growing Claude repos" in cleaned1

    cap2 = (
        'Comment “GITHUB” and I’ll send you all 10 links These Claude repos are growing fastest on GitHub this month. '
        "Top spot: Cloudflare's security skill. #github #ai #coding"
    )
    cleaned2 = strip_cta(cap2)
    assert "comment" not in cleaned2.lower()
    assert "#github" not in cleaned2
    assert "Cloudflare's security skill" in cleaned2

    cap3 = 'Share and save before this is deleted. 👀\n\nA free tool on GitHub that cuts the “no” out of an AI.'
    cleaned3 = strip_cta(cap3)
    assert "share and save" not in cleaned3.lower()
    assert "before this is deleted" not in cleaned3.lower()
    assert "A free tool on GitHub" in cleaned3

    cap4 = 'Comment “RUST” for the repo link + my free Rust playbook\n\nScared to rewrite your app? Rust Anything verifies your agent.'
    cleaned4 = strip_cta(cap4)
    assert "playbook" not in cleaned4.lower()
    assert "comment" not in cleaned4.lower()
    assert "Scared to rewrite your app?" in cleaned4


def test_deterministic_summary_with_matched_repo():
    repo = {
        "full_name": "browser-use/browser-use",
        "description": "Make websites accessible for AI agents",
        "language": "Python",
        "topics": ["ai-agents", "browser-automation", "llm"],
    }
    summary = deterministic_summary('Comment "REPO" for the link!', repo, [])
    assert "browser-use/browser-use" in summary
    assert "AI agents" in summary
    assert "comment" not in summary.lower()
    assert len(summary) <= 240


def test_audit_reels_infers_missing_repo_and_caches():
    repos = [
        {
            "full_name": "anthropics/claude-code",
            "description": "Agentic coding tool for Claude in the terminal",
            "topics": ["claude", "coding", "ai-agent"],
            "language": "TypeScript",
            "excerpt": "Claude Code terminal assistant",
            "stars": 30000,
            "archived": False,
            "ai": ["claude"],
            "cat": ["coding"],
            "sc": {"health": 0.9, "momentum": 0.8, "social": 0.7, "fresh": 0.9},
        }
    ]
    vecs = np.array([[1.0, 0.0, 0.0, 0.0]], dtype=np.float32)
    index = {"anthropics/claude-code": 0}
    embed_fn = lambda texts: np.tile(np.array([[1.0, 0.0, 0.0, 0.0]], dtype=np.float32), (len(texts), 1))

    reel = {
        "url": "https://www.instagram.com/reel/xyz/",
        "creator": "charlieautomates",
        "caption": 'Comment "TOP" for links! Running stock Claude Code? Check out this agentic coding tool for Claude.',
        "repo": None,
    }
    hist = {reel["url"]: dict(reel)}

    stats = audit_reels([reel], hist, {}, repos, vecs, index, embed_fn, allow_llm=False)
    assert stats["audited"] == 1
    assert stats["inferred_repos"] == 1
    assert "anthropics/claude-code" in reel["inferred_repos"]
    assert "anthropics/claude-code" in reel["summary"]
    assert "comment" not in reel["summary"].lower()
    assert hist[reel["url"]]["summary_v"] == SUMMARY_VERSION

    # Second run should reuse cached summary without re-auditing.
    reel2 = {"url": reel["url"], "creator": "charlieautomates", "caption": reel["caption"], "repo": None}
    stats2 = audit_reels([reel2], hist, {}, repos, vecs, index, embed_fn, allow_llm=False)
    assert stats2["cached"] == 1
    assert stats2["audited"] == 0
    assert reel2["summary"] == reel["summary"]
