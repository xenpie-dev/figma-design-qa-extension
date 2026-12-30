type PageCommandFailure = {
  ok: false;
  error?: string;
};

/**
 * The content script answers a failed command with { ok: false, error }.
 * Turn that into a thrown error so the side panel can't report it as a success.
 */
export function unwrapPageResponse<T>(response: unknown): T {
  if (isPageCommandFailure(response)) {
    throw new Error(response.error || "The page could not run that command.");
  }

  return response as T;
}

function isPageCommandFailure(response: unknown): response is PageCommandFailure {
  return (
    typeof response === "object" &&
    response !== null &&
    (response as { ok?: unknown }).ok === false
  );
}
