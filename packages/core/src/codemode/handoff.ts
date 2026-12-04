export * as CodeModeHandoff from "./handoff.js"

import { Effect, Exit } from "effect"
import type { PersistentPty } from "../persistent-pty.js"
import { CodeModeTool } from "./tool.js"

/**
 * Prepares a planned daemon handoff, then saves local full Code Mode runs before the server interrupts their steps, so
 * the next server can resume them. The prepared handoff is returned unchanged.
 */
export const handoff = Effect.fn("CodeModeHandoff.handoff")(function* (pty: PersistentPty.Interface) {
  // A planned handoff interrupts this server's steps even when no terminal needs taking over, which is why the daemon
  // returns no ticket without persistent terminals. Save the scripts either way, then return or raise the PTY result.
  const prepared = yield* Effect.exit(pty.handoff())
  yield* CodeModeTool.suspendAll()
  if (Exit.isFailure(prepared)) return yield* Effect.failCause(prepared.cause)
  return prepared.value
})
