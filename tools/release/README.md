# Releasing

`check.sh` checks a joined head, `publish.sh` puts a commit on `main` and waits for GitHub.

## Pictures

Every pull request has six pictures of the app taken on one of GitHub's Macs (`.github/workflows/pictures.yml`) and held against those of `main`, which are taken once per commit and kept. Pictures of different Macs are alike to well below the limit, so nothing is stored in the repository. The run says for each scene how much of it differs, and keeps before, after and the differing pixels side by side.

A difference is not yet a fault: look at the picture. What counts is set in `web/tools/pictures/compare.ts`, the scenes are in `scenes.ts` beside it.

Macs are few at GitHub. Where none comes within ten minutes, `pictures.sh <base-ref> <head-ref> --quick` (or `make pictures FROM=… TO=… QUICK=1`) builds both commits and does the same on this machine, in about four minutes. Without `--quick` it takes the whole list, in about twelve: before an announcement. Names of scenes after the refs take those alone.
