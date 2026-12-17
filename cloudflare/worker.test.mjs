// Run with: node --test cloudflare/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { prefersMarkdown, markdownPath } from './worker.js';

const origin = {
  'https://www.juanvasquez.dev/': ['<html>home</html>', 'text/html; charset=utf-8'],
  'https://www.juanvasquez.dev/index.md': ['# Juan Vásquez\n', 'text/markdown'],
  'https://www.juanvasquez.dev/blog/post/index.md': ['# Post\n', 'application/octet-stream'],
  'https://www.juanvasquez.dev/404.md': ['# 404: page not found\n', 'text/markdown'],
  'https://www.juanvasquez.dev/llms.txt': ['# llms\n', 'text/plain'],
};

globalThis.fetch = async (input) => {
  const url = typeof input === 'string' ? input : input.url ?? String(input);
  const hit = origin[url];
  if (!hit) return new Response('<html>404</html>', { status: 404, headers: { 'Content-Type': 'text/html', Vary: 'Accept-Encoding' } });
  return new Response(hit[0], { status: 200, headers: { 'Content-Type': hit[1], Vary: 'Accept-Encoding' } });
};

const get = (path, accept) =>
  worker.fetch(new Request(`https://www.juanvasquez.dev${path}`, { headers: accept ? { Accept: accept } : {} }));

test('homepage as Markdown', async () => {
  const res = await get('/', 'text/markdown');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.match(res.headers.get('Vary'), /Accept-Encoding, Accept/);
  assert.equal(await res.text(), '# Juan Vásquez\n');
});

test('homepage as HTML keeps HTML and gains Vary', async () => {
  const res = await get('/', 'text/html,application/xhtml+xml,*/*;q=0.8');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type'), /text\/html/);
  assert.match(res.headers.get('Vary'), /\bAccept\b/);
  assert.equal(await res.text(), '<html>home</html>');
});

test('post without trailing slash', async () => {
  const res = await get('/blog/post', 'text/markdown');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
});

test('missing page is a Markdown 404', async () => {
  const res = await get('/nope', 'text/markdown');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.match(await res.text(), /404/);
});

test('existing page without a Markdown file falls back to its HTML', async () => {
  origin['https://www.juanvasquez.dev/tags/'] = ['<html>tags</html>', 'text/html; charset=utf-8'];
  const tags = await get('/tags/', 'text/markdown');
  assert.equal(tags.status, 200);
  assert.match(tags.headers.get('Content-Type'), /text\/html/);
  assert.match(tags.headers.get('Vary'), /\bAccept\b/);
  assert.equal(await tags.text(), '<html>tags</html>');
});

test('missing page as HTML stays an HTML 404', async () => {
  const res = await get('/nope', 'text/html');
  assert.equal(res.status, 404);
  assert.match(res.headers.get('Content-Type'), /text\/html/);
});

test('file paths pass through', async () => {
  const res = await get('/llms.txt', 'text/markdown');
  assert.equal(res.headers.get('Content-Type'), 'text/plain');
});

test('Accept parsing', () => {
  assert.equal(prefersMarkdown('text/markdown'), true);
  assert.equal(prefersMarkdown('text/markdown, text/html;q=0.9'), true);
  assert.equal(prefersMarkdown('text/html, text/markdown;q=0.9'), false);
  assert.equal(prefersMarkdown('text/markdown;q=0.5, text/html;q=0.5'), false);
  assert.equal(prefersMarkdown('*/*'), false);
  assert.equal(prefersMarkdown(null), false);
  assert.equal(markdownPath('/'), '/index.md');
  assert.equal(markdownPath('/blog/x'), '/blog/x/index.md');
});
