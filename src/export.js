export const OFFLINE_QUEUE_KEY = 'focuspulse_offline_queue_v1';
export const SCHEMA_VERSION = 'focuspulse-phaseA-v1';

/**
 * Build a strictly anonymous Phase A session payload (zero PII).
 */
export function buildSessionPayload({
  sessionId,
  setup,
  duration,
  preFocus,
  postFocus,
  exitFrustration,
  metrics,
}) {
  return {
    schema: SCHEMA_VERSION,
    sessionId,
    setup: {
      audience: setup.audience,
      context: setup.context,
      mode: setup.mode,
      plannedDuration: duration.label,
      windDownSec: duration.windDownMs / 1000,
      muted: Boolean(setup.muted),
    },
    preFocus,
    postFocus,
    exitFrustration,
    metrics,
  };
}

export function getOfflineQueue(storage = globalThis?.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function queueSessionOffline(payload, storage = globalThis?.localStorage) {
  const queue = getOfflineQueue(storage);
  queue.push(payload);
  if (storage) {
    try {
      storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    } catch {
      return { ok: false, queueLength: queue.length };
    }
  }
  return { ok: true, queueLength: queue.length };
}

export function clearOfflineQueue(storage = globalThis?.localStorage) {
  if (!storage) return;
  try {
    storage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
}

function triggerDownload(filename, data, { documentObj, urlObj }) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = urlObj.createObjectURL(blob);
  const a = documentObj.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  urlObj.revokeObjectURL(url);
}

/**
 * Export an anonymous session JSON file, falling back to an offline localStorage queue
 * when offline or when browser download APIs are unavailable.
 */
export function exportSessionJson(
  payload,
  {
    navigatorObj = globalThis?.navigator,
    documentObj = globalThis?.document,
    urlObj = globalThis?.URL,
    storage = globalThis?.localStorage,
  } = {},
) {
  const isOffline = navigatorObj && navigatorObj.onLine === false;
  if (!isOffline && documentObj && urlObj?.createObjectURL) {
    try {
      triggerDownload(`${payload.sessionId}.json`, payload, { documentObj, urlObj });
      return { ok: true, mode: 'downloaded', queueLength: getOfflineQueue(storage).length };
    } catch {
      // fall through to offline queue
    }
  }
  const queued = queueSessionOffline(payload, storage);
  return { ok: queued.ok, mode: 'queued', queueLength: queued.queueLength };
}
