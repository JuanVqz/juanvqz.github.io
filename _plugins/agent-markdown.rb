# frozen_string_literal: true

require 'cgi'

# Writes Markdown versions of the site for AI agents, next to the HTML:
#
#   /index.md                 the homepage: who Juan is, links, recent posts
#   /404.md                   the error body for a missing page
#   /llms.txt                 an index of the site (https://llmstxt.org)
#   /blog/<slug>/index.md     each published post, from its Markdown source
#   /about/index.md, ...      each Markdown page or tab with a body (about, cv, contact, privacy)
#
# GitHub Pages serves these as plain files. Answering `Accept: text/markdown` on the
# HTML URLs themselves needs the Cloudflare Worker in cloudflare/, which maps a URL to
# its index.md here. See docs/plans/agent-readiness.md.
#
# The files are written after the site, so Jekyll's Markdown converter never turns them
# into HTML. Future-dated posts are not in site.posts, so they get no file until the
# build on their date, like their HTML page.
module AgentMarkdown
  RECENT_POSTS = 10

  module_function

  def write(site)
    base = site.config.fetch('url').chomp('/')
    posts = site.posts.docs.reject { |post| post.data['published'] == false }.reverse

    posts.each { |post| output(site, File.join(post.url, 'index.md'), post_markdown(post, base)) }
    pages(site).each { |page| output(site, File.join(page.url, 'index.md'), page_markdown(page, base)) }
    output(site, '/index.md', home_markdown(site, posts, base))
    output(site, '/404.md', not_found_markdown(base))
    output(site, '/llms.txt', llms_txt(site, posts, base))
  end

  def output(site, path, content)
    file = File.join(site.dest, path)
    FileUtils.mkdir_p(File.dirname(file))
    File.write(file, content)
  end

  def home_markdown(site, posts, base)
    social = site.config.fetch('social', {})
    links = Array(social['links'])

    <<~MD
      # #{social['name']}

      #{site.config['tagline']}

      #{squish(site.config['description'])}

      I take Rails applications that have fallen behind and bring them forward one version at a
      time, without pausing feature work: upgrades from as far back as Rails 2, multi-tenant
      architecture, background jobs and memory work. I contribute to Ruby on Rails and to the
      upgrade tooling the community relies on.

      ## Pages

      - [About](#{base}/about/): who I am and what I work on
      - [Resume](#{base}/cv/): experience and skills
      - [Contact](#{base}/contact/): how to reach me
      - [Privacy](#{base}/privacy/): what this site collects
      - Email: [#{social['email']}](mailto:#{social['email']})
      #{links.map { |link| "- #{link}" }.join("\n")}

      ## Recent posts

      #{posts.first(RECENT_POSTS).map { |post| post_line(post, base) }.join("\n")}

      ## For agents

      - [llms.txt](#{base}/llms.txt): every post, with links to Markdown versions
      - [Sitemap](#{base}/sitemap.xml)
      - [Feed](#{base}/feed.xml)
    MD
  end

  def not_found_markdown(base)
    <<~MD
      # 404: page not found

      There is no page at this address on juanvasquez.dev. It may have moved, or the link may
      have a typo.

      - [Home](#{base}/)
      - [llms.txt](#{base}/llms.txt): an index of every post, with Markdown versions
      - [Sitemap](#{base}/sitemap.xml)
      - [Archives](#{base}/archives/)
    MD
  end

  def llms_txt(site, posts, base)
    <<~MD
      # #{site.config['title']}

      > #{squish(site.config['description'])}

      Every post below links to its Markdown version. The HTML page is the same URL without
      `index.md`.

      ## About

      - [Home](#{base}/index.md): who Juan is and recent posts
      - [About](#{base}/about/index.md): background and open-source work
      - [Resume](#{base}/cv/index.md): experience and skills
      - [Contact](#{base}/contact/index.md): email and profiles
      - [Privacy](#{base}/privacy/index.md): what this site collects

      ## Posts

      #{posts.map { |post| post_line(post, base, markdown: true) }.join("\n")}

      ## Optional

      - [Sitemap](#{base}/sitemap.xml)
      - [Feed](#{base}/feed.xml): the latest posts as Atom
    MD
  end

  def post_line(post, base, markdown: false)
    url = base + post.url + (markdown ? 'index.md' : '')
    "- [#{post.data['title']}](#{url}) (#{post.date.strftime('%Y-%m-%d')}): #{summary(post)}"
  end

  # Markdown pages and tabs with content of their own. Archives, tags and categories are only
  # front matter over a layout, so they are skipped; the Worker serves their HTML instead.
  def pages(site)
    (site.pages + site.collections['tabs'].docs).select do |page|
      File.extname(page.path) == '.md' && page.url.end_with?('/') && !body(page, '').empty?
    end
  end

  def page_markdown(page, base)
    <<~MD
      # #{page.data['title']}

      By Juan Vásquez. #{base}#{page.url}

      #{body(page, base)}
    MD
  end

  def post_markdown(post, base)
    tags = Array(post.data['tags'])

    <<~MD
      # #{post.data['title']}

      By Juan Vásquez. Published #{post.date.strftime('%Y-%m-%d')}. #{base}#{post.url}
      #{"Tags: #{tags.join(', ')}" unless tags.empty?}

      #{body(post, base)}
    MD
  end

  # The post's own Markdown, minus what only Jekyll understands.
  def body(post, base)
    File.read(post.path)
        .sub(/\A---\s*\n.*?\n---\s*\n/m, '')
        .gsub(/\{%-?\s*(?:end)?raw\s*-?%\}/, '')
        .gsub(/^\{:[^}\n]*\}[ \t]*\n/, '')
        .gsub(%r{(\]\(|src=")/(?!/)}) { "#{Regexp.last_match(1)}#{base}/" }
        .strip
  end

  # The description, or else the opening paragraphs. Headings are skipped: the excerpt of a
  # post that opens with "## The Problem" is just "The Problem".
  def summary(post)
    text = post.data['description'] ||
           post.content.to_s.scan(%r{<p>(.*?)</p>}m).flatten.first(2).join(' ')
    plain = squish(CGI.unescapeHTML(text.gsub(/<[^>]+>/, '')))
    plain.length > 160 ? "#{plain[0, 157].sub(/\s+\S*\z/, '')}..." : plain
  end

  def squish(text)
    text.to_s.gsub(/\s+/, ' ').strip
  end
end

Jekyll::Hooks.register :site, :post_write do |site|
  AgentMarkdown.write(site)
end
