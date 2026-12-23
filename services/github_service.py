from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
import requests
from config import GITHUB_TOKEN

_SESSION = requests.Session()
_SESSION.headers.update({
    "Accept": "application/vnd.github.v3+json",
    "User-Agent": "raj-maheshwari-portfolio/3.4",
})


def get_headers():
    if GITHUB_TOKEN:
        return {"Authorization": f"token {GITHUB_TOKEN}"}
    return {}


def _err_code(status_code):
    if status_code in (403, 429):
        return "GITHUB_RATE_LIMITED"
    if status_code == 404:
        return "GITHUB_NOT_FOUND"
    return f"GITHUB_HTTP_{status_code}"


def get_github_profile(username):
    if not username:
        return {"ok": False, "data": None, "error_code": "MISSING_USERNAME"}
    try:
        url = f"https://api.github.com/users/{username}"
        res = _SESSION.get(url, headers=get_headers(), timeout=5)
        if res.status_code == 200:
            return {"ok": True, "data": res.json(), "error_code": None}
        return {"ok": False, "data": None, "error_code": _err_code(res.status_code)}
    except Exception:
        return {"ok": False, "data": None, "error_code": "GITHUB_UNREACHABLE"}


def get_github_activity(username):
    if not username:
        return {"ok": False, "data": [], "error_code": "MISSING_USERNAME"}
    try:
        url = f"https://api.github.com/users/{username}/events/public"
        res = _SESSION.get(url, headers=get_headers(), timeout=5)
        if res.status_code == 200:
            events = res.json()
            formatted = []
            for event in events:
                if len(formatted) >= 10:
                    break
                etype = event.get("type", "").replace("Event", "")
                repo_name = event.get("repo", {}).get("name", "")
                payload = event.get("payload") or {}
                title = f"{etype} on {repo_name}"

                if etype == "Push":
                    commits = (
                        payload.get("size")
                        or payload.get("distinct_size")
                        or len(payload.get("commits") or [])
                    )
                    if commits:
                        noun = "commit" if commits == 1 else "commits"
                        title = f"Pushed {commits} {noun} to {repo_name}"
                    else:
                        ref = (payload.get("ref") or "").replace("refs/heads/", "")
                        title = f"Pushed to {ref} on {repo_name}" if ref else f"Pushed updates to {repo_name}"
                elif etype == "Create":
                    ref_type = payload.get("ref_type", "repository")
                    title = f"Created {ref_type} at {repo_name}"
                elif etype == "Watch":
                    title = f"Starred {repo_name}"
                elif etype == "Fork":
                    title = f"Forked {repo_name}"
                elif etype == "PullRequest":
                    action = payload.get("action", "updated")
                    title = f"{action.capitalize()} pull request in {repo_name}"

                formatted.append({
                    "platform": "github",
                    "type": etype.upper(),
                    "title": title,
                    "timestamp": event.get("created_at"),
                    "url": f"https://github.com/{repo_name}",
                })
            return {"ok": True, "data": formatted, "error_code": None}
        return {"ok": False, "data": [], "error_code": _err_code(res.status_code)}
    except Exception:
        return {"ok": False, "data": [], "error_code": "GITHUB_UNREACHABLE"}


def get_github_repos_and_languages(username):
    empty = {"repos": [], "languages": {}, "recent_repos": []}
    if not username:
        return {"ok": False, "data": empty, "error_code": "MISSING_USERNAME"}
    try:
        url = f"https://api.github.com/users/{username}/repos?per_page=100&sort=pushed"
        res = _SESSION.get(url, headers=get_headers(), timeout=5)
        if res.status_code == 200:
            repos = res.json()

            top_repos = []
            valid_repos = [r for r in repos if not r.get("fork")]
            valid_repos.sort(key=lambda x: x.get("stargazers_count", 0), reverse=True)

            for r in valid_repos[:4]:
                top_repos.append({
                    "name": r.get("name"),
                    "url": r.get("html_url"),
                    "stars": r.get("stargazers_count"),
                    "language": r.get("language"),
                    "pushed_at": r.get("pushed_at"),
                })

            recent_repos = [
                {
                    "name": r.get("name"),
                    "full_name": r.get("full_name"),
                    "url": r.get("html_url"),
                    "pushed_at": r.get("pushed_at"),
                }
                for r in repos[:2]
                if not r.get("fork") and r.get("full_name")
            ]

            # Proxy share: counts each repo's primary language across up to 100
            # recently pushed repositories.
            langs = defaultdict(int)
            total = 0
            for r in repos:
                lang = r.get("language")
                if lang:
                    langs[lang] += 1
                    total += 1

            lang_pct = {}
            if total > 0:
                for k, v in langs.items():
                    lang_pct[k] = int((v / total) * 100)

            lang_pct = dict(sorted(lang_pct.items(), key=lambda item: item[1], reverse=True)[:5])
            return {
                "ok": True,
                "data": {"repos": top_repos, "languages": lang_pct, "recent_repos": recent_repos},
                "error_code": None,
            }
        return {"ok": False, "data": empty, "error_code": _err_code(res.status_code)}
    except Exception:
        return {"ok": False, "data": empty, "error_code": "GITHUB_UNREACHABLE"}


def _get_repo_commits(full_name, limit=6):
    try:
        url = f"https://api.github.com/repos/{full_name}/commits?per_page={int(limit)}"
        res = _SESSION.get(url, headers=get_headers(), timeout=5)
        if res.status_code != 200:
            return []
        events = []
        for item in res.json():
            commit = item.get("commit") or {}
            author = commit.get("author") or {}
            committer = commit.get("committer") or {}
            ts = committer.get("date") or author.get("date")
            msg = str(commit.get("message") or "").splitlines()[0].strip()
            if not ts or not msg:
                continue
            events.append({
                "platform": "github",
                "type": "PUSH",
                "title": f"{full_name.split('/')[-1]}: {msg[:72]}",
                "timestamp": ts,
                "url": item.get("html_url") or f"https://github.com/{full_name}",
            })
        return events
    except Exception:
        return []


def get_github_bundle(username):
    """Fetch profile, public events, repositories, and latest commits concurrently."""
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_profile = pool.submit(get_github_profile, username)
        f_activity = pool.submit(get_github_activity, username)
        f_repos = pool.submit(get_github_repos_and_languages, username)
        profile_res = f_profile.result()
        activity_res = f_activity.result()
        repos_res = f_repos.result()

    # Merge recent commits from the most recently pushed owned repo so new
    # commits appear immediately even when GitHub /events/public lags.
    recent_repos = (repos_res.get("data") or {}).get("recent_repos") or []
    commit_events = []
    if recent_repos:
        with ThreadPoolExecutor(max_workers=2) as commit_pool:
            futures = [commit_pool.submit(_get_repo_commits, r["full_name"], 5) for r in recent_repos[:2]]
            for fut in futures:
                commit_events.extend(fut.result())

    merged = list(commit_events) + list(activity_res.get("data") or [])
    seen = set()
    deduped = []
    for ev in sorted(merged, key=lambda x: str(x.get("timestamp") or ""), reverse=True):
        key = (ev.get("timestamp"), ev.get("title"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(ev)
        if len(deduped) >= 12:
            break

    if deduped and not activity_res.get("ok"):
        activity_res = {"ok": True, "data": deduped, "error_code": None}
    elif activity_res.get("ok"):
        activity_res = {"ok": True, "data": deduped, "error_code": None}

    return profile_res, activity_res, repos_res
