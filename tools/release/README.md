# Releasing

Every change is a pull request against `main`, one for each thing, and none waits for another. One that needs another is opened against the branch of that one.

1. GitHub checks it, in about five minutes.
2. Meanwhile somebody looks at what is new in it: `node tools/release/approve.mjs <number> review "<what was seen>"`. Where nothing is to be seen, that is what it says. It holds for the last commit only.
3. `node tools/release/join.mjs <number>…` joins those that are ready, has GitHub check the join, and makes exactly that commit `main`. The page tried in a browser there is the one that is published. If a join of several is red, each goes in alone. `--dry` says only what stands in the way.

A check that goes red and then green on the same commit is not to be trusted: it is taken out of the required ones at once, with an issue, and mended or deleted within a day. It comes back after ten green runs in a row.

## Pictures

Pictures hold nothing up. After a merge that changed something drawn, once CI is done with it and nothing else of `main` waits, five pictures of the app are taken on GitHub's Linux machines (`.github/workflows/pictures.yml`) and held against those kept of `main` before it. The run's summary says for each scene how much of it differs, and its artifact `differences` keeps before, after and the differing pixels side by side. A difference fails nothing: look at it, and mend what was not meant. They are drawn in software, by Mesa: two machines draw alike to well below the limit, so nothing is stored in the repository. `gh workflow run Pictures --ref <branch>` takes them of a branch before it goes in.

What counts as a difference is set in `web/tools/pictures/compare.ts`, the scenes are in `scenes.ts` beside it. The whole list, with a cable in the hand and in 4K, is taken every night on a Mac, whose graphics card draws it as people see it.

`pictures.sh <base-ref> <head-ref>` (or `make pictures FROM=… TO=…`) builds both commits and takes the whole list on this machine, in about twelve minutes with a graphics card: before an announcement. `--quick` (or `QUICK=1`) takes the five, and names of scenes after the refs take those alone. It leaves the report, the pictures that differ and the drawn faces, which make the next run shorter.

## What is cleared away

- **By `join.mjs`, once a piece is published:** the worktree of its branch with all builds in it, if it is at the very commit that went in.
- **By `make tidy`, for all pieces that are in:** the same; every other worktree whose commit is on `main` and in which nothing was done for a day (its branch stays); in every other worktree what the make targets wrote into `build/` and have not written anew for three days; and Go's build cache once it is over 10 GB.
- **By `node tools/release/keepCited.mjs <folder>`, after somebody has looked at a build:** everything in that folder but what is written there (`.md`) and the files it names. `--dry` only counts.

A worktree with a change that is not committed always stays, as does one that is locked or that a program is at work in, and the first checkout is never touched. Files that git ignores, such as the racks of a trial run in `.studio/`, go with their worktree.
