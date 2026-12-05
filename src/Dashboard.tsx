import { Component, useState, useEffect, useLayoutEffect, useMemo, useRef, useId, lazy, Suspense } from "react";
import { fetchRepositories, type BootstrapData, type RepoSummary, warmZipExtractor, extractZip, extractFolder, filesFromDataTransferItems, uploadToGitHub, ExtractedFile, fetchRepoTree, deleteRepoPaths, deleteRepository, createRepository, logout as apiLogout, RepoTreeEntry } from "./lib/github";
import { analyticsErrorKind, trackEvent } from "./lib/analytics";
import { mergeRepos } from "./lib/repos";
import { MAX_TOTAL_UPLOAD_BYTES, SECRET_SCAN_NOTE } from "./lib/uploadLimits";
import type { SanitizeReport } from "./lib/secretScanner";
import { avatarSrc, AVATAR_PX } from "./lib/avatar";
import { Alert, useMediaQuery } from "./components/ui";
import { ArrowUpRight, Check, CheckCircle, ChevronDown, ExternalLink, FileArchive, Folder, FolderOpen, GitCommitHorizontal, Globe, Loader2, Lock, LogOut, Plus, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import "./workspace.css";

export { fetchBootstrap } from "./lib/github";

// Load the scanner on Push and the file tree when Manage files opens.
const loadSecretScanner = () => import("./lib/secretScanner");
const loadRepoFileTree = () => import("./components/RepoFileTree");
const RepoFileTree = lazy(loadRepoFileTree);

class RepoFileTreeErrorBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert variant="error" className="mb-3">
        <p>Couldn’t open the file list.</p>
        <button type="button" className="mt-2 inline-flex min-h-11 items-center underline" onClick={() => window.location.reload()}>
          Reload page
        </button>
      </Alert>
    );
  }
}

type UploadSource = { kind: "zip" | "folder"; name: string };

const REPOSITORY_SEARCH_THRESHOLD = 20;

// Suggest a name based on the repositories loaded in the picker.
function suggestRepoName(existingRepos: RepoSummary[]): string {
  const takenNames = new Set(existingRepos.map((repo) => repo.name.toLowerCase()));
  let i = 1;
  while (takenNames.has(`ziptogit.in_new${i}`.toLowerCase())) i++;
  return `ziptogit.in_new${i}`;
}

// GitHub repo names allow letters, numbers, '.', '-', '_' only.
const REPO_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;

function githubRepositoryUrl(fullName: string): string | undefined {
  const [owner, repo, extra] = fullName.split("/");
  if (!owner || !repo || extra !== undefined ||
      !/^[A-Za-z0-9-]+$/.test(owner) || !REPO_NAME_PATTERN.test(repo) ||
      repo === "." || repo === "..") {
    return undefined;
  }
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

const VIEWS = [
  { id: "push", label: "Push files", icon: Upload },
  { id: "manage", label: "Manage files", icon: FolderOpen },
] as const;

function CancelButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="ws-button">Cancel</button>;
}

export default function Dashboard({
  account,
  onDisconnect,
  onAuthorizeDelete,
  deleteAuthorizationError,
}: {
  account: BootstrapData;
  onDisconnect: () => void;
  onAuthorizeDelete: () => void;
  deleteAuthorizationError: string | null;
}) {
  const { user, repos: firstPage, nextPage, canDeleteRepository } = account;
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [repos, setRepos] = useState(firstPage);
  const [nextRepoPage, setNextRepoPage] = useState(nextPage);
  const [isLoadingMoreRepos, setIsLoadingMoreRepos] = useState(false);
  const [repoListError, setRepoListError] = useState<string | null>(null);
  const repoPageRequest = useRef<AbortController | null>(null);
  const [selectedRepoFullId, setSelectedRepoFullId] = useState(firstPage.length === 1 && nextPage === null ? firstPage[0].full_name : "");
  const [repoSearch, setRepoSearch] = useState("");
  // The default branch comes with the repository list, and passing it to the
  // file-tree request saves the server two GitHub round trips. A ref, so the
  // tree effect reads the current list without re-running every time another
  // page of repositories arrives.
  const reposRef = useRef(repos);
  reposRef.current = repos;
  const defaultBranchOf = (fullName: string): string | undefined =>
    reposRef.current.find((repo) => repo.full_name === fullName)?.default_branch || undefined;

  // --- Create a new repository directly from the dropdown --- //
  const [isCreatingRepo, setIsCreatingRepo] = useState(false);
  const [newRepoName, setNewRepoName] = useState("");
  const [newRepoIsPrivate, setNewRepoIsPrivate] = useState(false); // defaults to public
  const [isSubmittingNewRepo, setIsSubmittingNewRepo] = useState(false);
  const [repoNameError, setRepoNameError] = useState<string | null>(null);
  const [createRepoErrorMsg, setCreateRepoErrorMsg] = useState<string | null>(null);

  // Tracks whichever source is currently loaded — a ZIP file or a picked/dropped
  // folder — since both feed the same extractedFiles pipeline below.
  const [selectedSource, setSelectedSource] = useState<UploadSource | null>(null);
  const sourceVersion = useRef(0);
  const sourceRead = useRef<AbortController | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [extractedFiles, setExtractedFiles] = useState<ExtractedFile[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingName, setExtractingName] = useState("");

  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState("");
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
  // What the success panel shows after a push (counts + commit), and any push-specific error.
  const [pushResult, setPushResult] = useState<{
    repo: string; fileCount: number; skipped: number; redacted: number; commitSha?: string; commitUrl?: string;
  } | null>(null);
  const [pushErrorMsg, setPushErrorMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secretWarningMsg, setSecretWarningMsg] = useState<string | null>(null);
  const [pendingScan, setPendingScan] = useState<{ sanitized: ExtractedFile[]; report: SanitizeReport } | null>(null);

  // --- File/folder deletion (manage existing repo contents) --- //
  const [view, setView] = useState<"push" | "manage">("push");
  const [treeReloadKey, setTreeReloadKey] = useState(0);
  const [repoTree, setRepoTree] = useState<RepoTreeEntry[]>([]);
  // GitHub cuts the file list off for very large repositories; then the tree
  // shown is only part of the repository.
  const [treeTruncated, setTreeTruncated] = useState(false);
  const [isLoadingTree, setIsLoadingTree] = useState(false);
  const [treeErrorMsg, setTreeErrorMsg] = useState<string | null>(null);
  const [selectedDeletePaths, setSelectedDeletePaths] = useState<Set<string>>(new Set());
  const [deletingFrom, setDeletingFrom] = useState<string | null>(null);
  const isDeleting = deletingFrom !== null;
  const [deleteStatusMsg, setDeleteStatusMsg] = useState("");
  const [deleteSuccessMsg, setDeleteSuccessMsg] = useState<string | null>(null);

  // --- Delete entire repository (danger zone) --- //
  const [showDeleteRepoConfirm, setShowDeleteRepoConfirm] = useState(false);
  const [deleteRepoConfirmText, setDeleteRepoConfirmText] = useState("");
  const [isDeletingRepo, setIsDeletingRepo] = useState(false);
  const [deleteRepoErrorMsg, setDeleteRepoErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const repoSelectRef = useRef<HTMLSelectElement>(null);
  const newRepoNameRef = useRef<HTMLInputElement>(null);
  const deleteRepoTriggerRef = useRef<HTMLButtonElement>(null);
  const deleteRepoInputRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<"name" | "picker" | "delete-input" | "delete-trigger" | null>(null);

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === "name") newRepoNameRef.current?.focus();
    if (target === "picker") repoSelectRef.current?.focus();
    if (target === "delete-input") deleteRepoInputRef.current?.focus();
    if (target === "delete-trigger") deleteRepoTriggerRef.current?.focus();
  }, [isCreatingRepo, showDeleteRepoConfirm]);

  // Ids that tie visible labels to their controls and regions.
  const repoSelectId = useId();
  const repoLabelId = useId();
  const filesLabelId = useId();
  const newRepoNameId = useId();
  const repoNameErrorId = useId();
  const repoSearchId = useId();
  const repoSearchStatusId = useId();
  const deleteConfirmHintId = useId();

  const canLoadMoreRepos = !isLoadingMoreRepos && !isUploading && !isCreatingRepo && !isSubmittingNewRepo && !isDeletingRepo;
  const loadMoreRepos = async () => {
    if (nextRepoPage === null || !canLoadMoreRepos || repoPageRequest.current) return;
    const request = new AbortController();
    repoPageRequest.current = request;
    setIsLoadingMoreRepos(true);
    setRepoListError(null);
    try {
      const result = await fetchRepositories(nextRepoPage, request.signal);
      if (request.signal.aborted) return;
      setRepos((prev) => mergeRepos(prev, result.repos));
      setNextRepoPage(result.nextPage);
    } catch (err) {
      if (request.signal.aborted) return;
      console.error(err);
      setRepoListError("Could not load more repositories. Try again.");
    } finally {
      if (repoPageRequest.current === request) {
        repoPageRequest.current = null;
        setIsLoadingMoreRepos(false);
      }
    }
  };

  useEffect(() => () => {
    sourceVersion.current++;
    sourceRead.current?.abort();
    repoPageRequest.current?.abort();
    repoPageRequest.current = null;
  }, []);

  const clearPushResult = () => {
    setPushResult(null);
    setPushErrorMsg(null);
    setSecretWarningMsg(null);
    setPendingScan(null);
  };

  // Resets everything tied to "which repo is selected" — shared by both the
  // normal repo-switch path and the newly-created-repo path so they can't
  // drift out of sync with each other.
  const resetRepoScopedState = () => {
    clearPushResult();
    setRepoTree([]);
    setTreeTruncated(false);
    setSelectedDeletePaths(new Set());
    setDeleteSuccessMsg(null);
    setTreeErrorMsg(null);
    setShowDeleteRepoConfirm(false);
    setDeleteRepoConfirmText("");
    setDeleteRepoErrorMsg(null);
  };

  const openCreateRepo = () => {
    setCreateRepoErrorMsg(null);
    setRepoNameError(null);
    setNewRepoName(suggestRepoName(repos));
    setNewRepoIsPrivate(false);
    pendingFocus.current = "name";
    setIsCreatingRepo(true);
    resetRepoScopedState();
  };

  const handleRepoSelectChange = (value: string) => {
    setSelectedRepoFullId(value);
    resetRepoScopedState();
  };

  const handleCancelCreateRepo = () => {
    pendingFocus.current = "picker";
    setIsCreatingRepo(false);
  };

  const handleCreateRepo = async () => {
    if (isSubmittingNewRepo) return;
    const name = newRepoName.trim();
    setCreateRepoErrorMsg(null);
    if (!name) {
      setRepoNameError("Please enter a repository name.");
      return;
    }
    if (!REPO_NAME_PATTERN.test(name)) {
      setRepoNameError("Repository names can only contain letters, numbers, periods, hyphens and underscores.");
      return;
    }
    setIsSubmittingNewRepo(true);
    setRepoNameError(null);
    try {
      const repo = await createRepository(name, newRepoIsPrivate);
      trackEvent("repo_created", { is_private: newRepoIsPrivate });
      setRepos((prev) => mergeRepos([repo], prev));
      setRepoSearch("");
      setSelectedRepoFullId(repo.full_name);
      pendingFocus.current = "picker";
      resetRepoScopedState();
      setIsCreatingRepo(false);
    } catch (err: any) {
      setCreateRepoErrorMsg(err.message || "Failed to create the repository.");
    } finally {
      setIsSubmittingNewRepo(false);
    }
  };

  const logout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutFailed(false);
    try {
      await apiLogout();
      onDisconnect();
    } catch {
      setLogoutFailed(true);
    } finally {
      setIsLoggingOut(false);
    }
  };

  const extractSource = async (
    source: UploadSource,
    read: (onProgress: (path: string) => void, signal: AbortSignal) => Promise<ExtractedFile[]>
  ) => {
    const version = ++sourceVersion.current;
    sourceRead.current?.abort();
    const controller = new AbortController();
    sourceRead.current = controller;
    setSelectedSource(source);
    setExtractedFiles([]);
    setErrorMsg(null);
    clearPushResult();
    setIsExtracting(true);
    setExtractingName("");

    let nextUpdate = 0;
    const onProgress = (path: string) => {
      const now = performance.now();
      if (sourceVersion.current !== version || now < nextUpdate) return;
      setExtractingName(path);
      nextUpdate = now + 100;
    };
    try {
      const files = await read(onProgress, controller.signal);
      if (sourceVersion.current === version) setExtractedFiles(files);
    } catch (err) {
      if (sourceVersion.current !== version) return;
      console.error(err);
      const fallback = source.kind === "zip" ? "Failed to extract ZIP." : "Failed to read the selected folder.";
      setErrorMsg(err instanceof Error && err.message ? err.message : fallback);
      setSelectedSource(null);
    } finally {
      if (sourceVersion.current === version) {
        sourceRead.current = null;
        setIsExtracting(false);
      }
    }
  };

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    const zipMime = file.type === "application/zip" || file.type === "application/x-zip-compressed";
    if (!zipMime && !file.name.toLowerCase().endsWith(".zip")) {
      setErrorMsg("Please select a valid ZIP file.");
      return;
    }
    trackEvent("zip_uploaded", { size_bytes: file.size });
    await extractSource({ kind: "zip", name: file.name }, (progress, signal) => extractZip(file, progress, signal));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // Reset input to allow selecting the same file again
    await processFile(file);
  };

  const handleFolderChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    const files = fileList ? Array.from(fileList) : [];
    e.target.value = ''; // Reset input to allow selecting the same folder again
    if (files.length === 0) return;
    // webkitRelativePath looks like "my-project/src/App.tsx" — take the
    // first segment as the folder's display name.
    const folderName = (files[0].webkitRelativePath || files[0].name).split("/")[0];
    const entries = files.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
    trackEvent("folder_uploaded", { file_count: entries.length });
    await extractSource({ kind: "folder", name: folderName }, (progress, signal) => extractFolder(entries, progress, signal));
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isDraggingFile) return;
    setIsDraggingFile(true);
    // Some browsers expose only the MIME type until drop. An untyped ZIP
    // still starts extraction normally once the file is available.
    if (Array.from(e.dataTransfer.items).some(item =>
      item.kind === "file" && (item.type === "application/zip" || item.type === "application/x-zip-compressed")
    )) warmZipExtractor();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Only clear once the pointer actually leaves the drop zone, not when it
    // crosses into a child element (which also fires dragleave on the parent).
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);

    // A dropped folder arrives as a single DataTransferItem whose entry is a
    // directory — detect that first and walk it recursively. Otherwise fall
    // back to the plain file (ZIP) path, same as before.
    const item = e.dataTransfer.items?.[0];
    const entry = item?.kind === "file" ? item.webkitGetAsEntry?.() : null;
    if (entry && entry.isDirectory) {
      const items = e.dataTransfer.items;
      await extractSource({ kind: "folder", name: entry.name }, async (progress, signal) => {
        const files = await filesFromDataTransferItems(items, signal);
        signal.throwIfAborted();
        if (files.length) trackEvent("folder_uploaded", { file_count: files.length });
        return extractFolder(files, progress, signal);
      });
      return;
    }

    const file = e.dataTransfer.files?.[0];
    await processFile(file);
  };

  const handleUpload = async () => {
    if (isUploading || !selectedRepoFullId || !selectedSource || isExtracting || extractedFiles.length === 0 || isCreatingRepo) return;

    // If it was already successful, open the link instead
    if (pushResult) {
      const repoUrl = githubRepositoryUrl(pushResult.repo);
      if (repoUrl) window.open(repoUrl, "_blank", "noopener,noreferrer");
      return;
    }

    setIsUploading(true);
    setPushErrorMsg(null);
    setUploadStatusMsg(pendingScan ? "Starting upload…" : "Checking files…");
    setUploadProgress({ current: 0, total: 0 });
    const [owner, repo] = selectedRepoFullId.split("/");
    const version = sourceVersion.current;

    let scan = pendingScan;
    if (!scan) {
      try {
        const { sanitizeFiles } = await loadSecretScanner();
        scan = await sanitizeFiles(extractedFiles);
      } catch (err) {
        console.error("Could not scan files:", err);
        setPushErrorMsg("Could not check your files. Refresh the page and try again.");
        setIsUploading(false);
        return;
      }
      if (version !== sourceVersion.current) {
        setIsUploading(false);
        return;
      }
      const { report } = scan;
      const parts: string[] = [];
      if (report.skippedFiles.length > 0) {
        parts.push(`Excluded ${report.skippedFiles.length} sensitive file(s) (${report.skippedFiles.join(", ")})`);
      }
      if (report.redactedFiles.length > 0) {
        parts.push(`Redacted common secrets in ${report.redactedFiles.length} file(s)`);
      }
      setSecretWarningMsg(parts.length ? parts.join(" · ") : null);
      if (report.skippedFiles.length > 0 || report.redactedFiles.length > 0) {
        trackEvent("secrets_sanitized", {
          skipped_count: report.skippedFiles.length,
          redacted_count: report.redactedFiles.length,
        });
      }
      if (scan.sanitized.length === 0) {
        setPushErrorMsg("Every file was excluded. Choose a ZIP or folder with files you can push.");
        setIsUploading(false);
        return;
      }
      if (report.unscannedFiles.length > 0) {
        setPendingScan(scan);
        setIsUploading(false);
        return;
      }
    }

    const { sanitized: filesToUpload, report } = scan;
    try {
      const commit = await uploadToGitHub(
        owner,
        repo,
        filesToUpload,
        "Upload files via ZiptoGit",
        (status, current, total) => {
          setUploadStatusMsg(status);
          setUploadProgress({ current, total });
        }
      );
      setPushResult({
        repo: selectedRepoFullId,
        fileCount: filesToUpload.length,
        skipped: report.skippedFiles.length,
        redacted: report.redactedFiles.length,
        commitSha: typeof commit?.sha === "string" ? commit.sha.slice(0, 7) : undefined,
        commitUrl:
          typeof commit?.html_url === "string" && commit.html_url.startsWith("https://github.com/")
            ? commit.html_url
            : undefined,
      });
      setPendingScan(null);
      trackEvent("push_successful", { files_count: filesToUpload.length });
    } catch (err: any) {
      console.error("Upload error details:", err);
      const apiErrorMsg = err.response?.data?.message;
      setPushErrorMsg(apiErrorMsg ? `GitHub API Error: ${apiErrorMsg}` : (err.message || "An error occurred during upload."));
      trackEvent("push_failed", { error_kind: analyticsErrorKind(err) });
    } finally {
      setIsUploading(false);
    }
  };

  // --- Manage (delete) existing repo files/folders --- //
  const managedRepo = view === "manage" && !isCreatingRepo ? selectedRepoFullId : "";
  const managedRepoRef = useRef("");
  useLayoutEffect(() => {
    managedRepoRef.current = managedRepo;
    setDeleteSuccessMsg(null);
    return () => { managedRepoRef.current = ""; };
  }, [managedRepo]);

  // The tree loads whenever the manage view is open for a repo (and again on
  // "Try again"). The cancelled flag drops a stale response if the repo or view
  // changes mid-request.
  useEffect(() => {
    if (view !== "manage" || !selectedRepoFullId || isCreatingRepo) return;
    let cancelled = false;
    setIsLoadingTree(true);
    setTreeErrorMsg(null);
    setSelectedDeletePaths(new Set());
    setShowDeleteRepoConfirm(false);
    setDeleteRepoConfirmText("");
    setDeleteRepoErrorMsg(null);
    const [owner, repo] = selectedRepoFullId.split("/");
    // Fetch the tree component while the file list is in flight.
    loadRepoFileTree().catch(() => {});
    fetchRepoTree(owner, repo, defaultBranchOf(selectedRepoFullId))
      .then(({ tree, truncated }) => {
        if (cancelled) return;
        setRepoTree(tree);
        setTreeTruncated(!!truncated);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error(err);
        setTreeErrorMsg(err.message || "Failed to load repository files.");
        setRepoTree([]);
        setTreeTruncated(false);
      })
      .finally(() => { if (!cancelled) setIsLoadingTree(false); });
    return () => { cancelled = true; };
  }, [view, selectedRepoFullId, isCreatingRepo, treeReloadKey]);

  const handleDeleteSelected = async () => {
    if (isDeleting || !selectedRepoFullId || selectedDeletePaths.size === 0) return;
    const [owner, repo] = selectedRepoFullId.split("/");
    const pathsArray: string[] = Array.from(selectedDeletePaths);

    setDeletingFrom(selectedRepoFullId);
    setTreeErrorMsg(null);
    setDeleteSuccessMsg(null);
    try {
      await deleteRepoPaths(
        owner,
        repo,
        pathsArray,
        `Delete ${pathsArray.length} item(s) via ZiptoGit`,
        (status) => setDeleteStatusMsg(status)
      );
      trackEvent("repo_files_deleted", { count: pathsArray.length });
      if (managedRepoRef.current === selectedRepoFullId) {
        setDeleteSuccessMsg(`Deleted ${pathsArray.length} item(s) successfully.`);
        setSelectedDeletePaths(new Set());
        setIsLoadingTree(true);
        // Let the tree effect own the refresh, including cancellation on navigation.
        setTreeReloadKey((key) => key + 1);
      }
    } catch (err: any) {
      console.error("Delete error details:", err);
      if (managedRepoRef.current === selectedRepoFullId) {
        setTreeErrorMsg(err.message || "Failed to delete selected items.");
      }
      trackEvent("repo_files_delete_failed", { error_kind: analyticsErrorKind(err) });
    } finally {
      setDeletingFrom(null);
      setDeleteStatusMsg("");
    }
  };

  const canConfirmDeleteRepo = canDeleteRepository && !!selectedRepoFullId
    && deleteRepoConfirmText === selectedRepoFullId
    && !isDeletingRepo
    && !isUploading
    && !isLoadingMoreRepos;

  const handleDeleteRepo = async () => {
    if (!canConfirmDeleteRepo || repoPageRequest.current) return;
    const [owner, repo] = selectedRepoFullId.split("/");

    setIsDeletingRepo(true);
    setDeleteRepoErrorMsg(null);
    try {
      await deleteRepository(owner, repo);
      trackEvent("repo_deleted");
      // Deleting an item can move an unseen repository onto the last loaded
      // page. Revisit that boundary on the next click and deduplicate by ID.
      setNextRepoPage((page) => page === null ? null : Math.max(1, page - 1));
      setRepos((prev) => prev.filter((entry) => entry.full_name !== selectedRepoFullId));
      setSelectedRepoFullId("");
      setShowDeleteRepoConfirm(false);
      setDeleteRepoConfirmText("");
      setRepoTree([]);
      setSelectedDeletePaths(new Set());
    } catch (err: any) {
      console.error("Delete repo error details:", err);
      setDeleteRepoErrorMsg(err.message || "Failed to delete repository.");
      trackEvent("repo_delete_failed", { error_kind: analyticsErrorKind(err) });
    } finally {
      setIsDeletingRepo(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Derived state for the three-step push flow
  // ---------------------------------------------------------------------------
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const repoReady = !!selectedRepoFullId && !isCreatingRepo;
  const viewTitle = VIEWS.find((v) => v.id === view)!.label;
  const pushPct =
    uploadProgress.total > 0 ? Math.min(100, Math.round((uploadProgress.current / uploadProgress.total) * 100)) : undefined;

  // Why the main button is disabled, in words, so it is never a dead end.
  const pushBlocker = isUploading
    ? null
    : isCreatingRepo
      ? "Create the new repository first, or pick an existing one."
      : !selectedRepoFullId && !selectedSource
        ? "Select a repository and add your files to continue."
        : !selectedRepoFullId
          ? "Select a repository to continue."
          : !selectedSource
            ? "Add your files to continue."
            : isExtracting
              ? "Reading your files…"
              : extractedFiles.length === 0
                ? "No files found. Remove this and add a different ZIP or folder."
                : null;

  const clearSource = () => {
    sourceVersion.current++;
    sourceRead.current?.abort();
    sourceRead.current = null;
    setIsExtracting(false);
    clearPushResult();
    setSelectedSource(null);
    setExtractedFiles([]);
    setErrorMsg(null);
  };

  const errorAlert = (msg: string) => <Alert variant="error" className="mt-3">{msg}</Alert>;

  const showRepoSearch = repos.length >= REPOSITORY_SEARCH_THRESHOLD || nextRepoPage !== null;
  const repoQuery = repoSearch.trim().toLowerCase();
  const matchingRepos = useMemo(
    () => repos.filter((repo) => repo.full_name.toLowerCase().includes(repoQuery)),
    [repos, repoQuery]
  );
  const selectedOutsideSearch = selectedRepoFullId !== "" && !matchingRepos.some((repo) => repo.full_name === selectedRepoFullId);
  const repoPickerDisabled = isUploading || isDeletingRepo || isCreatingRepo;

  const destination = (
    <section className="ws-section" aria-labelledby={repoLabelId}>
      <h2 className="ws-section-title"><label id={repoLabelId} htmlFor={repoSelectId}>Repository</label></h2>
      {showRepoSearch && !isCreatingRepo && (
        <div className="ws-search">
          <label htmlFor={repoSearchId} className="ws-field-label">Search loaded repositories</label>
          <input
            id={repoSearchId}
            type="search"
            value={repoSearch}
            disabled={repoPickerDisabled}
            onChange={(event) => setRepoSearch(event.target.value)}
            aria-controls={repoSelectId}
            aria-describedby={repoSearchStatusId}
            className="ws-field"
          />
          <p id={repoSearchStatusId} role="status" className="ws-help">
            {repoQuery ? `${matchingRepos.length} matching of ${repos.length} loaded repositories.` : `${repos.length} repositories loaded.`}
          </p>
        </div>
      )}
      <div className="ws-destination">
        <div className="ws-select">
          <select
            ref={repoSelectRef}
            id={repoSelectId}
            aria-labelledby={repoLabelId}
            value={selectedRepoFullId}
            onChange={(e) => handleRepoSelectChange(e.target.value)}
            className="ws-field"
            disabled={repoPickerDisabled}
          >
            <option value="" disabled>Choose a repository…</option>
            {selectedOutsideSearch && <option value={selectedRepoFullId}>{selectedRepoFullId} (selected)</option>}
            {matchingRepos.map((repo) => (
              <option key={repo.id} value={repo.full_name}>{repo.full_name}</option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" size={16} />
        </div>
        {!isCreatingRepo && (
          <button type="button" onClick={openCreateRepo} disabled={repoPickerDisabled} className="ws-button">
            <Plus size={16} /> New repository
          </button>
        )}
      </div>
      {!isCreatingRepo && !repos.length && nextRepoPage === null && (
        <p className="ws-help">Create a repository to get started.</p>
      )}
      {!isCreatingRepo && nextRepoPage !== null && (
        <button type="button" onClick={loadMoreRepos} disabled={!canLoadMoreRepos}
          aria-controls={repoSelectId} aria-busy={isLoadingMoreRepos} className="ws-button ws-link">
          {isLoadingMoreRepos ? "Loading repositories…" : repoListError ? "Retry loading repositories" : "Load more repositories"}
        </button>
      )}
      {repoListError && errorAlert(repoListError)}
      {isCreatingRepo && (
        <div className="ws-create">
          <label htmlFor={newRepoNameId} className="ws-field-label">New repository name</label>
          <input id={newRepoNameId} ref={newRepoNameRef} type="text" className="ws-field"
            aria-invalid={repoNameError ? true : undefined}
            aria-describedby={repoNameError ? repoNameErrorId : undefined}
            value={newRepoName} disabled={isSubmittingNewRepo} placeholder="my-project"
            onChange={(event) => {
              setNewRepoName(event.target.value);
              setRepoNameError(null);
            }}
          />
          {repoNameError && <Alert variant="error" className="mt-2"><span id={repoNameErrorId}>{repoNameError}</span></Alert>}
          <div role="group" aria-label="Visibility" className="ws-visibility">
            <button type="button" onClick={() => setNewRepoIsPrivate(false)} aria-pressed={!newRepoIsPrivate}
              disabled={isSubmittingNewRepo} className="ws-button"><Globe size={16} /> Public</button>
            <button type="button" onClick={() => setNewRepoIsPrivate(true)} aria-pressed={newRepoIsPrivate}
              disabled={isSubmittingNewRepo} className="ws-button"><Lock size={16} /> Private</button>
          </div>
          {createRepoErrorMsg && <Alert variant="error" className="mb-3">{createRepoErrorMsg}</Alert>}
          <div className="ws-actions">
            <CancelButton onClick={handleCancelCreateRepo} disabled={isSubmittingNewRepo} />
            <button type="button" onClick={handleCreateRepo} disabled={isSubmittingNewRepo} className="ws-button ws-primary">
              {isSubmittingNewRepo ? <><Loader2 size={16} className="animate-spin" /> Creating…</> : <><Plus size={16} /> Create repository</>}
            </button>
          </div>
        </div>
      )}
    </section>
  );

  const staging = (
    <section className="ws-section" aria-labelledby={filesLabelId}>
      <h2 className="ws-section-title" id={filesLabelId}>File staging</h2>
      {!selectedSource ? (
        <div
          onClick={(event) => {
            // A programmatic click on either hidden file input bubbles here too.
            if (event.target instanceof HTMLInputElement) return;
            warmZipExtractor();
            fileInputRef.current?.click();
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`ws-dropzone${isDraggingFile ? " is-dragging" : ""}`}
        >
          <input type="file" accept=".zip,application/zip,application/x-zip-compressed" hidden ref={fileInputRef} onChange={handleFileChange} />
          <input type="file" hidden ref={folderInputRef} onChange={handleFolderChange}
            // @ts-ignore - non-standard but widely supported attributes
            webkitdirectory="" directory="" multiple />
          <div className="ws-drop-mark" aria-hidden="true"><FileArchive size={39} strokeWidth={1.35} /></div>
          <p className="ws-drop-title">{isDesktop ? "Drop a ZIP or folder here" : "Add your ZIP file"}</p>
          <p className="ws-drop-limit">Up to {MAX_TOTAL_UPLOAD_BYTES / (1024 * 1024)} MiB of extracted files</p>
          <div className="ws-source-actions">
            <button type="button" className="ws-button ws-ink-button"><Plus size={17} /> Choose ZIP file</button>
            {isDesktop && (
              <button type="button" onClick={(e) => {
                e.stopPropagation();
                folderInputRef.current?.click();
              }} className="ws-button ws-link">Select a folder</button>
            )}
          </div>
        </div>
      ) : (
        <div className="ws-staged">
          <div className="ws-source-head">
            <div className="ws-source-icon">{selectedSource.kind === "folder" ? <Folder /> : <FileArchive />}</div>
            <div className="ws-source-name">
              <p>{selectedSource.name}</p>
              <p role="status" className="ws-help" aria-live="polite">
                {isExtracting
                  ? `Reading ${extractingName || (selectedSource.kind === "folder" ? "folder" : "files")}…`
                  : `${extractedFiles.length} file${extractedFiles.length === 1 ? "" : "s"} ready`}
              </p>
            </div>
            <button type="button" aria-label="Remove selected files" disabled={isUploading}
              onClick={clearSource} className="ws-icon-button"><X size={18} /></button>
          </div>
          {!isExtracting && extractedFiles.length > 0 && (
            <details className="ws-file-preview">
              <summary>Preview file paths <ChevronDown size={16} /></summary>
              <ul aria-label="Staged file paths">
                {extractedFiles.slice(0, 20).map(({ path }, index) => <li key={index}>{path}</li>)}
              </ul>
              {extractedFiles.length > 20 && <p className="ws-help">Showing 20 of {extractedFiles.length} files.</p>}
            </details>
          )}
        </div>
      )}
      {errorMsg && errorAlert(errorMsg)}
    </section>
  );

  const pushedRepoUrl = pushResult && githubRepositoryUrl(pushResult.repo);
  const commitReview = (
    <section aria-label="Push files" className="ws-review">
      <div className="ws-review-heading"><GitCommitHorizontal aria-hidden="true" size={24} /><h2>Commit review</h2></div>
      {pushResult ? (
        <div className="ws-review-body">
          <div role="status" className="ws-success">
            <CheckCircle aria-hidden="true" size={22} />
            <div>
              <h3>Pushed {pushResult.fileCount} file{pushResult.fileCount === 1 ? "" : "s"} to {pushResult.repo}</h3>
              <p>{[
                pushResult.commitSha ? `Commit ${pushResult.commitSha}` : null,
                pushResult.skipped > 0 ? `${pushResult.skipped} sensitive file${pushResult.skipped === 1 ? "" : "s"} excluded` : null,
                pushResult.redacted > 0 ? `${pushResult.redacted} file${pushResult.redacted === 1 ? "" : "s"} redacted` : null,
              ].filter(Boolean).join(" · ") || "Your files are on GitHub."}</p>
            </div>
          </div>
          <div className="ws-success-actions">
            {pushedRepoUrl && <a href={pushedRepoUrl} target="_blank" rel="noopener noreferrer" className="ws-button ws-primary">
              View on GitHub <ExternalLink size={16} /></a>}
            {pushResult.commitUrl && <a href={pushResult.commitUrl} target="_blank" rel="noopener noreferrer" className="ws-button">
              View commit <ExternalLink size={16} /></a>}
            <button type="button" onClick={clearSource} className="ws-button">Push more files</button>
          </div>
          {secretWarningMsg && <Alert variant="warning" className="mt-3">{secretWarningMsg}</Alert>}
        </div>
      ) : (
        <div className="ws-review-body">
          <dl className="ws-manifest">
            <div><dt>Destination</dt><dd>{repoReady ? selectedRepoFullId : "No repository selected"}</dd></div>
            <div><dt>Branch</dt><dd>{repoReady ? defaultBranchOf(selectedRepoFullId) || "Default branch" : "—"}</dd></div>
            <div><dt>Files staged</dt><dd>{isExtracting ? "Reading…" : extractedFiles.length}</dd></div>
          </dl>
          {pendingScan && (
            <Alert variant="warning" className="mb-3">
              <p>These files exceeded the scan limit and will be pushed without a secret check. Review them before continuing.</p>
              <ul className="mt-2 max-h-32 overflow-auto list-disc pl-4 break-all" aria-label="Files above the scan limit">
                {pendingScan.report.unscannedFiles.map((file) => <li key={file}>{file}</li>)}
              </ul>
            </Alert>
          )}
          <button type="button" onClick={handleUpload}
            disabled={isUploading || isExtracting || !selectedSource || extractedFiles.length === 0 || !selectedRepoFullId || isCreatingRepo}
            aria-describedby={pushBlocker ? "push-hint" : undefined} className="ws-button ws-primary ws-action-full">
            {isUploading ? <><Loader2 size={18} className="animate-spin" /> Pushing…</> : (
              <>{pendingScan ? "Push without scanning these files" : "Push files"} <ArrowUpRight size={19} /></>
            )}
          </button>
          {isUploading && (
            <div className="ws-progress">
              <p role="status">{uploadStatusMsg || "Starting…"}</p>
              <progress aria-label="Upload progress" value={pushPct} max={100} />
              {pushPct !== undefined && <span>{pushPct}%</span>}
            </div>
          )}
          {pushBlocker && <p id="push-hint" className="ws-help">{pushBlocker}</p>}
          {pushErrorMsg && errorAlert(pushErrorMsg)}
          {secretWarningMsg && <Alert variant="warning" className="mt-3">{secretWarningMsg}</Alert>}
          <div className="ws-scan-note"><ShieldCheck size={18} aria-hidden="true" /><p>{SECRET_SCAN_NOTE}</p></div>
        </div>
      )}
    </section>
  );

  const repoFolderPaths = useMemo(() => new Set(repoTree.filter((entry) => entry.type === "tree").map((entry) => entry.path)), [repoTree]);
  const fileBrowser = (
    <section className="ws-section" aria-labelledby="files-title">
      <h2 className="ws-section-title" id="files-title">{repoReady ? `Files in ${selectedRepoFullId}` : "Repository files"}</h2>
      <div role="status">
        {deleteSuccessMsg && <p className="ws-delete-success"><Check size={17} />{deleteSuccessMsg}</p>}
        {isLoadingTree && <span className="sr-only">Loading repository files…</span>}
      </div>
      <div aria-busy={isLoadingTree}>
        {!repoReady ? (
          <div className="ws-empty">
            <FolderOpen size={32} aria-hidden="true" />
            <p>{isCreatingRepo ? "Create the repository to manage its files." : "Select a repository to see its files."}</p>
          </div>
        ) : isLoadingTree ? (
          <div className="ws-empty"><Loader2 size={24} className="animate-spin" />Loading repository files…</div>
        ) : treeErrorMsg ? (
          <div className="ws-tree-error">
            <Alert variant="error">{treeErrorMsg}</Alert>
            <button type="button" onClick={() => setTreeReloadKey((k) => k + 1)} className="ws-button">Try again</button>
          </div>
        ) : repoTree.length === 0 ? (
          <div className="ws-empty"><FolderOpen size={32} aria-hidden="true" /><p>This repository has no files yet.</p></div>
        ) : (
          <>
            <p className="ws-tree-help">Check files or folders to mark them for deletion.</p>
            {treeTruncated && (
              <Alert variant="warning" className="mb-3">
                This repository is too large for GitHub to list completely, so some files are not shown here.
                ZiptoGit checks the full folder before deleting it.
              </Alert>
            )}
            <RepoFileTreeErrorBoundary key={selectedRepoFullId}>
              <Suspense fallback={<div className="ws-empty" role="status"><Loader2 size={20} className="animate-spin" />Loading files…</div>}>
                <RepoFileTree entries={repoTree} selected={selectedDeletePaths} onChange={setSelectedDeletePaths} />
              </Suspense>
            </RepoFileTreeErrorBoundary>
          </>
        )}
      </div>
    </section>
  );

  const deleteReview = (
    <section aria-label="Selection for deletion" className="ws-review">
      <div className="ws-review-heading"><Trash2 aria-hidden="true" size={21} /><h2>Deletion review</h2></div>
      <div className="ws-review-body">
        <dl className="ws-manifest">
          <div><dt>Repository</dt><dd>{repoReady ? selectedRepoFullId : "No repository selected"}</dd></div>
          <div><dt>Selected paths</dt><dd>{selectedDeletePaths.size}</dd></div>
        </dl>
        {selectedDeletePaths.size > 0 && (
          <ul aria-label="Selected for deletion" className="ws-deletion-paths">
            {Array.from(selectedDeletePaths, (path) => (
              <li key={path}>{path}{repoFolderPaths.has(path) ? " (folder and its contents)" : ""}</li>
            ))}
          </ul>
        )}
        <button type="button" onClick={handleDeleteSelected}
          disabled={!repoReady || isLoadingTree || !!treeErrorMsg || selectedDeletePaths.size === 0 || isDeleting}
          className="ws-button ws-danger-button ws-action-full">
          {isDeleting ? (
            <><Loader2 size={16} className="animate-spin" />{deletingFrom === selectedRepoFullId ? deleteStatusMsg || "Deleting…" : `Finishing deletion in ${deletingFrom}…`}</>
          ) : (
            <><Trash2 size={16} />Delete {selectedDeletePaths.size > 0 ? `${selectedDeletePaths.size} selected` : "selected"}</>
          )}
        </button>
        <p className="ws-help">Deleting selected paths creates a commit on the repository’s default branch.</p>
      </div>
    </section>
  );

  const dangerZone = repoReady && !isLoadingTree && (
    <section aria-labelledby="danger-title" className="ws-danger">
      <h2 id="danger-title"><Trash2 size={17} aria-hidden="true" />Delete repository</h2>
      {!canDeleteRepository ? (
        <>
          <p>GitHub requires separate permission to delete an entire repository.</p>
          {deleteAuthorizationError && <Alert variant="error" className="mb-3">{deleteAuthorizationError}</Alert>}
          <button type="button" onClick={onAuthorizeDelete} disabled={isLoggingOut} className="ws-button">Authorize repository deletion</button>
        </>
      ) : !showDeleteRepoConfirm ? (
        <>
          <p>Permanently delete <strong>{selectedRepoFullId}</strong> from GitHub. This can’t be undone.</p>
          <button type="button" ref={deleteRepoTriggerRef} onClick={() => {
            pendingFocus.current = "delete-input";
            setShowDeleteRepoConfirm(true);
            setDeleteRepoConfirmText("");
            setDeleteRepoErrorMsg(null);
          }} className="ws-button ws-danger-button">Delete repository…</button>
        </>
      ) : (
        <>
          <p id={deleteConfirmHintId}>This permanently deletes the repository and can’t be undone. Type <strong>{selectedRepoFullId}</strong> to confirm.</p>
          <input type="text" ref={deleteRepoInputRef} aria-label="Full repository name to confirm deletion"
            aria-describedby={deleteConfirmHintId} value={deleteRepoConfirmText} disabled={isDeletingRepo}
            onChange={(e) => setDeleteRepoConfirmText(e.target.value)} placeholder={selectedRepoFullId} className="ws-field" />
          {deleteRepoErrorMsg && errorAlert(deleteRepoErrorMsg)}
          <div className="ws-actions">
            <CancelButton onClick={() => {
              pendingFocus.current = "delete-trigger";
              setShowDeleteRepoConfirm(false);
              setDeleteRepoConfirmText("");
              setDeleteRepoErrorMsg(null);
            }} disabled={isDeletingRepo} />
            <button type="button" onClick={handleDeleteRepo} disabled={!canConfirmDeleteRepo} className="ws-button ws-danger-button">
              {isDeletingRepo ? <><Loader2 size={16} className="animate-spin" /> Deleting…</> : "Delete forever"}
            </button>
          </div>
        </>
      )}
    </section>
  );

  const logoutLabel = isLoggingOut ? "Disconnecting…" : logoutFailed ? "Retry disconnect" : "Disconnect";
  return (
    <div className="workspace">
      <div className="ws-bar">
        <nav aria-label="Dashboard" className="ws-modes">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setView(id)} aria-current={id === view ? "page" : undefined}>
              <Icon size={17} aria-hidden="true" />{label}
            </button>
          ))}
        </nav>
        <div className="ws-account">
          <div className="ws-avatar" aria-hidden="true">
            {user?.avatar_url ? <img src={avatarSrc(user.avatar_url)} alt="" width={AVATAR_PX} height={AVATAR_PX} decoding="async" /> : user?.login?.charAt(0)}
          </div>
          <span className="ws-login" title={user?.login}>{user?.login}</span>
          <button type="button" onClick={logout} disabled={isLoggingOut} className="ws-disconnect"
            aria-label={isDesktop && !isLoggingOut && !logoutFailed ? "Disconnect GitHub account" : logoutLabel}>
            {isLoggingOut ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
            {logoutLabel}
          </button>
        </div>
      </div>
      {logoutFailed && <Alert variant="error" className="mt-3">Couldn’t confirm sign-out. Try again.</Alert>}
      <div className="ws-heading">
        <h1>{viewTitle}</h1>
        <p>{view === "push"
          ? "Send project files to the default branch of a GitHub repository."
          : "Browse your repository and review the paths you want to remove."}</p>
      </div>
      <div className="ws-grid">
        <div className="ws-working-area">
          {destination}
          {view === "push" ? staging : fileBrowser}
        </div>
        <div className="ws-review-column">
          {view === "push" ? commitReview : <>{deleteReview}{dangerZone}</>}
        </div>
      </div>
    </div>
  );
}
