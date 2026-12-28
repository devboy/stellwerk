# Let an agent patch with you

A coding agent can work in the Stellwerk page you have open, and plan and patch the desk with you. What it does appears on the desk as it happens, and each of its steps goes into undo like your own.

To start, open the menu, choose **Connect an agent** and switch on **Let an agent connect**. The page then shows a code, an install line for each agent and a sentence to give the agent. Run the install line once per agent. For a release it has this form, where `<version>` is the version the page shows:

```sh
claude mcp add --scope user stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
codex mcp add stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
pi mcp add stellwerk -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz
```

In omp, type `/mcp add stellwerk --scope user -- npx -y https://github.com/devboy/stellwerk/releases/download/v<version>/stellwerk-mcp.tgz`. Then start a new agent session and give it the sentence with the code the page shows: `Use the stellwerk MCP tools: connect with code <code>`.

A page served from your own computer or your own site gets `--page` with its address in the line the panel shows, for example `--page http://127.0.0.1:8123`, so copy that line rather than one above.

The agent can read the desk, find modules and gear, add, move and remove modules, add and remove devices, plug, replug and unplug cables, colour and tag cables, and set knobs. It cannot arrange desks, make or delete racks or desks, share, import, change settings, or undo for you.

Chrome, Brave and Firefox ask whether the page may reach apps on this device: choose Allow. Safari cannot connect from the public page yet. Edge is not checked.

Security:

- Nothing listens or connects until you switch it on and give your agent the code.
- The bridge listens only on your own computer and takes only the Stellwerk page: any page under devboy.github.io, and the one you name with `--page`.
- The code tells the agent which open page to work in and is not a secret. Another program already running on your computer could get in its way or pose as the bridge, then change the open desk (undo brings it back) and read it.
- Text from a shared rack reaches the agent marked as data, but an agent may still act on what it reads. Be as careful with shared racks as with any text you give an agent.
- The install line names an exact version, so it does not change under you.
