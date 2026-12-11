<!-- working-with-the-user:start (managed by the dotfiles installer) -->
# Working with the user

These hold in every project, beside the project's own CLAUDE.md.

**Asking and doing**

- A request to write or rewrite an issue ends with the issue. Say that nothing else was done, and wait for the user's word before doing the work.
- Installing, removing or upgrading software on the user's machine waits for their word.
- A choice a whole project rests on (framework, language, architecture, hosting): research it read-only, give the pros, the cons and your pick, and create nothing until the user agrees. Small, reversible choices inside an agreed plan are yours.
- "Items of your choice" means quick wins: what can be finished and merged soon. Propose a big foundation piece separately instead of starting it.

**Facts**

- When the user states a fact about a tool or the ecosystem that contradicts what you found, take it as probably right. Look for the primary source (the project's own announcement) before answering that you can't confirm it.
- How a real site behaves (the shape of its addresses, what it answers) is found out on the site and backed by actual pages, not said from memory.

**Past conversations**

- Don't read past sessions or threads unless the user names one or tells you to look. Then read only that, for that request.
- That covers:
  - other T3 Code threads;
  - other sessions' Claude Code transcripts and their scratchpads;
  - earlier versions of an issue or a pull request (its edit history, its old titles).
- Work from the code, its git history, issues and pull requests as they stand now, and your memory.
- This session is fine, as is its transcript after a summary, and so are the subagents you started.

**Issues**

- Search the open issues before filing one. A long session forgets what it filed before its context was summarized.

**Subagents**

- Load the `agent-orchestration` skill before delegating work to a subagent, writing a brief, or reviewing or merging a subagent's pull request.

**Windows**

On Windows the user works in Git Bash, never PowerShell or cmd: add no shims, notes or tests for those. In the Bash tool there:

- A heredoc can turn `\n` into a real newline, and can fail on apostrophes. Write a script with the Write tool and run it. Keep heredocs for short text such as commit messages.
- `python` is a pyenv shim with no version set. Run Python through the project's environment (`uv run`, or the project's own script).
- An argument that looks like a POSIX path (`/app/media`) is rewritten before a Windows program sees it, also when it is meant for a container. Prefix the command with `MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'`.
- A folder that holds a junction to a real folder: remove the junction with `cmd //c rmdir <junction>` before `rm -rf`, or the real folder's contents go with it.
<!-- working-with-the-user:end -->
