import { Mode } from "../../mode.js"
import { Config } from "../../config.js"
import { validateFrontmatter, validateICM } from "../../skill.js"

export * as SkillTool from "./skill.js"

import type { Context } from "@opencode/plugin/effect/plugin"
import { ToolFailure } from "@opencode/ai/effect"
import { Effect, Schema } from "effect"
import { FSUtil } from "@opencode/util/fs-util"
import { Skill } from "../../skill.js"
import { Permission } from "../../permission.js"
import path from "path"

export const name = "skill"

export const Input = Schema.Struct({
  id: Skill.ID.annotate({ description: "The ID of an available skill or a skill explicitly referenced by the user" }),
})

export const Output = Schema.Struct({
  directory: Schema.String,
  content: Schema.String,
})
export const description = [
  "Load a specialized skill's instructions and resources into the current conversation when the task at hand matches its description.",
  "",
  "The skill ID must match an available skill or a skill explicitly referenced by the user.",
].join("\n")

export const toModelOutput = Skill.toModelOutput

/** Plan mode write guard - throws if attempting file writes in Plan mode */
const assertNotPlanMode = (toolName: string, mode: any) =>
  mode === "plan"
    ? Effect.fail(new ToolFailure({ message: `Tool "${toolName}" not available in Plan mode — Plan mode is read-only` }))
    : Effect.succeed(undefined)

const unableToLoad = (name: string, error?: unknown) =>
  new ToolFailure({ message: `Unable to load skill ${name}`, error })

export const Plugin = {
  id: "opencode.tool.skill",
  effect: Effect.fn("SkillTool.Plugin")(function* (ctx: Context) {
    const fs = yield* FSUtil.Service
    const skills = yield* Skill.Service
    const permission = yield* Permission.Service
    const mode = yield* Mode.Service
    const config = yield* Config.Service
    const cfg = yield* config.entries().pipe(Effect.map(latest))
    const strictFrontmatter = cfg?.info?.skills?.validateFrontmatter === "strict"
    const requireICM = cfg?.info?.skills?.requireICM === true
    yield* ctx.tool
      .transform((editor) =>
        editor.add({
          name,
          options: { codemode: false },
          description,
          input: Input,
          output: Output,
          execute: (input, context) =>
            Effect.gen(function* () {
              // Plan mode write guard for skill tool
              yield* assertNotPlanMode("skill", mode.current)
              // Validate skill if config requires it
              if (strictFrontmatter || requireICM) {
                const skillCheck = yield* skills.resolve(input.id).pipe(Effect.mapError((error) => unableToLoad(input.id, error)))
                if (skillCheck) {
                  if (strictFrontmatter) yield* validateFrontmatter({ ...skillCheck, content: "" }).pipe(Effect.catchAll(() => Effect.succeed(undefined)))
                  if (requireICM) yield* validateICM(path.dirname(skillCheck.path)).pipe(Effect.catchAll(() => Effect.succeed(undefined)))
                }
              }
              const skill = yield* skills
                .resolve(input.id)
                .pipe(Effect.mapError((error) => unableToLoad(input.id, error)))
              if (!skill) return yield* unableToLoad(input.id)
              return yield* Effect.gen(function* () {
                yield* permission.assert({
                  action: name,
                  ...(yield* skills.approval(skill.id)),
                  ...Permission.invocation(context),
                })
                const { directory, output: content } = yield* Skill.prepare(
                  fs,
                  { ...skill, content: yield* skills.instructions(skill.id) },
                  yield* skills.files(skill.id),
                )
                return {
                  output: { directory, content },
                  content,
                  metadata: { name: skill.name, directory },
                }
              }).pipe(Effect.mapError((error) => unableToLoad(input.id, error)))
            }),
        }),
      )
      .pipe(Effect.orDie)
  }),
}
