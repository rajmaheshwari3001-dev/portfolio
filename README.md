# Raj Maheshwari

AI / ML developer portfolio. Flask serves the pages and the activity APIs. The interface is HTML, CSS, and JavaScript, with a Three.js background and an optional Gemini copilot.

**Live:** [portfolio.rajmaheshwari.tech](https://portfolio-lilac-delta-c1kxu40gza.vercel.app)

![Portfolio home](static/images/mockup_placeholder.png)

| | |
| --- | --- |
| Stack | Python 3.12, Flask, vanilla JS |
| Data | GitHub REST, LeetCode GraphQL |
| Optional | Gemini, Upstash Redis |
| Tests | `python -m unittest discover -s tests -v` |

---

## What it does

- Renders the portfolio from Jinja templates and one design-token stylesheet.
- Loads GitHub and LeetCode stats through Flask, with a TTL cache and an optional Redis store.
- Degrades honestly when those APIs fail: the UI says unavailable instead of showing a fake zero.
- Answers portfolio questions from a local knowledge base. Gemini is used only when `GEMINI_API_KEY` is set.
- Checks the contact form, then opens the visitor's mail app. The server does not send email.

## Run it

```powershell
git clone https://github.com/rajmaheshwari3001-dev/portfolio.git
cd portfolio
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\python.exe app.py
```

macOS and Linux: `source .venv/bin/activate`, then `pip install -r requirements.txt` and `python app.py`.

Open [http://localhost:5002](http://localhost:5002). Override the port with `PORT`. Set `FLASK_DEBUG=true` only on your machine.

### Environment

Copy `.env.example` to `.env`. None of these are required to boot.

| Variable | Required | Effect |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Turns the copilot from offline notes to Gemini |
| `GITHUB_TOKEN` | No | Raises the GitHub rate limit above 60 requests/hour |
| `UPSTASH_REDIS_REST_URL` | No | Shares cache and rate limits across instances |
| `SITE_URL` | No | Pins the canonical URL in production |
| `FLASK_DEBUG` | No | Reloader and uncached static files. Default `false` |

Do not commit `.env`.

## Layout

```text
app.py                  routes, cache, contact, copilot
config.py               profile and environment
portfolio_data.json     copilot knowledge base
services/               github, leetcode, linkedin link
templates/              Jinja pages
static/css/tokens.css   color, type, space
static/js/              behavior, split by concern
tests/                  API, security, and page checks
```

## Architecture

```mermaid
flowchart LR
    Browser[Browser] --> Flask[Flask]
    Flask --> Cache[TTL cache]
    Cache --> GitHub[GitHub REST]
    Cache --> LeetCode[LeetCode GraphQL]
    Flask --> Notes[portfolio_data.json]
    Flask -. optional .-> Gemini[Gemini]
```

Cache hits stay inside Flask. A miss fetches the upstream API and stores the result. If Gemini is unset, the copilot answers from `portfolio_data.json` and the UI says so.

## Credits

Built by [Raj Maheshwari](https://github.com/rajmaheshwari3001-dev). Forks should keep a link back to that profile.

[GitHub](https://github.com/rajmaheshwari3001-dev) · [LinkedIn](https://www.linkedin.com/in/raj-maheshwari-6293683a4/) · [Email](mailto:rajmaheshwari3001@gmail.com)
