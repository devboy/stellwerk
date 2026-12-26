// Package site adds to a built web app what it needs to run from plain files: the library, the first rack, and the
// answers that show it before the browser core has loaded.
package site

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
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
	first.Definitions = library.Join(library.Rack{}, public, first.Definitions).Definitions
	return first, first.Definitions, nil
}

func write(dir string, first project.Project, modules library.Library) error {
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	rack, _ := library.Split(first, nil)
	files := map[string]any{"rack.json": rack, "library.json": modules}
	// The first answers are worked out by the browser core itself, over what it will be given, so that their revisions are
	// the ones it will expect.
	encodedRack, err := json.Marshal(rack)
	if err != nil {
		return err
	}
	encodedLibrary, err := json.Marshal(modules)
	if err != nil {
		return err
	}
	var core browser.Core
	if err := errors.Join(json.Unmarshal(encodedLibrary, &core.Shipped), json.Unmarshal(encodedRack, &core.First)); err != nil {
		return err
	}
	for name, operation := range map[string]string{"state.json": "loadRack", "planning.json": "loadPlanning"} {
		response, _, err := core.Call(context.Background(), operation, []byte("{}"), nil, browser.Nothing{})
		if err != nil {
			return fmt.Errorf("the first rack cannot be opened: %w", err)
		}
		// As the core answers: the body, and the revision beside it.
		body, revision := contract.Body(response)
		files[name] = map[string]any{"body": body, "revision": revision}
	}
	sum := sha256.Sum256(encodedLibrary)
	files["site.json"] = map[string]any{"library": hex.EncodeToString(sum[:])}
	for name, value := range files {
		encoded, err := json.Marshal(value)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, name), encoded, 0o644); err != nil {
			return err
		}
	}
	return nil
}
