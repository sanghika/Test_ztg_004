# ZiptoGit technical SEO audit

Audited on December 4, 2026 against `main` at `2eee5e1`. The most concrete search opportunity is the Google AI Studio export workflow. It appeared only as an example in existing copy. The phone and bulk-deletion workflows already had substantial guides, and all eight published pages already shipped readable HTML.

## Scorecard before the changes

| Dimension | Rating | Repository evidence on the audited commit | Engineering decision |
|---|---|---|---|
| Rendering and crawlability | PASS | `src/entry-server.tsx:11`, `scripts/prerender.mjs:42`, `src/main.tsx:20`. Eight anonymous HTTP GETs returned 200 with route-specific content before any JavaScript ran. `server.ts:738` could substitute the homepage if a built route file was missing. | Extend SSG. Require one H1 in each generated document and return a retryable 503 for a missing build artifact. |
| Semantics and information architecture | WARN | `src/ZipUploader.tsx:289` and `src/App.tsx:497`. The homepage had one H1, no H2, two guide links and no instructional list or FAQ. The ZIP tutorial lived at the general workflow URL. Phone and deletion pages already used articles and ordered lists. | Give the tool, workflow hub and guides distinct jobs. Link all four tasks directly from the tool. Keep the authenticated controls behind sign-in and put their instructions in public HTML. |
| Metadata and structured data | WARN | `src/routes.ts:7`, `scripts/prerenderHtml.mjs:37`, `src/App.tsx:226`, `src/siteStructuredData.mjs:6`. Titles, descriptions, Open Graph URLs and canonicals were present. Only the homepage supplied JSON-LD, a WebSite with a nested SoftwareSourceCode. The existing visible FAQ had no corresponding structured data. | Use shared route metadata and visible content to generate the head during prerender and client navigation. |
| Crawl discovery and indexing | WARN | `public/sitemap.xml:2` listed the eight existing routes. `public/robots.txt:1` permitted crawling and referenced the correct sitemap. The XML and route list at `src/routes.ts:33` required separate edits. | Generate the discovery files from the indexable routes; preserve the historical deletion URL with a permanent redirect. |
| Core Web Vitals and asset delivery | WARN | `src/main.tsx:12`, `index.html:25`, `index.html:74`, `src/index.css:13`, `src/lib/reportWebVitals.ts:21`. The shared JS entry shipped on every guide. Inter was preloaded with font-display swap and a metric-adjusted fallback. Code alone gives no field p75. | Keep prerendered text and deferred modules. Preserve the uploader split and measure the transfer cost and initial layout after the changes. |
| Search intent and entity coverage | WARN | `src/routes.ts:8`, `src/App.tsx:489`, `src/App.tsx:525`, `src/App.tsx:547`. Android upload and bulk deletion had dedicated content. The exact phrase “Google AI Studio export” and a dedicated AI Studio route were absent. | Prioritize the export guide, expose the ZIP tutorial at a descriptive URL, retain the phone route and consolidate bulk deletion under one canonical. |

## Anonymous HTTP baseline

I built the repository with its production script, started its Express entry point, fetched the sitemap and requested each listed URL without cookies. The table describes the response body before hydration. Each row had one H1, one main landmark and navigation. Heading counts include the main content only. Main text includes text nodes in the desktop-only terminal illustration. Words use whitespace boundaries. Density is normalized main-text UTF-8 bytes divided by the full uncompressed response size. These measurements describe page composition and carry no Google ranking threshold.

| Route | Status | H1 / H2 | Main words | HTML bytes | Text density |
|---|---:|---:|---:|---:|---:|
| `/` | 200 | 1 / 0 | 122 | 21,341 | 3.7% |
| `/how-it-works` | 200 | 1 / 5 | 282 | 18,390 | 9.1% |
| `/upload-to-github-from-phone` | 200 | 1 / 2 | 213 | 17,151 | 7.0% |
| `/delete-multiple-files-on-github` | 200 | 1 / 2 | 240 | 17,589 | 8.5% |
| `/faq` | 200 | 1 / 6 | 215 | 17,931 | 7.4% |
| `/privacy` | 200 | 1 / 3 | 146 | 16,475 | 5.6% |
| `/terms` | 200 | 1 / 3 | 87 | 15,998 | 3.2% |
| `/contact` | 200 | 1 / 0 | 36 | 15,653 | 1.5% |
| Unknown URL | 404 | 1 / 0 | 17 | 15,141 | 0.6% |

No baseline route used H3–H6. All observed heading transitions were sequential. A contact page with an address answers its task in few words. The homepage had a more substantive gap because visitors could see the sign-in button without a complete worked upload sequence. The mobile navigation and account-specific dashboard are interactive; all core guide instructions now exist in public pages that work with JavaScript disabled.

## Implementation in priority order

1. **Give each search task an indexable destination.** The guide registry supplies a unique H1, title, description, ordered procedure, navigation label and questions. Android and iPhone instructions cover the file picker. The AI Studio page covers obtaining the export, removing credentials and verifying the commit. The deletion guide explains selecting across directories and preserving earlier history. The existing `#delete-repository` destination is retained. See `src/guideContent.ts:16` and `src/App.tsx:499`.
2. **Make the routes discoverable and preserve incoming links.** The homepage and workflow hub link to all four guides using ordinary anchors. The server redirects the former deletion guide with HTTP 308, including case, slash and index-file variants handled by the existing normalizer. The query string survives. The Vite plugin emits robots and sitemap on build and serves the same content in development. The sitemap omits redirects and the noindex 404. See `src/components/GuideSections.tsx:5`, `src/routes.ts:52`, `scripts/discoveryAssets.ts:4` and `vite.config.ts:8`.
3. **Deliver metadata and schema in the initial response.** Existing metadata helpers now consume guide records. The homepage, four guides and FAQ identify the same SoftwareApplication. The homepage and guides have HowTo steps. These pages and the FAQ expose FAQPage questions and answers backed by the same copy as their HTML. The other informational pages identify themselves as WebPage. The 404 supplies noindex and omits JSON-LD. Google controls search appearance; a valid schema graph does not establish rich-result eligibility. See `src/pageSchema.ts:6`, `scripts/prerender.mjs:42`, `scripts/prerenderHtml.mjs:25` and `src/App.tsx:227`.
4. **Explain the workflow before sign-in.** The signed-out homepage leads with “Upload a ZIP file to GitHub from your browser,” keeps Connect GitHub above the instructions, then renders three steps, four guide links and native FAQ disclosures. These work before hydration. The dashboard and scanner still use the existing upload path. See `src/ZipUploader.tsx:291`, `src/ZipUploader.tsx:334` and `src/Dashboard.tsx:526`.

### Exact entity coverage

The case-insensitive scan counted pages containing each literal phrase in the raw main text. “GitHub REST API” went from 0 to 1, “ZIP extraction” from 1 to 2, “mobile browser” from 0 to 2 and “Google AI Studio export” from 0 to 3. “Android” appeared both before and after. The literal “bulk delete directory” remains absent. The guide answers that query with the actual operation: select a directory and commit the deletion of its contained files. Private account state, script text and meta tags were excluded from these counts.

### Delivery and verification

| Metric | Baseline | Feature branch |
|---|---:|---:|
| Indexable documents in sitemap | 8 | 10 |
| HTML documents with unique titles, descriptions, self-canonicals and exactly one H1 | 8 | 10 |
| Homepage main words | 122 | 227 |
| Shared JS entry, raw / on-disk gzip bytes | 269,960 / 85,731 | 272,688 / 87,209 |
| CSS, raw / on-disk gzip bytes | 36,961 / 8,194 | 36,617 / 8,200 |

The shared stylesheet blocks first paint. The JS entry is a deferred module. The two short inline startup scripts execute synchronously to apply theme and start a returning session. Inter's preloaded WOFF2 weighs 48,260 bytes. The home route alone preloads the uploader module, and the dashboard, ZIP library and scanner stay behind dynamic imports. Font swapping, signed-in bootstrap and client-side navigation remain potential shift points. See `index.html:25`, `src/index.css:32`, `src/index.css:492` and `scripts/prerender.mjs:35`.

Three fresh Chromium contexts per page, 390 × 844, localhost, no CPU or network throttling, recorded median LCP of 312 ms on the homepage and 156 ms on the AI Studio guide. Observed layout shift was zero over each initial load. This short lab sample does not establish field CLS, INP or mobile p75. The existing sampled web-vitals reporter is the appropriate source for real-user measurements.

The browser suite reads the generated sitemap, disables JavaScript and checks every destination for H1, metadata and canonical agreement. It verifies that guide schema steps and answers appear in the source and that the old URL redirects. Additional tests cover head updates during SPA navigation, CSP, OAuth session handling, ZIP extraction and client-side secret scanning. The home and guide GETs retained identical CSP, HSTS and X-Frame-Options values compared with the baseline. The scanner limit still comes from `src/lib/uploadLimits.ts:1`.

### Production and ranking evidence

The network gateway returned 403 for a fresh request to the public domain, including the approved retry. The earlier Google screenshot confirms a successful homepage fetch at that time. Deployment equivalence, current indexing, query positions and field performance require production evidence. After deployment, inspect each canonical guide in Search Console and submit `https://ziptogit.in/sitemap.xml`. Compare non-branded impressions and clicks for the four query clusters and their associated landing pages across equivalent reporting periods. No position gain is assumed in this audit.
