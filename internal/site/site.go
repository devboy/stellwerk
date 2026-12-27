// Package site adds to a built web app what it needs to run from plain files: the library, the examples, and the
// answers that show the first one before the browser core has loaded.
package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/browser"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
)

// answers counts the changes of what the kept answers hold.
const answers = 4

// Options say what goes into the site.
type Options struct {
	// Out is the built web app; its data is added here.
	Out string
	// Project is a rack with its modules to begin with; without one, it is the example that says so.
	Project string
}

// content is what the site ships.
type content struct {
	modules  library.Library
	gear     gear.List
	examples *example.Shipped
}

// Build adds the data to a built web app, checks that no foreign picture got in, and gives the number of modules.
func Build(o Options) (int, error) {
	shipped, err := read(o.Project)
	if err != nil {
		return 0, err
	}
	if err := write(filepath.Join(o.Out, "data"), shipped); err != nil {
		return 0, err
	}
	return len(shipped.modules), Check(o.Out)
}

func read(file string) (content, error) {
	var c content
	public, err := data.Library()
	if err != nil {
		return c, err
	}
	c.modules = public
	if c.gear, err = data.Gear(); err != nil {
		return c, err
	}
	if c.examples, err = data.Examples(public); err != nil || file == "" {
		return c, err
	}
	first, err := filestore.ReadProject(file)
	if err != nil {
		return c, fmt.Errorf("read %s: %w", file, err)
	}
	// Only what the first rack has of its own goes into the library of the site beside the public modules.
	_, own := library.Split(first, public)
	c.modules = library.Join(library.Rack{}, public, own).Definitions
	rack, _ := library.Split(first, nil)
	// Whoever publishes a rack of their own has always begun with it.
	begin := example.Example{Racks: map[string]library.Rack{planning.RackID: rack}}
	c.examples.Begin = example.Beginning{New: begin, Earlier: begin}
	return c, nil
}

func write(dir string, shipped content) error {
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	version, err := writeLibrary(filepath.Join(dir, "library"), shipped.modules)
	if err != nil {
		return err
	}
	if err := writeExamples(filepath.Join(dir, "examples"), shipped); err != nil {
		return err
	}
	files, err := firstAnswers(shipped)
	if err != nil {
		return err
	}
	files["gear.json"], files["begin.json"] = shipped.gear, shipped.examples.Begin
	// Answers a browser has kept are worked out again after a change of the library or of what an answer holds.
	files["site.json"] = map[string]any{"library": fmt.Sprintf("%d.%s", answers, version)}
	return writeAll(dir, files)
}

// writeExamples writes the list and a file for each, as the operations of the same names answer.
func writeExamples(dir string, shipped content) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	api := app.New(app.Ports{Library: shipped.modules, Examples: shipped.examples})
	list, err := api.LoadExamples(context.Background(), contract.None{})
	if err != nil {
		return err
	}
	for _, e := range list.Examples {
		file, err := api.LoadExample(context.Background(), contract.ExampleQuery{Name: e.Name})
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dir, e.Name+".stellwerk"), file.Content, 0o644); err != nil {
			return err
		}
	}
	return writeAll(dir, map[string]any{"index.json": list})
}

// firstAnswers are worked out by the browser core itself, over what it will be given, so that their revisions are the
// ones it will expect.
func firstAnswers(shipped content) (map[string]any, error) {
	var core browser.Core
	var modules library.Library
	if err := errors.Join(asSent(shipped.modules, &modules), asSent(shipped.examples.Begin, &core.Begin)); err != nil {
		return nil, err
	}
	core.Library = modules
	files := map[string]any{}
	for name, operation := range map[string]string{"state.json": "loadRack", "planning.json": "loadPlanning", "desks.json": "loadDesks"} {
		response, _, err := core.Call(context.Background(), operation, []byte("{}"), nil, browser.Nothing{})
		if err != nil {
			return nil, fmt.Errorf("what people begin with cannot be opened: %w", err)
		}
		// As the core answers: the body, and the revision beside it.
		body, revision := contract.Body(response)
		files[name] = map[string]any{"body": body, "revision": revision}
	}
	return files, nil
}

// asSent gives a value as it arrives in the browser.
func asSent(value, into any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return json.Unmarshal(encoded, into)
}

func writeAll(dir string, files map[string]any) error {
	for name, value := range files {
		if _, err := writeJSON(filepath.Join(dir, name), value); err != nil {
			return err
		}
	}
	return nil
}
