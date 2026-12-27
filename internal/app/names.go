package app

import (
	"cmp"

	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// A rack has one name, and the list has it: that is where it is given and changed. What is stored of the rack, and every
// file and link, still says a name, as readers of them expect it. It is written from the list each time and never read
// from there while there is a list. The app itself gets the rack without it.

// nameOf is what a rack is called, "" being the current one. With a damaged list it goes by what it says itself.
func (a App) nameOf(id string, stored project.Project) string {
	if a.ports.Versions == nil {
		return stored.Name
	}
	list, _, err := a.ports.Versions.Snapshot()
	if err != nil {
		return stored.Name
	}
	version, ok := list.Version(cmp.Or(id, planning.RackID))
	if !ok {
		return stored.Name
	}
	return version.Name
}

// nameOfLocked is what the rack is called that was locked.
func (a App) nameOfLocked() string {
	list, _, err := a.ports.Versions.Snapshot()
	if err != nil || list.RealRack == nil {
		return ""
	}
	version, _ := list.Version(list.RealRack.VersionID)
	return version.Name
}

// unnamed is a rack as the app gets it.
func unnamed(p project.Project) project.Project {
	p.Name = ""
	return p
}
