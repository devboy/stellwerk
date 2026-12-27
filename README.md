![Stellwerk](docs/header.svg)

[![CI](https://github.com/devboy/stellwerk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/devboy/stellwerk/actions/workflows/ci.yml)

Plan and patch your eurorack studio in 2D and 3D.

Several racks and the gear beside them stand on one desk, with cables between all of them. A rack is a travel case, a Case From Lake, a folding case or a skiff, its rows 3U or 1U. A whole desk saves to a file and shares as a link.

**[Open Stellwerk in your browser](https://devboy.github.io/stellwerk/)**: what you do stays in that browser.

![A patched rack, an empty skiff and two drum machines on one desk, in 3D](docs/screenshot.jpg)

1. Open it: a patched rack with gear beside it is there to turn and try.
2. Start your own rack by picking a case, or bring yours from ModularGrid as a CSV.
3. Press A to add a module and C to take a cable.

## Run it

You need Go 1.24 or newer, Node 22.12 or newer and `make`.

```sh
npm --prefix web ci
make run
```

Then open http://127.0.0.1:8123. What you change is saved in `.studio/`.

To hang posters of your own in the studio, put up to four pictures (JPG, PNG or WebP, up to 12 MB each) into `.studio/posters/` and reload. They hang in the order of their names and stay on your computer. Files whose names differ only in the last part, such as `1-night-front.jpg` and `2-night-lineup.jpg`, hang side by side.

## Add a module

In the app, the library adds and edits modules of your own. The one for everybody grows by the week; [CONTRIBUTING](CONTRIBUTING.md) says what an entry holds. What comes next is in the [issues](https://github.com/devboy/stellwerk/issues). For now only the people working on it open issues and pull requests, as it is early days.

## Makers

Names belong to their owners, we have no connection to them, and the drawings are our own. [For makers](MAKERS.md).

## Licence

[AGPL-3.0-or-later](LICENSE) for our code, drawings and module data; parts of others keep their own licences, listed in `licences.txt` of every build.
