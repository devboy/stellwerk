// Package data is what Stellwerk ships: the public library of modules, the gear and the demonstration rack.
package data

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"path"

	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

//go:embed demo.json library gear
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

// Demo is the rack a new user starts with.
func Demo() (project.Project, error) {
	var rack library.Rack
	if err := read("demo.json", &rack); err != nil {
		return project.Project{}, err
	}
	modules, err := Library()
	if err != nil {
		return project.Project{}, err
	}
	return library.Follow(library.Join(rack, modules), modules)
}
