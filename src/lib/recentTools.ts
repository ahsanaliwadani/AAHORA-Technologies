const RECENT_TOOLS_KEY = 'aahora-recent-tools';
const MAX_RECENT_TOOLS = 6;

export function getRecentToolIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT_TOOLS)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentToolId(toolId: string): string[] {
  if (!toolId) return getRecentToolIds();
  try {
    const next = [toolId, ...getRecentToolIds().filter((id) => id !== toolId)].slice(0, MAX_RECENT_TOOLS);
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return getRecentToolIds();
  }
}

export function clearRecentToolIds(): void {
  try {
    localStorage.removeItem(RECENT_TOOLS_KEY);
  } catch {
    // Ignore storage errors
  }
}
