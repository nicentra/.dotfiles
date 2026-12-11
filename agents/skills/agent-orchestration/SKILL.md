---
name: agent-orchestration
description: How this user's work is split between the lead agent and subagents (children). What goes to a child and what the lead does itself, how many children run at once, the scratch folder and the brief, what a child may do, review, which checks run where, merging as pull requests come in or as a chain, and the pitfalls of T3 Code's delegation. Load before delegating work to a subagent, writing a brief, or reviewing or merging a subagent's pull request.
---

# Agent orchestration

The lead is the session the user talks to. It owns the issues, the briefs, the review, the checks, the board and the merges. Children do the heavy implementation work. What is particular to a project (its commands, its checks, whether the lead merges without being asked) is in that project's CLAUDE.md, or in the project's memory where it is the user's own.

## 1. Who does what

- **Children:** the heavy work. A feature, a bug fix with its tests, anything that needs real code and tests.
- **The lead itself:** small things that cost more to hand over than to do. A documentation fix, a review finding of a few lines, a merge conflict, bringing a branch up to the default branch.
- **Only the lead:** issues, briefs, review, checks, the board, merging, and anything that needs the user's own accounts, sessions or real sites. A child never gets those.
- One child is fine for one task. The point is not to keep the lead's context busy with heavy work.

## 2. How many at once

- **Default:** at most three implementation children, plus one more that only fixes bugs.
- The default holds until the user says otherwise. A request that names another number ("use five agents for this") holds for that request only.
- This section changes only when the user says the default itself changes. A one-off number is no reason to edit it.
- Start the next child as soon as a place is free. When a child reports, fill its place (and any other free one) first, then review what it brought.

## 3. The scratch folder

Everything the lead and its children write down goes into the project's scratch folder, `tmp/scratchpad/` in the main checkout, so the user can read the briefs and follow the work.

- `tmp/` has to be ignored by git. If the project doesn't ignore it, add that in a pull request first.
- Each task gets a folder named after its issue and what it is, e.g. `tmp/scratchpad/827-new-window/`. The brief is `brief.md` in it, and the lead's notes on the task (the review, what was checked) go there too.
- The brief tells the child that every working note, measurement and screenshot it makes goes into that folder, and that it never deletes a screenshot it made.
- Give the folder by its absolute path. A child's worktree has its own, empty `tmp/`.
- `tmp/scratchpad/child-rules.md` holds what every child of that project needs. Each brief says to read it first.
- Never in the scratch folder: copies of the user's browser sessions, cookies, tokens or any other secret. Those stay in the session's own temporary folder and are deleted once the check is done.
- The work itself (code, tests, documentation) happens in worktrees, never in the scratch folder.

## 4. Starting a child

- In T3 Code: `delegate_task` with `isolation: "worktree"`, `role: "implementation"` and `target: {model: "claude-opus-5-5", options: {effort: "xhigh"}}`, unless the user names another model or effort. The task text is only: "Read `<absolute path of brief.md>` and do what it says. It is your whole task."
- A child for a repository outside the thread's project: `isolation: "shared"`. The brief says that its shell starts in another checkout, which it leaves alone, and that it makes its own worktree with `git -C ~/Projects/<repo> wt new <branch>`.

## 5. The brief

The child starts with no history and none of the lead's memory. The brief says:

- **The task:** the issue, what is wanted and why, what is decided, and where in the code it happens.
- **What the lead knows:** what it has seen, as seen (commands and their output). A guess is written as a lead to check, with what is and isn't verified. For a bug, the cause is shown by measurement before any fix.
- **The branch:** rename T3's branch to `<type>/<issue>-<slug>`, open a draft pull request after the first commit, with `Closes #N`, and a title scope from those the project uses.
- **Set-up:** what a fresh worktree needs, as the project's CLAUDE.md says.
- **Checks:** which to run (section 7). The pull request names the head it checked and each command.
- **Rules:**
  - It does not merge, starts no subagents, and changes no issue, label or board.
  - It changes nothing outside its worktree and its scratch folder.
  - It reads no past session or thread but those the brief names.
  - It uses no real account, no session of the user's and no real site unless the brief says so.
- **Building on an unmerged branch:** start from the default branch, run `git fetch origin && git merge --ff-only origin/<branch>`, and open the pull request with `--base <branch>`. The lower child is told beforehand what the next will need of its code.
- **Its last line:** `PR <URL>, head <SHA>, checks <state>`.

Several children whose changes add to the same lists (settings, tables) are each told where to insert, so the merges stay apart. Two items that change the same code go one after the other on one stack, not side by side.

## 6. Review

- Re-read the whole diff. Run what the change is about where it can be run.
- A finding of a few lines: fix it on the branch yourself.
- A larger finding goes back as a new child on the pull request's own branch:
  - Remove the finished child's worktree first, so the branch is free.
  - The brief has the new child `git fetch origin && git switch <branch>`, open no new pull request, add to the description without rewriting it, and show its test failing on the old head.
- A fix that depends on where it runs (a container, a mount) can pass its own test and still be wrong. Look at it where it runs.
- Children name follow-ups. File them as issues, after searching the open ones.

## 7. Checks

- **A child** runs the checks of what it changed once, on the head it hands over, as the project's CLAUDE.md lists them. Of the browser tests, it runs only those of its own change, by name (`-k`), never the whole suite.
- **The lead** reruns nothing on that head.
  - Where the default branch moved in files the pull request touches, the branch is brought up to it, and the affected side's unit tests run again.
  - The whole browser suite runs once on the default branch when a batch is merged.
- The pull request says which checks ran, which were left out, and why, so that a suite that was not run is never read as one that passed.

## 8. Merging

The global rule is to merge only when asked. Whether the lead merges on its own judgement is the project's to say, in its CLAUDE.md or in the user's standing word. Where it may:

- Merge each pull request once it is reviewed and checked, while the other children go on. Don't hold one back for a batch.
- Pull requests that clearly belong together (the steps of one parent issue, one child's stack) go as a chain. Check the top of the stack, then merge from the bottom up.
- Before merging, add what the lead checked (what ran, on which head) to the description. Put it under a heading of its own, before `Closes #N`: the description becomes the squash commit.
- Hold back and ask where a pull request decides something that is the user's: a choice between designs, anything destructive to the user's data, or a dependency or setting with consequences outside the repository.

How:

- `gh pr ready <n>`, then `git wt merge <n>` from the main checkout. Delete the remote branch if it is left (`git push origin --delete <branch>`).
- **Stacked pull requests**, squash-merged:
  1. Point the upper one at the default branch first (`gh pr edit <upper> --base <default>`). Deleting a base branch closes the pull requests on it.
  2. Merge the default branch into the lower branch, then the lower branch into the upper, pushing each.
  3. After the lower is squash-merged, check `git diff --quiet origin/<default> <lower head>`.
  4. On the upper branch, run `git merge -s ours origin/<default>`, then check `git diff --quiet HEAD <previous head>`.
- **A branch built on an older tip of a chain that was merged:** tag the chain's top before merging it (`git tag chain-N-top <sha>`). Then on that branch, `git merge chain-N-top`, then `git merge -s ours origin/<default>`. Merging the default branch directly conflicts in every file both touched, since a squash shares no history with the branch.
- **Many unrelated pull requests at once:**
  - Build one combined tree in a scratch worktree: the default branch plus one merge per pull request, in the order they will land. Check it once.
  - Then, for each pull request, compare its tree with its step of the combined tree (`git diff --quiet HEAD <step>`), both before and after its merge.
  - Two pull requests can clash without a textual conflict (a fixture moved, an import dropped). Run the lint and the neighbouring tests on the combined tree before the long checks.
- **Prose where a line is a paragraph** conflicts at every reworded word. Merge the conflict blocks again with a word per line: `git merge-file` on the three sides, written with one token to a line.
- **After a batch:** the project's clean-up, as its CLAUDE.md says, once and not after each pull request.

## 9. T3 Code

- **Delegated worktrees** are at `~/Worktrees/Projects/t3-<id>/<repo>`. A project with several repositories gets a worktree of each. Remove the strays once the child is done.
- **Removing a T3 worktree on Windows:**
  - `git wt merge` can fail with "Filename too long". Then `rm -rf` the folder and run `git worktree prune`.
  - "Invalid argument" means a process of the child still holds the folder. End it first (`taskkill //PID <n> //T //F`).
- **Git in a child's worktree:** write the path out (`cd <path> && git …`, or `git -C <path> …`). With the path in a variable, the guard checks the folder the call started in, which is the main checkout on the default branch, and refuses.
- **The usage limit:** a child that hits it reports failed and keeps its work.
  - When `task_status` shows `hasPendingChildRuns: false`, wake it with `t3_thread_send` to its `childThreadId`, with the id percent-encoded.
  - Say that it stopped at the limit and not at its work. It looks at `git status`, `git log` and what was merged meanwhile, and merges nothing into its branch.
- **After the lead's context was summarized,** children that finished meanwhile may not have woken the thread. Read each child's thread before assuming it still runs.
- **A tool installed during a session** is not on the PATH of T3 Code, or of what it starts, until T3 Code is restarted. The brief gives the `export PATH=…` line.
