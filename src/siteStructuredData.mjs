export const WEBSITE_SCHEMA_ID = "website-schema";

export const SOURCE_REPO_URL = "https://github.com/sanghika/Test_ztg_004";

/** @param {string} origin */
export function websiteStructuredData(origin) {
  const homeUrl = origin + "/";
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": homeUrl + "#website",
    name: "ZiptoGit",
    url: homeUrl,
    mainEntity: {
      "@type": "WebApplication",
      "@id": homeUrl + "#app",
      name: "ZiptoGit",
      url: homeUrl,
      applicationCategory: "DeveloperApplication",
      author: { "@type": "Person", name: "Dipesh Nalawade" },
      subjectOf: {
        "@type": "SoftwareSourceCode",
        "@id": SOURCE_REPO_URL + "#source",
        name: "ZiptoGit source code",
        codeRepository: SOURCE_REPO_URL,
      },
      featureList: ["Upload ZIP contents to GitHub", "Create repositories", "Delete selected files and folders"],
    },
  }).replace(/</g, "\\u003c");
}
