# pstack-agy

Automated [Antigravity (AGY)](https://antigravity.google) port of [cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack) (by Lauren Tan / poteto), usable across both **Antigravity Desktop** and **Antigravity CLI (`agy`)**.

Upstream changes in `cursor/plugins/pstack` are checked daily via GitHub Actions. Whenever upstream updates, the workflow rebuilds [`plugin/`](./plugin) and opens (or updates) a **Pull Request** on `sync/upstream-pstack` with the upstream commit list and diff summary so you get notified and can review before merging. If validation fails (for example, upstream introduces a new Cursor-only concept), it opens a **`sync-failure` Issue** instead.

## What's Inside `plugin/`

- **60 skills** from `cursor/plugins/pstack` (all preserve `disable-model-invocation: true`, so they do not bloat your normal context window).
- **3 Antigravity agents**:
  - `poteto` (`mainAgent: true`): Persistent primary session agent for `agy --agent poteto` or Antigravity Desktop agent picker.
  - `poteto-agent` (`subagent: true`, default `model: flash`): Delegate execution subagent for `/poteto-mode` runs.
  - `comment-sicko` (`subagent: true`, default `model: flash`): Aggressive comment-pruning reviewer.
- **Antigravity Harness Adapter** ([`adapter/antigravity.md`](./adapter/antigravity.md) → `plugin/docs/harness/antigravity.md`): Maps Cursor tool names, subagent fields, paths, and model slugs to native Antigravity tools and tiers.
- **Built-in `/swarm` collision avoidance**: Upstream `swarm` skill is renamed to `pstack-swarm` (`/pstack-swarm`) so Antigravity's native `/swarm` stays untouched.

## Model Tier Strategy (Planner + Lightweight Execution)

Antigravity subagents accept abstract tiers (`flash_lite`, `flash`, `inherit`, `pro`) rather than raw Cursor model slugs:

| Role | Tier | Behavior |
| --- | --- | --- |
| Main session (`poteto` / `/poteto-mode`) | Your active session model (e.g. Gemini 4 Neon High) | Framing, playbook selection, planning, delegation, final diff review |
| Routine implementation, tests, `pstack-swarm`, `comment-sicko` | `flash` | Fast, lightweight subagent execution |
| Complex features, subtle root-cause debugging, high-stakes reviews | `inherit` or `pro` | Escalated by the planner on demand |

## Install in Antigravity (CLI & Desktop)

Install directly from GitHub:

```bash
agy plugin install https://github.com/lingengyuan/pstack-agy/tree/main/plugin
```

Or install from a local clone:

```bash
git clone https://github.com/lingengyuan/pstack-agy.git
agy plugin install ./pstack-agy/plugin
```

Plugins installed under `~/.gemini/config/plugins/` are shared automatically between **Antigravity CLI** and **Antigravity Desktop**.

### Usage

- **Per-task invocation**: Type `/poteto-mode`, `/interrogate`, `/arena`, `/unslop`, `/why`, `/pstack-swarm`, etc. in CLI or Desktop.
- **Persistent primary agent**:
  - CLI: `agy --agent poteto`
  - Desktop: Select **poteto** as the conversation agent.

### Updating Locally

Whenever GitHub Actions syncs a new upstream commit to `main`, reinstall or re-sync `~/.gemini/config/plugins/pstack/` from `plugin/` (e.g., via `agy plugin install https://github.com/lingengyuan/pstack-agy/tree/main/plugin` or your own skill/sync manager such as Magpie).

## Repository Layout

```text
├── .github/workflows/sync.yml   # Daily upstream check + rebuild + PR / failure Issue
├── .upstream-sha                # Last synced cursor/plugins commit SHA for pstack/
├── adapter/
│   ├── antigravity.md           # Cursor -> Antigravity mapping table (source of truth)
│   └── agents/poteto.md         # Persistent primary agent template
├── scripts/
│   └── build.mjs                # Deterministic generator & structural validator
└── plugin/                      # Generated AGY plugin (validated with `agy plugin validate --strict`)
```

## Rebuild Locally

```bash
node scripts/build.mjs --fetch
agy plugin validate --strict ./plugin
```

## License

Upstream `pstack` is MIT-licensed (see [`plugin/LICENSE`](./plugin/LICENSE)).
