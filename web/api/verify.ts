import { createVerifyHandler } from "./_lib/verify-relay.js";

/** The desktop app lock's SMS relay; see _lib/verify-relay.ts. */
const handle = createVerifyHandler();

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
