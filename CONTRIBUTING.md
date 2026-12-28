# Contributing

For now only the people working on it open issues and pull requests, as it is early days; comments on the [issues](https://github.com/devboy/stellwerk/issues) are welcome. To tell us something new, comment on [Feedback: tell us here](https://github.com/devboy/stellwerk/issues/114). The rest of this page is for running and changing Stellwerk yourself.

## Start

You need Go 1.24 or newer, Node 22.12 or newer and `make`: `npm --prefix web ci`, then `make run`.

While it loads for the first time, the page without a server shows a soft picture of the room, and a link to it shows the rack. After the look has changed, `make still` renders both anew (it needs Chrome).

## The code

The rules are Go and run twice: in the server on your computer, and as WebAssembly in the public page. The web app is what you see and touch.

**Go** (`internal/`)

| | |
| --- | --- |
| `contract` | everything the web app asks for, with requests, answers and errors; `cmd/contractgen` writes its TypeScript into `web/src/generated`, never edited by hand |
| `app` | carries out the contract over whatever storage it is given |
| `project`, `planning`, `library` | the rules of a rack, of its variations and saved patches, and of the module library; no HTTP |
| `desk`, `gear` | what stands on a desk and how it is wired, changed by operations that can be taken back; the devices that can stand there |
| `sharelink`, `sharepage`, `archive`, `modulebundle`, `modulargridcsv`, `panelimage` | what goes in and out: links, share pages, the file with everything, module bundles, CSV, pictures |
| `filestore`, `durable`, `panelasset`, `share` | what is kept in files: racks, pictures, share pages |
| `httpapi`, `browser` | the two ways to the contract: HTTP (`cmd/stellwerk`) and WebAssembly (`cmd/stellwerk-wasm`) |
| `site`, `webp` | building the public page, small pictures |

**Web** (`web/src/`). Four layers lie at the bottom, each importing only from itself and those below. Every folder above them is a view or a feature: they may import each other, but `layers.edges.txt` lists who does today, and `layers.test.ts` refuses a new one. In the same way `writes.txt` lists the files that change stored data past the store in `client/store`, or for it, and `writes.test.ts` refuses a new one.

| | |
| --- | --- |
| `generated` | the contract, written by `cmd/contractgen` |
| `hardware` | the shapes of panel hardware |
| `model`, `planning/model` | what a project and a desk mean and how they change |
| `backend`, `client` | the two ways to the contract (no other code fetches from the API), and the open project with its history |
| `workbench` | state, actions, keys and sheets |
| `views`, `design`, `overlays`, `frames`, `sound` | what the views share: pointer and hand, the look, names at the pointer, pacing, sounds |
| `rack2d`, `rack3d`, `view3d` | the flat view, the 3D engine, and the React component around it |
| `spatial` | the views that rearrange the 3D rack: focus, search, signal world, history |
| `desk` | what stands on the desk and how it is wired, in the app |
| `casing`, `catalog`, `planning`, `share`, `keeping`, `files`, `welcome` | features: the case, the library, racks and patches, sharing and photos, data kept in the browser, opening and saving files, the first visit |
| `release` | what the app does when a new version is out |
| `gearPage` | a page to look at a device with, built by `make gear-page` and no part of the app |

Within the views, `rack3d` imports nothing from `spatial` or `view3d`, and `views` and `spatial` know the workbench by its contract alone.

One change, a module moved, goes through `views/pressMachine.ts`, `workbench/useHand.ts`, `model/moduleInHand.ts`, `client/session.ts`, `backend`, then `contract`, `app`, `project` and `filestore` or `browser`.

`data/` is the public library, the gear and the examples, one of which a new user starts with, `tools/` draws faceplates and checks content, and [INTERACTION.md](INTERACTION.md) says how the app is meant to be used.

## A module, a case or a device

In the app, the library adds and edits modules and takes module bundles; the rack's own menu changes its case. Both are saved on your computer. A device that stands beside the racks is entered as [docs/gear.md](docs/gear.md) says. In the repository, a module is `data/library/<maker>/<model>/module.json`; colours and editions of its faceplate are its `variants`. A case is `data/library/cases/<maker>/<model>/case.json`, and `web/src/model/libraryCases.ts` lists it;

`does` in `module.json` says what a module does, one to three kinds with the main one first, the way a musician would look for it: `source` (oscillators, voices, samplers, noise), `drum`, `filter`, `effect` (delay, reverb, distortion, wavefolder used as one), `modulation` (envelopes, LFOs, function generators, random), `sequencer` (and clock), `mixer` (and VCA), `utility` (mults, attenuators, logic, switches, quantizers, slew) or `connection` (MIDI, audio interfaces, output, controllers, power). Every module of the library has it; your own may leave it out.

`"accessory": true` marks a module that is made to go with another one: an expander, a panel for its back-side connections or an add-on to it. A search lists it after a module that matches the words as well, so that Pamela's Workout comes before what belongs to it.

A 1U module is entered like any other, and its panel height says which of the two 1U it is: `panelHeightMm` 39.65 for Intellijel, 43.18 for Pulp Logic, with `hp` as its maker gives it (Pulp Logic tiles come in steps of 6). A module built in both gets an entry for each, with the format in its name, as in “Pointeuse (Pulp Logic)”; where its maker shows only one, the description of that one says that the other exists. Pulp Logic's measures are from [its own page](https://pulplogic.com/1u_tiles/). Intellijel's (39.65 mm high, mounting holes 3 mm from the top and bottom and 7.5 mm from the sides) are from [its own drawings](https://intellijel.com/support/1u-technical-specifications/). Positions are measured from the top left corner of that lower panel, and `screws` are given, as there are two per side at most and often only two in all.

`builds.json` beside it holds what its maker says about the other sizes it builds. Other names a module is known by are its `aliases`, those of a maker are in `data/library/makers.json`, and others a file may list a module under, such as who designed it or made it with its maker, are its `coMakers`; the import of a ModularGrid rack finds modules by them. An alias that another module also goes by is refused unless `data/library/shared-names.json` lists the name, those modules and why they share it; and no object in the data may give a field twice. How a faceplate is drawn is in [docs/faceplates.md](docs/faceplates.md).

## Sources and pictures

- Facts come from the maker's page or manual, and each entry names its source.
- ModularGrid is not a source: no addresses of it, and no pictures from it.
- Modules are shown with our own drawings; no product photographs.
- Every other picture is our own or one whose owner lets us redistribute it (CC0, a compatible licence, or written permission), with an entry in a `CREDITS.md` beside or above it.
- Pictures carry no camera or editor data.
- No file holds an absolute path of your computer, a mail address or a key.
- The public page and the committed pictures of the app carry no wall picture of others: `make site` takes only those the list on the `wall` branch marks `ours`, our own or cleared for us, while `make build` and `make run` keep all. `make still` records what it drew beside each picture.

`make check-content` enforces this. Words of your own that must never be committed, such as the names of your racks, go into `.git/info/private-words`, one pattern per line.

## Checks

`make check` runs everything; `check-content`, `check-go`, `check-types`, `check-node` and `check-format` run alone, and `make -j check` runs them side by side. `make format` lays out the web code and the tools with Prettier, and adds the new forms of modules to `internal/library/earlier.json`: run it after changing a module, or `make check` asks for it. `make build` builds the app.

`make smoke` builds both modes and plays one short session of each in the installed Chrome: what a user does is in `web/smoke/app.ts`, what has to hold in the `*.smoke.ts` beside it. CI runs them when a change can affect them, and a failure keeps a screenshot and the browser console in `build/smoke`. It is not part of `make check`.

### What CI runs

A pull request runs only what its change can affect. The content check runs for every change, and `checks` is the one status that says whether all that ran has passed.

| What changed | What runs |
| --- | --- |
| documentation, the licence, issue and pull request templates | the content check only |
| module and device definitions, their face drawings and `earlier.json`, and nothing else | the content check and `make check-definitions`; on `main` the page is built and looked at once by a new visitor before it is published; everything runs at night |
| one tool under `tools/` (content check, examples) | the tests of that tool |
| the agent bridge | its tests, and the bridge with the page in a browser |
| the agent panel (`web/src/agent/`) | the web tests, the page and the agent in a browser |
| the web app | all web tests and everything in a browser; no Go tests |
| Go code | the Go and web tests and everything in a browser |
| one scenario under `web/smoke/` | that scenario |
| `data/`, workflows, `tools/ci`, `tools/release`, the Makefile, packages, build settings, anything not listed | everything |

What lands on `main` is chosen the same way, against the commit that was published last. Where every commit since then is the very tree a pull request's `checks` passed on (a squash merge of a branch that was up to date), `main` only builds the page, has a new visitor look at it and publishes it. Once a night everything runs, and so it does when the workflow is started by hand without a commit to start from.

What CI keeps between runs (npm packages, what Go has compiled, drawn faces) is set up by the actions in `.github/actions/`. Only the `warm` job on `main` keeps packages and compiled Go; drawn faces are kept by a hash of everything they are drawn from (`tools/faceplates/inputs.mjs`).

Pull requests take no pictures. They are taken after a merge that changed something drawn, by the same list, and report without failing anything. To see them for your branch first, `gh workflow run Pictures --ref <branch>`: the run's summary says what differs from `main`.

The list is `tools/ci/areas.mjs`, and nothing else says which job runs when. To add a part of the repository, add a line there: what it is, its paths, and what a change to them runs. The first line that fits counts, so a narrow one goes before a wide one, and without a line a change runs everything. `node --test tools/ci/*.test.mjs` fails when a suite imports or reads a file whose change would not run it. A new job takes a line in `ci.yml` with the others and a place in the list of `checks`.

### A test with the pointer

A change that people see or touch comes with a test that does it with the pointer, as they would: one file in `web/smoke/pointer/`, usually 20 to 40 lines.

- `scenario(name, startServer, run)` starts the app and a clean browser, and fails on any error in its console.
- `studio(page)` has what one does with keys and in the flat view: `addModule`, `patch`, `tagChosenCable`, `putOnDesk`, `undo`, `saved`, `copyLink`.
- `handIn3D(page)` is the hand in 3D: `settled` finds a jack once it holds still, `place` any other thing, `click` and `takeCable` do what they say, and `until` waits for whatever has to happen and says so if it does not.

Wait for what happens, never for a time. `make build VITE_TEST_HOOKS=1`, then `make smoke-pointer ONLY="part of the name"`. On a Mac its graphics chip draws, which takes seconds; `SOFTWARE=1` draws as GitHub's machines do, slowly, and the app then finds the computer slow. A test that stays in 2D opens its page with `FLAT`, one in 3D that is not about a full rack with `startSmallServer`: both save it most of its time there. The room is switched off, as it takes minutes without a graphics chip. See the test fail without your change once; a test that can't fail is no use.

### The nightly walk

`web/walk/` goes through the whole app once a night, with the studio as people see it: what is too long to hold every change up. `.github/workflows/nightly.yml` runs it on one of GitHub's Macs; if none comes within a quarter of an hour, the night is left out. The walks most likely to differ there are taken in Firefox and in Safari's engine too, and every picture of the app, one in 4K, is held against the day before. What goes wrong twice in a row is in the summary of the run. Only where the repository's variable `NIGHTLY_ISSUES` is `on` does it become issues with the label `nightly`, one for each fault that has none open yet.

A walk is one file in `web/walk/walks/`, built from the same verbs as the tests with the pointer. `check(holds, what, seen)` notes what does not hold and goes on; its words have to be the same every night. On a computer with a graphics chip: `make site BASE=/ VITE_TEST_HOOKS=1`, then `node --experimental-strip-types web/walk/night/run.ts build/site build/site build/walk <walk>`.

## The trailer

`web/tools/trailer/` makes the trailer: the built app filmed frame by frame in headless Chrome by real input, with words painted into its room, sounds made by code and music under them. Films are not kept in the repository.

- `make trailer-shoot` builds the app for filming, films every shot and cuts the film.
- `make trailer` cuts it again from the takes that are there, and says which to film first where one is missing or stale.

Both need macOS (Chrome draws with Metal), `ffmpeg`, Google Chrome (`CHROME` names another one) and the music: `TRAILER_MUSIC` names a folder, a relative one from the repository, that holds `tracks.json` and its tracks. The film and its copy at full size are `trailer.mp4` and `trailer-full.mp4` in `build/trailer`, or in `TRAILER_OUT`.

`tracks.json` lists each track as `{ "slug", "file", "bpm", "start", "ratio" }`: `start` is where its opening is, in seconds into the file, and `ratio` the speed at which its `bpm` gives the film's 128.57 beats a minute. The film takes the track with the slug `subfields`.

## A release

A change goes into `main` as a pull request, and everything on `main` is published. [tools/release/README.md](tools/release/README.md) says how. `make quick` is the check before a push of one's own.

## Style

Everything should have clear, high-level abstractions, so that it is cleanly separated by concern. Follow the pattern the code around you already uses, delete what is no longer needed, and write a comment only where the reason is not obvious, in one line. Commit messages say plainly what changes.
