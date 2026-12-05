import { Component, useState, useEffect, useLayoutEffect, useRef, useCallback, Suspense, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Link, NavLink, Navigate, useLocation, useNavigationType } from "react-router-dom";
import { trackPageView } from "./lib/analytics";
import { findPublicPage, NOT_FOUND_PAGE, SITE_ORIGIN } from "./routes";
import { faqQuestions, guides, SOURCE_REPO_URL } from "./guideContent";
import { SCHEMA_ID, pageSchema } from "./pageSchema";
import { Steps, GuideLinks, GuideQuestions } from "./components/GuideSections";
import { ArrowRight, ArrowUpRight, ChevronRight, Github, Mail, Menu, Moon, Sun, X } from "lucide-react";
import "./shell.css";

// --- Theme --- //
// Light or dark at every width. The first visit follows the OS setting
// (prefers-color-scheme); once someone uses the toggle their choice is stored
// and wins. index.html applies the same rule before first paint, so there is
// no light flash, and this hook keeps the `dark` class on <html> in sync.
const THEME_STORAGE_KEY = "ziptogit-theme";
type Theme = "dark" | "light";

function getStoredTheme(): Theme | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null; // storage blocked: fall back to the OS setting
  }
}

function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return getStoredTheme() ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

function useTheme() {
  // Server and first client render must agree for hydration to attach to the
  // prerendered HTML, and the server cannot know the visitor's theme, so the
  // first render is always "light" and the real theme is adopted in a layout
  // effect (before paint). Nothing visual waits on this state: colours come
  // from the `dark` class index.html already put on <html>, and the toggle's
  // icon follows the same class. `ready` stops the first pass from
  // stripping that class.
  const [state, setState] = useState<{ theme: Theme; ready: boolean }>({ theme: "light", ready: false });
  const { theme, ready } = state;
  const setTheme = useCallback((next: Theme) => setState((s) => ({ ...s, theme: next })), []);

  useLayoutEffect(() => {
    setState({ theme: getInitialTheme(), ready: true });
  }, []);

  // useLayoutEffect so the class is applied before the browser paints.
  useLayoutEffect(() => {
    if (!ready) return;
    document.documentElement.classList.toggle("dark", theme === "dark");
    // Browser chrome (address bar on phones) matches the page colour, not a fixed one.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--color-canvas").trim());
  }, [theme, ready]);

  // Follow the OS while nobody has chosen explicitly.
  useEffect(() => {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getStoredTheme()) return;
      setTheme(mql.matches ? "dark" : "light");
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [setTheme]);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage blocked: the choice still applies for this visit */
    }
  }, [theme, setTheme]);

  return { theme, toggleTheme };
}

function RouteEffects() {
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);
  const scrollPositions = useRef(new Map<string, number>());

  useEffect(() => {
    const page = findPublicPage(pathname) ?? NOT_FOUND_PAGE;
    const url = SITE_ORIGIN + page.path;
    document.title = page.title;
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
    const tags = {
      'meta[name="description"]': page.description,
      'meta[name="robots"]': page.noindex ? "noindex, follow" : "index, follow",
      'meta[property="og:title"]': page.title,
      'meta[property="og:description"]': page.description,
      'meta[property="og:url"]': url,
      'meta[name="twitter:title"]': page.title,
      'meta[name="twitter:description"]': page.description,
    };
    for (const [selector, content] of Object.entries(tags)) {
      document.querySelector(selector)?.setAttribute("content", content);
    }
    const existing = document.getElementById(SCHEMA_ID);
    const schema = pageSchema(page);
    if (schema) {
      const script = existing ?? document.createElement("script");
      script.id = SCHEMA_ID;
      script.setAttribute("type", "application/ld+json");
      if (script.textContent !== schema) script.textContent = schema;
      if (!existing) document.head.appendChild(script);
    } else {
      existing?.remove();
    }
    trackPageView();
  }, [pathname]);

  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    return () => { history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    let headingObserver: MutationObserver | undefined;
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      const main = document.querySelector("main");
      const focusHeading = (element: HTMLElement) => {
        element.tabIndex = -1;
        element.focus({ preventScroll: true });
      };
      if (main) {
        const heading = main.querySelector("h1");
        focusHeading(heading ?? main);
        if (!heading) {
          headingObserver = new MutationObserver(() => {
            const loadedHeading = main.querySelector("h1");
            if (!loadedHeading) return;
            headingObserver?.disconnect();
            if (document.activeElement === main) focusHeading(loadedHeading);
          });
          headingObserver.observe(main, { childList: true, subtree: true });
        }
      }
      window.scrollTo(0, navigationType === "POP" ? scrollPositions.current.get(key) ?? 0 : 0);
    }
    const saveScroll = () => scrollPositions.current.set(key, window.scrollY);
    saveScroll();
    window.addEventListener("scroll", saveScroll, { passive: true });
    return () => {
      headingObserver?.disconnect();
      window.removeEventListener("scroll", saveScroll);
    };
  }, [key, pathname, navigationType]);

  return null;
}

const NAV_LINKS = [
  ["/", "Overview"],
  ["/how-it-works", "How it works"],
  ["/faq", "FAQ"],
  ["/contact", "Contact"],
] as const;

const FOOTER_LINKS = [
  ...NAV_LINKS.slice(1),
  ["/privacy", "Privacy policy"],
  ["/terms", "Terms"],
] as const;

const SECURITY_REPORTS = [
  { name: "Qualys SSL Labs", grade: "A+", date: "2026-12-02", label: "Dec 2, 2026", url: "https://www.ssllabs.com/ssltest/analyze.html?d=ziptogit.in" },
  { name: "MDN HTTP Observatory", grade: "A+", date: "2026-12-02", label: "Dec 2, 2026", url: "https://developer.mozilla.org/en-US/observatory/analyze?host=ziptogit.in" },
  { name: "Security Headers", grade: "A+", date: "2026-12-03", label: "Dec 3, 2026", url: "https://securityheaders.com/?q=https%3A%2F%2Fziptogit.in%2F&followRedirects=on" },
] as const;

function Brand() {
  return <span className="parcel-brand"><img src="/favicon.svg" width="42" height="42" alt="" />ZiptoGit</span>;
}

function SiteHeader() {
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener("keydown", dismissOnEscape);
    window.addEventListener("pointerdown", dismissOutside);
    return () => {
      window.removeEventListener("keydown", dismissOnEscape);
      window.removeEventListener("pointerdown", dismissOutside);
    };
  }, [open]);

  function siteLinks() {
    return NAV_LINKS.map(([path, label]) => (
      <NavLink end key={path} to={path} onClick={() => setOpen(false)}>{label}</NavLink>
    ));
  }

  return (
    <header className="site-header site-width" ref={header}>
      <a className="jump-content" href="#main-content">Skip to content</a>
      <Link className="brand-link" to="/" onClick={() => setOpen(false)}><Brand /></Link>
      <nav className="site-nav" aria-label="Site">{siteLinks()}</nav>
      <div className="site-tools">
        <a href={SOURCE_REPO_URL} className="source-link"><Github size={16} aria-hidden="true" /> GitHub <ArrowUpRight size={13} aria-hidden="true" /></a>
        <button className="site-icon theme-toggle" type="button" aria-label="Dark mode" aria-pressed={theme === "dark"} onClick={toggleTheme} title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
          <Moon className="theme-moon" size={18} aria-hidden="true" /><Sun className="theme-sun" size={18} aria-hidden="true" />
        </button>
        <button className="site-icon mobile-menu-toggle" ref={menuButton} type="button" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
          {open ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
        </button>
      </div>
      <nav className="mobile-menu" id="mobile-menu" aria-label="Site menu" hidden={!open}>
        {siteLinks()}
        <a href={SOURCE_REPO_URL}>GitHub <ArrowUpRight size={15} aria-hidden="true" /></a>
      </nav>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer site-width">
      <div className="footer-main">
        <Brand />
        <nav aria-label="Footer">
          {FOOTER_LINKS.map(([path, label]) => <Link key={path} to={path}>{label}</Link>)}
        </nav>
      </div>
      <div className="footer-checks">
        <p>Security checks for ziptogit.in</p>
        <ul>
          {SECURITY_REPORTS.map(({ name, grade, date, label, url }) => (
            <li key={name}>
              <a href={url}>{name} <strong>{grade}</strong><ArrowUpRight size={13} aria-hidden="true" /></a>
              <time dateTime={date}>{label}</time>
            </li>
          ))}
        </ul>
      </div>
      <p className="footer-credit">© <span suppressHydrationWarning>{new Date().getFullYear()}</span> ZiptoGit. Created by Dipesh Nalawade.</p>
    </footer>
  );
}

function SiteLayout({ children, home = false }: { children: ReactNode; home?: boolean }) {
  return (
    <div className="site-shell">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className={`site-width ${home ? "home-main" : "doc-main"}`}>{children}</main>
      <Footer />
    </div>
  );
}

class UploaderErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="uploader-notice">
        <h1>Couldn’t load the uploader</h1>
        <p role="alert">Reload the page to try again.</p>
        <button type="button" className="doc-button" onClick={() => window.location.reload()}>Reload page <ArrowRight size={18} aria-hidden="true" /></button>
      </section>
    );
  }
}

function HomeLayout({ Uploader }: { Uploader: ComponentType }) {
  return (
    <SiteLayout home>
      <UploaderErrorBoundary>
        <Suspense fallback={<div className="uploader-notice" role="status">Loading uploader…</div>}>
          <Uploader />
        </Suspense>
      </UploaderErrorBoundary>
    </SiteLayout>
  );
}

type SectionLink = readonly [id: string, label: string];

function DocumentPage({ title, intro, children, sections, guide = false }: {
  title: string;
  intro?: string;
  children: ReactNode;
  sections?: readonly SectionLink[];
  guide?: boolean;
}) {
  return (
    <SiteLayout>
      <nav className="doc-crumbs" aria-label="Breadcrumb">
        <Link to="/">Overview</Link><ChevronRight size={13} aria-hidden="true" />
        {guide ? <Link to="/how-it-works">GitHub guides</Link> : <span aria-current="page">{title}</span>}
      </nav>
      <div className="doc-columns">
        <article className="doc-article">
          <header className="doc-title">
            <h1>{title}</h1>
            {intro && <p>{intro}</p>}
          </header>
          {children}
        </article>
        <aside className="doc-side">
          {sections && (
            <nav className="doc-index" aria-label="On this page">
              <h2>On this page</h2>
              {sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}<ArrowRight size={15} aria-hidden="true" /></a>)}
            </nav>
          )}
          <nav className="doc-index" aria-label="Related pages">
            <h2>Reference</h2>
            {FOOTER_LINKS.map(([path, label]) => <NavLink key={path} to={path}>{label}<ArrowUpRight size={15} aria-hidden="true" /></NavLink>)}
          </nav>
          <Link className="doc-button" to="/">Open uploader <ArrowRight size={17} aria-hidden="true" /></Link>
        </aside>
      </div>
    </SiteLayout>
  );
}

// Policy dates reflect the last revision of each document.
const PRIVACY_LAST_UPDATED = "November 19, 2026";
const TERMS_LAST_UPDATED = "August 10, 2026";

const privacySections = [
  ["information", "Information we collect"],
  ["use", "How we use information"],
  ["third-parties", "Third-party services"],
] as const;

function PrivacyPage() {
  return (
    <DocumentPage title="Privacy policy" sections={privacySections}>
      <p className="doc-date">Last updated: {PRIVACY_LAST_UPDATED}</p>
      <section id="information">
        <h2>1. Information we collect</h2>
        <p>ZiptoGit requests GitHub OAuth repository access to read and push files to repositories you can access, including private repositories. If you choose to authorize repository deletion, ZiptoGit requests the <code>delete_repo</code> permission from GitHub. This feature asks you to confirm before deleting a repository. We do not store your repository contents or your source code on our servers.</p>
      </section>
      <section id="use">
        <h2>2. How we use information</h2>
        <p>Your browser stores your GitHub access token in a signed HttpOnly session cookie. HttpOnly prevents page scripts from reading it. The server uses the cookie to make GitHub API requests on your behalf. The cookie expires after 30 days. If you disconnect, ZiptoGit revokes the session token on GitHub and clears the cookie.</p>
      </section>
      <section id="third-parties">
        <h2>3. Third-party services</h2>
        <p>We use Google Analytics to monitor usage and improve the tool. We do not sell your data.</p>
      </section>
    </DocumentPage>
  );
}

const termsSections = [
  ["acceptance", "Acceptance of terms"],
  ["responsible-use", "Responsible use"],
  ["warranties", "Disclaimer of warranties"],
] as const;

function TermsPage() {
  return (
    <DocumentPage title="Terms of service" sections={termsSections}>
      <p className="doc-date">Last updated: {TERMS_LAST_UPDATED}</p>
      <p>Welcome to ZiptoGit by Dipesh Nalawade!</p>
      <section id="acceptance">
        <h2>1. Acceptance of terms</h2>
        <p>By accessing or using our service, you agree to these Terms. If you do not agree, do not use the service.</p>
      </section>
      <section id="responsible-use">
        <h2>2. Responsible use</h2>
        <p>You are responsible for what you upload to your connected GitHub repositories. We are not liable for any code overrides, data loss, or unintended repository modifications.</p>
      </section>
      <section id="warranties">
        <h2>3. Disclaimer of warranties</h2>
        <p>ZiptoGit is provided “as is” without warranty of any kind. Use at your own risk.</p>
      </section>
    </DocumentPage>
  );
}

function ContactPage() {
  return (
    <DocumentPage title="Contact" intro="Have a question, feedback, or need support? Reach out directly.">
      <section className="contact-email">
        <h2>Support email</h2>
        <a href="mailto:support@ziptogit.in"><Mail size={23} aria-hidden="true" />support@ziptogit.in<ArrowUpRight size={20} aria-hidden="true" /></a>
      </section>
      <p>ZiptoGit is a browser application by Dipesh Nalawade. Review how it handles your files in the <a href={SOURCE_REPO_URL}>ZiptoGit source repository on GitHub</a>.</p>
    </DocumentPage>
  );
}

const methodSections = [
  ["methods", "Which upload method fits your project?"],
  ["workflow", "Choose a workflow"],
  ["before-commit", "Before you commit"],
] as const;

function HowItWorksPage() {
  return (
    <DocumentPage title="How ZiptoGit works" intro="ZiptoGit extracts project files on your device. After you confirm, the server uses the GitHub REST API to write a commit to the default branch of the repository you chose." sections={methodSections}>
      <section id="methods">
        <h2>Which upload method fits your project?</h2>
        <ul className="upload-methods">
          <li><strong>ZIP archive:</strong> choose this when your project already comes as a ZIP. Its extracted contents become repository files in one upload commit.</li>
          <li><strong>Desktop folder:</strong> use the folder picker when your project is already unpacked. Check the file count and skip generated files such as build output.</li>
          <li><strong>Existing repository:</strong> match the directory structure already on GitHub. A push updates paths that match and adds new ones. Use Manage files to remove obsolete paths.</li>
        </ul>
      </section>
      <section id="workflow"><h2>Choose a workflow</h2><GuideLinks /></section>
      <section id="before-commit">
        <h2>Before you commit</h2>
        <p>Check the destination repository, review scan warnings and remove credentials from your project. Once the push finishes, open the commit on GitHub to verify the files and paths. <Link to="/faq">Check upload limits and GitHub permissions.</Link></p>
      </section>
    </DocumentPage>
  );
}

const TUTORIAL_VIDEOS = {
  phone: "upload-to-github-from-mobile",
  bulk: "delete-github-files-in-bulk",
} as const;

function TutorialVideo({ slug }: { slug: (typeof TUTORIAL_VIDEOS)[keyof typeof TUTORIAL_VIDEOS] }) {
  const path = `/tutorials/${slug}`;
  return (
    <section id="video-tutorial" aria-labelledby="video-tutorial-heading">
      <h2 id="video-tutorial-heading">Video walkthrough</h2>
      <video
        className="tutorial-video"
        aria-labelledby="video-tutorial-heading"
        controls
        playsInline
        preload="none"
        poster={`${path}.webp`}
        width={432}
        height={768}
      >
        <source src={`${path}.mp4`} type="video/mp4" />
        <track kind="captions" src={`${path}.vtt`} srcLang="en" label="English" />
      </video>
      <p><a href={`${path}.mp4`} download>Download video (MP4)</a></p>
    </section>
  );
}

function WorkflowGuide({ name }: { name: keyof typeof guides }) {
  const guide = guides[name];
  const sections: SectionLink[] = [["instructions", "Steps"]];
  const video = name === "phone" || name === "bulk" ? TUTORIAL_VIDEOS[name] : undefined;
  if (video) sections.push(["video-tutorial", "Video walkthrough"]);
  if (name === "zip") sections.push(["file-paths", "Check where your files landed"]);
  if (name === "bulk") sections.push(["folders", "Remove files across folders"], ["delete-repository", "Delete an entire repository"]);
  sections.push(["common-questions", "Common questions"], ["next-steps", "Next steps"]);

  return (
    <DocumentPage title={guide.heading} intro={guide.description} sections={sections} guide>
      <section id="instructions">
        <h2>Steps</h2>
        <Steps steps={guide.steps} />
      </section>
      {video && <TutorialVideo slug={video} />}
      {name === "zip" && <section id="file-paths">
        <h2>Check where your files landed</h2>
        <p>A ZIP containing <code>demo/index.html</code> and <code>demo/styles/site.css</code> produces <code>index.html</code> at the repository root and <code>styles/site.css</code> in the styles folder. Inspect those paths in the commit diff.</p>
      </section>}
      {name === "phone" && <p>If the archive is hard to find on Android, open Downloads in the system file picker. On iPhone, locate the saved ZIP in Files before starting the upload. A cloud-only file may need to finish downloading before the browser can read it. A push still requires write access to the selected repository.</p>}
      {name === "studio" && <p>When updating an earlier export, choose the same repository. New files are added and matching paths are updated. Files you removed in AI Studio remain on GitHub until you <Link to={guides.bulk.path}>delete the obsolete files</Link>. Uploading the source creates a GitHub commit. To run the app, follow its own setup instructions and configure its API credentials separately.</p>}
      {name === "bulk" && <>
        <section id="folders"><h2>Remove files across folders</h2>
          <p>Select <code>dist</code> and <code>docs/old-setup.md</code> together to remove generated files and one obsolete document. Other files under <code>docs</code> stay in place.</p>
        </section>
        <section id="delete-repository"><h2>Delete an entire repository</h2>
          <p>For whole-repository deletion, open Manage files, select the repository, and find the Delete repository section. Choose Authorize repository deletion if prompted. Choose Delete repository…, enter the full owner/repository name and confirm with Delete forever. This removes the entire repository and requires separate GitHub authorization.</p>
        </section>
      </>}
      <GuideQuestions questions={guide.questions} />
      <nav aria-label="Next steps" id="next-steps" className="doc-next">
        <h2>Next steps</h2>
        <Link to="/">Open ZiptoGit<ArrowRight size={16} aria-hidden="true" /></Link>
        <Link to="/faq">Upload limits and permissions<ArrowRight size={16} aria-hidden="true" /></Link>
        {name !== "zip" ? <Link to={guides.zip.path}>ZIP upload walkthrough<ArrowRight size={16} aria-hidden="true" /></Link> : <Link to={guides.phone.path}>Android and iPhone upload steps<ArrowRight size={16} aria-hidden="true" /></Link>}
      </nav>
    </DocumentPage>
  );
}

function LegacyDeleteGuide() {
  const { search, hash } = useLocation();
  return <Navigate replace to={guides.bulk.path + search + hash} />;
}

function FAQPage() {
  const sections: SectionLink[] = faqQuestions.map((faq, i) => [`question-${i + 1}`, faq.q]);
  return (
    <DocumentPage title="Frequently asked questions" sections={sections}>
      {faqQuestions.map((faq, i) => (
        <section key={faq.q} id={sections[i][0]} className="faq-entry">
          <h2>{faq.q}</h2>
          <p>{faq.a}{faq.link && <> <a href={faq.link}>{faq.label}</a></>}{faq.sourceLink && <> <a href={SOURCE_REPO_URL + "/blob/main/server.ts"}>Read the session and upload code.</a></>}</p>
        </section>
      ))}
    </DocumentPage>
  );
}

function NotFoundPage() {
  return (
    <DocumentPage title="Page not found" intro="The address may have changed, or the link may be incorrect.">
      <Link to="/" className="doc-button">Go to homepage <ArrowRight size={17} aria-hidden="true" /></Link>
    </DocumentPage>
  );
}

// --- Main App / Router --- //
// The routes on their own, so the prerender step (src/entry-server.tsx) can
// render them inside a StaticRouter while the browser uses BrowserRouter.
export function AppRoutes({ Uploader }: { Uploader: ComponentType }) {
  return (
    <Routes>
      <Route path="/" element={<HomeLayout Uploader={Uploader} />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      {(Object.keys(guides) as (keyof typeof guides)[]).map((name) => (
        <Route key={name} path={guides[name].path} element={<WorkflowGuide name={name} />} />
      ))}
      <Route path="/delete-multiple-files-on-github" element={<LegacyDeleteGuide />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/faq" element={<FAQPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App({ Uploader }: { Uploader: ComponentType }) {
  return (
    <BrowserRouter>
      <RouteEffects />
      <AppRoutes Uploader={Uploader} />
    </BrowserRouter>
  );
}
