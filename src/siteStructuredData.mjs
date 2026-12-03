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
    author: { "@type": "Person", name: "Dipesh Nalawade" },
    isBasedOn: {
      "@type": "SoftwareSourceCode",
      "@id": SOURCE_REPO_URL + "#source",
      name: "ZiptoGit source code",
      codeRepository: SOURCE_REPO_URL,
    },
  }).replace(/</g, "\\u003c");
}
