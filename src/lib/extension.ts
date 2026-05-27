import type { BackgroundRequest, BackgroundResponse } from "../types";

export async function sendBackgroundRequest<T>(request: BackgroundRequest): Promise<T> {
  const response = (await chrome.runtime.sendMessage(request)) as BackgroundResponse<T>;

  if (!response.ok) {
    throw new Error(response.error);
  }

  return response.data;
}

export async function getStoredValues<T extends Record<string, unknown>>(
  keys: string[]
): Promise<Partial<T>> {
  return chrome.storage.local.get(keys) as Promise<Partial<T>>;
}

export async function setStoredValues(values: Record<string, unknown>): Promise<void> {
  await chrome.storage.local.set(values);
}
