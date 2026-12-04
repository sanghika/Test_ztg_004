import type { Plugin } from "vite";
import { guides, homeQuestions, homeSteps } from "../src/guideContent";
import { HOME_HEADING, PRERENDER_ROUTES, SITE_ORIGIN } from "../src/routes";

export function discoveryAssets(): Plugin {
  const locations = PRERENDER_ROUTES.filter((page) => !page.noindex).map(({ path }) => {
    const url = new URL(path, SITE_ORIGIN).href.replaceAll("&", "&amp;");
    return `  <url><loc>${url}</loc></url>`;
  });
  const publicAccess = [
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /auth/",
    "Content-Signal: search=yes, ai-input=yes",
  ].join("\n");
  const aiSearchAgents = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"];
  const robots = [
    `User-agent: *\n${publicAccess}`,
    `${aiSearchAgents.map((agent) => "User-agent: " + agent).join("\n")}\n${publicAccess}`,
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
  ].join("\n\n") + "\n";
  const guideLinks = Object.values(guides).map(({ path, heading, description }) =>
    `- [${heading}](${SITE_ORIGIN}${path}): ${description}`
  );
  const llms = [
    "# ZiptoGit",
    "> ZiptoGit is a free browser tool for committing the extracted contents of a ZIP to GitHub and deleting selected files in one commit.",
    "## Guides",
    guideLinks.join("\n"),
    "## Reference",
    `- [Limits and GitHub permissions](${SITE_ORIGIN}/faq): Upload limits, secret scanning, and OAuth permissions.`,
    `- [Privacy policy](${SITE_ORIGIN}/privacy): How the service handles files and account access.`,
    "",
  ].join("\n\n");
  const workflows = [
    { path: "/index", heading: HOME_HEADING, steps: homeSteps, questions: homeQuestions },
    ...Object.values(guides),
  ];
  const markdown = workflows.map(({ path, heading, steps, questions }) => ({
    fileName: path.slice(1) + ".md",
    contentType: "text/markdown",
    source: [
      `# ${heading}`,
      `Quick reference. [Read the full page](${SITE_ORIGIN}${path === "/index" ? "/" : path}).`,
      "## Steps",
      steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
      "## Common questions",
      ...questions.map(({ q, a }) => `### ${q}\n\n${a}`),
      "",
    ].join("\n\n"),
  }));
  const assets = [
    {
      fileName: "sitemap.xml",
      contentType: "application/xml",
      source: ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...locations, "</urlset>", ""].join("\n"),
    },
    { fileName: "robots.txt", contentType: "text/plain", source: robots },
    { fileName: "llms.txt", contentType: "text/plain", source: llms },
    ...markdown,
  ];
  return {
    name: "public-route-discovery",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        const asset = assets.find(({ fileName }) => path === "/" + fileName);
        if (!asset || (req.method !== "GET" && req.method !== "HEAD")) return next();
        res.setHeader("Content-Type", asset.contentType + "; charset=utf-8");
        res.end(req.method === "HEAD" ? undefined : asset.source);
      });
    },
    generateBundle() {
      for (const { fileName, source } of assets) this.emitFile({ type: "asset", fileName, source });
    },
  };
}
