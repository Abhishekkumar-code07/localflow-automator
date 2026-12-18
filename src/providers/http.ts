/** fetch + JSON, with provider error messages surfaced to the user. */
export async function fetchJson<T>(name: string, url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if ((error as Error).name === 'TimeoutError') throw new Error(`${name} did not answer in time.`);
    throw new Error(`Could not connect to ${name}.`);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    let detail = body.slice(0, 300);
    try {
      const parsed = JSON.parse(body);
      detail = parsed.error?.message ?? parsed.error ?? detail;
    } catch {
      // Not JSON; keep the raw text.
    }
    throw new HttpError(response.status, `${name} returned ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  return (await response.json()) as T;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
