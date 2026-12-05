import { createHash } from "node:crypto";
import { parse, type DefaultTreeAdapterTypes } from "parse5";

export function inlineScripts(html: string): string[] {
  const scripts: string[] = [];
  function collect(node: DefaultTreeAdapterTypes.Node): void {
    // Only hash executable startup tags with no attributes. In particular,
    // external scripts and generated JSON-LD must not contribute hashes.
    if ("tagName" in node && node.tagName === "script" && node.attrs.length === 0) {
      scripts.push(node.childNodes.map((child) => "value" in child ? child.value : "").join(""));
    } else if ("childNodes" in node) {
      node.childNodes.forEach(collect);
    }
  }
  collect(parse(html));
  return scripts;
}

// HTML parsers normalize line endings before applying a script hash.
export const inlineScriptSource = (source: string): string =>
  "'sha256-" + createHash("sha256").update(source.replace(/\r\n?/g, "\n")).digest("base64") + "'";

export const pageContentSecurityPolicy = (html: string): string => {
  // The production HTML uses the same two inline startup scripts on all routes.
  // The generated JSON-LD is data and requires no executable script permission.
  const startupHashes = inlineScripts(html).map(inlineScriptSource);
  const googleTag = " https://*.googletagmanager.com";
  const googleAnalytics = " https://*.google-analytics.com https://*.analytics.google.com";
  return [
    "default-src 'none'",
    ["script-src 'self'", ...startupHashes].join(" ") + googleTag,
    // React uses inline styles for file-tree layout and upload progress.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://avatars.githubusercontent.com" + googleTag + googleAnalytics,
    "connect-src 'self' https://avatars.githubusercontent.com" + googleTag + googleAnalytics,
    "font-src 'self'",
    "media-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
};
