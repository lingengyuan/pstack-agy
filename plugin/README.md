# pstack for Antigravity (AGY)

Automated Antigravity port of [cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack) (upstream `v0.15.51`).

## Usage

- **Slash command (per task):** Run `/poteto-mode` in Antigravity Desktop or CLI (`agy`).
- **Persistent primary agent:** Select `poteto` in Antigravity Desktop or launch `agy --agent poteto` in CLI.
- **Model split:** Keep your main session on your planning model (e.g. Gemini 4 Neon High). Routine subagents (`poteto-agent`, `comment-sicko`) default to `flash`; escalate complex tasks to `inherit` or `pro`.
- **Swarm rename:** pstack's `swarm` skill is exposed as `/pstack-swarm` so Antigravity's built-in `/swarm` stays intact.

See [docs/harness/antigravity.md](./docs/harness/antigravity.md) for the complete Cursor-to-Antigravity mapping and [docs/guide/README.md](./docs/guide/README.md) for the pstack guide.
