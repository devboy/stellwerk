![Stellwerk](docs/header.svg)

[![CI](https://github.com/devboy/stellwerk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/devboy/stellwerk/actions/workflows/ci.yml)

Plan and patch your eurorack studio in 2D and 3D, in the browser. Racks and the gear beside them stand on one desk, with cables between all of them.

**[Open Stellwerk in your browser](https://devboy.github.io/stellwerk/)**: what you do stays in that browser.

https://github.com/user-attachments/assets/4392297a-13ca-4341-ab2c-9f7ac14d0326

## What you can do

- Plan a rack in a travel case, a Case From Lake, a folding case or a skiff, and see its free space and power draw.
- Look at it flat in 2D or standing in a room in 3D.
- Patch cables between modules, racks and gear; give them colours, tags and notes.
- See where sound and control signals go, or follow the patch guide cable by cable at the real rack.
- Keep several named desks, with racks and gear or with gear alone.
- Share a desk as a link, save it to a file or download a page of it to publish.
- Undo and redo, and work from the keyboard: `?` shows the keys.

## Start

1. Open it: a patched rack with gear beside it is there to turn and try. More examples are under **Open…** in the menu; each opens as your own copy.
2. Start your own rack by picking a case, or bring yours from ModularGrid as a CSV.
3. Press `A` to add a module and `C` to take a cable.

On a phone you can look around but not change anything.

## Run it yourself

You need:

- Go 1.24 or newer
- Node 22.12 or newer
- `make`
- `cwebp`, optional: without it, small panel pictures stay PNG and are several times larger

```sh
npm --prefix web ci
make run
```

Then open http://127.0.0.1:8123. What you change is saved in `.studio/`. Up to four posters of your own (JPG, PNG or WebP, up to 12 MB each) in `.studio/posters/` hang in the studio after a reload.

## Connect an agent

A coding agent such as Claude Code or Codex can plan and patch with you in the page you have open. Choose **Connect an agent** in the menu and switch on **Let an agent connect**: the page shows a code, the install line for your agent and the sentence to give it. Nothing connects until then. For Claude Code the line has this form, with the version the page shows:

```sh
claude mcp add --scope user stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
```

[Other agents, browsers, what an agent can do and security](docs/agent.md).

## The library

More than 1,000 modules from 140 makers and more than 70 devices that stand beside the racks, each with a face we drew. In the app you can add modules of your own. [How a faceplate is drawn](docs/faceplates.md), [how a device is entered](docs/gear.md), [for makers](MAKERS.md). Names belong to their owners, we have no connection to them, and the drawings are our own.

## Feedback

Only the people working on it open issues here. Anyone with a GitHub account can comment on [Feedback: tell us here](https://github.com/devboy/stellwerk/issues/114); the same link is in the app under **About Stellwerk**.

## Contributing

For now only the people working on it open [issues](https://github.com/devboy/stellwerk/issues) and pull requests, as it is early days. A pull request runs only the checks its change can affect. [CONTRIBUTING](CONTRIBUTING.md) says how to run and change Stellwerk.

## Licence and credits

[AGPL-3.0-or-later](LICENSE) for our code, drawings and module data; parts of others keep their own licences, listed in `licences.txt` of every build.
