// Markdown content negotiation in front of GitHub Pages.
//
// GitHub Pages serves one file per URL whatever the Accept header says. This Worker runs on
// Cloudflare's proxy and, when a request prefers text/markdown, answers with the Markdown
// file _plugins/agent-markdown.rb writes next to the page:
//
//   /                  -> /index.md
//   /blog/some-post/   -> /blog/some-post/index.md
//   /about/            -> /about/index.md
//   no Markdown file   -> the HTML page, if it exists
//   anything missing   -> /404.md, with status 404
//
// Every other request passes through unchanged, plus `Vary: Accept`, so caches keep the HTML
// and Markdown answers apart. See docs/plans/agent-readiness.md for the setup.

const MARKDOWN = 'text/markdown; charset=utf-8';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const wantsMarkdown =
      (request.method === 'GET' || request.method === 'HEAD') &&
      prefersMarkdown(request.headers.get('Accept'));

    if (!wantsMarkdown || isFile(url.pathname)) {
      return withVary(await fetch(request));
    }

    const page = await fetch(new URL(markdownPath(url.pathname), url), { redirect: 'follow' });
    if (page.ok) return markdown(page, 200);

    // No Markdown version (tag pages, archives, pagination): if the page itself exists, serve
    // its HTML rather than claim it is missing. Only a real 404 gets the Markdown 404.
    const html = await fetch(request);
    if (html.status !== 404) return withVary(html);

    const missing = await fetch(new URL('/404.md', url));
    if (missing.ok) return markdown(missing, 404);

    return withVary(new Response('# 404: page not found\n', { status: 404 }), MARKDOWN);
  },
};

// True when text/markdown has a higher q than text/html (or html is absent).
export function prefersMarkdown(accept) {
  if (!accept) return false;
  let md = 0;
  let html = 0;
  for (const part of accept.split(',')) {
    const [type, ...params] = part.trim().toLowerCase().split(';');
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const q = qParam ? Number.parseFloat(qParam.slice(2)) || 0 : 1;
    if (type.trim() === 'text/markdown') md = Math.max(md, q);
    if (type.trim() === 'text/html') html = Math.max(html, q);
  }
  return md > 0 && md > html;
}

// The Markdown file for a page URL.
export function markdownPath(pathname) {
  return pathname.endsWith('/') ? `${pathname}index.md` : `${pathname}/index.md`;
}

// A path that already names a file (index.md, llms.txt, feed.xml) is served as is.
function isFile(pathname) {
  return /\.[a-z0-9]+$/i.test(pathname.split('/').pop());
}

function markdown(response, status) {
  return withVary(new Response(response.body, { status, headers: response.headers }), MARKDOWN);
}

function withVary(response, contentType) {
  const out = new Response(response.body, response);
  if (contentType) out.headers.set('Content-Type', contentType);
  const vary = out.headers.get('Vary');
  const listed = (vary || '').split(',').map((v) => v.trim().toLowerCase());
  if (!listed.includes('accept') && !listed.includes('*')) {
    out.headers.set('Vary', vary ? `${vary}, Accept` : 'Accept');
  }
  return out;
}
