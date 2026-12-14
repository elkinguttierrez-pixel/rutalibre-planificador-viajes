/**
 * Performs a fetch request combining an optional caller AbortSignal with a hard timeout.
 */
export async function fetchWithTimeout(
  url: string,
  options: {
    signal?: AbortSignal;
    timeoutMs: number;
    headers?: HeadersInit;
  }
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    options.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs);

  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: options.headers,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('La solicitud tardó demasiado en responder. Intenta de nuevo.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onCallerAbort);
    }
  }
}
