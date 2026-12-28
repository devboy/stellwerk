# Releasing

Every change is a pull request against `main`, one for each thing, and none waits for another. One that needs another is opened against the branch of that one.

1. GitHub checks it, in about five minutes, and takes its pictures.
2. Meanwhile somebody looks at what is new in it: `node tools/release/approve.mjs <number> review "<what was seen>"`. Where nothing is to be seen, that is what it says. Pictures that differ on purpose are approved with `pictures` in place of `review`. Both hold for the last commit only.
3. `node tools/release/join.mjs <number>…` joins those that are ready, has GitHub check the join, and makes exactly that commit `main`. The page tried in a browser there is the one that is published. If a join of several is red, each goes in alone. `--dry` says only what stands in the way.

A check that goes red and then green on the same commit is not to be trusted: it is taken out of the required ones at once, with an issue, and mended or deleted within a day. It comes back after ten green runs in a row.

## Pictures

Every pull request has six pictures of the app taken on one of GitHub's Macs (`.github/workflows/pictures.yml`) and held against those of `main`, which are taken once per commit and kept. Pictures of different Macs are alike to well below the limit, so nothing is stored in the repository. The run says for each scene how much of it differs, and keeps before, after and the differing pixels side by side.

A difference is not yet a fault: look at the picture. What counts is set in `web/tools/pictures/compare.ts`, the scenes are in `scenes.ts` beside it.

Macs are few at GitHub. Where none comes within ten minutes, `pictures.sh <base-ref> <head-ref> --quick` (or `make pictures FROM=… TO=… QUICK=1`) builds both commits and does the same on this machine, in about four minutes. Without `--quick` it takes the whole list, in about twelve: before an announcement. Names of scenes after the refs take those alone.
