export const WEBSITE_SCHEMA_ID = "website-schema";

export const SOURCE_REPO_URL = "https://github.com/sanghika/Test_ztg_004";

/** @param {string} origin */
export function websiteStructuredData(origin) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ZiptoGit",
    url: origin + "/",
    mainEntity: {
      "@type": "WebApplication",
      name: "ZiptoGit",
      url: origin + "/",
      applicationCategory: "DeveloperApplication",
      author: { "@type": "Person", name: "Dipesh Nalawade" },
      sameAs: SOURCE_REPO_URL,
      featureList: ["Upload ZIP contents to GitHub", "Create repositories", "Delete selected files and folders"],
    },
  }).replace(/</g, "\\u003c");
}
