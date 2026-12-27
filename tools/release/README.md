# Releasing

`check.sh` checks a joined head, `publish.sh` puts a commit on `main` and waits for GitHub.

## Pictures

`pictures.sh <base-ref> <head-ref>` (or `make pictures FROM=… TO=…`) builds both commits and takes the same pictures of each on this machine, in the installed Chrome with its graphics card: there are no stored pictures to compare with, because every card draws a little differently. It says for each scene how much of it differs, keeps the pictures, and for a scene over the limit writes before, after and the differing pixels side by side; it exits with 1 then.

`--quick` (`QUICK=1`) takes six scenes, in about three minutes with the two builds: for every candidate. The whole list takes about ten: before a release. Names of scenes after the refs take those alone; they are listed in `web/tools/pictures/scenes.ts`.

A difference is not yet a fault: look at the picture. What counts is set in `web/tools/pictures/compare.ts`.
