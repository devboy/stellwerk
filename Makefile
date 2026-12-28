.PHONY: check-definitions faces warm pictures tidy wall public-wall check quick check-content check-go check-go-changed check-gofmt check-types check-node check-format format build run site still gear-page bridge smoke smoke-browser smoke-first smoke-server smoke-desk smoke-picture smoke-pointer smoke-sounds smoke-agent trailer trailer-shoot

# The agent bridge as the package a release carries: build/bridge/stellwerk-mcp.tgz. `npx -y ./build/bridge/stellwerk-mcp.tgz` runs it.
bridge: web/node_modules
	node --experimental-strip-types web/bridge/pack.ts build/bridge

# The app as plain files, without a server: build/site, to be served below BASE.
#   PROJECT  the first rack with its modules; without one, the first example
BASE ?= /stellwerk/
PROJECT ?=
# The folder `site` builds into.
SITE ?= build/site

# The code Prettier keeps in shape; what it leaves out is in .prettierignore.
PRETTIER = web/node_modules/.bin/prettier --cache --cache-location web/node_modules/.cache/prettier "web/**/*.{ts,tsx,mjs}" "tools/**/*.mjs"

web/node_modules: web/package-lock.json
	npm --prefix web ci
	touch web/node_modules

# Everything. Each part also runs alone, and `make -j check` runs them side by side.
check: check-content check-go check-types check-node check-format

check-content:
	node tools/content/check.mjs

# Before a push, in under a minute: types, format, the web tests and the Go tests of what differs from origin/main.
# The push itself is checked in full by GitHub.
quick: web/node_modules
	$(MAKE) -j check-types check-format check-gofmt check-node check-go-changed

check-gofmt:
	@files=$$(gofmt -l cmd internal data); test -z "$$files" || { echo "not gofmt-formatted:" $$files; exit 1; }

# The packages that build for the browser only, and are vetted for it; all others are tested on this machine.
WASM_PACKAGES = ./cmd/stellwerk-wasm

# A changed file belongs to the nearest folder above it that holds Go code.
check-go-changed:
	@packages=$$({ git diff --name-only origin/main -- cmd data internal; git ls-files --others --exclude-standard cmd data internal; } \
		| while read -r file; do folder=$$(dirname "$$file"); \
			until ls "$$folder"/*.go >/dev/null 2>&1 || [ "$$folder" = . ]; do folder=$$(dirname "$$folder"); done; \
			[ "$$folder" = . ] || echo "./$$folder"; done | sort -u); \
	here=$$(echo "$$packages" | grep -vxF $(addprefix -e ,$(WASM_PACKAGES))); \
	browser=$$(echo "$$packages" | grep -xF $(addprefix -e ,$(WASM_PACKAGES))); \
	if [ -n "$$here" ]; then go test $$here || exit; fi; \
	test -z "$$browser" || GOOS=js GOARCH=wasm go vet $$browser

check-go: check-gofmt
	go vet ./cmd/... ./data ./internal/...
	go run ./cmd/contractgen -check
	go test -race ./cmd/... ./data ./internal/...
	# The browser mode must go on compiling, without server code.
	GOOS=js GOARCH=wasm go vet $(WASM_PACKAGES)
	! GOOS=js GOARCH=wasm go list -deps $(WASM_PACKAGES) | grep -qxE 'net/http|os/exec|github.com/devboy/stellwerk/internal/(filestore|durable|panelasset|httpapi|share|site)'

# What reads and judges the definitions of modules and devices: all that CI asks of a change to them alone. The importer
# is among them: the makers list and what a module says of its makers decide what it matches.
check-definitions:
	go test ./data/... ./cmd/earlierforms ./internal/gear ./internal/library ./internal/modulargridcsv

check-types: web/node_modules
	npm --prefix web run check

# TESTS narrows it to some folders or files; CI does, by what has changed (tools/ci).
TESTS ?= web/src web/bridge web/tools web/walk tools
check-node: web/node_modules
	node --experimental-strip-types --test $$(find $(TESTS) -name '*.test.ts' -o -name '*.test.mjs' | sort -u)

check-format: web/node_modules
	$(PRETTIER) --check

format: web/node_modules
	$(PRETTIER) --write
	go run ./cmd/earlierforms

# The pictures of others on the studio wall live on a branch of their own, so that taking one down takes it out of the
# repository; without that branch there are none.
wall:
	node tools/wall/fetch.mjs web/public/studio/wall

# What a published page may carry of them: only those the wall's list marks as ours.
public-wall:
	node tools/wall/fetch.mjs web/public/studio/wall --public

build: web/node_modules wall
	npm --prefix web run build
	node tools/faceplates/build.mjs web/dist/faces --gear data/gear data/library
	go build -o build/stellwerk ./cmd/stellwerk

site: web/node_modules public-wall
	npm --prefix web run build -- --mode static --base=$(BASE) --outDir $(abspath $(SITE)) --emptyOutDir
	GOOS=js GOARCH=wasm go build -trimpath -ldflags='-s -w' -o $(SITE)/core.wasm ./cmd/stellwerk-wasm
	cp "$$(go env GOROOT)/lib/wasm/wasm_exec.js" $(SITE)/
	node tools/faceplates/build.mjs $(SITE)/faces --gear data/gear data/library
	go run ./cmd/site -out $(SITE) -project "$(PROJECT)"

# Only the faces, into the cache that `build` and `site` take them from.
faces: web/node_modules
	node tools/faceplates/build.mjs build/drawn --gear data/gear data/library

# Compiles and draws what CI's jobs would, so that what it keeps on `main` saves them the work.
warm: web/node_modules
	go vet ./cmd/... ./data ./internal/...
	go test -race -run '^$$' ./cmd/... ./data ./internal/...
	$(MAKE) build site

# The pictures the public page shows while it loads and in a link to it. Render them anew after the look has changed.
still: web/node_modules
	$(MAKE) site BASE=/
	node web/tools/still.mjs build/site web/tools/opening.webp web/tools/preview.jpg

# The trailer, the app filmed frame by frame, from web/tools/trailer: `trailer` cuts it from the takes that are there
# and fails where one is missing or stale; `trailer-shoot` builds the app for filming, films every take anew and cuts.
# It goes to TRAILER_OUT (build/trailer), never into the repository; TRAILER_MUSIC names the folder of its music.
TRAILER = cd web && node --experimental-strip-types tools/trailer/make.ts

# The build that is filmed: one that answers tests, so never build/site.
TRAILER_SITE ?= build/trailer-site
export TRAILER_SITE

trailer: web/node_modules
	$(TRAILER)

trailer-shoot: web/node_modules
	VITE_TEST_HOOKS=1 $(MAKE) site BASE=/ SITE=$(TRAILER_SITE)
	$(TRAILER) --shoot

# A page to look at devices with, in 3D and in 2D beside their measures: build/gear/gear.html. It is no part of the app.
# `node --experimental-strip-types web/tools/gearPictures.ts build/gear <out dir> <maker>/<model>` takes pictures of one.
gear-page: web/node_modules
	npm --prefix web run build -- --mode gear --base=/ --outDir ../build/gear --emptyOutDir
	FACES_CACHE=build/gear-faces node tools/faceplates/build.mjs build/gear/faces --gear data/gear

# One run of each mode in the installed Chrome, not part of `check`. CHROME names another one.
smoke:
	$(MAKE) site BASE=/stellwerk/
	$(MAKE) build VITE_TEST_HOOKS=1
	$(MAKE) smoke-browser smoke-server smoke-desk smoke-picture smoke-pointer smoke-sounds
	$(MAKE) site BASE=/stellwerk/ VITE_AGENT=1
	$(MAKE) smoke-agent

# SHARD=1/4 runs only that part of the files of `smoke-browser` or `smoke-pointer`; CI runs the parts side by side.
part = $(if $(SHARD),$$(node tools/ci/shards.mjs $(SHARD) $(1)),$(1))

# The scenarios alone, on what `site` and `build` have left.
smoke-browser:
	files="$(call part,web/smoke/browserMode.smoke.ts web/smoke/firstLook.smoke.ts web/smoke/mainPaths.smoke.ts web/smoke/newVisitor.smoke.ts web/smoke/phone.smoke.ts tools/wall/site.smoke.mjs)" && \
		node --experimental-strip-types --test --test-concurrency=1 $$files

# The least that shows a built page works: a new visitor gets it, and it carries only public wall pictures.
smoke-first:
	node --experimental-strip-types --test --test-concurrency=1 web/smoke/newVisitor.smoke.ts tools/wall/site.smoke.mjs

# Needs a build that answers tests: `make build VITE_TEST_HOOKS=1`.
# ONLY runs the scenarios whose name holds it.
smoke-desk:
	node --experimental-strip-types --test $(if $(ONLY),--test-name-pattern "$(ONLY)") web/smoke/deskCables.smoke.ts

# What the author of a change shows with the pointer, one file each: CONTRIBUTING.md says how. The same build.
smoke-pointer:
	files="$(call part,web/smoke/pointer/*.smoke.ts)" && \
		node --experimental-strip-types --test --test-concurrency 1 $(if $(ONLY),--test-name-pattern "$(ONLY)") $$files

# Needs no build: renders the app's sounds from their source.
smoke-sounds:
	node --experimental-strip-types --test web/smoke/sounds.smoke.ts

# Needs a page that offers to connect an agent: `make site VITE_AGENT=1`. Packs the bridge itself, and takes its port.
# Beside a live agent: four ports, as `VITE_AGENT=1 VITE_TEST_HOOKS=1 VITE_AGENT_PORTS=61891,61892,61893,61894` for `make site`
# and `STELLWERK_AGENT_PORTS=61891,61892,61893,61894` for `make smoke-agent`.
smoke-agent: bridge
	node --experimental-strip-types --test web/smoke/agent.smoke.ts

# The share page's picture from every way into 2D; needs `site` and a graphics chip.
smoke-picture:
	node --experimental-strip-types --test web/smoke/sharePicture.smoke.ts

smoke-server:
	node --experimental-strip-types --test web/smoke/serverMode.smoke.ts

# The same pictures of two commits, taken on this machine, and where they differ: see tools/release/README.md.
FROM ?= origin/main
TO ?= HEAD
pictures: web/node_modules
	tools/release/pictures.sh $(FROM) $(TO) $(if $(QUICK),--quick)

# Frees the disk of what is all on main or can be made again: tools/release/README.md says what goes.
tidy:
	node tools/release/tidy.mjs

run: build
	./build/stellwerk -addr 127.0.0.1:8123 -data .studio/project.json -web web/dist
