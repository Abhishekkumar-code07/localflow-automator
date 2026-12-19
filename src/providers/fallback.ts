import type { AiRequest } from '../shared/types.ts';
import { HttpError } from './http.ts';
import { explainLimit, isLongLimit } from './limits.ts';

/** Models whose daily limit ran out, so later pages of a run don't ask them again. */
const spent = new Set<string>();
const keyOf = (r: AiRequest) => `${r.provider}/${r.model}`;

/** Tries the request, then each backup when a limit is reached. */
export async function runWithFallback(
  request: AiRequest,
  call: (candidate: AiRequest) => Promise<string>,
  wait: (ms: number) => Promise<unknown>,
): Promise<{ text: string; used: AiRequest }> {
  const all = [request, ...(request.fallbacks ?? [])];
  const fresh = all.filter((r) => !spent.has(keyOf(r)));
  let pending = fresh.length ? fresh : all;
  let limit: HttpError | undefined;
  let failure: unknown;

  // Each round tries everything still usable. Only a per-minute limit is worth another round.
  for (let round = 1; pending.length; round++) {
    for (const candidate of [...pending]) {
      const drop = () => (pending = pending.filter((r) => r !== candidate));
      try {
        return { text: await call(candidate), used: candidate };
      } catch (error) {
        failure = error;
        if (error instanceof HttpError && error.status === 429) {
          limit = error;
          if (!isLongLimit(error.message)) continue;
          spent.add(keyOf(candidate));
        } else if (candidate === request) {
          throw error;
        }
        drop(); // Used up, or a backup that doesn't work.
      }
    }
    if (round > 3 || !pending.length) break;
    await wait(round * 15_000);
  }
  if (limit && isLongLimit(limit.message)) throw new Error(explainLimit(limit.message));
  throw limit ?? failure;
}
