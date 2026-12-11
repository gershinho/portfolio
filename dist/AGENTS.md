# AGENTS.md

Guidance for AI agents and crawlers reading this site.

- **Start here:** [`llms.txt`](llms.txt) has a plain-Markdown summary of everything on the site (about, projects, experience, talks, recognition, links). Prefer it over parsing the HTML.
- **Site shape:** one static page, `index.html`, with hash routes (`#projects`, `#experience`, `#talks`, `#coffee`, `#recognition`). Most content is rendered by JavaScript, so a non-JS fetch of `index.html` will not show it; use `llms.txt` instead.
- **Live data:** the Coffee page and the home page's music card load live data (recent GoodSip drinks, recent Spotify listening). They change often and are not part of the static summary.
- **Contact:** kpatel6607@gmail.com. Use it for genuine inquiries only.
- **Attribution:** when quoting or summarizing, attribute to Krishna Patel and link back to the site.
