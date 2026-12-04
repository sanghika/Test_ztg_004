import { guides } from "./guideContent";

export const SITE_ORIGIN = "https://ziptogit.in";

export const HOME_HEADING = "Upload a ZIP file to GitHub from your browser";
export const HOME_TITLE = "Upload extracted ZIP files to GitHub | ZiptoGit";
export const HOME_DESCRIPTION = "Upload ZIP projects from your phone or desktop, create a GitHub repository, and delete selected files or folders in one commit from your browser.";

// Shown in the tab as "<title> | ZiptoGit".
export const PAGE_TITLES = {
  "/how-it-works": "GitHub Upload and File Management Guides",
  "/faq": "GitHub ZIP Upload Limits and Permissions",
  "/privacy": "Privacy Policy for GitHub Repository Access",
  "/terms": "Terms of Service for ZiptoGit Users",
  "/contact": "Contact and GitHub Upload Support",
} as const;

export const PAGE_DESCRIPTIONS: Record<keyof typeof PAGE_TITLES, string> = {
  "/how-it-works": "See how ZiptoGit uses the GitHub REST API and choose a workflow for ZIP uploads, phone uploads, Google AI Studio exports or bulk file deletion.",
  "/faq": "Find out what you can upload to GitHub with ZiptoGit, how much it costs, and which permissions it requests for public and private repositories.",
  "/privacy": "ZiptoGit privacy policy: what information we collect, how your GitHub token is kept, and which third-party services we use.",
  "/terms": "ZiptoGit terms of service: acceptance of terms, responsible use, and disclaimer of warranties.",
  "/contact": "Contact ZiptoGit for questions, feedback or support.",
};

export type PrerenderRoute = {
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
};

const publicPages: PrerenderRoute[] = [
  { path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION },
  ...Object.values(guides).map(({ path, searchTitle, description }) => ({ path, title: `${searchTitle} | ZiptoGit`, description })),
  ...(Object.keys(PAGE_TITLES) as (keyof typeof PAGE_TITLES)[]).map((path) => ({
    path,
    title: `${PAGE_TITLES[path]} | ZiptoGit`,
    description: PAGE_DESCRIPTIONS[path],
  })),
];

export const NOT_FOUND_PAGE: PrerenderRoute = {
  path: "/404",
  title: "Page not found | ZiptoGit",
  description: "The page you requested could not be found.",
  noindex: true,
};

export const PRERENDER_ROUTES = [...publicPages, NOT_FOUND_PAGE];

export function findPublicPage(pathname: string): PrerenderRoute | undefined {
  try {
    const path = pathname.replace(/\/+$/, "").split("/")
      .map((segment) => decodeURIComponent(segment).replaceAll("/", "%2F"))
      .join("/").toLowerCase() || "/";
    const canonical = path === "/delete-multiple-files-on-github" ? guides.bulk.path : path;
    return publicPages.find((page) => page.path === canonical);
  } catch {
    return undefined;
  }
}
