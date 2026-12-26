// Package filestore keeps racks and planning in files that several servers and programs may use at once.
package filestore

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/devboy/stellwerk/internal/durable"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// rackFile keeps one rack in one file. The input file is replaced atomically.
type rackFile struct {
	path string
	seen durable.Seen
	// follows is the library a rack is read with: as it stands now, while the file stays as it is until the next save.
	follows library.Catalog
}

// read is the rack that the content of the file says.
func (f *rackFile) read(data []byte) (project.Project, error) {
	p, err := project.DecodeJSON(data)
	if err != nil || f.follows == nil {
		return p, err
	}
	return library.Follow(p, f.follows)
}

// OpenProject serves the rack in the file at path, following the library if there is one. A missing file starts from
// seed, or blank without one.
func OpenProject(path, seed string, follows library.Catalog) (*project.Service, error) {
	file := &rackFile{path: path, follows: follows}
	file.seen.Remember(path)
	data, err := os.ReadFile(path)
	if err == nil {
		p, err := file.read(data)
		if err != nil {
			return nil, fmt.Errorf("load project: %w", err)
		}
		return project.NewService(file, p), nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	p := project.Blank()
	if seed != "" {
		if p, err = ReadProject(seed); err != nil {
			return nil, fmt.Errorf("read seed: %w", err)
		}
	}
	service := project.NewService(file, p)
	if _, err := file.Write(p); err != nil {
		return nil, err
	}
	return service, nil
}

// Start writes the rack a new user begins with to the file at path, unless there is one already.
func Start(path string, first func() (project.Project, error)) error {
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		return err
	}
	p, err := first()
	if err != nil {
		return err
	}
	_, err = (&rackFile{path: path}).Write(p)
	return err
}

// ReadProject reads a YAML or JSON project.
func ReadProject(path string) (project.Project, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return project.Project{}, err
	}
	p, err := project.DecodeYAML(data)
	if err != nil {
		p, err = project.DecodeJSON(data)
	}
	return p, err
}

func (f *rackFile) Exclusive() (func(), error) { return durable.Lock(filepath.Dir(f.path)) }

func (f *rackFile) Newer() (*project.Project, error) {
	if !f.seen.Changed(f.path) {
		return nil, nil
	}
	var seen durable.Seen
	seen.Remember(f.path)
	data, err := os.ReadFile(f.path)
	if err != nil {
		return nil, err
	}
	p, err := f.read(data)
	if err != nil {
		return nil, fmt.Errorf("the project file was replaced by something unreadable: %w", err)
	}
	f.seen = seen
	return &p, nil
}

func (f *rackFile) Write(p project.Project) (bool, error) {
	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return false, err
	}
	replaced, err := durable.Replace(f.path, data)
	if replaced {
		f.seen.Remember(f.path)
	}
	return replaced, err
}
