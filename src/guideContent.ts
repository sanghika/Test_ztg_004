import { MAX_TOTAL_UPLOAD_BYTES, SECRET_SCAN_NOTE } from "./lib/uploadLimits";

export const SOURCE_REPO_URL = "https://github.com/sanghika/Test_ztg_004";
const limitMiB = MAX_TOTAL_UPLOAD_BYTES / (1024 * 1024);

export interface Question { q: string; a: string }
interface Guide {
  path: string;
  heading: string;
  searchTitle: string;
  linkLabel: string;
  description: string;
  steps: string[];
  questions: Question[];
}

export const guides = {
  zip: {
    linkLabel: "Upload a ZIP",
    searchTitle: "How to Upload a ZIP File to GitHub",
    path: "/upload-zip-to-github",
    heading: "How to upload a ZIP file to GitHub",
    description: "Extract a ZIP in your browser and commit its files and folders to a GitHub repository. See how nested paths, updates and upload limits work.",
    steps: [
      "Connect GitHub and choose a repository you can write to. To start from scratch, select New repository, enter a name and choose its visibility.",
      "Choose ZIP file and select your archive. ZIP extraction runs locally. Check the extracted file count and destination repository.",
      "Choose Push files to start the secret scan. Review any warning about unscanned files before continuing. Open View commit to verify the paths on the default branch. An empty repository first gets an initialization commit.",
    ],
    questions: [
      { q: "Will my repository contain the ZIP or the extracted files?", a: "The commit contains the extracted files and their paths. If all files share one outer folder, ZiptoGit removes that wrapper." },
      { q: "What happens to existing files?", a: "Files at matching paths are updated. Other paths stay in the repository until you explicitly delete them." },
    ],
  },
  phone: {
    linkLabel: "Upload from a phone",
    searchTitle: "Upload Files to GitHub From Your Phone",
    path: "/upload-to-github-from-phone",
    heading: "How to upload files to GitHub from your phone",
    description: "Choose a ZIP on Android or iPhone and commit its extracted files to a public or private GitHub repository from your mobile browser.",
    steps: [
      "Save the ZIP on your phone. Open ZiptoGit in your mobile browser, tap Connect GitHub and authorize access.",
      "Under Push files, select a repository. For a new project, tap New repository, enter a name, pick Public or Private and tap Create repository.",
      "Tap Choose ZIP file. Select the archive from Downloads or Files and wait for the extracted file count.",
      "Check the repository and tap Push files. Review any scan warning. Tap View on GitHub and open the commit to verify the file paths.",
    ],
    questions: [
      { q: "Can I upload a folder from Android or iPhone?", a: "Compress the folder into a ZIP first, then select it with your phone’s file picker. Desktop browsers also offer a folder picker." },
      { q: "How big can my phone upload be?", a: `The total file size after extraction must fit within ${limitMiB} MiB. Remove generated files or split a larger project into smaller uploads.` },
    ],
  },
  studio: {
    linkLabel: "Upload a Google AI Studio export",
    path: "/google-ai-studio-to-github",
    searchTitle: "Upload a Google AI Studio ZIP to GitHub",
    heading: "How to upload a Google AI Studio project to GitHub",
    description: "Move a Google AI Studio export ZIP into a GitHub repository. Check the project files, review secret scan warnings and verify the resulting commit.",
    steps: [
      "Open your app project in Google AI Studio and download its source as a ZIP. Keep the archive on your device.",
      "Open ZiptoGit, connect GitHub and choose the destination repository. Select New repository if this is the project’s first upload.",
      "Select the Google AI Studio export ZIP. Review the extracted file count. Remove private API keys from the original project before sharing it and re-export if needed.",
      "Choose Push files to start the secret check. Review any warning about unscanned files before continuing. Choose View commit and check for the project’s source and its package manifest if your export includes one.",
    ],
    questions: [
      { q: "Where will the exported project folder go?", a: "If the archive contains project/package.json and project/src/App.tsx under one wrapper, the commit places package.json at the root and App.tsx under src." },
      { q: "Does the export get checked for API keys?", a: SECRET_SCAN_NOTE + " Review configuration and environment files yourself before pushing." },
    ],
  },
  bulk: {
    linkLabel: "Delete files in bulk",
    path: "/bulk-delete-github-files",
    searchTitle: "Bulk Delete GitHub Files Without Git",
    heading: "How to delete multiple files on GitHub without Git",
    description: "Select files across directories or remove a folder from a GitHub repository in one browser-based commit. Review the paths and verify the change.",
    steps: [
      "Connect GitHub in ZiptoGit, open Manage files and choose the repository. You need permission to write to its default branch.",
      "Expand folders in the file tree and tick each item to remove. Selecting a directory includes its contents. You can select files in different folders.",
      "Review the repository and selected paths, then choose Delete selected. Open the resulting commit on GitHub to verify the removed files.",
    ],
    questions: [
      { q: "Can I delete files from several folders at once?", a: "Yes. Select the individual files across folders or select a whole directory. ZiptoGit records the bulk deletion in one commit." },
      { q: "Does deleting a file erase its history?", a: "Earlier commits retain the file. If it contained a credential, revoke or rotate the credential even after deleting the file." },
    ],
  },
} satisfies Record<string, Guide>;

export const homeSteps = [
  "Connect GitHub and choose or create a repository.",
  "Choose a ZIP and check the extracted file count.",
  "Choose Push files, review any scan warning, then open the resulting commit on GitHub.",
];

export const homeQuestions = [
  { q: "Do I need to install Git?", a: "You can commit the files directly from a desktop or mobile browser with a GitHub account that has write access." },
  { q: "Does ZiptoGit replace the whole repository?", a: "Uploading adds or updates files at their archive paths. To remove files, select them separately in Manage files." },
];

export const faqQuestions = [
  { q: "How are my files and GitHub token handled?", a: `ZiptoGit extracts your ZIP in your browser. ${SECRET_SCAN_NOTE} The server sends your files to GitHub using the access token from your browser’s HttpOnly session cookie.` },
  { q: "What can I upload?", a: `You can upload a ZIP archive or select a project folder on desktop. The total limit for files is ${limitMiB} MiB after ZIP extraction.` },
  { q: "Which GitHub permissions does ZiptoGit request?", a: "ZiptoGit requests the repo permission to read and push files in repositories you can access, including private repositories. If you authorize repository deletion, ZiptoGit asks GitHub for the separate delete_repo permission. You must still confirm the repository name before deleting it.", link: "/bulk-delete-github-files#delete-repository", label: "See the repository deletion steps." },
  { q: "How do I disconnect ZiptoGit from GitHub?", a: "Choose Disconnect in ZiptoGit. On success, the server revokes the GitHub token and clears the session cookie.", link: "https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps", label: "GitHub’s guide to reviewing authorized OAuth apps.", sourceLink: true },
  { q: "What does ZiptoGit cost?", a: "It is currently completely free to use." },
  { q: "Can I use it for private repositories?", a: "Yes. You can upload files to a private repository if your GitHub account has permission to commit to it." },
];
