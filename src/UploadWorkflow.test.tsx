// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Dashboard from "./Dashboard";
import ZipUploader from "./ZipUploader";
import * as github from "./lib/github";
import * as auth from "./lib/authUrl";
import { clearSessionFlag, readSessionFlag } from "./lib/session";

vi.mock("./lib/github", async (load) => ({
  ...await load<typeof github>(),
  fetchBootstrap: vi.fn(),
  fetchRepositories: vi.fn(),
  createRepository: vi.fn(),
  extractZip: vi.fn(),
  extractFolder: vi.fn(),
  uploadToGitHub: vi.fn(),
  fetchRepoTree: vi.fn(),
  deleteRepoPaths: vi.fn(),
  deleteRepository: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("./lib/authUrl", () => ({
  prefetchAuthUrl: vi.fn(),
  takeAuthUrl: vi.fn(),
  takeDeleteAuthorizationUrl: vi.fn(),
}));

const repo = { id: 1, name: "project", full_name: "demo/project", default_branch: "trunk" };
const account: github.BootstrapData = {
  user: { login: "demo", avatar_url: "" },
  repos: [repo],
  nextPage: null,
  canDeleteRepository: false,
};
const file = { path: "README.md", content: "SGVsbG8=" };
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const pushButton = () => within(screen.getByRole("region", { name: "Push files" }))
  .getByRole<HTMLButtonElement>("button", { name: "Push files" });
const chooseFiles = (picker: HTMLInputElement, files: File[]) =>
  fireEvent.change(picker, { target: { files } });

function showDashboard(overrides: Partial<github.BootstrapData> = {}) {
  const onDisconnect = vi.fn();
  const onAuthorizeDelete = vi.fn();
  const { container } = render(
    <Dashboard account={{ ...account, ...overrides }} onDisconnect={onDisconnect}
      onAuthorizeDelete={onAuthorizeDelete} deleteAuthorizationError={null} />
  );
  return { container, onDisconnect, onAuthorizeDelete };
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  clearSessionFlag();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Dashboard", () => {
  it("validates the repository name, submits visibility, and selects the created repository after retry", async () => {
    vi.mocked(github.createRepository)
      .mockRejectedValueOnce(new Error("Name is already taken"))
      .mockResolvedValueOnce({ id: 2, name: "new-project", full_name: "demo/new-project" });
    showDashboard();
    const select = screen.getByRole<HTMLSelectElement>("combobox");
    fireEvent.click(button("New repository"));
    const name = screen.getByLabelText("New repository name");
    for (const [value, message] of [
      [" ", /enter a repository name/],
      ["my project", /Repository names can only contain/],
    ] as const) {
      fireEvent.change(name, { target: { value } });
      fireEvent.click(button("Create repository"));
      expect(screen.getByText(message).id).toBe(name.getAttribute("aria-describedby"));
    }
    expect(github.createRepository).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: " new-project " } });
    fireEvent.click(button("Private"));
    fireEvent.click(button("Create repository"));
    await screen.findByText("Name is already taken");
    expect(name.hasAttribute("aria-invalid")).toBe(false);
    fireEvent.click(button("Create repository"));
    await waitFor(() => expect(select.value).toBe("demo/new-project"));
    expect(github.createRepository).toHaveBeenLastCalledWith("new-project", true);
  });

  it("retries repository pagination and avoids duplicating existing options", async () => {
    vi.mocked(github.fetchRepositories)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ repos: [repo, { id: 2, name: "next", full_name: "demo/next" }], nextPage: null });
    showDashboard({ nextPage: 2 });
    fireEvent.click(button("Load more repositories"));
    await screen.findByText("Could not load more repositories. Try again.");
    fireEvent.click(button("Retry loading repositories"));
    await screen.findByRole("option", { name: "demo/next" });
    expect(screen.getAllByRole("option", { name: "demo/project" })).toHaveLength(1);
    expect(github.fetchRepositories).toHaveBeenLastCalledWith(2, expect.any(AbortSignal));
  });

  it("rejects non-ZIP input and handles extraction errors, then pushes a valid ZIP on retry", async () => {
    vi.mocked(github.extractZip).mockRejectedValueOnce(new Error("Invalid archive")).mockResolvedValueOnce([file]);
    vi.mocked(github.uploadToGitHub).mockRejectedValueOnce(new Error("GitHub is unavailable"))
      .mockImplementationOnce(async (_owner, _repo, _files, _message, progress) => {
        progress?.("Committing", 1, 1);
        return { sha: "a".repeat(40), html_url: "https://github.com/demo/project/commit/abc" };
      });
    const { container } = showDashboard();
    const picker = () => container.querySelector<HTMLInputElement>("input[accept]")!;
    expect(pushButton().disabled).toBe(true);
    chooseFiles(picker(), [new File(["text"], "notes.txt", { type: "text/plain" })]);
    expect(screen.getByText("Please select a valid ZIP file.")).toBeTruthy();
    expect(github.extractZip).not.toHaveBeenCalled();

    const zip = new File(["archive fixture"], "project.ZIP");
    chooseFiles(picker(), [zip]);
    await screen.findByText("Invalid archive");
    chooseFiles(picker(), [zip]);
    await screen.findByText("1 file ready");
    fireEvent.click(pushButton());
    await screen.findByText("GitHub is unavailable");
    fireEvent.click(pushButton());
    await screen.findByText("Pushed 1 file to demo/project");
    expect(github.uploadToGitHub).toHaveBeenLastCalledWith("demo", "project", [file],
      "Upload files via ZiptoGit", expect.any(Function));
    expect(screen.getByRole("link", { name: "View commit" }).getAttribute("href"))
      .toBe("https://github.com/demo/project/commit/abc");
    fireEvent.click(button("Push more files"));
    expect(pushButton().disabled).toBe(true);
  });

  it("reads folder paths and blocks commits when the scanner excludes every file", async () => {
    vi.mocked(github.extractFolder).mockResolvedValueOnce([{ path: ".env", content: "VEVTVA==" }]);
    const { container } = showDashboard();
    const selectedFile = new File(["fixture"], ".env");
    Object.defineProperty(selectedFile, "webkitRelativePath", { value: "my-folder/.env" });
    chooseFiles(container.querySelector<HTMLInputElement>("input[webkitdirectory]")!, [selectedFile]);
    await screen.findByText("my-folder");
    await screen.findByText("1 file ready");
    expect(github.extractFolder).toHaveBeenCalledWith([{ file: selectedFile, path: "my-folder/.env" }],
      expect.any(Function), expect.any(AbortSignal));
    fireEvent.click(pushButton());
    await screen.findByText(/Every file was excluded/);
    expect(github.uploadToGitHub).not.toHaveBeenCalled();
  });

  it("retries the file list, deletes only checked files, and exposes separate repository authorization", async () => {
    const tree = [{ type: "blob" as const, path: "notes.txt", sha: "b".repeat(40) }];
    vi.mocked(github.fetchRepoTree).mockRejectedValueOnce(new Error("Tree unavailable"))
      .mockResolvedValueOnce({ tree, defaultBranch: "trunk", truncated: true })
      .mockResolvedValue({ tree: [], defaultBranch: "trunk", truncated: false });
    const { onAuthorizeDelete } = showDashboard();
    fireEvent.click(button("Manage files"));
    await screen.findByText("Tree unavailable");
    fireEvent.click(button("Try again"));
    const checkbox = await screen.findByRole("checkbox", { name: "notes.txt" });
    expect(button("Delete selected").disabled).toBe(true);
    expect(github.fetchRepoTree).toHaveBeenLastCalledWith("demo", "project", "trunk");
    expect(screen.getByText(/too large for GitHub to list completely/)).toBeTruthy();
    fireEvent.click(checkbox);
    fireEvent.click(button("Delete 1 selected"));
    await screen.findByText("This repository has no files yet.");
    expect(screen.getByRole("status").textContent).toContain("Deleted 1 item(s) successfully.");
    expect(github.deleteRepoPaths).toHaveBeenCalledWith("demo", "project", ["notes.txt"],
      expect.any(String), expect.any(Function));
    fireEvent.click(button("Authorize repository deletion"));
    expect(onAuthorizeDelete).toHaveBeenCalledOnce();
  });

  it("requires the full repository name and shows a deletion error before retrying", async () => {
    vi.mocked(github.fetchRepoTree).mockResolvedValue({ tree: [], defaultBranch: "trunk", truncated: false });
    vi.mocked(github.deleteRepository).mockRejectedValueOnce(new Error("Deletion denied"));
    showDashboard({ canDeleteRepository: true });
    fireEvent.click(button("Manage files"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete repository…" }));
    const confirmation = screen.getByRole("textbox", { name: "Full repository name to confirm deletion" });
    fireEvent.change(confirmation, { target: { value: "project" } });
    expect(button("Delete forever").disabled).toBe(true);
    fireEvent.change(confirmation, { target: { value: "demo/project" } });
    fireEvent.click(button("Delete forever"));
    await screen.findByText("Deletion denied");
    fireEvent.click(button("Delete forever"));
    await screen.findByText("Select a repository to see its files.");
    expect(github.deleteRepository).toHaveBeenLastCalledWith("demo", "project");
  });

  it("keeps the dashboard open if sign-out fails and disconnects on retry", async () => {
    vi.mocked(github.logout).mockRejectedValueOnce(new Error("Offline"));
    const { onDisconnect } = showDashboard();
    fireEvent.click(button("Disconnect"));
    await screen.findByText(/Couldn’t confirm sign-out/);
    expect(onDisconnect).not.toHaveBeenCalled();
    fireEvent.click(button("Retry disconnect"));
    await waitFor(() => expect(onDisconnect).toHaveBeenCalledOnce());
  });
});

describe("ZIP uploader account screen", () => {
  function showUploader() {
    render(<MemoryRouter><ZipUploader /></MemoryRouter>);
  }

  it("shows popup and authorization errors while signed out", async () => {
    const open = vi.spyOn(window, "open").mockReturnValueOnce(null);
    const popup = { close: vi.fn(), closed: false, location: { href: "" } };
    open.mockReturnValueOnce(popup as unknown as Window);
    vi.mocked(auth.takeAuthUrl).mockRejectedValueOnce(new Error("Offline"));
    showUploader();
    fireEvent.click(button("Connect GitHub"));
    expect(screen.getByText(/Please allow popups/)).toBeTruthy();
    fireEvent.click(button("Connect GitHub"));
    await screen.findByText(/Couldn’t open GitHub authorization/);
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it("opens GitHub authorization and displays the repository picker after the popup completes", async () => {
    const popup = { close: vi.fn(), closed: false, location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    vi.mocked(auth.takeAuthUrl).mockResolvedValue("https://github.com/login/oauth/authorize");
    vi.mocked(github.fetchBootstrap).mockResolvedValue(account);
    showUploader();
    fireEvent.click(button("Connect GitHub"));
    await waitFor(() => expect(popup.location.href).toBe("https://github.com/login/oauth/authorize"));
    fireEvent(window, new MessageEvent("message", { data: { type: "OAUTH_AUTH_SUCCESS" } }));
    expect(github.fetchBootstrap).not.toHaveBeenCalled();
    const completion = new MessageEvent("message", {
      origin: window.location.origin, data: { type: "OAUTH_AUTH_SUCCESS" },
    });
    Object.defineProperty(completion, "source", { value: popup });
    fireEvent(window, completion);
    expect((await screen.findByRole<HTMLSelectElement>("combobox")).value).toBe("demo/project");
  });

  it("offers a retry after a session load fails", async () => {
    document.cookie = "has_session=1; Path=/";
    vi.mocked(github.fetchBootstrap).mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(account);
    showUploader();
    await screen.findByText(/Couldn’t load your GitHub account/);
    fireEvent.click(button("Retry loading account"));
    expect((await screen.findByRole<HTMLSelectElement>("combobox")).value).toBe("demo/project");
  });

  it("clears a stale session flag after an unauthorized response", async () => {
    document.cookie = "has_session=1; Path=/";
    vi.mocked(github.fetchBootstrap).mockRejectedValue(Object.assign(new Error("Unauthorized"), { status: 401 }));
    showUploader();
    await waitFor(() => expect(readSessionFlag()).toBe(false));
    expect(button("Connect GitHub")).toBeTruthy();
  });
});
