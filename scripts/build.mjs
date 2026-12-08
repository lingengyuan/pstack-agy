#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix, relative, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "plugin");
const ADAPTER_SRC = join(ROOT, "adapter", "antigravity.md");
const POTETO_MAIN_AGENT_SRC = join(ROOT, "adapter", "agents", "poteto.md");
const ADAPTER_REL = "docs/harness/antigravity.md";
const GUIDE_REL = "docs/guide";
const UPSTREAM_REPO = "https://github.com/cursor/plugins.git";
const UPSTREAM_GITHUB = "https://github.com/cursor/plugins";
const PORT_REPO = "https://github.com/lingengyuan/pstack-agy";

const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LINK_RE = /\]\(([^)\s]+)\)/g;
const ALLOWED_MODELS = new Set(["inherit", "flash_lite", "flash", "pro"]);
const ALLOWED_PLUGIN_KEYS = new Set([
  "name",
  "displayName",
  "version",
  "description",
  "logo",
  "suggestedPrompts",
  "author",
  "homepage",
  "repository",
  "disabled",
]);

const SWARM_RENAMED = "pstack-swarm";

const TERMS = [
  { key: "`Task`", re: /`Task`|\bTask (tool|subagent|call)/ },
  { key: "`AskQuestion`", re: /AskQuestion/ },
  { key: "todolist", re: /\btodo ?list\b/i },
  { key: "generalPurpose", re: /generalPurpose/ },
  { key: "poteto-agent", re: /poteto-agent/ },
  { key: "comment-sicko", re: /comment-sicko/ },
  { key: "`readonly: true`", re: /readonly: (true|false)|readonly\/Ask/ },
  { key: '`environment: "cloud"`', re: /environment: "(cloud|local)"/ },
  { key: "cloud_base_branch", re: /cloud_base_branch/ },
  { key: "`run_in_background: true`", re: /run_in_background/ },
  { key: "`resume`", re: /`resume`/ },
  { key: "`file_attachments`", re: /file_attachments/ },
  { key: "`claude-*`", re: /\bclaude-[a-z]+-\d/ },
  { key: "`grok-*`", re: /\bgrok-\d/ },
  { key: "`gpt-*`", re: /\bgpt-\d/ },
  { key: "`inherit-parent`", re: /inherit-parent/ },
  { key: "pstack-models.mdc", re: /pstack-models\.mdc/ },
  { key: ".cursor/skills/", re: /\.cursor\/skills/ },
  { key: "~/.cursor/plugins/", re: /\.cursor\/plugins|\.cursor-plugin/ },
  { key: ".cursor/rules/", re: /\.cursor\/rules|always-applied rule/ },
  { key: "agent-transcripts", re: /agent-transcripts|\.cursor\/projects/ },
  {
    key: "Cursor Automations",
    re: /Bugbot|Cursor [Aa]utomation|cursor\.(sh|com)\/automations|[Cc]loud [Aa]gent|built-in PR tool/,
  },
];
const ROUTE_KEY = "Run another pstack skill";

function parseArgs(argv) {
  const args = { upstream: null, fetch: false, check: false, writeSha: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--upstream") {
      args.upstream = argv[++i];
    } else if (arg === "--fetch") {
      args.fetch = true;
    } else if (arg === "--check") {
      args.check = true;
    } else if (arg === "--write-sha") {
      args.writeSha = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function readEntry(path) {
  return {
    bytes: readFileSync(path),
    executable: (statSync(path).mode & 0o111) !== 0,
  };
}

function stripFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n*/);
  if (!match) return { frontmatter: "", body: markdown };
  return { frontmatter: match[1], body: markdown.slice(match[0].length) };
}

function parseSimpleFrontmatter(frontmatter) {
  const out = {};
  const lines = frontmatter.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if (val === ">-" || val === ">" || val === "|-" || val === "|") {
      const folded = [];
      while (i + 1 < lines.length && /^[ \t]+/.test(lines[i + 1])) {
        folded.push(lines[++i].trim());
      }
      val = folded.join(" ");
    } else {
      val = val.replace(/^(["'])(.*)\1$/, "$2");
    }
    out[key] = val;
  }
  return out;
}

function fetchUpstream() {
  const tmpDir = join(ROOT, ".tmp", "upstream-cursor-plugins");
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(dirname(tmpDir), { recursive: true });
  execFileSync(
    "git",
    ["clone", "--depth", "1", "--filter=blob:none", "--sparse", UPSTREAM_REPO, tmpDir],
    { stdio: "inherit" }
  );
  execFileSync("git", ["-C", tmpDir, "sparse-checkout", "set", "pstack"], {
    stdio: "inherit",
  });
  const sha = execFileSync(
    "git",
    ["-C", tmpDir, "log", "-1", "--format=%H", "--", "pstack"],
    { encoding: "utf8" }
  ).trim();
  const headSha = execFileSync("git", ["-C", tmpDir, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  return { pstackDir: join(tmpDir, "pstack"), sha: sha || headSha };
}

function rewriteSwarmReferences(text) {
  return text
    .replaceAll("../swarm/", `../${SWARM_RENAMED}/`)
    .replaceAll("./skills/swarm/", `./skills/${SWARM_RENAMED}/`)
    .replaceAll("skills/swarm/", `skills/${SWARM_RENAMED}/`)
    .replaceAll("`/swarm`", `\`/${SWARM_RENAMED}\``)
    .replace(/`\/swarm(\s)/g, `\`/${SWARM_RENAMED}$1`)
    .replaceAll("**swarm**", `**${SWARM_RENAMED}**`)
    .replaceAll("(`interrogate`, `swarm`)", `(\`interrogate\`, \`${SWARM_RENAMED}\`)`)
    .replaceAll("(`arena`, `swarm`, `interrogate`)", `(\`arena\`, \`${SWARM_RENAMED}\`, \`interrogate\`)`)
    .replaceAll("`arena`, `swarm`, `interrogate`", `\`arena\`, \`${SWARM_RENAMED}\`, \`interrogate\``);
}

function rewriteSwarmSkillFrontmatter(text) {
  return text
    .replace(/^name:\s*swarm\s*$/m, `name: ${SWARM_RENAMED}`)
    .replaceAll("Use for /swarm,", `Use for /${SWARM_RENAMED},`);
}

function buildPotetoAgent(upstreamAgentMd) {
  const { body } = stripFrontmatter(upstreamAgentMd);
  const adaptedBody = body
    .replaceAll("~/.cursor/plugins/", "~/.gemini/config/plugins/")
    .replaceAll(".cursor-plugin/plugin.json", "plugin.json")
    .replace(
      "Navigate to a leaf `principle-*` skill whenever you apply that principle.",
      "Also read `docs/harness/antigravity.md` from the same `pstack` plugin directory to map Cursor tool names, subagent fields, and model tiers to Antigravity. Navigate to a leaf `principle-*` skill whenever you apply that principle."
    );

  return `---
name: poteto-agent
description: >-
  Delegate subagent for code-writing and helper tasks spawned during a
  /poteto-mode run. Defaults to the lightweight flash tier for routine
  execution; pass Model "inherit" or "pro" from the parent for complex tasks.
mainAgent: false
subagent: true
model: flash
tools:
  - read_file
  - edit_file
  - write_file
  - run_command
  - manage_task
  - search_web
inheritMcp: true
inheritCustomizations: true
---

${adaptedBody.trim()}
`;
}

function buildCommentSickoAgent(upstreamAgentMd) {
  const { body } = stripFrontmatter(upstreamAgentMd);
  return `---
name: comment-sicko
description: A deranged comment-hater that savors deletion and condemns workaround code.
mainAgent: false
subagent: true
model: flash
tools:
  - read_file
  - edit_file
  - run_command
  - manage_task
inheritMcp: true
inheritCustomizations: true
---

${body.trim()}
`;
}

function buildPluginReadme(upstreamManifest) {
  return `# pstack for Antigravity (AGY)

Automated Antigravity port of [cursor/plugins/pstack](${UPSTREAM_GITHUB}/tree/main/pstack) (upstream \`v${upstreamManifest.version}\`).

## Usage

- **Slash command (per task):** Run \`/poteto-mode\` in Antigravity Desktop or CLI (\`agy\`).
- **Persistent primary agent:** Select \`poteto\` in Antigravity Desktop or launch \`agy --agent poteto\` in CLI.
- **Model split:** Keep your main session on your planning model (e.g. Gemini 4 Neon High). Routine subagents (\`poteto-agent\`, \`comment-sicko\`) default to \`flash\`; escalate complex tasks to \`inherit\` or \`pro\`.
- **Swarm rename:** pstack's \`swarm\` skill is exposed as \`/${SWARM_RENAMED}\` so Antigravity's built-in \`/swarm\` stays intact.

See [docs/harness/antigravity.md](./docs/harness/antigravity.md) for the complete Cursor-to-Antigravity mapping and [docs/guide/README.md](./docs/guide/README.md) for the pstack guide.
`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  let pstackDir;
  let upstreamSha = args.writeSha;

  if (args.fetch) {
    const fetched = fetchUpstream();
    pstackDir = fetched.pstackDir;
    upstreamSha = upstreamSha || fetched.sha;
  } else if (args.upstream) {
    pstackDir = resolvePath(args.upstream);
  } else {
    throw new Error("Specify --upstream <path/to/pstack> or --fetch");
  }

  const skillsDir = join(pstackDir, "skills");
  if (!existsSync(join(pstackDir, "plugin.json")) || !existsSync(skillsDir)) {
    throw new Error(`Invalid upstream pstack directory: ${pstackDir}`);
  }

  const upstreamManifest = JSON.parse(readFileSync(join(pstackDir, "plugin.json"), "utf8"));
  const adapterText = readFileSync(ADAPTER_SRC, "utf8");
  const potetoMainAgentText = readFileSync(POTETO_MAIN_AGENT_SRC, "utf8");

  const upstreamSkills = readdirSync(skillsDir)
    .filter((name) => existsSync(join(skillsDir, name, "SKILL.md")))
    .sort();

  const mappedSkillNames = upstreamSkills.map((s) => (s === "swarm" ? SWARM_RENAMED : s));
  const problems = [];
  const usedTerms = new Map();

  function classifySkill(skill) {
    const dir = join(skillsDir, skill);
    const others = upstreamSkills.filter((n) => n !== skill).join("|");
    const routeRe = new RegExp(`the \\*\\*(?<bold>${others})\\*\\* skill|\`/(?<command>${others})\``, "g");
    const linksToSkill = (line, name) => line.includes(`(../${name}/`);
    const namesBareSkill = (line) =>
      [...line.matchAll(routeRe)].some(({ groups }) => !linksToSkill(line, groups.bold ?? groups.command));

    const uses = new Set();
    for (const filePath of walk(dir).filter((p) => p.endsWith(".md"))) {
      const text = readFileSync(filePath, "utf8");
      for (const term of TERMS) {
        if (term.re.test(text)) uses.add(term.key);
      }
      if (text.split("\n").some(namesBareSkill)) uses.add(ROUTE_KEY);
    }
    const skillMd = readFileSync(join(dir, "SKILL.md"), "utf8");
    const wrap = uses.size > 0 && /^# /m.test(skillMd);
    return { uses, wrap };
  }

  const classifications = new Map(upstreamSkills.map((skill) => [skill, classifySkill(skill)]));

  for (const [skill, { uses, wrap }] of classifications) {
    if (uses.size > 0 && !wrap) {
      problems.push(`skills/${skill}/SKILL.md uses Cursor names but has no H1 heading`);
    }
    for (const key of uses) {
      usedTerms.set(key, [...(usedTerms.get(key) ?? []), skill]);
    }
  }

  for (const [key, skillsUsing] of usedTerms) {
    if (!adapterText.includes(key)) {
      problems.push(
        `adapter/antigravity.md has no coverage for ${key} (used by: ${skillsUsing.slice(0, 5).join(", ")})`
      );
    }
  }

  // Collect generated files in memory: path relative to plugin/ -> { bytes, executable }
  const files = new Map();

  // 1. Copy skills (with swarm -> pstack-swarm)
  for (const skill of upstreamSkills) {
    const targetSkill = skill === "swarm" ? SWARM_RENAMED : skill;
    const srcSkillDir = join(skillsDir, skill);
    for (const srcPath of walk(srcSkillDir)) {
      const relInsideSkill = relative(srcSkillDir, srcPath).split("\\").join("/");
      const outRel = `skills/${targetSkill}/${relInsideSkill}`;
      const entry = readEntry(srcPath);
      if (outRel.endsWith(".md")) {
        let text = entry.bytes.toString("utf8");
        if (skill === "swarm" && relInsideSkill === "SKILL.md") {
          text = rewriteSwarmSkillFrontmatter(text);
        }
        text = rewriteSwarmReferences(text);
        entry.bytes = Buffer.from(text, "utf8");
      }
      files.set(outRel, entry);
    }
  }

  // Inject adapter note into every wrapped SKILL.md
  const adapterLine =
    `In Antigravity (AGY), read [the Antigravity adapter](../../${ADAPTER_REL}) once per session before following this skill. ` +
    "It maps Cursor names, subagent fields, and model tiers to Antigravity.";

  for (const [skill, { wrap }] of classifications) {
    if (!wrap) continue;
    const targetSkill = skill === "swarm" ? SWARM_RENAMED : skill;
    const outRel = `skills/${targetSkill}/SKILL.md`;
    const entry = files.get(outRel);
    const text = entry.bytes.toString("utf8");
    entry.bytes = Buffer.from(text.replace(/^(# .*)\n+/m, `$1\n\n${adapterLine}\n\n`), "utf8");
  }

  // 2. Copy docs/guide/
  const guideDir = join(pstackDir, GUIDE_REL);
  if (existsSync(guideDir)) {
    for (const srcPath of walk(guideDir)) {
      const outRel = relative(pstackDir, srcPath).split("\\").join("/");
      const entry = readEntry(srcPath);
      if (outRel.endsWith(".md")) {
        entry.bytes = Buffer.from(rewriteSwarmReferences(entry.bytes.toString("utf8")), "utf8");
      }
      files.set(outRel, entry);
    }
  }

  // 3. Copy adapter doc, assets/logo.png, LICENSE, README.md
  files.set(ADAPTER_REL, { bytes: Buffer.from(adapterText, "utf8"), executable: false });
  const logoSrc = join(pstackDir, "assets", "logo.png");
  if (existsSync(logoSrc)) {
    files.set("assets/logo.png", readEntry(logoSrc));
  }
  const licenseSrc = join(pstackDir, "LICENSE");
  if (existsSync(licenseSrc)) {
    files.set("LICENSE", readEntry(licenseSrc));
  }
  files.set("README.md", {
    bytes: Buffer.from(buildPluginReadme(upstreamManifest), "utf8"),
    executable: false,
  });

  // 4. Build AGY-compliant agents
  files.set("agents/poteto.md", {
    bytes: Buffer.from(potetoMainAgentText, "utf8"),
    executable: false,
  });
  const potetoAgentSrc = join(pstackDir, "agents", "poteto-agent.md");
  if (existsSync(potetoAgentSrc)) {
    files.set("agents/poteto-agent.md", {
      bytes: Buffer.from(buildPotetoAgent(readFileSync(potetoAgentSrc, "utf8")), "utf8"),
      executable: false,
    });
  }
  const commentSickoSrc = join(pstackDir, "agents", "comment-sicko.md");
  if (existsSync(commentSickoSrc)) {
    files.set("agents/comment-sicko.md", {
      bytes: Buffer.from(buildCommentSickoAgent(readFileSync(commentSickoSrc, "utf8")), "utf8"),
      executable: false,
    });
  }

  // 5. Build clean AGY plugin.json
  const pluginManifest = {
    name: "pstack",
    displayName: "pstack",
    version: upstreamManifest.version || "0.1.0",
    description:
      upstreamManifest.description ||
      "Rigorous agent workflows and engineering principles ported from cursor/plugins/pstack to Antigravity.",
    logo: "assets/logo.png",
    author: {
      name: "Lauren Tan (Antigravity port by lingengyuan)",
    },
    homepage: PORT_REPO,
    repository: PORT_REPO,
    suggestedPrompts: [
      "/poteto-mode Investigate this codebase and plan the smallest clean fix",
      "/interrogate Review my current branch diff and prove any bugs you find",
      "/unslop Tighten this technical doc and cut AI prose patterns",
    ],
  };
  files.set("plugin.json", {
    bytes: Buffer.from(`${JSON.stringify(pluginManifest, null, 2)}\n`, "utf8"),
    executable: false,
  });

  // 6. Rewrite relative links that point to excluded upstream files (e.g. automations/, .cursor-plugin/)
  const hasFileOrDir = (target) =>
    files.has(target) || [...files.keys()].some((k) => k.startsWith(`${target}/`));

  function resolveRelativeTarget(fromPath, href) {
    const clean = href.replace(/[#?].*/, "");
    if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean) || clean.startsWith("/")) return undefined;
    return posix.join(posix.dirname(fromPath), clean).replace(/\/$/, "");
  }

  for (const [relPath, entry] of files) {
    if (!relPath.endsWith(".md")) continue;
    const text = entry.bytes.toString("utf8").replace(LINK_RE, (full, href) => {
      const target = resolveRelativeTarget(relPath, href);
      if (!target || target.split("/")[0] === ".." || hasFileOrDir(target)) return full;
      // Check if it exists in upstream pstack (mapping pstack-swarm back to swarm)
      const upstreamCandidate = target.replace(/^skills\/pstack-swarm\b/, "skills/swarm");
      const upstreamFull = join(pstackDir, upstreamCandidate);
      if (existsSync(upstreamFull)) {
        const kind = statSync(upstreamFull).isDirectory() ? "tree" : "blob";
        const suffix = href.slice(href.search(/[#?]|$/));
        return `](${UPSTREAM_GITHUB}/${kind}/main/pstack/${upstreamCandidate}${suffix})`;
      }
      return full;
    });
    entry.bytes = Buffer.from(text, "utf8");
  }

  // 7. Structural validations (AGY plugin loader invariants)
  for (const key of Object.keys(pluginManifest)) {
    if (!ALLOWED_PLUGIN_KEYS.has(key)) {
      problems.push(`plugin.json has unsupported top-level key: ${key}`);
    }
  }
  if (pluginManifest.logo && !files.has(pluginManifest.logo)) {
    problems.push(`plugin.json logo missing: ${pluginManifest.logo}`);
  }

  for (const targetSkill of mappedSkillNames) {
    if (targetSkill === "swarm") {
      problems.push("Skill 'swarm' collides with Antigravity built-in /swarm");
    }
    const skillPath = `skills/${targetSkill}/SKILL.md`;
    const entry = files.get(skillPath);
    if (!entry) {
      problems.push(`Missing ${skillPath}`);
      continue;
    }
    const { frontmatter } = stripFrontmatter(entry.bytes.toString("utf8"));
    const fm = parseSimpleFrontmatter(frontmatter);
    if (fm.name !== targetSkill) {
      problems.push(`${skillPath} frontmatter name=${JSON.stringify(fm.name)} !== ${targetSkill}`);
    }
    if (!SKILL_NAME_RE.test(targetSkill) || targetSkill.length > 64) {
      problems.push(`Invalid skill name: ${targetSkill}`);
    }
    if (!fm.description || fm.description.length > 1024) {
      problems.push(`${skillPath} missing or oversized description`);
    }
  }

  for (const [relPath, entry] of files) {
    if (!relPath.startsWith("agents/") || !relPath.endsWith(".md")) continue;
    const { frontmatter } = stripFrontmatter(entry.bytes.toString("utf8"));
    const fm = parseSimpleFrontmatter(frontmatter);
    if (!fm.name || !fm.description) {
      problems.push(`${relPath} missing required name or description`);
    }
    if (fm.model && !ALLOWED_MODELS.has(fm.model)) {
      problems.push(`${relPath} has invalid AGY model tier: ${fm.model}`);
    }
  }

  for (const [relPath, entry] of files) {
    if (!relPath.endsWith(".md")) continue;
    for (const [, href] of entry.bytes.toString("utf8").matchAll(LINK_RE)) {
      const target = resolveRelativeTarget(relPath, href);
      if (target && !target.startsWith("..") && !hasFileOrDir(target)) {
        const upstreamCandidate = target.replace(/^skills\/pstack-swarm\b/, "skills/swarm");
        if (existsSync(join(pstackDir, upstreamCandidate))) {
          problems.push(`${relPath} has unresolved link to ${href}`);
        }
      }
    }
  }

  if (problems.length > 0) {
    for (const p of problems) console.error(`FAIL: ${p}`);
    process.exit(1);
  }

  if (args.check) {
    const onDisk = new Map(
      existsSync(OUT)
        ? walk(OUT).map((p) => [relative(OUT, p).split("\\").join("/"), readEntry(p)])
        : []
    );
    const allKeys = [...new Set([...files.keys(), ...onDisk.keys()])].sort();
    const drifted = allKeys.filter((k) => {
      const want = files.get(k);
      const have = onDisk.get(k);
      return !want || !have || !want.bytes.equals(have.bytes) || want.executable !== have.executable;
    });
    if (drifted.length > 0) {
      console.error(`plugin/ is out of date (${drifted.length} drifted files):`);
      for (const k of drifted.slice(0, 20)) console.error(`  ${k}`);
      process.exit(1);
    }
    console.log("OK: plugin/ is up to date.");
    return;
  }

  rmSync(OUT, { recursive: true, force: true });
  for (const [relPath, { bytes, executable }] of files) {
    const dest = join(OUT, relPath);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    chmodSync(dest, executable ? 0o755 : 0o644);
  }

  if (upstreamSha) {
    writeFileSync(join(ROOT, ".upstream-sha"), `${upstreamSha}\n`, "utf8");
  }

  const wrappedCount = [...classifications.values()].filter((c) => c.wrap).length;
  console.log(
    `Built plugin/ (v${pluginManifest.version}): ${mappedSkillNames.length} skills (${wrappedCount} wrapped with AGY adapter), 3 agents, ${files.size} total files.`
  );
}

main();
