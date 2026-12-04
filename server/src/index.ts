import { handle } from './api';
import type { Env } from './d1';

/** Cloudflare Worker entry point. */
export default {
  fetch: (request: Request, env: Env) => handle(request, env),
};
