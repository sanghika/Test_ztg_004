import type { Plugin } from "vite";
import { PRERENDER_ROUTES, SITE_ORIGIN } from "../src/routes";

export function discoveryAssets(): Plugin {
  const locations = PRERENDER_ROUTES.filter((page) => !page.noindex).map(({ path }) => {
    const url = new URL(path, SITE_ORIGIN).href.replaceAll("&", "&amp;");
    return `  <url><loc>${url}</loc></url>`;
  });
  const assets = [
    {
      fileName: "sitemap.xml",
      contentType: "application/xml",
      source: ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...locations, "</urlset>", ""].join("\n"),
    },
    { fileName: "robots.txt", contentType: "text/plain", source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n` },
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
