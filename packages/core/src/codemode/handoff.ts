export * as CodeModeHandoff from "./handoff.js"

import { Effect } from "effect"
import type { PersistentPty } from "../persistent-pty.js"
import { CodeModeTool } from "./tool.js"

/**
 * Prepares a planned daemon handoff, then tries once to save each local full Code Mode run before the server interrupts
 * its steps, so the next server can resume the saved ones. The prepared handoff is returned unchanged. Without a ticket
 * the step will settle its calls normally, so saving a run would only orphan its snapshot: the runs are left to the
 * server's shutdown.
 */
export const handoff = Effect.fn("CodeModeHandoff.handoff")(function* (pty: PersistentPty.Interface) {
  const prepared = yield* pty.handoff()
  if (prepared) yield* CodeModeTool.suspendAll
  return prepared
})
