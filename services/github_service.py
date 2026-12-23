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
    empty = {"repos": [], "languages": {}}
    if not username:
        return {"ok": False, "data": empty, "error_code": "MISSING_USERNAME"}
    try:
        url = f"https://api.github.com/users/{username}/repos?per_page=100&sort=updated"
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
                })

            # Proxy share: counts each repo's primary language across up to 100
            # recently updated repositories.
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
            return {"ok": True, "data": {"repos": top_repos, "languages": lang_pct}, "error_code": None}
        return {"ok": False, "data": empty, "error_code": _err_code(res.status_code)}
    except Exception:
        return {"ok": False, "data": empty, "error_code": "GITHUB_UNREACHABLE"}


def get_github_bundle(username):
    """Fetch profile, public events, and repositories concurrently with per-source status."""
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_profile = pool.submit(get_github_profile, username)
        f_activity = pool.submit(get_github_activity, username)
        f_repos = pool.submit(get_github_repos_and_languages, username)
        return f_profile.result(), f_activity.result(), f_repos.result()
