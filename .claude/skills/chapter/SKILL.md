---
name: chapter
description: Runs one chapter of the CareSim promptbook from start to finish. Use when Tanuj says "chapter S1-03", "next chapter" or "continue".
argument-hint: "[chapter id, or empty for the next one]"
---
# Run chapter $ARGUMENTS

The promptbook is in `private/promptbook/`. Git ignores it, so open files by path. `README.md` there lists the chapters in order. With no ID given, take the first one in `docs/status.md` under "Next".

## Open

1. Read `docs/status.md`. If the chapter before is not marked done, stop and say so.
2. Read the whole chapter file. Then read only the document sections, screens and routes it names.
3. `git switch main`, `git pull`, then a new branch named in the chapter.
4. Run `pnpm check` (from chapter S1-02 on). If it fails before you start, report it first.
5. Tell Tanuj in at most five lines: what you will build, in what order, and what he will need to do.

## Work

Follow the chapter's prompts in order. Each ends with a check; do not go on until it passes. Commit after each one.

## Close

1. Run the chapter's closing command and `pnpm check`.
2. Use `invariant-checker`, `screen-checker` or both, as the chapter says. Fix what they confirm. Run the checks again.
3. Update `docs/status.md`: move the chapter to "Done" with one line on what works, set "Next", list anything broken or postponed. Add any choice you made to `docs/decisions.md`.
4. Push the branch, open a pull request, wait for the pipeline, merge, delete the branch. All as `tanujb03`, with no AI credit.
5. Give Tanuj the closing note in the form the promptbook's README shows, so he can bring it back to the planning chat.
