# Agent readiness (is-agentic.com scan)

The scan of `juanvasquez.dev` on 2026-12-17 scored 74%. This plan covers the five gaps it
reported, what this repo can fix on its own, and what needs Cloudflare.

## Where things stood

Checked on 2026-12-17:

- **Hosting.** GitHub Pages. Cloudflare runs the DNS (`kim` / `arturo.ns.cloudflare.com`), but the
  records are DNS only: the A records are GitHub's and responses carry `server: GitHub.com`.
- **`Accept: text/markdown` on `/`** returned 200 `text/html`, with `Vary: Accept-Encoding` only.
- **`Accept: text/markdown` on a missing path** returned 404 `text/html`.
- **JSON-LD on the homepage** was only jekyll-seo-tag's `WebSite`. No `Person`, no `Organization`.
- **`/about/`** existed (about 1,400 characters of text). **`/contact/`**, **`/privacy/`** and
  **`/llms.txt`** were 404.
- The site listed two addresses, `contact@` (`_config.yml`) and `hello@` (hero, about, resume).
  Both arrive, through the Cloudflare Email Routing catch-all. Decision: publish `contact@`.

## Why two of the gaps can't be fixed in the repo

Items 1 and 2 need the server to answer the same URL differently depending on the `Accept` header,
and to send `Content-Type: text/markdown` with `Vary: Accept`. GitHub Pages serves one file per URL
and sets its own headers. No Jekyll plugin can change that, because plugins only run at build time.

So the work splits in two:

1. **In the repo:** produce the Markdown files (`/index.md`, `/404.md`, one per post) and
   `/llms.txt`, so there is something to serve.
2. **At the edge:** a Cloudflare Worker that, for `Accept: text/markdown`, answers with those files
   and adds `Vary: Accept` to every response.

## Phase 1: in the repo (this branch)

| Scan item | Change |
|---|---|
| 1. Agent-friendly 404s | `/404.md`, with links to `llms.txt`, the sitemap and the archives. Served by the Worker. |
| 2. Markdown negotiation | `/index.md` for the homepage, `/blog/<slug>/index.md` for every post, and `index.md` for about, cv, contact and privacy, from `_plugins/agent-markdown.rb`. Served by the Worker; a page with no Markdown file (tags, archives) falls back to its HTML, and only a real 404 gets `/404.md`. |
| 3. Organization schema | Not an organization. `Person` JSON-LD carries a `PostalAddress` (city level: Oaxaca, MX) and a `contactPoint` with email, which may earn partial credit. |
| 4. JSON-LD | `Person` JSON-LD in `_includes/metadata-hook.html`, on home, about and contact. |
| 5. Trust pages | New `/contact/` and `/privacy/`, at the repo root so they stay out of the sidebar. |

Also in this branch:

- `/llms.txt` (https://llmstxt.org): every published post, linking its Markdown version.
- `<link rel="alternate" type="text/markdown">` on the homepage and on posts, so an agent that
  reads the HTML can find the Markdown without negotiation.
- `hello@` replaced by `contact@` in the hero, about and resume. Posts that mention `hello@` as part
  of their story are left alone.
- `cloudflare/worker.js`, its `wrangler.toml` and tests (`node --test cloudflare/`). Not deployed
  yet. `docs/` and `cloudflare/` are excluded from the Jekyll build.

Notes on the generator:

- It writes after the site (`:site, :post_write`), so Jekyll's Markdown converter never turns the
  `.md` files into HTML.
- Post bodies come from the Markdown source, minus front matter, `{% raw %}` tags and kramdown
  `{: ...}` attribute lines. Root-relative links become absolute.
- Future-dated posts are not in `site.posts`, so their Markdown appears with the build on their
  date, like their HTML.

## Phase 2: Cloudflare (needs Juan's Cloudflare account)

Turning on the Cloudflare proxy in front of GitHub Pages is enough. Moving the site off GitHub
Pages does not help on its own: Cloudflare Pages / Workers static assets, Netlify and Vercel all
need edge code for this too (a Worker, a Pages Function, an Edge Function, middleware). Keeping
GitHub Pages and adding a Worker in front is the smallest change.

Steps:

1. **SSL/TLS mode to Full** (Cloudflare dashboard, SSL/TLS, Overview), before proxying, so
   Cloudflare talks HTTPS to GitHub. Flexible would loop with GitHub's HTTPS redirect.
2. **Proxy the records.** DNS: switch the four apex A records (and any AAAA) and the `www` CNAME to
   Proxied. Check `https://www.juanvasquez.dev/` still loads and `http://` still redirects.
3. **Deploy the Worker** from the repo root:

   ```bash
   npx wrangler login
   npx wrangler deploy --config cloudflare/wrangler.toml
   ```

   It adds routes for `www.juanvasquez.dev/*` and `juanvasquez.dev/*`. The free plan allows
   100,000 Worker requests a day.
4. **Verify**, from outside:

   ```bash
   curl -sS -L -i -H 'Accept: text/markdown' https://juanvasquez.dev/
   # expect: 200, content-type: text/markdown; charset=utf-8, vary includes Accept, "# Juan Vásquez"
   curl -sS -L -i -H 'Accept: text/html' https://juanvasquez.dev/
   # expect: 200, text/html, vary includes Accept
   curl -sS -L -i -H 'Accept: text/markdown' https://juanvasquez.dev/some-path-that-does-not-exist
   # expect: 404, content-type: text/markdown, body with links to llms.txt and the sitemap
   ```

5. Run the scan again.

Things to watch after the switch:

- **GitHub's certificate renewal.** GitHub Pages renews its Let's Encrypt certificate for the custom
  domain itself. Some people report renewal trouble behind the Cloudflare proxy. With SSL mode Full
  (not Full strict) Cloudflare accepts the origin certificate even if renewal lags, and visitors
  always see Cloudflare's certificate. Not verified on this site yet.
- **Cloudflare Web Analytics** keeps working; it is a JS beacon and does not depend on the proxy.
- **Rollback:** delete the Worker routes, or switch the records back to DNS only. Both take effect
  in minutes.

## Not done, on purpose

- **An `Organization` with a street address (item 3).** There is no company to describe, and
  publishing a home address for points is not worth it. The `Person` block has the city-level
  address and contact point instead. If the scan still marks item 3 as missing, that is accepted.
