package filestore

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/devboy/stellwerk/internal/durable"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// shelf owns the planning folder: workspace.json with the list, workspace.previous.json with the one before,
// versions/<id>.json with one project each, passports/<id>.json with what recognises a rack in a file, away/<id>.json with the desk cables of a saved patch, and locked-rack.json with the real rack as it was when it was locked.
type shelf struct {
	dir     string
	seen    durable.Seen
	follows library.Catalog
}

// OpenPlanning keeps versions and patches in dir beside the rack.
func OpenPlanning(dir string, rack *project.Service, follows library.Catalog, desks planning.Desks) *planning.Store {
	return planning.Open(&shelf{dir: dir, follows: follows}, rack, desks)
}

func (s *shelf) listPath() string             { return filepath.Join(s.dir, "workspace.json") }
func (s *shelf) previousPath() string         { return filepath.Join(s.dir, "workspace.previous.json") }
func (s *shelf) lockedPath() string           { return filepath.Join(s.dir, "locked-rack.json") }
func (s *shelf) versionPath(id string) string { return filepath.Join(s.dir, "versions", id+".json") }
func (s *shelf) asidePath(name string) string {
	return filepath.Join(s.dir, "workspace.damaged-"+name+".json")
}

func (s *shelf) Exclusive() (func(), error) {
	unlock, err := durable.Lock(s.dir)
	if err != nil {
		return nil, err
	}
	return func() {
		if _, err := os.Lstat(s.listPath()); errors.Is(err, os.ErrNotExist) {
			// Nothing was saved, so the folder made for the lock goes again. This fails if anything is in it.
			_ = os.Remove(s.dir)
		}
		unlock()
	}, nil
}

func (s *shelf) Changed() bool { return s.seen.Changed(s.listPath()) }

func readWorkspace(path string) (planning.PlanningWorkspace, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return planning.PlanningWorkspace{}, err
	}
	return planning.DecodeWorkspace(data)
}

func (s *shelf) Read() (*planning.PlanningWorkspace, error) {
	s.seen.Remember(s.listPath())
	workspace, err := readWorkspace(s.listPath())
	if outside := s.staysInside(); outside != nil {
		err = outside
	}
	switch {
	case err == nil:
		return &workspace, nil
	case errors.Is(err, os.ErrNotExist):
		isNew, problem := s.isNew()
		if isNew && problem == nil {
			return nil, nil
		}
		return nil, errors.Join(err, problem)
	}
	return nil, err
}

func (s *shelf) Write(current, next planning.PlanningWorkspace, first bool) (bool, error) {
	data, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return false, err
	}
	if !first {
		if err := s.keepPrevious(current); err != nil {
			return false, err
		}
	}
	replaced, err := durable.Replace(s.listPath(), data)
	if replaced {
		s.seen.Remember(s.listPath())
	}
	if first && err == nil {
		// Losing the very first list must be noticed as well. It is saved already, so a problem here is no failed save.
		if err := s.keepPrevious(next); err != nil {
			log.Printf("planning: keeping a second list: %v", err)
		}
	}
	return replaced, err
}

// keepPrevious saves a list beside the one that is about to follow.
func (s *shelf) keepPrevious(list planning.PlanningWorkspace) error {
	data, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.previousPath(), data)
	return err
}

func (s *shelf) CreateVersion(id string, content project.Project) error {
	data, err := json.MarshalIndent(content, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.versionPath(id), data)
	return err
}

func (s *shelf) Version(id string) (*project.Service, error) {
	// A missing file would be started from scratch.
	if _, err := os.Stat(s.versionPath(id)); err != nil {
		return nil, err
	}
	return OpenProject(s.versionPath(id), "", s.follows)
}

func (s *shelf) KeepLocked(p project.Project) error {
	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.lockedPath(), data)
	return err
}

func (s *shelf) Locked() (project.Project, error) {
	data, err := os.ReadFile(s.lockedPath())
	if err != nil {
		return project.Project{}, err
	}
	return project.DecodeJSON(data)
}

// isNew reports whether nothing was ever planned here. Anything that is left without a list means that the list was lost.
func (s *shelf) isNew() (bool, error) {
	if _, err := os.Lstat(s.previousPath()); !errors.Is(err, os.ErrNotExist) {
		return false, err
	}
	if aside, err := filepath.Glob(s.asidePath("*")); len(aside) > 0 || err != nil {
		return false, err
	}
	files, err := s.versionFiles()
	return len(files) == 0, err
}

// versionFiles returns the ids of all versions that have a file.
func (s *shelf) versionFiles() ([]string, error) {
	files, err := os.ReadDir(filepath.Join(s.dir, "versions"))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	ids := []string{}
	for _, file := range files {
		if id, ok := strings.CutSuffix(file.Name(), ".json"); ok && planning.ValidID(id) {
			ids = append(ids, id)
		}
	}
	return ids, nil
}

// staysInside refuses folders that lead out of the data folder.
func (s *shelf) staysInside() error {
	for _, dir := range []string{s.dir, filepath.Join(s.dir, "versions"), filepath.Join(s.dir, "passports"), filepath.Join(s.dir, "away")} {
		if info, err := os.Lstat(dir); err == nil && info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("%s is a link to another place", filepath.Base(dir))
		}
	}
	return nil
}

func (s *shelf) CanSalvage() error { return s.staysInside() }

// Salvage takes the list before the present one and adds version files it does not know. Damaged files are kept under
// another name.
func (s *shelf) Salvage() (planning.PlanningWorkspace, error) {
	restored, previousProblem := readWorkspace(s.previousPath())
	if previousProblem != nil {
		restored = planning.NewWorkspace()
	}
	restored, err := s.withLostVersions(restored)
	if err != nil {
		return restored, err
	}
	now := time.Now().UTC().Format("20060102T150405.000000000")
	if err := setAside(s.listPath(), s.asidePath(now)); err != nil {
		return restored, err
	}
	if previousProblem != nil {
		err = setAside(s.previousPath(), s.asidePath("previous-"+now))
	}
	return restored, err
}

func setAside(path, aside string) error {
	if err := os.Rename(path, aside); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func (s *shelf) withLostVersions(list planning.PlanningWorkspace) (planning.PlanningWorkspace, error) {
	ids, err := s.versionFiles()
	if err != nil {
		return list, err
	}
	readable := slices.DeleteFunc(ids, func(id string) bool {
		data, err := os.ReadFile(s.versionPath(id))
		if err == nil {
			_, err = project.DecodeJSON(data)
		}
		return err != nil
	})
	return list.WithFound(readable), nil
}

func (s *shelf) passportPath(id string) string { return filepath.Join(s.dir, "passports", id+".json") }

func (s *shelf) Passport(id string) (planning.Passport, error) {
	if err := s.staysInside(); err != nil {
		return planning.Passport{}, err
	}
	data, err := os.ReadFile(s.passportPath(id))
	if errors.Is(err, os.ErrNotExist) {
		return planning.Passport{}, nil
	}
	return planning.ReadPassport(data), err
}

func (s *shelf) KeepPassport(id string, passport planning.Passport) error {
	if err := s.staysInside(); err != nil {
		return err
	}
	data, err := json.MarshalIndent(passport, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.passportPath(id), data)
	return err
}

func (s *shelf) awayPath(patch string) string { return filepath.Join(s.dir, "away", patch+".json") }

func (s *shelf) Away(patch string) *planning.KeptAway {
	if s.staysInside() != nil {
		return nil
	}
	data, err := os.ReadFile(s.awayPath(patch))
	var kept planning.KeptAway
	if err != nil || json.Unmarshal(data, &kept) != nil {
		return nil
	}
	return &kept
}

func (s *shelf) KeepAway(patch string, kept planning.KeptAway) error {
	if err := s.staysInside(); err != nil {
		return err
	}
	data, err := json.MarshalIndent(kept, "", "  ")
	if err != nil {
		return err
	}
	_, err = durable.Replace(s.awayPath(patch), data)
	return err
}

// SetAside writes everything into one file beside the list.
func (s *shelf) SetAside(all planning.Everything) error {
	data, err := json.Marshal(all)
	if err != nil {
		return err
	}
	_, err = durable.Replace(filepath.Join(s.dir, "before", time.Now().UTC().Format("20060102T150405.000000000")+".json"), data)
	return err
}

func (s *shelf) LastAside() (*planning.Everything, error) {
	// Their names are the times they were set aside, so the last one is the latest.
	files, err := filepath.Glob(filepath.Join(s.dir, "before", "*.json"))
	if err != nil || len(files) == 0 {
		return nil, err
	}
	data, err := os.ReadFile(slices.Max(files))
	if err != nil {
		return nil, err
	}
	var all planning.Everything
	return &all, json.Unmarshal(data, &all)
}
