// Package site adds to a built web app what it needs to run from plain files: the library, the first rack, and the
// answers that show it before the browser core has loaded.
package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// answers counts the changes of what the kept answers hold.
const answers = 3

// Options say what goes into the site.
type Options struct {
	// Out is the built web app; its data is added here.
	Out string
	// Project is the first rack with its modules; without one, it is the demonstration rack.
	Project string
}

// Build adds the data to a built web app, checks that no foreign picture got in, and gives the number of modules.
func Build(o Options) (int, error) {
	first, modules, err := read(o.Project)
	if err != nil {
		return 0, err
	}
	if err := write(filepath.Join(o.Out, "data"), first, modules); err != nil {
		return 0, err
	}
	return len(modules), Check(o.Out)
}

// read puts the first rack and the modules of the public library together.
func read(file string) (project.Project, library.Library, error) {
	var first project.Project
	var err error
	if file == "" {
		first, err = data.Demo()
	} else if first, err = filestore.ReadProject(file); err != nil {
		err = fmt.Errorf("read %s: %w", file, err)
	}
	if err != nil {
		return first, nil, err
	}
	public, err := data.Library()
	if err != nil {
		return first, nil, err
	}
	// Only what the first rack has of its own goes into the library of the site beside the public modules.
	_, own := library.Split(first, public)
	return first, library.Join(library.Rack{}, public, own).Definitions, nil
}

func write(dir string, first project.Project, modules library.Library) error {
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	rack, _ := library.Split(first, nil)
	files := map[string]any{"rack.json": rack}
	devices, err := data.Gear()
	if err != nil {
		return err
	}
	files["gear.json"] = devices
	version, err := writeLibrary(filepath.Join(dir, "library"), modules)
	if err != nil {
		return err
	}
	// The first answers are worked out by the browser core itself, over what it will be given, so that their revisions are
	// the ones it will expect.
	var shipped library.Library
	var core browser.Core
	encodedRack, err := json.Marshal(rack)
	if err != nil {
		return err
	}
	encodedLibrary, err := json.Marshal(modules)
	if err != nil {
		return err
	}
	if err := errors.Join(json.Unmarshal(encodedLibrary, &shipped), json.Unmarshal(encodedRack, &core.First)); err != nil {
		return err
	}
	core.Library = shipped
	for name, operation := range map[string]string{"state.json": "loadRack", "planning.json": "loadPlanning"} {
		response, _, err := core.Call(context.Background(), operation, []byte("{}"), nil, browser.Nothing{})
		if err != nil {
			return fmt.Errorf("the first rack cannot be opened: %w", err)
		}
		// As the core answers: the body, and the revision beside it.
		body, revision := contract.Body(response)
		files[name] = map[string]any{"body": body, "revision": revision}
	}
	// Answers a browser has kept are worked out again after a change of the library or of what an answer holds.
	files["site.json"] = map[string]any{"library": fmt.Sprintf("%d.%s", answers, version)}
	for name, value := range files {
		if _, err := writeJSON(filepath.Join(dir, name), value); err != nil {
			return err
		}
	}
	return nil
}
