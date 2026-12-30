import { fetchFigmaFrame } from "./lib/figma";
import { unwrapPageResponse } from "./lib/pageResponse";
import type {
  BackgroundRequest,
  BackgroundResponse,
  ContentScriptCommand,
  PageInfoResponse,
  PageSnapshot
} from "./types";

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Older Chrome builds may open the side panel through the default action only.
  });
});

chrome.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data } satisfies BackgroundResponse<unknown>))
    .catch((error: unknown) =>
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Unknown extension error."
      } satisfies BackgroundResponse<unknown>)
    );

  return true;
});

async function handleMessage(message: BackgroundRequest): Promise<unknown> {
  switch (message.type) {
    case "FIGMA_FETCH_FRAME":
      return fetchFigmaFrame(message.figmaUrl, message.token);
    case "CAPTURE_ACTIVE_TAB":
      return captureActiveTab();
    case "PAGE_COMMAND":
      return sendPageCommand(message.command, message.payload);
    default:
      throw new Error("Unsupported background request.");
  }
}

async function captureActiveTab(): Promise<PageSnapshot> {
  const tab = await getActiveTab();
  const pageInfo = await sendPageCommand<PageInfoResponse>("DESIGN_QA_GET_PAGE_INFO");

  // Keep the extension's own overlay out of the screenshot, or it skews the diff.
  await sendPageCommand("DESIGN_QA_SET_CAPTURE_MODE", { active: true });

  try {
    const imageDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png"
    });

    return {
      ...pageInfo,
      capturedAt: new Date().toISOString(),
      imageDataUrl
    };
  } finally {
    await sendPageCommand("DESIGN_QA_SET_CAPTURE_MODE", { active: false }).catch(() => {
      // The page may have navigated away, which removes the overlay anyway.
    });
  }
}

async function sendPageCommand<T = unknown>(
  command: ContentScriptCommand,
  payload?: unknown
): Promise<T> {
  const tab = await getActiveTab();

  if (!tab.id) {
    throw new Error("Active tab is unavailable.");
  }

  await ensureContentScript(tab.id);

  const response: unknown = await chrome.tabs.sendMessage(tab.id, {
    command,
    payload
  });

  return unwrapPageResponse<T>(response);
}

async function ensureContentScript(tabId: number): Promise<void> {
  const isReady = await pingContentScript(tabId);

  if (isReady) {
    return;
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["contentScript.js"]
  });

  const injected = await pingContentScript(tabId);

  if (!injected) {
    throw new Error("Could not connect to the active page.");
  }
}

async function pingContentScript(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, {
      command: "DESIGN_QA_PING"
    });
    return true;
  } catch {
    return false;
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true
  });

  if (!tab) {
    throw new Error("No active tab found.");
  }

  if (!tab.id) {
    throw new Error("Active tab cannot be inspected.");
  }

  if (tab.url && isRestrictedTabUrl(tab.url)) {
    throw new Error("Open an HTTP, HTTPS, or localhost page before running QA.");
  }

  return tab;
}

function isRestrictedTabUrl(url: string): boolean {
  return (
    url.startsWith("chrome://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("edge://") ||
    url.startsWith("about:") ||
    url.startsWith("file://")
  );
}
