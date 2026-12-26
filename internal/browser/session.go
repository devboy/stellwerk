package browser

import (
	"encoding/json"
	"errors"
	"io/fs"
	"maps"
	"reflect"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// The records.
const (
	rackRecord      = "rack"
	versionRecords  = "version/"
	passportRecords = "passport/"
	awayRecords     = "away/"
	lockedRecord    = "locked"
	listRecord      = "list"
	previousRecord  = "list.previous"
	damagedRecord   = "list.damaged"
	beforeRecord    = "before"
)

// session is the store during one operation: what it writes is read back, and kept apart until it is done.
type session struct {
	core    Core
	store   Store
	written Changes
	// beneath are the records of the example that somebody without a rack of their own finds.
	beneath map[string][]byte
	// otherwise says that a rack written reads back with its modules in another order.
	otherwise bool
}

func (s *session) read(name string) ([]byte, error) {
	if data, ok := s.written.Records[name]; ok {
		return data, nil
	}
	data, err := s.store.Record(name)
	if err != nil {
		return nil, &project.StorageError{Err: err}
	}
	if data == nil {
		data = s.beneath[name]
	}
	return data, nil
}

func (s *session) write(name string, value any) error {
	data, err := json.Marshal(value)
	if err == nil {
		s.written.Records[name] = data
	}
	return err
}

func (s *session) names() ([]string, error) {
	names, err := s.store.Names()
	if err != nil {
		return nil, err
	}
	names = append(names, slices.Collect(maps.Keys(s.written.Records))...)
	names = append(names, slices.Collect(maps.Keys(s.beneath))...)
	slices.Sort(names)
	return slices.Compact(names), nil
}

// content is the project a record holds; "" without an error if the record is not there.
func (s *session) content(name string) (project.Project, error) {
	data, err := s.read(name)
	if err != nil {
		return project.Project{}, err
	}
	state := State{}
	if data == nil {
		return project.Project{}, fs.ErrNotExist
	}
	if err := json.Unmarshal(data, &state); err != nil {
		return project.Project{}, err
	}
	own := map[string]bool{}
	for _, d := range state.Own {
		own[d.ID] = true
	}
	looked := []string{}
	for _, ref := range state.Rack.Modules {
		if !own[ref.ID] {
			looked = append(looked, ref.ID)
		}
	}
	known, err := s.core.Library.Modules(looked)
	// Without one of its modules the rack would show a stand-in, so it is not shown until that can be had.
	var missing *library.Unavailable
	if errors.As(err, &missing) {
		return project.Project{}, &project.StorageError{Err: contract.Refuse(contract.Storage, missing.Problem)}
	}
	if err != nil {
		return project.Project{}, &project.StorageError{Err: err}
	}
	p := library.Join(state.Rack, known, state.Own)
	p.Definitions = library.Sorted(p.Definitions)
	project.Upgrade(&p)
	_, err = project.Validate(p)
	return p, err
}

// document serves the rack of a record.
func (s *session) document(name string) (*project.Service, error) {
	p, err := s.content(name)
	if err != nil {
		var known *project.StorageError
		if errors.As(err, &known) {
			return nil, err
		}
		return nil, &planning.DamagedError{What: "Your rack", Err: err}
	}
	return project.NewService(record{s, name}, p), nil
}

// record keeps one rack. The browser holds other writers out, so it has no news and takes what is written.
type record struct {
	session *session
	name    string
}

func (record) Exclusive() (func(), error)       { return func() {}, nil }
func (record) Newer() (*project.Project, error) { return nil, nil }

func (r record) Write(p project.Project) (bool, error) {
	ids := make([]string, len(p.Definitions))
	for i, d := range p.Definitions {
		ids[i] = d.ID
	}
	known, err := r.session.core.Library.Modules(ids)
	// A save does not wait for the library: a module that was handed out is known for what it is without it.
	var missing *library.Unavailable
	if err != nil && !errors.As(err, &missing) {
		return false, err
	}
	rack, own := library.Split(p, known)
	r.session.otherwise = r.session.otherwise || !reflect.DeepEqual(library.Sorted(library.Join(rack, known, own).Definitions), p.Definitions)
	err = r.session.write(r.name, State{Rack: rack, Own: own})
	return err == nil, err
}

// shelf keeps versions and patches in records.
type shelf struct{ *session }

func (s *shelf) Exclusive() (func(), error) { return func() {}, nil }
func (s *shelf) Changed() bool              { return false }
func (s *shelf) CanSalvage() error          { return nil }

func (s *shelf) workspace(name string) (*planning.PlanningWorkspace, error) {
	data, err := s.read(name)
	if err != nil || data == nil {
		return nil, err
	}
	w, err := planning.DecodeWorkspace(data)
	return &w, err
}

func (s *shelf) versions() ([]string, error) {
	names, err := s.names()
	ids := []string{}
	for _, name := range names {
		if id, ok := strings.CutPrefix(name, versionRecords); ok {
			ids = append(ids, id)
		}
	}
	return ids, err
}

func (s *shelf) Read() (*planning.PlanningWorkspace, error) {
	list, err := s.workspace(listRecord)
	if list != nil || err != nil {
		return list, err
	}
	// Anything that is left without a list means that the list was lost.
	previous, err := s.read(previousRecord)
	if err != nil {
		return nil, err
	}
	versions, err := s.versions()
	if err == nil && (previous != nil || len(versions) > 0) {
		err = errors.New("the list is gone")
	}
	return nil, err
}

func (s *shelf) Write(current, next planning.PlanningWorkspace, first bool) (bool, error) {
	if first {
		current = next
	}
	if err := s.write(previousRecord, current); err != nil {
		return false, err
	}
	err := s.write(listRecord, next)
	return err == nil, err
}

func (s *shelf) CreateVersion(id string, content project.Project) error {
	_, err := record{s.session, versionRecords + id}.Write(content)
	return err
}

func (s *shelf) Version(id string) (*project.Service, error) {
	p, err := s.content(versionRecords + id)
	if err != nil {
		return nil, err
	}
	return project.NewService(record{s.session, versionRecords + id}, p), nil
}

func (s *shelf) KeepLocked(p project.Project) error {
	_, err := record{s.session, lockedRecord}.Write(p)
	return err
}

func (s *shelf) Locked() (project.Project, error) { return s.content(lockedRecord) }

func (s *shelf) Salvage() (planning.PlanningWorkspace, error) {
	list := planning.NewWorkspace()
	if previous, err := s.workspace(previousRecord); err == nil && previous != nil {
		list = *previous
	}
	damaged, err := s.read(listRecord)
	if err != nil {
		return list, err
	}
	if damaged != nil {
		s.written.Records[damagedRecord] = damaged
	}
	versions, err := s.versions()
	if err != nil {
		return list, err
	}
	readable := slices.DeleteFunc(versions, func(id string) bool {
		_, err := s.content(versionRecords + id)
		return err != nil
	})
	return list.WithFound(readable), nil
}

func (s *shelf) Passport(id string) (planning.Passport, error) {
	data, err := s.read(passportRecords + id)
	return planning.ReadPassport(data), err
}

func (s *shelf) KeepPassport(id string, passport planning.Passport) error {
	return s.write(passportRecords+id, passport)
}

func (s *shelf) Away(patch string) *planning.KeptAway {
	data, err := s.read(awayRecords + patch)
	var kept planning.KeptAway
	if err != nil || data == nil || json.Unmarshal(data, &kept) != nil {
		return nil
	}
	return &kept
}

func (s *shelf) KeepAway(patch string, kept planning.KeptAway) error {
	return s.write(awayRecords+patch, kept)
}

func (s *shelf) SetAside(all planning.Everything) error { return s.write(beforeRecord, all) }

func (s *shelf) LastAside() (*planning.Everything, error) {
	data, err := s.read(beforeRecord)
	if err != nil || data == nil {
		return nil, err
	}
	var all planning.Everything
	return &all, json.Unmarshal(data, &all)
}
