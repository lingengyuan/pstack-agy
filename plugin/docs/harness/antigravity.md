# pstack in Antigravity (AGY)

pstack skills are authored with Cursor names. In Antigravity (CLI and Desktop App), read this file once per session, then map every Cursor name in a skill using the tables below. `<pstack>` means the installed plugin directory that holds `skills/`, `agents/`, and `docs/` (typically `~/.gemini/config/plugins/pstack`). If a Cursor field has no row, drop it and note it briefly. Never pass a field or model slug that Antigravity's tool schema rejects.

## Tools

| Cursor | Antigravity (AGY) |
| --- | --- |
| `Task` | `invoke_subagent` |
| `AskQuestion` | `ask_question`. In `agy -p` print mode, ask in plain text. |
| Open a todolist, or copy steps into the todolist tool | `update_steps` (and `update_focus` for live phase status). |
| Run another pstack skill (`/name` or "the **name** skill") | `read_file` `<pstack>/skills/<name>/SKILL.md` and follow it. Note: pstack's `swarm` skill is renamed to `pstack-swarm` (`/pstack-swarm`) so it does not shadow AGY's built-in `/swarm`. |
| `Grep`, `Glob` | `run_command` with `rg` / `find`, plus `read_file`. |

## Subagent fields

| Cursor | Antigravity (AGY) |
| --- | --- |
| `subagent_type: generalPurpose` | `TypeName: "self"` (or `"poteto-agent"` when following poteto-mode) |
| `poteto-agent`, `comment-sicko` | `TypeName: "poteto-agent"`, `TypeName: "comment-sicko"` |
| `readonly: true` | `TypeName: "research"` (built-in read-only sandbox with no edits). |
| `readonly: false` | `TypeName: "poteto-agent"` (or `"self"`). |
| `environment: "cloud"` | `Workspace: "branch"` (isolated Git worktree) or `"share"`. Name the branch or commit the worker checks out in `Prompt`. |
| `environment: "local"` | `Workspace: "inherit"` (default; may be omitted). |
| `cloud_base_branch: <b>` | Tell the worker in `Prompt` to check out `<b>` first. |
| `run_in_background: true` | Omit. `invoke_subagent` always launches asynchronously in the background and notifies you when done; never poll. |
| `resume` | `send_message` to the existing subagent's returned `conversationId` when reusing live state; otherwise follow poteto-mode's default of spawning a fresh subagent. |
| `file_attachments` | List absolute file paths in `Prompt`. |

## Models and Tier Policy

Antigravity's `invoke_subagent` accepts only abstract model tiers: `"inherit"`, `"flash_lite"`, `"flash"`, or `"pro"`. Never pass a raw Cursor model slug (`claude-*`, `grok-*`, `gpt-*`, `gemini-*`, `auto`, `inherit-parent`) to `Model`.

Default operating split (Planner on your active session model, routine execution on lightweight tier):

- **Main session / Planner (`poteto` primary agent or `/poteto-mode` chat):** Runs on whatever model you selected in AGY (for example Gemini 4 Neon High). Owns playbook selection, planning, architecture decisions, delegation, and final diff review.
- **Routine execution & verification:** Pass `Model: "flash"` (also the default on `poteto-agent` and `comment-sicko`). Use for routine implementation, mechanical edits, tests, verification, `pstack-swarm` workers, and straightforward exploration (`research` subagent).
- **Hard / subtle work:** Pass `Model: "inherit"` (runs on your main session model, e.g. Neon High) or `Model: "pro"` for complex architecture, tricky root-cause bugs, or high-stakes judgment/prose.
- **Review & design panels (`arena`, `interrogate`):** Run parallel independent `invoke_subagent` seats using `Model: "inherit"` (or `"pro"` for critical changes). Every finding still requires independent reproduction/evidence. If true cross-vendor diversity is needed for a critical change, tell the user they can also run AGY's built-in `/swarm` with explicit model pins or run a second session on another vendor model.

| Cursor | Antigravity (AGY) |
| --- | --- |
| `claude-*`, `grok-*`, `gpt-*`, `gemini-*` model slugs | Map by task difficulty using the tier policy above: `"flash"` for routine/verification/worker roles, `"inherit"` for complex coding/judgment/panels, `"pro"` when explicitly escalating. |
| `auto` or `inherit-parent` | `Model: "inherit"` (or omit `Model`). |
| `~/.cursor/rules/pstack-models.mdc` | `~/.gemini/config/rules/pstack-models.md` (optional override rule with `trigger: always_on` frontmatter). If absent, follow the tier policy above. |

## setup-pstack

When `/setup-pstack` is invoked in Antigravity:

- Detect available tiers for `invoke_subagent`: `flash_lite`, `flash`, `inherit`, `pro` (you may also run `agy models` to show the user's session models for reference).
- Map roles to Antigravity tiers instead of Cursor slugs. Recommended default (`planner-heavy` / balanced):
  - `feature, refactoring`: `flash` (escalate to `inherit` / `pro` on complex tasks)
  - `bug-fix`: `inherit`
  - `perf-issue`: `inherit`
  - `hillclimb`: `inherit`
  - `judgment and prose`: `inherit`
  - `swarm workers`: `flash`
  - `arena runners`: `inherit, inherit`
  - `arena cross-judge pool`: `pro`
  - `interrogate reviewers`: `inherit, inherit`
- Write `~/.gemini/config/rules/pstack-models.md` with YAML frontmatter (`trigger: always_on`) followed by the `# budget` line and role lines. Overwrite the whole file. Never write role lines into project `AGENTS.md` or `GEMINI.md`.

## Paths

| Cursor | Antigravity (AGY) |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.agents/skills/`, `~/.gemini/config/skills/` |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | `~/.gemini/config/plugins/`, `plugin.json` |
| `.cursor/rules/*.mdc`, always-applied rules | `AGENTS.md` or `GEMINI.md` in workspace, or `~/.gemini/config/rules/*.md` with `trigger: always_on`. Antigravity does not read `.mdc` files. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists locally. Read the local copy and never fetch it. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl` |

## Cursor-only features

Antigravity has no Cursor Automations, Bugbot, Cursor cloud agent dashboard, `cursor-team-kit` (`/deslop`, `control-ui`, `control-cli`), or Cursor's built-in PR tool. When a step requires one:

| Cursor | Antigravity (AGY) |
| --- | --- |
| Cursor Automations (`update_state`, `api2.cursor.sh/automations`, routine wakes, `SendToUser`) | Skip with one line: `Skipped in Antigravity: <step>. Cursor Automation is unavailable.` Note that recurring tasks in AGY use `/schedule` or `/automation`, and unattended runs use `/goal`. |
| Bugbot | Triage existing Bugbot PR comments as ordinary GitHub review threads via `gh`. Skip steps that start or configure Bugbot with a one-line skip note. |
| Cursor cloud agents | `environment: "cloud"` maps to `Workspace: "branch"` (isolated Git worktree). Skip cloud-dashboard-only steps with a one-line note. |
| `cursor-team-kit` (`/deslop`, `control-ui`, `control-cli`) | For `/deslop`, perform the cleanup pass directly (`unslop` + `no-comments` / `comment-sicko`). For UI verification, use AGY's built-in `browser` subagent or CLI verification commands. |
| Built-in PR tool | Use `gh pr create` / `gh pr view` / `gh pr edit` as the playbook specifies (not a skip). |
