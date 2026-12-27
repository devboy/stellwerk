// Package data is what Stellwerk ships: the public library of modules, the gear and the examples.
package data

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"strings"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
)

//go:embed examples library gear
var files embed.FS

func read(name string, into any) error {
	content, err := files.ReadFile(name)
	if err == nil {
		err = json.Unmarshal(content, into)
	}
	if err != nil {
		return fmt.Errorf("data/%s: %w", name, err)
	}
	return nil
}

// Library is every module of the public library.
func Library() (library.Library, error) {
	// Cases lie one level deeper, so this finds the modules alone.
	names, err := fs.Glob(files, "library/*/*/module.json")
	if err != nil {
		return nil, err
	}
	modules := make(library.Library, len(names))
	for i, name := range names {
		if err := read(name, &modules[i]); err != nil {
			return nil, err
		}
		if folder := path.Dir(name); folder != "library/"+modules[i].ID {
			return nil, fmt.Errorf("data/%s holds the module %s", folder, modules[i].ID)
		}
	}
	return modules, nil
}

// Gear is every device that can stand beside a rack.
func Gear() (gear.List, error) {
	names, err := fs.Glob(files, "gear/*/*/gear.json")
	if err != nil {
		return nil, err
	}
	devices := make(gear.List, len(names))
	for i, name := range names {
		if err := read(name, &devices[i]); err != nil {
			return nil, err
		}
		if folder := path.Dir(name); folder != "gear/"+devices[i].ID {
			return nil, fmt.Errorf("data/%s holds the gear %s", folder, devices[i].ID)
		}
	}
	return devices, nil
}

// Examples are the setups there are to look at and to begin with. The folder of an example holds each of its racks under the rack's name, without the modules, and maybe a desk.json.
func Examples(modules library.Library) (*example.Shipped, error) {
	var index struct {
		New      string            `json:"new"`
		Earlier  string            `json:"earlier"`
		Examples []example.Example `json:"examples"`
	}
	if err := read("examples/index.json", &index); err != nil {
		return nil, err
	}
	shipped := &example.Shipped{All: index.Examples}
	for i := range shipped.All {
		e := &shipped.All[i]
		if err := readExample(e, modules); err != nil {
			return nil, err
		}
		if e.Name == index.New {
			shipped.Begin.New = *e
		}
		if e.Name == index.Earlier {
			shipped.Begin.Earlier = e.AsOnceFound()
		}
	}
	if shipped.Begin.New.Name == "" || shipped.Begin.Earlier.Name == "" {
		return nil, fmt.Errorf("data/examples/index.json names an example to begin with that it does not list")
	}
	return shipped, nil
}

func readExample(e *example.Example, modules library.Library) error {
	names, err := fs.Glob(files, "examples/"+e.Name+"/*.json")
	if err != nil {
		return err
	}
	e.Racks = map[string]library.Rack{}
	for _, name := range names {
		id := strings.TrimSuffix(path.Base(name), ".json")
		if id == "desk" {
			e.Desk = &desk.Desk{}
			if err := read(name, e.Desk); err != nil {
				return err
			}
			continue
		}
		var rack library.Rack
		if err := read(name, &rack); err != nil {
			return err
		}
		used, err := modules.Modules(library.Used(rack.Instances))
		if err != nil {
			return err
		}
		// The rack names its modules from now on.
		e.Racks[id], _ = library.Split(library.Join(rack, used), nil)
	}
	return nil
}
