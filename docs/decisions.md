# Decisions made while building

The design's own decisions, D-01 to D-23, are in `02-system-design.md` section 23. This file holds the ones made after it was locked. Newest first.

| ID | Day | Decision | Instead of | Why |
|---|---|---|---|---|
| B-09 | 0 | Chapter S1-02 is cut to one file, `.github/workflows/check.yml` | Branch protection, a weekly report and tests of the workflow | This is a one-person project, and `pnpm check` runs before every push |
| B-08 | 0 | One Vitest runs every package's tests | One per package | Starting eleven took most of `pnpm check` |
| B-07 | 0 | `packages/engine` may import nothing from outside, and only two test tools in its tests | A list of forbidden names | A list always misses one. This is stricter than section 4.1 asks |
| B-06 | 0 | Local MongoDB 8.0.38 on port 27027 | The usual port 27017 | Another MongoDB on the computer often has 27017 |
| B-05 | 0 | One extra development package, `oxc-parser` 0.162.0 (MIT): reads our code for the import and style checks | Searching the text with patterns | Patterns are fooled by comments and strings. Nothing of it reaches the browser |
| B-04 | 0 | Exact versions, all in `pnpm-workspace.yaml`. Pinned at setup: Tailwind 4.3.5 (MIT), Biome 2.6.10 (MIT or Apache-2.0), k6 2.4.0, pnpm 12.28.0. Elsewhere, the newest patch of the design's version that is two weeks old | The newest of everything | A bad release is usually found within days. TypeScript 7.1.2, fast-check 5.0.1, Playwright 1.66.1 and mongodb-memory-server 12.1.0 are newer than two weeks, because the design's version has no older patch |
| B-03 | 0 | Every chapter is built in one place and checked in another before it is merged | Trusting the builder's own report | A second pair of eyes finds what the first one hopes |
| B-02 | 0 | The Copilot is a clay sparrow | A clay hand | The hand looked cut off |
| B-01 | 0 | All GitHub activity is Tanuj Bhide's, checked by git hooks and by Claude Code hooks | Trusting an instruction | An instruction can be missed; a hook cannot |
