import { faqQuestions, guides, homeQuestions, homeSteps, SOURCE_REPO_URL } from "./guideContent";
import { SITE_ORIGIN, type PrerenderRoute } from "./routes";

export const SCHEMA_ID = "page-schema";

export function pageSchema(page: PrerenderRoute): string | undefined {
  if (page.noindex) return;
  const home = SITE_ORIGIN + "/";
  const url = SITE_ORIGIN + page.path;
  const siteId = home + "#website";
  const appId = home + "#app";
  const guide = Object.values(guides).find((item) => item.path === page.path);
  const isHome = page.path === "/";
  const questions = guide?.questions ?? (isHome ? homeQuestions : page.path === "/faq" ? faqQuestions : []);
  const steps = guide?.steps ?? (isHome ? homeSteps : []);
  const graph: object[] = [];

  if (isHome) {
    graph.push({
      "@type": "WebSite", "@id": siteId, name: "ZiptoGit", url: home,
      author: { "@type": "Person", name: "Dipesh Nalawade" },
      isBasedOn: { "@type": "SoftwareSourceCode", "@id": SOURCE_REPO_URL + "#source", name: "ZiptoGit source code", codeRepository: SOURCE_REPO_URL, programmingLanguage: "TypeScript", runtimePlatform: "Node.js", license: "https://opensource.org/license/mit" },
    });
  }
  if (questions.length) {
    graph.push({
      "@type": "SoftwareApplication", "@id": appId, name: "ZiptoGit", url: home,
      applicationCategory: "DeveloperApplication", operatingSystem: "Any with a supported web browser",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    });
  }
  graph.push({
    "@type": questions.length ? "FAQPage" : "WebPage", "@id": url + "#page", url,
    name: page.title, description: page.description, isPartOf: { "@id": siteId },
    ...(guide && { breadcrumb: { "@id": url + "#breadcrumb" } }),
    ...(questions.length && {
      about: { "@id": appId },
      mainEntity: questions.map(({ q, a }) => ({
        "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a },
      })),
    }),
  });
  if (guide) {
    graph.push({
      "@type": "BreadcrumbList", "@id": url + "#breadcrumb",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "GitHub guides", item: SITE_ORIGIN + "/how-it-works" },
        { "@type": "ListItem", position: 2, name: guide.heading, item: url },
      ],
    });
  }
  if (page.path === "/how-it-works") {
    graph.push({
      "@type": "ItemList", "@id": url + "#workflows", name: "GitHub workflow guides",
      numberOfItems: Object.keys(guides).length,
      itemListElement: Object.values(guides).map(({ path, linkLabel }, index) => ({
        "@type": "ListItem", position: index + 1, name: linkLabel, url: SITE_ORIGIN + path,
      })),
    });
  }
  if (steps.length) {
    graph.push({
      "@type": "HowTo", "@id": url + "#instructions", name: guide?.heading ?? "Upload a ZIP file to GitHub",
      isPartOf: { "@id": url + "#page" }, tool: { "@type": "HowToTool", name: "ZiptoGit" },
      step: steps.map((text, i) => ({ "@type": "HowToStep", position: i + 1, text })),
    });
  }

  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
