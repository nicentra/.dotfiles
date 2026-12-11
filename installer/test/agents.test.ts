import { describe, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  blockMarkers,
  blockName,
  claudeSettingsStep,
  HARNESSES,
  harness,
  INSTRUCTION_BLOCKS,
  instructionsStep,
  ownSkillStep,
  parseSkill,
  upsertBlock,
} from "../src/agents.ts";
import { normalizeAnswers, presetAnswers } from "../src/answers.ts";
import { agentSteps } from "../src/plan.ts";
import { type FakeShell, fakeCtx, platform } from "./helpers.ts";

const git = blockMarkers("git-workflow");
const user = blockMarkers("working-with-the-user");
const managed = (m: { start: string; end: string }, body: string) => `${m.start} (managed) -->\n${body}\n${m.end}\n`;
const block = managed(git, "# Rules");

describe("upsertBlock", () => {
  test("an empty file gets just the block", () => expect(upsertBlock("", block)).toBe(block));
  test("appends after existing text", () => expect(upsertBlock("# Mine\n", block)).toBe(`# Mine\n\n${block}`));
  test("replaces an older block in place", () => {
    const old = `# Mine\n\n${managed(git, "old")}# After\n`;
    expect(upsertBlock(old, block)).toBe(`# Mine\n\n${block}# After\n`);
  });
  test("is stable", () => expect(upsertBlock(upsertBlock("# Mine\n", block), block)).toBe(upsertBlock("# Mine\n", block)));

  test("two blocks share a file: each is replaced in place, the other and the rest stay", () => {
    let text = upsertBlock(upsertBlock("# Mine\n", managed(git, "git v1")), managed(user, "user v1"));
    expect(text).toBe(`# Mine\n\n${managed(git, "git v1")}\n${managed(user, "user v1")}`);
    text += "\n# Notes added later\n";
    text = upsertBlock(text, managed(git, "git v2"));
    expect(text).toBe(`# Mine\n\n${managed(git, "git v2")}\n${managed(user, "user v1")}\n# Notes added later\n`);
    text = upsertBlock(text, managed(user, "user v2"));
    expect(text).toBe(`# Mine\n\n${managed(git, "git v2")}\n${managed(user, "user v2")}\n# Notes added later\n`);
  });

  test("a block is named by its first line, and one without markers is refused", () => {
    expect(blockName(managed(user, "# Rules"))).toBe("working-with-the-user");
    expect(() => upsertBlock("# Mine\n", "# Rules without markers\n")).toThrow("<!-- <name>:start");
  });

  test("each block of the repo carries the markers of its name", () => {
    for (const [name, file] of Object.entries(INSTRUCTION_BLOCKS)) {
      const text = readFileSync(join(import.meta.dir, "..", "..", file), "utf8");
      expect(blockName(text), file).toBe(name);
      expect(text.trimEnd(), file).toEndWith(blockMarkers(name).end);
    }
  });
});

describe("skills", () => {
  test("parses owner/repo@skill, and our own skills by name", () => {
    expect(parseSkill("anthropics/skills@frontend-design")).toEqual({ source: "anthropics/skills", name: "frontend-design" });
    expect(parseSkill("git-workflow")).toEqual({ name: "git-workflow" });
  });

  test("our skill is linked through the shared directory, and what was there is backed up", async () => {
    const ctx = fakeCtx(platform("arch"), presetAnswers("workstation"));
    mkdirSync(join(ctx.home, ".gemini", "config", "skills", "git-workflow"), { recursive: true }); // a stale copy
    const result = await ownSkillStep("git-workflow", [harness("codex"), harness("antigravity")]).run(ctx);
    expect(result.status).toBe("done");
    const canonical = join(ctx.home, ".agents", "skills", "git-workflow");
    expect(resolve(readlinkSync(canonical))).toBe(join(ctx.repo, "agents", "skills", "git-workflow"));
    expect(readlinkSync(join(ctx.home, ".gemini", "config", "skills", "git-workflow"))).toBe(canonical);
    expect(lstatSync(join(ctx.home, ".local", "bin", "git-wt")).isSymbolicLink()).toBe(true);
    expect(ctx.backup.moved).toEqual([".gemini/config/skills/git-workflow"]);
    expect((await ownSkillStep("git-workflow", [harness("codex"), harness("antigravity")]).run(ctx)).status).toBe("skipped");
  });

  test("a link that ends at the same file is left alone", async () => {
    const ctx = fakeCtx(platform("arch"), presetAnswers("workstation"));
    await ownSkillStep("git-workflow", [harness("claude")]).run(ctx);
    // what git-workflow's installer does: link git-wt through ~/.claude/skills instead
    const gitWt = join(ctx.home, ".local", "bin", "git-wt");
    rmSync(gitWt);
    symlinkSync(join(ctx.home, ".claude", "skills", "git-workflow", "bin", "git-wt"), gitWt);
    expect((await ownSkillStep("git-workflow", [harness("claude")]).run(ctx)).status).toBe("skipped");
  });

  test("another skill of ours is linked like any, without git-workflow's git wt and installer", async () => {
    const ctx = fakeCtx(platform("arch"), presetAnswers("workstation"));
    expect((await ownSkillStep("agent-orchestration", [harness("claude"), harness("codex")]).run(ctx)).status).toBe("done");
    const canonical = join(ctx.home, ".agents", "skills", "agent-orchestration");
    expect(resolve(readlinkSync(canonical))).toBe(join(ctx.repo, "agents", "skills", "agent-orchestration"));
    expect(readlinkSync(join(ctx.home, ".claude", "skills", "agent-orchestration"))).toBe(canonical);
    expect(existsSync(join(ctx.home, ".claude", "skills", "agent-orchestration", "SKILL.md"))).toBe(true);
    expect(existsSync(join(ctx.home, ".local", "bin", "git-wt"))).toBe(false);
    expect((ctx.sh as FakeShell).ran).toEqual([]);
    expect((await ownSkillStep("agent-orchestration", [harness("claude"), harness("codex")]).run(ctx)).status).toBe("skipped");
  });
});

describe("agent steps", () => {
  test("nothing without a harness", () => {
    expect(agentSteps(presetAnswers("workstation"), [])).toEqual([]);
  });

  test("harnesses, skills, instructions, then Claude settings", () => {
    const a = normalizeAnswers({ agents: { harnesses: ["claude", "codex"] } });
    expect(agentSteps(a, []).map((s) => s.id)).toEqual([
      "agent:claude",
      "agent:codex",
      "skill:git-workflow",
      "skill:agent-orchestration",
      "skill:frontend-design",
      "skill:find-skills",
      "agent-instructions",
      "claude-settings",
    ]);
  });

  test("without git-workflow, the instructions are the rules for working with the user alone", async () => {
    const a = normalizeAnswers({ agents: { harnesses: ["codex"], skills: ["vercel-labs/skills@find-skills"] } });
    const step = agentSteps(a, []).find((s) => s.id === "agent-instructions");
    if (!step) throw new Error("no instructions step without git-workflow");
    const ctx = fakeCtx(platform("arch"), a);
    expect((await step.run(ctx)).status).toBe("done");
    const codex = readFileSync(join(ctx.home, ".codex", "AGENTS.md"), "utf8");
    expect(codex).toStartWith(user.start);
    expect(codex).not.toContain(git.start);
  });

  test("no instructions when they're turned off", () => {
    const a = normalizeAnswers({ agents: { harnesses: ["codex"], instructions: false } });
    expect(agentSteps(a, []).map((s) => s.id)).not.toContain("agent-instructions");
  });

  test("Claude settings only with Claude", () => {
    const a = normalizeAnswers({ agents: { harnesses: ["opencode"] } });
    expect(agentSteps(a, []).map((s) => s.id)).not.toContain("claude-settings");
  });

  test("every harness has an install script and a skills id", () => {
    for (const h of HARNESSES) {
      expect(h.install.url, h.id).toStartWith("https://");
      expect(h.skillsAgent, h.id).toBeTruthy();
    }
  });
});

describe("instructions and settings", () => {
  test("both blocks go into each harness's instructions file, once", async () => {
    const ctx = fakeCtx(platform("arch"), presetAnswers("workstation"));
    mkdirSync(join(ctx.home, ".codex"), { recursive: true });
    writeFileSync(join(ctx.home, ".codex", "AGENTS.md"), "# My own notes\n");
    const step = instructionsStep([harness("codex"), harness("opencode")], ["git-workflow", "working-with-the-user"]);
    expect((await step.run(ctx)).status).toBe("done");
    const codex = readFileSync(join(ctx.home, ".codex", "AGENTS.md"), "utf8");
    expect(codex).toStartWith("# My own notes\n");
    expect(codex).toContain(git.start);
    expect(codex).toContain(user.start);
    expect(readFileSync(join(ctx.home, ".config", "opencode", "AGENTS.md"), "utf8")).toContain(user.start);
    expect((await step.run(ctx)).status).toBe("skipped");
  });

  test("Claude settings are merged: ours win, the rest stays, the original is kept once", async () => {
    const ctx = fakeCtx(platform("arch"), presetAnswers("workstation"));
    const file = join(ctx.home, ".claude", "settings.json");
    mkdirSync(join(ctx.home, ".claude"));
    writeFileSync(file, JSON.stringify({ theme: "light", hooks: { Stop: [] } }));
    expect((await claudeSettingsStep().run(ctx)).status).toBe("done");
    const merged = JSON.parse(readFileSync(file, "utf8"));
    expect(merged).toMatchObject({ theme: "dark", editorMode: "vim", hooks: { Stop: [] } });
    expect(existsSync(`${file}.bak-dotfiles`)).toBe(true);
    expect((await claudeSettingsStep().run(ctx)).status).toBe("skipped");
  });
});
