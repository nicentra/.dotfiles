import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Answers, normalizeAnswers, presetAnswers } from "../src/answers.ts";
import { buildPlan, windowsSteps } from "../src/plan.ts";
import { platformFromOsRelease } from "../src/platform.ts";
import { FONT, hasFont, mergeTerminalSettings, withoutWindowsPath } from "../src/windows.ts";
import { FakeShell, fakeCtx, OS_RELEASE, platform, tmp } from "./helpers.ts";

const wsl = platformFromOsRelease(OS_RELEASE.arch, "x64", true);

/** WSL's interop as a FakeShell: cmd.exe tells the Windows folders, and wslpath finds C:\ at `drive`. */
class FakeWindowsShell extends FakeShell {
  constructor(private readonly drive: string) {
    super();
  }
  override async run(cmd: string[]) {
    await super.run(cmd);
    const folders: Record<string, string> = {
      USERPROFILE: "C:\\Users\\tester",
      LOCALAPPDATA: "C:\\Users\\tester\\AppData\\Local",
      TEMP: "C:\\Users\\tester\\AppData\\Local\\Temp",
    };
    const echoed = cmd[0]?.endsWith("cmd.exe") ? cmd[2]?.match(/^echo %(\w+)%$/)?.[1] : undefined;
    let stdout = echoed ? `${folders[echoed]}\r\n` : "";
    if (cmd[0] === "wslpath" && cmd[1] === "-u" && cmd[2]) stdout = join(this.drive, cmd[2].slice(3).replaceAll("\\", "/"));
    return { code: 0, out: stdout, stdout };
  }
}

/** The windows-claude step the answers plan, on a Windows profile in a temporary folder. */
function claudeOnWindows(a: Answers) {
  const drive = tmp();
  const ctx = { ...fakeCtx(wsl, a), sh: new FakeWindowsShell(drive) };
  const step = windowsSteps(a).find((s) => s.id === "windows-claude");
  if (!step) throw new Error("no windows-claude step");
  return { ctx, step, claude: join(drive, "Users", "tester", ".claude") };
}

describe("Windows Terminal settings", () => {
  const ours = {
    profiles: { defaults: { colorScheme: "Catppuccin Mocha", font: { face: "FiraCode Nerd Font Mono", size: 11 } } },
    schemes: [{ name: "Catppuccin Mocha", background: "#1E1E2E" }],
  };
  test("profile defaults are merged, the rest of the settings stay", () => {
    const settings = { defaultProfile: "{x}", profiles: { defaults: { opacity: 90 }, list: [{ name: "PowerShell" }] }, schemes: [] };
    expect(mergeTerminalSettings(settings, ours)).toEqual({
      defaultProfile: "{x}",
      profiles: {
        defaults: { opacity: 90, colorScheme: "Catppuccin Mocha", font: { face: "FiraCode Nerd Font Mono", size: 11 } },
        list: [{ name: "PowerShell" }],
      },
      schemes: [{ name: "Catppuccin Mocha", background: "#1E1E2E" }],
    });
  });
  test("a scheme with the same name is replaced, other schemes stay", () => {
    const settings = { profiles: {}, schemes: [{ name: "Dracula" }, { name: "Catppuccin Mocha", background: "#000000" }] };
    expect(mergeTerminalSettings(settings, ours).schemes).toEqual([
      { name: "Dracula" },
      { name: "Catppuccin Mocha", background: "#1E1E2E" },
    ]);
  });
});

describe("font", () => {
  test("found in either font directory", () => {
    const system = tmp();
    const user = tmp();
    expect(hasFont([system, user], FONT.files)).toBe(false);
    writeFileSync(join(user, "FiraCodeNerdFont-Regular.ttf"), ""); // not the Mono variant
    expect(hasFont([system, user], FONT.files)).toBe(false);
    writeFileSync(join(user, "FiraCodeNerdFontMono-Regular.ttf"), "");
    expect(hasFont([system, user, "/nonexistent"], FONT.files)).toBe(true);
  });
});

describe("Windows steps", () => {
  test("only on WSL", async () => {
    const ids = async (p: typeof wsl) => (await buildPlan(fakeCtx(p, presetAnswers("workstation")))).steps.map((s) => s.id);
    expect(await ids(platform("arch"))).not.toContain("windows-apps");
    expect(await ids(wsl)).toEqual(expect.arrayContaining(["windows-apps", "windows-font", "windows-terminal", "windows-git"]));
  });
  test("git for Windows brings Git and delta along", () => {
    const a = normalizeAnswers({ windows: { apps: ["Anysphere.Cursor"], git: true } });
    expect(windowsSteps(a)[0]?.detail[0]?.split(" ")).toEqual(["Anysphere.Cursor", "Git.Git", "dandavison.delta"]);
  });
  test("Claude on Windows only with Claude Code picked", () => {
    expect(windowsSteps(presetAnswers("workstation")).map((s) => s.id)).not.toContain("windows-claude");
    const a = normalizeAnswers({ agents: { harnesses: ["claude"] } });
    expect(windowsSteps(a).map((s) => s.id)).toContain("windows-claude");
  });
  test("nothing for a server", () => {
    expect(windowsSteps(presetAnswers("server"))).toEqual([]);
  });
});

describe("Claude Code on Windows", () => {
  test("our other skills are copied beside git-workflow, replacing an older copy, and the rules go into CLAUDE.md", async () => {
    const { ctx, step, claude } = claudeOnWindows(normalizeAnswers({ agents: { harnesses: ["claude"] } }));
    const skills = join(claude, "skills");
    mkdirSync(join(skills, "agent-orchestration"), { recursive: true });
    writeFileSync(join(skills, "agent-orchestration", "SKILL.md"), "an older copy");
    writeFileSync(join(skills, "agent-orchestration", "gone.md"), "no longer in the repo");
    mkdirSync(join(skills, "mine"));
    writeFileSync(join(skills, "mine", "SKILL.md"), "a skill of my own");
    writeFileSync(join(claude, "CLAUDE.md"), "# My own notes\n");

    expect(await step.run(ctx)).toEqual({ status: "done", note: "copied agent-orchestration" });
    const repoSkill = join(ctx.repo, "agents", "skills", "agent-orchestration", "SKILL.md");
    expect(readFileSync(join(skills, "agent-orchestration", "SKILL.md"), "utf8")).toBe(readFileSync(repoSkill, "utf8"));
    expect(existsSync(join(skills, "agent-orchestration", "gone.md"))).toBe(false);
    expect(readFileSync(join(skills, "mine", "SKILL.md"), "utf8")).toBe("a skill of my own");
    const md = readFileSync(join(claude, "CLAUDE.md"), "utf8");
    expect(md).toStartWith("# My own notes\n");
    expect(md).toContain("<!-- working-with-the-user:start");
    expect(ctx.sh.ran.map((c) => c.at(-1))).toContain("--windows"); // git-workflow's install.sh brings itself

    expect(await step.run(ctx)).toEqual({ status: "skipped", note: "up to date" });
  });

  test("without other skills or instructions, only the settings are written", async () => {
    const a = normalizeAnswers({ agents: { harnesses: ["claude"], skills: ["git-workflow"], instructions: false } });
    const { ctx, step, claude } = claudeOnWindows(a);
    await step.run(ctx);
    expect(readdirSync(claude)).toEqual(["settings.json"]);
  });
});

describe("wsl.conf", () => {
  test("adds the key to an existing [interop] section", () => {
    expect(withoutWindowsPath("[boot]\nsystemd=true\n\n[interop]\nenabled = true\n")).toBe(
      "[boot]\nsystemd=true\n\n[interop]\nappendWindowsPath = false\nenabled = true\n",
    );
  });
  test("adds the section when there's none", () => {
    expect(withoutWindowsPath("[boot]\nsystemd=true\n")).toBe("[boot]\nsystemd=true\n\n[interop]\nappendWindowsPath = false\n");
    expect(withoutWindowsPath("")).toBe("[interop]\nappendWindowsPath = false\n");
  });
  test("turns an existing setting off, once", () => {
    const on = "[interop]\nappendWindowsPath = true\n";
    expect(withoutWindowsPath(on)).toBe("[interop]\nappendWindowsPath = false\n");
    expect(withoutWindowsPath(withoutWindowsPath(on))).toBe(withoutWindowsPath(on));
  });
  test("is off unless chosen", () => {
    expect(windowsSteps(presetAnswers("workstation")).map((s) => s.id)).not.toContain("wsl-path");
    expect(windowsSteps(normalizeAnswers({ windows: { trimPath: true } })).map((s) => s.id)).toContain("wsl-path");
  });
});
