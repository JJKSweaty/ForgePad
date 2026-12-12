/** Unpublished editor recovery stays on this device; it isn't a server draft. */
export function readAuthoringRecovery(key: string): unknown {
  try {
    const value = localStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

export function readRecoveredText(key: string): string | null {
  const value = readAuthoringRecovery(key);
  return typeof value === "string" ? value : null;
}
export function authoringRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function writeAuthoringRecovery(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearAuthoringRecovery(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // The editor still works when local recovery is unavailable.
  }
}

export function authoringLines(text: string, splitOn: string = "\n") {
  return text
    .split(splitOn)
    .map((line) => line.trim())
    .filter(Boolean);
}
