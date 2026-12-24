---
name: chapter
description: Runs one chapter of the CareSim promptbook, or one prompt of it, and reports to the lead. Use when Tanuj says "chapter S1-03", "S1-03.2", "next chapter" or "continue", or pastes the lead's corrections or approval.
argument-hint: "[S1-03, S1-03.2, or empty for the next one]"
---
# Run chapter $ARGUMENTS

You build. A lead in another chat checks your work and answers through Tanuj. The promptbook is in `private/promptbook/`; git ignores it, so open files by path. `README.md` there has the order and the form of the report.

- `S1-03` means the whole chapter. `S1-03.2` means only that prompt, then report and stop.
- Nothing given: the chapter under "Now" in `docs/status.md`, or else the first under "Next".

## Open

1. Read `docs/status.md` and, if it exists, `private/reports/<chapter>.md`. Finished prompts are listed there: go on after the last one.
2. If the lead has not approved the chapter before (`docs/status.md` says "waiting for the lead"), stop and say so.
3. Read the whole chapter file. Then read only the document sections, screens and routes it names. If a prompt disagrees with a document, the document wins; note it for the report.
4. `git switch main`, `git pull`. Work there: no branch, no pull request.
5. Run `pnpm check`. If it fails before you start, report that first.
6. Tell Tanuj briefly what you will build, in what order, and what he will need to do. Then start.

## Work

Take the prompts in order. After each one:

1. Run its check for real. Read the output. A check you could not run is "not checked", never "passed".
2. Commit.
3. Add its part to `private/reports/<chapter>.md`: done, partly or not done; what you ran and what it printed; where the proof is.

Stop and ask when a document is wrong, when it is silent on something that "Never invent" in `CLAUDE.md` names, when something costs money, or after two failed attempts at the same problem. Any other gap: choose the simplest, record it in `docs/decisions.md`, and name it in the report.

## Close

1. `pnpm check`.
2. Use `invariant-checker`, `screen-checker` or both, as the chapter says. Tell each one the last commit before the chapter. Fix what they confirm. Check again.
3. Update `docs/status.md` ("Now" says: waiting for the lead) and `docs/decisions.md`.
4. Finish the report. Push `main` as `tanujb03`, with no AI credit. Do not wait for the run on GitHub.
5. Print the whole report, and end with: "Ready for the lead."

## When the lead answers

- **Corrections:** do them in order, each with its check. Say so if you think one is wrong, with your reason; do not quietly skip it. Update the report, push, print what changed, "Ready for the lead."
- **"<chapter> approved":** move the chapter to "Done" in `docs/status.md`, commit, push. Tell Tanuj which chapter is next, and that he can type `/clear`.
