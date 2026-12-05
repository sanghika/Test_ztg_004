import { useState, useLayoutEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import type { BootstrapData } from "./lib/github";
import { trackEvent } from "./lib/analytics";
import { prefetchAuthUrl, takeAuthUrl, takeDeleteAuthorizationUrl } from "./lib/authUrl";
import { readSessionFlag, clearSessionFlag, sessionPending, endSessionPending } from "./lib/session";
import { homeQuestions, homeSteps } from "./guideContent";
import { GuideLinks, GuideQuestions } from "./components/GuideSections";
import { HOME_HEADING } from "./routes";
import { SECRET_SCAN_NOTE } from "./lib/uploadLimits";
import {
  ArrowDown, ArrowRight, FileArchive, FolderGit2, GitCommitHorizontal,
  Github, Loader2, ShieldCheck,
} from "lucide-react";
import { Alert } from "./components/ui";

const workflow = [
  { title: "Connect GitHub", Icon: FolderGit2 },
  { title: "Select your ZIP", Icon: FileArchive },
  { title: "Review & commit", Icon: GitCommitHorizontal },
];

function ArchiveFigure() {
  return (
    <figure className="archive-figure">
      <div className="archive-plate">
        <div className="archive-plate-heading" aria-hidden="true">Archive cutaway</div>
        <img
          src="/archive-cutaway.webp"
          alt="An unzipped archive opens into layers of project files."
          srcSet="/archive-cutaway-640.webp 640w, /archive-cutaway.webp 1200w"
          sizes="(max-width: 52rem) 100vw, (max-width: 85rem) 51vw, 685px"
          width="1200"
          height="960"
          loading="lazy"
        />
      </div>
      <figcaption className="archive-caption">
        <span><FileArchive aria-hidden="true" size={16} /> Local ZIP</span>
        <span className="archive-connector" aria-hidden="true"><ArrowRight size={17} /></span>
        <span><GitCommitHorizontal aria-hidden="true" size={17} /> GitHub commit</span>
      </figcaption>
    </figure>
  );
}

function OperationsManual() {
  return (
    <section className="operations-manual" aria-labelledby="manual-heading" id="instructions">
      <div className="manual-intro">
        <h2 id="manual-heading">Operations manual</h2>
        <p>How to commit your extracted files</p>
      </div>
      <ol className="manual-steps" aria-label="How to commit your extracted files">
        {homeSteps.map((step, index) => {
          const { title, Icon } = workflow[index] ?? { title: "Next step", Icon: ArrowRight };
          return (
            <li key={step}>
              <div className="manual-step-lead">
                <span className="manual-index" aria-hidden="true">0{index + 1}</span>
                <Icon size={24} strokeWidth={1.65} aria-hidden="true" />
              </div>
              <h3>{title}</h3>
              <p>{step}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function ZipUploader() {
  const [account, setAccount] = useState<{
    Dashboard: typeof import("./Dashboard").default;
    data: BootstrapData;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Start with the signed-out card so hydration matches the prerendered HTML.
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);
  const [accountLoadFailed, setAccountLoadFailed] = useState(false);
  const checkAtMount = useRef<boolean | null>(null);
  const accountRequestId = useRef(0);
  const oauthPopup = useRef<{ window: Window; deletion: boolean } | null>(null);
  const [deleteAuthorizationError, setDeleteAuthorizationError] = useState<string | null>(null);

  const loadAccount = useCallback(async (refreshPermissions = false) => {
    const id = ++accountRequestId.current;
    if (!refreshPermissions) {
      setAccount(null);
      setIsCheckingAuth(true);
    }
    setErrorMsg(null);
    setAccountLoadFailed(false);
    // Switch from the head script's pending state to React's loading state.
    endSessionPending();

    try {
      const { default: Dashboard, fetchBootstrap } = await import("./Dashboard");
      if (id !== accountRequestId.current) return;
      const data = await fetchBootstrap();
      if (id === accountRequestId.current) setAccount({ Dashboard, data });
    } catch (err) {
      if (id !== accountRequestId.current) return;
      if ((err as { status?: number })?.status === 401) {
        clearSessionFlag();
        setAccount(null);
      } else if (refreshPermissions) {
        setDeleteAuthorizationError("Couldn’t refresh GitHub permissions. Reload the page to check them.");
      } else {
        setAccountLoadFailed(true);
      }
    } finally {
      if (id === accountRequestId.current) setIsCheckingAuth(false);
    }
  }, []);

  useLayoutEffect(() => {
    // Preserve the head script's verdict if a fast 401 already cleared the
    // cookie, including when Strict Mode runs this effect twice.
    checkAtMount.current ??= sessionPending() || readSessionFlag();
    if (checkAtMount.current) void loadAccount();

    const handleMessage = (event: MessageEvent) => {
      // The server validates OAuth state before posting this notification.
      const popup = oauthPopup.current;
      if (popup && event.source === popup.window && event.origin === window.location.origin && event.data?.type === "OAUTH_AUTH_SUCCESS") {
        oauthPopup.current = null;
        void loadAccount(popup.deletion);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      accountRequestId.current += 1;
      window.removeEventListener("message", handleMessage);
    };
  }, [loadAccount]);

  const openGitHub = useCallback(async (deletion = false) => {
    const showError = deletion ? setDeleteAuthorizationError : setErrorMsg;
    // Open the popup synchronously, on the click itself — some browsers
    // (notably Safari/iOS) only treat window.open as user-initiated if it
    // happens with no `await` in between, or it gets silently blocked with
    // no error. We open a blank popup now and point it at the real URL once
    // we have it, instead of awaiting the fetch first and opening after.
    const authWindow = window.open("", "_blank", "width=600,height=700");
    if (!authWindow) {
      showError("Please allow popups to authorize access with GitHub.");
      return;
    }
    oauthPopup.current?.window.close();
    const popup = { window: authWindow, deletion };
    oauthPopup.current = popup;
    try {
      if (!deletion) trackEvent("connect_github_initiated");
      showError(null);
      // The OAuth `state` value is generated and validated entirely
      // server-side (bound to a signed, HttpOnly cookie) — see /api/auth/url
      // and /auth/callback in server.ts. takeAuthUrl() hands back the URL that
      // the button prefetched on hover/focus/touch (src/lib/authUrl.ts), so
      // usually there is nothing left to wait for; otherwise it fetches now.
      const url = await (deletion ? takeDeleteAuthorizationUrl() : takeAuthUrl());
      if (oauthPopup.current === popup && !authWindow.closed) authWindow.location.href = url;
    } catch {
      if (oauthPopup.current === popup) {
        oauthPopup.current = null;
        showError("Couldn’t open GitHub authorization. Try again.");
      }
      authWindow.close();
    }
  }, []);

  if (account) {
    const { Dashboard, data } = account;
    return (
      <Dashboard
        account={data}
        onAuthorizeDelete={() => openGitHub(true)}
        deleteAuthorizationError={deleteAuthorizationError}
        onDisconnect={() => {
          oauthPopup.current?.window.close();
          oauthPopup.current = null;
          accountRequestId.current += 1;
          setDeleteAuthorizationError(null);
          setAccount(null);
        }}
      />
    );
  }

  return (
    <div
      data-auth-card
      data-auth-loading={isCheckingAuth ? "" : undefined}
      className="landing-page"
    >
      {isCheckingAuth ? (
        <div className="landing-account-state" role="status">
          <Loader2 aria-hidden="true" size={24} className="animate-spin" />
          <span>Loading your GitHub account…</span>
        </div>
      ) : accountLoadFailed ? (
        <div className="landing-account-state">
          <h1>Couldn’t load your GitHub account</h1>
          <p role="status">Try loading your account again to reopen the dashboard.</p>
          <button type="button" onClick={() => loadAccount()} className="landing-connect">
            Retry loading account <ArrowRight aria-hidden="true" size={18} />
          </button>
        </div>
      ) : (
        <div data-signed-out>
          <section className="landing-hero" aria-labelledby="upload-heading">
            <div className="landing-intro">
              <p className="landing-flow">
                ZIP <ArrowRight aria-hidden="true" /> Extract <ArrowRight aria-hidden="true" /> Commit
              </p>
              <h1 id="upload-heading">{HOME_HEADING}</h1>
              <p className="landing-description">
                ZiptoGit commits the files inside a ZIP to GitHub from your phone or computer. Choose a new or existing repository. ZiptoGit keeps the folder structure and writes a multi-file commit without the Git CLI.
              </p>
              <div className="landing-actions">
                <button
                  type="button"
                  onClick={() => openGitHub()}
                  onPointerEnter={prefetchAuthUrl}
                  onPointerDown={prefetchAuthUrl}
                  onFocus={prefetchAuthUrl}
                  className="landing-connect"
                >
                  <Github size={21} aria-hidden="true" /> Connect GitHub <ArrowRight aria-hidden="true" size={18} />
                </button>
                <a className="landing-how-link" href="#instructions">How it works <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
              {errorMsg && <Alert variant="error" className="mt-3">{errorMsg}</Alert>}
            </div>
            <ArchiveFigure />
          </section>
          <OperationsManual />
          <div className="landing-reference">
            <section aria-labelledby="guide-index">
              <h2 id="guide-index">Workflow guides</h2>
              <GuideLinks />
            </section>
            <GuideQuestions questions={homeQuestions} />
          </div>
          <aside className="landing-permissions" aria-labelledby="scan-heading">
            <ShieldCheck size={21} aria-hidden="true" />
            <div>
              <h2 id="scan-heading">Before you push</h2>
              <p>{SECRET_SCAN_NOTE} <Link to="/faq">See which GitHub permissions we request.</Link></p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
