![Stellwerk](docs/header.svg)

[![CI](https://github.com/devboy/stellwerk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/devboy/stellwerk/actions/workflows/ci.yml)

Plan and patch your eurorack studio in 2D and 3D.

Several racks and the gear beside them stand on one desk, with cables between all of them. A rack is a travel case, a Case From Lake, a folding case or a skiff, its rows 3U or 1U. A whole desk saves to a file and shares as a link.

**[Open Stellwerk in your browser](https://devboy.github.io/stellwerk/)**: what you do stays in that browser.

https://github.com/user-attachments/assets/4392297a-13ca-4341-ab2c-9f7ac14d0326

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

## Let an agent patch with you

A coding agent can work in the Stellwerk page you have open, and plan and patch the desk with you. What it does appears on the desk as it happens, and each of its steps goes into undo like your own.

To start, open the menu, choose **Connect an agent** and switch on **Let an agent connect**. The page then shows a code, an install line for each agent and a sentence to give the agent. Run the install line once per agent. For a release it has this form, where `<version>` is the version the page shows:

```sh
claude mcp add --scope user stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
codex mcp add stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
pi mcp add stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
```

In omp, type `/mcp add stellwerk --scope user -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz`. Then start a new agent session and give it the sentence with the code the page shows: `Use the stellwerk MCP tools: connect with code <code>`.

A page served from your own computer, such as a build made with `VITE_AGENT=1`, gets the install line the page shows for a build of your own: it points at the bridge you packed and names the page with `--page`, for example `--page http://127.0.0.1:4829`.

The agent can read the desk, find modules and gear, add, move and remove modules, add and remove devices, plug, replug and unplug cables, colour and tag cables, and set knobs. It cannot arrange desks, make or delete racks or desks, share, import, change settings, or undo for you.

Chrome, Brave and Firefox ask whether the page may reach apps on this device: choose Allow. Safari cannot connect from the public page yet. Edge is not checked.

Security:

- Nothing listens or connects until you switch it on and give your agent the code.
- The bridge listens only on your own computer and takes only the Stellwerk page: any page under devboy.github.io, and the one you name with `--page`.
- The code tells the agent which open page to work in and is not a secret. Another program already running on your computer could get in its way or pose as the bridge, then change the open desk (undo brings it back) and read it.
- Text from a shared rack reaches the agent marked as data, but an agent may still act on what it reads. Be as careful with shared racks as with any text you give an agent.
- The install line names an exact version, so it does not change under you.

## Makers

Names belong to their owners, we have no connection to them, and the drawings are our own. [For makers](MAKERS.md).

## Licence

[AGPL-3.0-or-later](LICENSE) for our code, drawings and module data; parts of others keep their own licences, listed in `licences.txt` of every build.
