package filestore

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"

	"github.com/devboy/stellwerk/internal/planning"
)

// DesksIn is where the desks are in the folder of the versions and patches.
func DesksIn(planned string) string { return filepath.Join(planned, "desks") }

// Start writes what a new user begins with, the rack to the file at path and the rest to the folder planned, unless
// there is a rack already. first is told whether anything else is kept.
func Start(path, planned string, first func(kept bool) (planning.Everything, error)) error {
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		return err
	}
	there, err := os.ReadDir(planned)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	begin, err := first(len(there) > 0)
	if err != nil {
		return err
	}
	if len(there) == 0 {
		if err := startPlanning(planned, begin); err != nil {
			// Half of it would count as something of the user's the next time.
			return errors.Join(err, os.RemoveAll(planned))
		}
	}
	_, err = (&rackFile{path: path}).Write(begin.Racks[planning.RackID])
	return err
}

func startPlanning(dir string, begin planning.Everything) error {
	versions := &shelf{dir: dir}
	for id, content := range begin.Racks {
		if id == planning.RackID {
			continue
		}
		if err := versions.CreateVersion(id, content); err != nil {
			return err
		}
	}
	if begin.Desks != nil {
		if err := OpenDesks(DesksIn(dir)).ReplaceAll(begin.Desks); err != nil {
			return err
		}
	}
	// The list of someone with one rack needs no file.
	if reflect.DeepEqual(begin.Workspace, planning.NewWorkspace()) {
		return nil
	}
	_, err := versions.Write(begin.Workspace, begin.Workspace, true)
	return err
}
