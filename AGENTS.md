# AGENTS.md - Agent Coding Guidelines

This document provides guidelines for agents working on this Jekyll-based blog repository.

## Project Overview

This is a personal blog built with [Jekyll](https://jekyllrb.com/) using the [Chirpy theme](https://github.com/cotes2020/jekyll-theme-chirpy).

## Deployment: GitHub Pages, and only GitHub Pages

`www.juanvasquez.dev` is served by **GitHub Pages**, built and deployed by
`.github/workflows/pages-deploy.yml`. Evidence, so nobody has to guess again: the apex A records are
GitHub's (185.199.108-111.153), `www` is a CNAME to `juanvqz.github.io`, the repo's `CNAME` file
holds the domain (a Pages convention, which Vercel ignores), and the Pages API reports
`build_type: workflow`.

**A Vercel project also built this repo in parallel** and served a duplicate at `juanvqz.vercel.app`.
It was never attached to the domain, and it was retired on 2026-08-17 to remove the duplication and
the confusion it caused. Do not reconnect it without updating this file.

The workflow builds on push to `main`, **on a daily cron at 15:07 UTC** (09:07 Mexico City), and on
manual dispatch. The cron matters: Jekyll excludes future-dated posts, so a post dated ahead only
appears when a build runs on or after its date and time. Without the cron, scheduled posts never
publish.

**The weekly post goes out on Tuesdays at 09:00 -0600** (some extra posts use an earlier time, such as
06:00). The cron has to start after the latest post time: a
build before 15:00 UTC still sees a 09:00 post as future and skips it until the next day. GitHub
starts scheduled runs late (the old 13:00 UTC cron ran between 15:53 and 20:04 UTC), so the post
appears some time after 09:07. If it needs to be punctual, trigger `workflow_dispatch` from an
external scheduler instead.

## Installation

### Prerequisites

1. **Ruby 3.4** - Install via [rvm](https://rvm.io/), [rbenv](https://github.com/rbenv/rbenv), [asdf](https://asdf-vm.com/), or [Ruby official](https://www.ruby-lang.org/)
2. **Bundler** - Install with `gem install bundler`

### Step-by-Step Setup

```bash
# 1. Clone the repository
git clone https://github.com/JuanVqz/juanvqz.github.io.git
cd juanvqz.github.io

# 2. Install Ruby dependencies
bundle install

# 3. Start development server
bundle exec jekyll s -l

# 4. Open browser at http://127.0.0.1:4000
```

For production mode or custom host:
```bash
bash tools/run.sh -p        # production mode
bash tools/run.sh -H 0.0.0.0  # accessible from network
```

## Build Commands

### Local Development
```bash
# Install dependencies
bundle install

# Start development server with live reload
bundle exec jekyll s -l

# Or use the helper script (supports -H for host, -p for production mode)
bash tools/run.sh
```

### Production Build
```bash
JEKYLL_ENV=production bundle exec jekyll build
bash tools/test.sh
```

### Testing

This project uses [htmlproofer](https://github.com/gjtorikian/html-proofer) to validate HTML links and structure:

```bash
# Full test (builds and validates)
bash tools/test.sh

# Run htmlproofer directly on _site directory
bundle exec htmlproofer _site --disable-external --ignore-urls "/^http:\/\/127.0.0.1/,/^http:\/\/0.0.0.0/,/^http:\/\/localhost/"
```

There is no concept of "single test" in this project since htmlproofer tests the entire built site.

### CI/CD

The GitHub Actions workflow (`.github/workflows/pages-deploy.yml`) runs:
1. Ruby 3.4 setup
2. `jekyll build` with production environment
3. htmlproofer validation

## Traps this repo has already sprung

Two of these cost a live incident. Read before touching the theme or the tabs.

### Overriding a theme file: read the original first

`assets/css/jekyll-theme-chirpy.scss` in the gem is **not** a plain `@use 'main'`. It switches on
environment:

```scss
@use 'main{%- if jekyll.environment == 'production' -%}.bundle{%- endif -%}';
```

Development gets `main`; production gets `main.bundle`, which carries the compiled theme styles.
Overriding that file with a hardcoded `@use 'main'` to append custom CSS shipped a **70KB** stylesheet
to production instead of **108KB**, and the live site lost most of its styling. Development looked
perfect throughout, because in development the hardcoded import is the correct one.

`assets/feed.xml` is the other override in this repo, for the same reason. Two edits from the gem's
version, both marked CHANGED in the file: the entry limit is 20 rather than 5, and the summary uses
`truncatewords` rather than a character `truncate` that cut mid-word. **The entry limit is what the
GitHub profile README reads**, at JuanVqz/juanvqz, so raising `max_post_count` there does nothing
unless the feed carries enough posts. Re-copy from the gem and reapply both on a theme upgrade.

`_data/origin/cors.yml` is a third override, with one edit marked CHANGED: the Google Fonts URL uses
`display=optional` rather than `swap`. In the fallback font the site title "JuanVqz's Blog" wraps to
two lines in the sidebar, so the late swap to Lato pulled the whole nav up 34px and the post text up
29px, a layout shift (CLS ~0.02 to 0.12) that Cloudflare Web Analytics reported on desktop. The Chirpy
demo site's short title does not wrap, so this is specific to this blog, not a theme bug.
Re-copy from the gem and reapply on a theme upgrade. It pairs with a rule at the end of the SCSS
override: Chirpy 7.6.0 fixed `.site-subtitle` at `height: 3rem`, and this three-line tagline spilled
into the nav, so the override sets it back to `auto`.

**`jekyll build` and htmlproofer both pass either way.** Neither checks that the CSS is the *right*
CSS. After any change that touches styles, compare the built size:

```bash
JEKYLL_ENV=production bundle exec jekyll build
ls -la _site/assets/css/jekyll-theme-chirpy.css   # expect ~108KB, not ~70KB
```

Same rule for any theme file: copy the gem's version and edit it, never write a replacement from
scratch.

### Removing a tab removes the page, and posts link to it

Deleting `_tabs/tags.md` and `_tabs/categories.md` to trim the sidebar deleted the `/tags/` and
`/categories/` **pages**. Every generated per-tag page links back to its index, so htmlproofer found
**68 broken links** and CI would have failed.

To keep a page but drop it from the sidebar, move it out of the `_tabs` collection to the repo root
with an explicit permalink:

```yaml
---
layout: tags
title: Tags
permalink: /tags/
---
```

Run the same check CI runs before pushing anything structural:

```bash
bundle exec htmlproofer _site --disable-external \
  --ignore-urls "/^http:\/\/127.0.0.1/,/^http:\/\/0.0.0.0/,/^http:\/\/localhost/"
```

### Future-dated posts need a build on their date

Jekyll excludes future-dated posts (`future: false` by default). Before the daily cron existed, the
deploy workflow ran only on push, and nothing had been pushed to `main` since 25 June — so **eight
finished posts dated September were invisible and would never have published**. The cron in
`pages-deploy.yml` is what makes scheduling work. Do not remove it.

The same default bit the OG image pipeline: a build that skips future posts also skips generating
their images. See the Social Preview Images section.

A related trap: a post dated in the **past** publishes the moment it merges. One post merged with a
date ten days old and appeared instantly, backdated, outside the Tuesday cadence. When scheduling,
check both directions, not just the future.

## Cross-posting to dev.to

Handled by the [`jekyll-devto`](https://github.com/JuanVqz/jekyll-devto) gem, which was extracted from
this repo. It is in the `Gemfile` and under `plugins:` in `_config.yml`.

- **The feed.** The gem generates `/devto.xml`, an RSS feed with the full post, code blocks without
  Rouge line numbers, and absolute links. dev.to imports it as drafts (Settings → Extensions →
  "Publishing to DEV from RSS", with "Mark the RSS source as canonical URL" on). `feed.xml` stays
  the theme's summary feed; the GitHub profile README reads that one.
- **Publishing the drafts.** `.github/workflows/devto-publish.yml` runs `bundle exec jekyll-devto
  publish --publish` after each deploy and once a day at 21:00 UTC, because dev.to fetches the feed on
  its own schedule. It publishes the drafts of posts published in the last 7 days, read from the live
  feed. It needs the `DEVTO_API_KEY` repository secret (key from https://dev.to/settings/extensions)
  and skips itself without one.

```bash
DEVTO_API_KEY=... bundle exec jekyll-devto publish            # dry run
DEVTO_API_KEY=... bundle exec jekyll-devto publish --publish
```

A fix to the feed or the publisher belongs in the gem, not here. The gem's README lists the dev.to
behaviour it depends on. The ones that matter day to day:

- **Drafts match on title or link.** dev.to skips a feed entry when an article of yours has the same
  title or link, so a deleted draft is imported again on the next fetch. To rename an imported
  post, keep its filename (the link) and change the title on dev.to too, before dev.to next reads
  the feed (`Feeds::CheckItemPreviouslyImported`). A new title with a new link makes a second draft.
- **The 7-day window is deliberate.** The feed holds the whole archive, and publishing every matching
  draft would push years of old posts to dev.to at once. Older drafts stay drafts until published by
  hand or with `--days N`.

### What reaches dev.to, and the backlog

**Only 2026 posts go to dev.to.** A `defaults` scope in `_config.yml` sets `devto: false` on every
post before 2026 (`_posts/202[0-5]-*`), which keeps them out of `devto.xml`. Their old drafts on
dev.to stay drafts. The posts themselves are untouched and stay on the blog.

**Older 2026 posts go out two a week.** dev.to imported them as drafts, and the 7-day window never
publishes them. On Thursdays and Saturdays at 11:05 Mexico City, `devto-publish.yml` runs
`jekyll-devto publish --publish --backlog 1`, which publishes the newest one still a draft. Each
publish notifies the followers on dev.to, which is why it is slow. The gem keeps no state: a
published draft stops being a candidate, so the next run takes the next one. To publish more by
hand, run the workflow manually with a `backlog` value.

To keep one 2026 post off dev.to, give it `devto: false` in its front matter.

### dev.to series

Posts are grouped into dev.to series through `devto_series`. Four exist, each defined once in
`_config.yml` under `defaults`, as one scope whose path lists the post slugs:

| Series | Who belongs |
|---|---|
| Modernizing a Doctors App | the `doctors-journey` posts |
| Building a Cafe Ordering App | the `may-store-journey` posts (MayStore, order management for cafes) |
| MDN in Spanish | the MDN localization posts |
| Retro Handheld | the handheld and retro gaming posts |

The `*-journey` tags stay on the posts: they group them on the blog's tag pages, and dev.to never
sees them (it keeps only the first four tags).

**To add a post to an existing series**, add its slug to that series' `{...}` in `_config.yml`.
The slug is the filename without the date and without `.md`:

```yaml
# _posts/2026-12-08-moving-maystore-to-solid-queue.md  ->  moving-maystore-to-solid-queue
- scope:
    path: "_posts/*-{from-turbo-streams-to-turbo-morph-in-rails,...,moving-maystore-to-solid-queue}.md"
  values:
    devto_series: "Building a Cafe Ordering App"
```

Commas only, no spaces, and the date stays out, so rescheduling a post keeps its series. If the post
belongs to one of the `*-journey` groups, give it that tag too.

**To start a new series**, add a new scope block like the ones there, with the series name exactly
as it should read on dev.to. dev.to creates the series the first time it publishes a post in it.

**A single post** can instead set `devto_series: "Name"` in its own front matter. Prefer the
`_config.yml` list so each series is in one place; the post's own front matter wins if both set it.

Rules that are easy to break:

- **The name must be identical everywhere.** dev.to matches a series by its exact name
  (`Collection.find_series`); "Retro Handheld" and "Retro HandHeld" are two different series.
- **The path must stay one string.** A YAML list (`path: [a, b]`) is not supported, and Jekyll applies
  a scope whose path is not a string to every file, which would put every post in that series.
- **`_plugins/devto-series-check.rb` fails the build** when a listed slug matches no post (a typo),
  or when the glob catches a post it does not list (the leading `*` matches any longer slug ending
  in a listed one, such as `revisiting-guacamelee`). Fix the list; do not remove the check.

**When the series reaches dev.to.** A draft gets its series when `jekyll-devto publish` publishes
it. An article **already published** on dev.to does not: run the local repair script (in the
gitignored `notes/bin/`, so it exists only on Juan's machine) after the change is deployed:

```bash
read -s DEVTO_API_KEY && export DEVTO_API_KEY
ruby notes/bin/devto-repair-published-article.rb SLUG [SLUG ...] --series          # dry run
ruby notes/bin/devto-repair-published-article.rb SLUG [SLUG ...] --series --apply
```

SLUG is the dev.to slug (the end of the dev.to URL, with its random suffix such as `-24jd`), not
the blog's. Articles written in dev.to's editor have no front matter, so the script sends the series
as the API's `series` field, which also moves them out of a series set by hand.

## Prose style is linted

`scripts/lint-prose.rb` checks posts against the house style. `.github/workflows/prose.yml` runs it
on every pull request that touches `_posts/`, and **only on the files that PR changes** — linting the
whole archive would fail on years of already-published writing, which is not the point. The point is
to catch a new post before it merges.

```bash
ruby scripts/lint-prose.rb                    # audit everything
ruby scripts/lint-prose.rb _posts/2026-09*.md # specific files
./scripts/install-hooks.sh                    # also run it as a pre-commit hook
```

**Errors** block: em dashes, and phrases that read as generated (*I want to be honest*, *it's worth
noting*, *the key insight*, *here's the thing*, *in conclusion*, *let's dive in*, *delve*, and
corporate filler like *leverage*, *seamless*, *robust*). Also three backticks in prose, such as
inline code showing a fence: dev.to turns them into a fence opener and every later code block
renders as plain text.

**Warnings** do not block: hedging (*kind of*, *I think maybe*) and filler adverbs (*just*, *really*,
*actually*, *very*). These are judgement calls, and sometimes the filler word is the right word.

Code is exempt. Fenced blocks, indented blocks and YAML front matter are skipped, so an em dash
inside a shell comment stays.

Add or relax a rule by editing the `ERRORS` and `WARNINGS` hashes at the top of the script.

## Post images live on Cloudinary

`scripts/check-post-images.rb` runs in the deploy build and fails when a post's images are in the
repo: any file under `assets/img/posts` other than a custom social card
(`assets/img/posts/<slug>/og.png`), or a post body linking an image under `/assets/img/`. Upload
them with `ruby notes/cloudinary_upload.rb _posts/<post>.md` (gitignored, on Juan's machine), which
rewrites the post, then `git rm` the local files. Before deleting, check the post's dev.to draft
does not still link them: `jekyll-devto` publishes the draft's stored body as is.

Name every post image for what it shows, in lowercase kebab-case, before the post links it:
`b2-bucket-empty.png`, `backrest-add-plan-form.png`. No spaces, dates, tool names (`Screenshot`,
`Pasted`, `Opera Snapshot`, `CleanShot`, `IMG_1234`) or host names. The uploader uses the file name
as the Cloudinary ID, so it shows in the public URL, and its scan skips paths with spaces. A number
prefix for order (`01-`) is fine in a working folder; once uploaded, do not rename an image.

## Markdown for agents

`_plugins/agent-markdown.rb` writes, after each build, `/index.md` (the homepage), `/404.md`,
`/llms.txt` and `/blog/<slug>/index.md` for every published post, from the post's Markdown
source. They are written after the site so Jekyll never converts them to HTML. `/contact/` and
`/privacy/` (repo root, out of the sidebar) and the `Person` JSON-LD in
`_includes/metadata-hook.html` came from the same work.

GitHub Pages cannot answer `Accept: text/markdown` on the HTML URLs. `cloudflare/worker.js` does
that once the Cloudflare proxy is on; until it is deployed the Markdown files are only reachable
by their own URLs. Setup, verification and rollback: `docs/plans/agent-readiness.md`. Test the
Worker with `node --test cloudflare/`.

## Code Style Guidelines

### General Conventions
- **Charset**: UTF-8
- **Line endings**: Unix (LF)
- **Trailing whitespace**: Trimmed
- **Final newline**: Required

### EditorConfig
The project uses `.editorconfig` with these settings:
- **Indent style**: Space
- **Indent size**: 2
- **JavaScript/CSS/SCSS**: Single quotes
- **YAML**: Double quotes
- **Markdown**: No trailing whitespace trimming (to preserve formatting)

### File Organization
```
_root/
├── _posts/           # Blog posts (YYYY-MM-DD-title.md)
├── _tabs/            # Tab pages (about, crochet, etc.)
├── _data/            # YAML data files
├── _plugins/         # Jekyll plugins
├── assets/img/crochet/ # Crochet project images
├── tools/            # Helper scripts (run.sh, test.sh)
├── .github/          # GitHub workflows
├── Gemfile           # Ruby dependencies
└── _config.yml       # Jekyll configuration
```

### Blog Post Frontmatter
Required fields for posts in `_posts/`:

```yaml
---
layout: post
title: "Post Title"
date: YYYY-MM-DD HH:MM:SS ZONE
last_modified_at: YYYY-MM-DD HH:MM:SS ZONE
categories: [category1, category2]
tags: [tag1, tag2]
image:
  path: /assets/img/posts/<slug>/og.png
  alt: Short description
---
```

- Date format: `YYYY-MM-DD HH:MM:SS -0500` (include timezone)
- Use double quotes for title
- Categories and tags use array syntax

### Social Preview Images (Open Graph)

Open Graph images are **generated during the Pages build**, by `jekyll-og-image`. There is no manual
step and nothing to commit: write a post, push, and the deploy renders its card.

How it fits together:

1. `jekyll-og-image` is a normal `Gemfile` dependency (not `:development`) and is listed under
   `_config.yml` `plugins:`. Its generator writes the PNGs into the source tree, registers them as
   static files so they reach `_site`, and **sets `page.image` itself**, which is what makes Chirpy
   emit `og:image` and `twitter:image`.
2. **The gem needs libvips at runtime**, so `pages-deploy.yml` installs it before building. Locally:
   `brew install vips`. Without it the build fails, which is the point: the previous setup could
   silently produce nothing.
3. **The images are build output and are gitignored** (`assets/img/og`). Do not commit them and do
   not add a workflow that does.
4. The site-wide card for everything that is NOT a post lives at `assets/img/og-default.png` and is
   committed, deliberately outside the ignored directory so it needs no gitignore negation. It is
   built from `tools/og-default.svg`:

   ```bash
   vips copy tools/og-default.svg assets/img/og-default.png
   ```

   `_config.yml` `social_preview_image` points at it, and it covers the home page, `about`,
   `archives`, `cv`, tag and category pages, and 404.
5. The local `_layouts/home.html` override hides the image from the post list, and
   `_layouts/post.html` hides the banner on post pages. The image is only for social sharing.

**History, so nobody rebuilds the old machinery.** Until 2026-08-20 the gem was in `:development`,
the deploy set `BUNDLE_WITHOUT: "development"` to skip it, and a separate `og-images.yml` workflow
generated the PNGs and committed them back. That indirection failed silently: `tools/og-images.sh`
ran a plain `jekyll build`, Jekyll skips future-dated posts, so scheduled posts were never rendered,
no PNG was produced, and the workflow reported "No OG image changes" while exiting green. Thirteen
posts had no social preview and nothing was failing. `og-images.yml`, `tools/og-images.sh` and
`_plugins/og_image_loader.rb` are all gone.

**Generating a card per PAGE does not work yet**, if you are tempted by
`og_image.collections: ["posts", "pages"]`. The gem only covers `site.pages`, so `about`, `archives`
and `cv` are invisible to it (they live in the `tabs` collection), and `index.html` has no `title`,
so the home card renders the literal word "Untitled". Add titles to those pages first.

**Config changes need a server restart.** Jekyll's watcher reloads posts and pages but not
`_config.yml`. A stale `jekyll serve` will keep serving cards built from config you already changed,
which looks exactly like a bug in the site.

**Custom image for a specific post:**

Override via frontmatter:

```yaml
image:
  path: /assets/img/posts/<slug>/og.png
  alt: Short description
```

Image spec (for custom overrides or the site-wide default):

- **Recommended size**: 1200×630 px (aspect ratio 1.91:1)
- **Minimum size**: 600×315 px
- **Max file size**: 5 MB (X/Twitter), 8 MB (Facebook/LinkedIn)
- **Format**: PNG or JPG (avoid WebP — some scrapers do not support it)

Crop an existing image to spec:

```bash
sips -z 630 1200 --cropToHeightWidth 630 1200 input.png --out og.png
```

Verify locally with a browser extension (e.g., "Social Share Preview") on the rendered post page.

**Local dependency:** `libvips` must be installed for the plugin to run. On macOS: `brew install vips`.

### Markdown Guidelines
- Use ATX-style headers (`#`, `##`, `###`)
- Code blocks with language hints: ` ```sh `, ` ```ruby `, etc.
- Keep lines reasonably short for readability
- Don't trim trailing whitespace in markdown files (preserves intentional formatting)

### Shell Scripts
- Use `#!/usr/bin/env bash`
- Include shebang and brief comment
- Use `set -eu` for error handling
- Follow the patterns in `tools/test.sh` and `tools/run.sh`

### YAML Configuration
- Use double quotes for strings
- 2-space indentation
- Comments start with `#`

### VSCode Settings
The project includes VSCode settings (`.vscode/settings.json`):
- Prettier for formatting
- Shopify Liquid for HTML templates
- Markdown All-in-One for markdown
- shfmt for shell scripts

## Common Tasks

### Creating a New Post
1. Create file: `_posts/YYYY-MM-DD-post-title.md`
2. Add frontmatter with required fields
3. Write content in Markdown
4. Test locally with `bundle exec jekyll s -l`

### Adding a New Page/Tab
1. Create file in `_tabs/` directory
2. Add frontmatter with `layout: page` and `permalink:`
3. Set `order:` for navigation ordering

### Running Full Validation
```bash
bash tools/test.sh
# This runs:
# 1. JEKYLL_ENV=production bundle exec jekyll b
# 2. bundle exec htmlproofer _site --disable-external ...
```

## Dependencies
- Ruby 3.4
- Jekyll 7.x (Chirpy theme 7.5+)
- htmlproofer 5.x (for testing)
- Ruby LSP (in `.ruby-lsp/` for IDE support)

## Notes
- External links are disabled in htmlproofer (only validates internal links)
- The site uses GitHub Pages deployment from `main` branch
- PWA is enabled with offline caching
- Comments via Giscus (GitHub Discussions)
