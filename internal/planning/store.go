package planning

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"sync"
	"time"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/project"
)

// DamagedError says that a stored thing cannot be used. It is never written over.
type DamagedError struct {
	What string
	Err  error
}

func (e *DamagedError) Error() string {
	return e.What + " cannot be read. Its file was left as it is."
}
func (e *DamagedError) Unwrap() error { return e.Err }

// ConflictError means that a write was based on an older state of the list.
type ConflictError struct{}

func (*ConflictError) Error() string {
	return "racks and patches have changed since they were loaded"
}

// InvalidError rejects a change of the list.
type InvalidError struct{ Err error }

func (e *InvalidError) Error() string { return e.Err.Error() }
func (e *InvalidError) Unwrap() error { return e.Err }

var errNothingLost = &InvalidError{errors.New("The list is fine. There is nothing to restore.")}

// Shelf is where the list and the versions are kept.
type Shelf interface {
	// Exclusive keeps other writers of the list out until release is called.
	Exclusive() (release func(), err error)
	// Changed reports whether someone else has saved the list since it was last read or written here.
	Changed() bool
	// Read gives the list; nil without an error means that nothing was ever planned. An error means it is unusable.
	Read() (*PlanningWorkspace, error)
	// Write replaces the list and keeps the one before, current, as a second copy. first says that there was none.
	Write(current, next PlanningWorkspace, first bool) (replaced bool, err error)
	CreateVersion(id string, content project.Project) error
	Version(id string) (*project.Service, error)
	// KeepLocked and Locked hold the real rack as it was when it was locked.
	KeepLocked(project.Project) error
	Locked() (project.Project, error)
	CanSalvage() error
	// Salvage gives the best list to be had when the present one is unusable, keeping the unusable one.
	Salvage() (PlanningWorkspace, error)
	// Passport gives what is kept beside a version to recognise it, none if there is none.
	Passport(id string) (Passport, error)
	KeepPassport(id string, passport Passport) error
	// Away gives what is kept beside a patch of its cables to the desk, nil if there is nothing that can be read.
	Away(patch string) *KeptAway
	KeepAway(patch string, kept KeptAway) error
	// SetAside keeps a copy of everything, before all of it is replaced. LastAside gives the latest one, or nil.
	SetAside(Everything) error
	LastAside() (*Everything, error)
}

// Desks are what the racks stand on. They are kept by themselves, but go wherever everything goes. *desk.Store is one.
type Desks interface {
	Kept() ([]desk.Desk, error)
	ReplaceAll([]desk.Desk) error
}

// Store applies the rules of versions and patches to what a shelf holds.
type Store struct {
	mu        sync.Mutex
	shelf     Shelf
	desks     Desks
	rack      *project.Service
	documents map[string]*project.Service
	workspace PlanningWorkspace
	onDisk    bool
	damage    error
}

// Open reads the list. A damaged one does not keep the rack from being used: planning is then off and says why.
func Open(shelf Shelf, rack *project.Service, desks Desks) *Store {
	s := &Store{shelf: shelf, desks: desks, rack: rack, documents: map[string]*project.Service{}, workspace: firstWorkspace(rack)}
	s.load()
	return s
}

// firstWorkspace calls the first version what the rack itself is called, if that can be a version's name.
func firstWorkspace(rack *project.Service) PlanningWorkspace {
	list := NewWorkspace()
	if content, _, _, err := rack.Snapshot(); err == nil && project.ValidateName(content.Name) == nil {
		list.Versions[0].Name = content.Name
	}
	return list
}

func (s *Store) load() {
	switch workspace, err := s.shelf.Read(); {
	case err != nil:
		s.damage = &DamagedError{What: "The list of racks and patches", Err: err}
	case workspace != nil:
		s.workspace, s.onDisk, s.damage = *workspace, true, nil
	}
}

// refresh takes over a list that someone else has saved.
func (s *Store) refresh() {
	if s.shelf.Changed() {
		s.load()
	}
}

// Snapshot returns the list and its revision.
func (s *Store) Snapshot() (PlanningWorkspace, string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	if s.damage != nil {
		return PlanningWorkspace{}, "", s.damage
	}
	shown := s.view()
	return shown, shown.revision(), nil
}

// Replace saves a changed list if it was based on the current one.
func (s *Store) Replace(next PlanningWorkspace, revision string) (PlanningWorkspace, string, error) {
	return s.update(revision, func(current PlanningWorkspace) error {
		if err := current.validateSuccessor(next); err != nil {
			return &InvalidError{err}
		}
		if next.RealRack == nil {
			return s.write(next)
		}
		real := RealRack{VersionID: next.RealRack.VersionID, Unlocked: next.RealRack.Unlocked}
		next.RealRack = &real
		if before := current.RealRack; before != nil && before.VersionID == real.VersionID {
			real.EarlierBuild = before.EarlierBuild
			if real.Unlocked && !before.Unlocked {
				// After an undo it is not built as it was locked, so what counts is how it is now.
				now, err := s.content(real.VersionID)
				if err != nil {
					return err
				}
				real.EarlierBuild = buildOf(now)
			}
		}
		if real.Unlocked {
			return s.write(next)
		}
		if current.locked(real.VersionID) {
			real.LockedBuild = current.RealRack.LockedBuild
			return s.write(next)
		}
		return s.lock(next)
	})
}

// lock saves a list that locks the real rack, and keeps the rack as it is at that moment. Nobody can change it in between.
// Its content goes first, and only counts with the list.
func (s *Store) lock(next PlanningWorkspace) error {
	service, err := s.document(next.RealRack.VersionID)
	if err != nil {
		return err
	}
	return service.WhileUnchanged(func(p project.Project) error {
		if err := s.shelf.KeepLocked(p); err != nil {
			return err
		}
		next.RealRack.LockedBuild = buildOf(p)
		return s.write(next)
	})
}

func (s *Store) content(versionID string) (project.Project, error) {
	service, err := s.document(versionID)
	if err != nil {
		return project.Project{}, err
	}
	p, _, _, err := service.Snapshot()
	return p, err
}

// AsLocked returns the real rack as it was when it was locked, to tell what another program has changed since.
func (s *Store) AsLocked() (project.Project, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	if s.damage != nil {
		return project.Project{}, s.damage
	}
	if s.workspace.RealRack == nil || s.workspace.RealRack.Unlocked {
		return project.Project{}, &InvalidError{errors.New("no rack is locked")}
	}
	p, err := s.shelf.Locked()
	if err == nil && buildOf(p) != s.workspace.RealRack.LockedBuild {
		err = errors.New("the file belongs to another time")
	}
	if err != nil {
		return project.Project{}, &DamagedError{What: "The rack as it was locked", Err: err}
	}
	return p, nil
}

// view is the list as it is shown and as writes refer to it.
func (s *Store) view() PlanningWorkspace {
	shown := s.workspace.joined(s.shelf.Away)
	if real := shown.RealRack; real != nil && !real.Unlocked {
		p, err := s.content(real.VersionID)
		noticed := *real
		noticed.ChangedOutside = err == nil && !real.agreed(buildOf(p))
		shown.RealRack = &noticed
	}
	return shown
}

// Everything is all that is kept: the list, what every version holds, the real rack as it was locked, and the desks.
type Everything struct {
	Workspace PlanningWorkspace
	// Racks by version id, the rack itself included.
	Racks  map[string]project.Project
	Locked *project.Project
	// Away by patch id is what is kept beside the patches of Workspace, which holds none of it.
	Away map[string]KeptAway `json:",omitempty"`
	// Passports by version id, of those that have one.
	Passports map[string]Passport `json:",omitempty"`
	// Desks are nil in what was set aside before there were any: it does not say, so those that are here stay.
	Desks []desk.Desk
}

// Everything reads all that is kept, deleted versions too.
func (s *Store) Everything() (Everything, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	if s.damage != nil {
		return Everything{}, s.damage
	}
	return s.everything()
}

func (s *Store) everything() (Everything, error) {
	desks, err := s.desks.Kept()
	if err != nil {
		return Everything{}, err
	}
	all := Everything{Workspace: s.view(), Racks: map[string]project.Project{}, Desks: desks}
	for _, version := range all.Workspace.Versions {
		content, err := s.content(version.ID)
		if err != nil {
			return Everything{}, err
		}
		all.Racks[version.ID] = content
		passport, err := s.shelf.Passport(version.ID)
		if err != nil {
			return Everything{}, err
		}
		if passport.ID != "" {
			if all.Passports == nil {
				all.Passports = map[string]Passport{}
			}
			all.Passports[version.ID] = passport
		}
	}
	if real := all.Workspace.RealRack; real != nil {
		noticed := *real
		noticed.ChangedOutside = false
		all.Workspace.RealRack = &noticed
		if !real.Unlocked {
			locked, err := s.shelf.Locked()
			if err != nil {
				return Everything{}, &DamagedError{What: "The rack as it was locked", Err: err}
			}
			all.Locked = &locked
		}
	}
	all.Workspace, all.Away = all.Workspace.split()
	return all, nil
}

// whole is the list with what is kept beside its patches.
func (e Everything) whole() PlanningWorkspace {
	return e.Workspace.joined(func(patch string) *KeptAway {
		if kept, ok := e.Away[patch]; ok {
			return &kept
		}
		return nil
	})
}

// check reports why this cannot be kept.
func (e Everything) check() error {
	if err := e.whole().validate(); err != nil {
		return err
	}
	if len(e.Racks) != len(e.Workspace.Versions) {
		return errors.New("racks and their contents do not match")
	}
	for _, version := range e.Workspace.Versions {
		content, ok := e.Racks[version.ID]
		if !ok {
			return fmt.Errorf("the content of %q is missing", version.Name)
		}
		if _, err := project.Validate(content); err != nil {
			return fmt.Errorf("%q: %w", version.Name, err)
		}
	}
	if real := e.Workspace.RealRack; real != nil && !real.Unlocked {
		if e.Locked == nil || buildOf(*e.Locked) != real.LockedBuild {
			return errors.New("the locked rack is missing")
		}
		if _, err := project.Validate(*e.Locked); err != nil {
			return fmt.Errorf("the locked rack: %w", err)
		}
	}
	for _, d := range e.Desks {
		if err := d.Validate(); err != nil {
			return fmt.Errorf("a desk: %w", err)
		}
	}
	return nil
}

// ReplaceAll puts other contents in the place of everything. What was there is set aside first. The contents of the
// versions go before the list, which only then names them.
func (s *Store) ReplaceAll(next Everything) error {
	if err := next.check(); err != nil {
		return &InvalidError{err}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.damage != nil {
		return s.damage
	}
	release, err := s.shelf.Exclusive()
	if err != nil {
		return err
	}
	defer release()
	s.refresh()
	if s.damage != nil {
		return s.damage
	}
	before, err := s.everything()
	if err != nil {
		return err
	}
	if err := s.shelf.SetAside(before); err != nil {
		return err
	}
	for id, content := range next.Racks {
		if id == RackID {
			continue
		}
		if err := s.shelf.CreateVersion(id, content); err != nil {
			return err
		}
	}
	s.documents = map[string]*project.Service{}
	// A passport that was here must not stay with other content.
	for id := range next.Racks {
		if passport := next.Passports[id]; passport.ID != "" || before.Passports[id].ID != "" {
			if err := s.shelf.KeepPassport(id, passport); err != nil {
				return err
			}
		}
	}
	if next.Locked != nil {
		if err := s.shelf.KeepLocked(*next.Locked); err != nil {
			return err
		}
	}
	if err := s.rack.Replace(next.Racks[RackID]); err != nil {
		return err
	}
	if next.Desks != nil {
		if err := s.desks.ReplaceAll(next.Desks); err != nil {
			return err
		}
	}
	return s.write(next.whole())
}

// PutBack brings back what was there before everything was last replaced.
func (s *Store) PutBack() error {
	before, err := s.shelf.LastAside()
	if err != nil {
		return &DamagedError{What: "What was set aside", Err: err}
	}
	if before == nil {
		return &InvalidError{errors.New("There is nothing to bring back.")}
	}
	// What an earlier version set aside is read as every file is.
	for id, content := range before.Racks {
		project.Upgrade(&content)
		before.Racks[id] = content
	}
	if before.Locked != nil {
		project.Upgrade(before.Locked)
	}
	return s.ReplaceAll(*before)
}

// Copy adds a version that starts as an exact copy of another one. It becomes the last in the list.
func (s *Store) Copy(fromID, name, revision string) (PlanningWorkspace, string, error) {
	return s.create(name, fromID, revision, func() (project.Project, error) { return s.content(fromID) })
}

// Empty saves a new rack without modules and cables, with the module library of a version and in its case or another one.
func (s *Store) Empty(fromID, name, revision string, in *project.Case) (PlanningWorkspace, string, error) {
	return s.create(name, "", revision, func() (project.Project, error) {
		content, err := s.content(fromID)
		if err != nil {
			return content, err
		}
		content = emptied(content)
		if in != nil {
			content.Case = *in
			content.Case.Placements = []project.Placement{}
			if _, err := project.Validate(content); err != nil {
				return content, &InvalidError{err}
			}
		}
		return content, nil
	})
}

// Import adds a rack that comes from outside as one of its own. Without a name it is called what the project is called.
func (s *Store) Import(name, revision string, content project.Project) (PlanningWorkspace, string, error) {
	if _, err := project.Validate(content); err != nil {
		return PlanningWorkspace{}, "", &InvalidError{err}
	}
	return s.create(name, "", revision, func() (project.Project, error) { return content, nil })
}

// Receive adds the rack of a file with its passport: as a rack of its own, or as a variation of the one named by origin.
// It is called what was wanted, with a number if that is taken.
func (s *Store) Receive(wanted, origin, revision string, content project.Project, passport Passport) (PlanningWorkspace, string, error) {
	if _, err := project.Validate(content); err != nil {
		return PlanningWorkspace{}, "", &InvalidError{err}
	}
	return s.add(origin, revision, func(current PlanningWorkspace) (string, project.Project, Passport, error) {
		return current.freeName(wanted), content, passport, nil
	})
}

// Build adds a rack that is put together from what another one holds.
func (s *Store) Build(fromID, name, revision string, build func(base project.Project) (project.Project, error)) (PlanningWorkspace, string, error) {
	return s.create(name, "", revision, func() (project.Project, error) {
		base, err := s.content(fromID)
		if err != nil {
			return base, err
		}
		p, err := build(base)
		if err == nil {
			_, err = project.Validate(p)
		}
		if err != nil {
			return p, &InvalidError{err}
		}
		return p, nil
	})
}

// create saves a new version. origin names the one it is a copy of; none if it stands for itself.
func (s *Store) create(name, origin, revision string, content func() (project.Project, error)) (PlanningWorkspace, string, error) {
	return s.add(origin, revision, func(current PlanningWorkspace) (string, project.Project, Passport, error) {
		p, err := content()
		if name == "" && err == nil {
			return current.freeName(p.Name), p, Passport{}, nil
		}
		return name, p, Passport{}, err
	})
}

// add saves what make gives as a new version and names it in the list.
func (s *Store) add(origin, revision string, make func(PlanningWorkspace) (string, project.Project, Passport, error)) (PlanningWorkspace, string, error) {
	return s.update(revision, func(current PlanningWorkspace) error {
		name, p, passport, err := make(current)
		if err != nil {
			return err
		}
		if err := project.ValidateName(name); err != nil {
			return &InvalidError{err}
		}
		// A rack of its own is called so itself too, and not as the one it was made from.
		if origin == "" {
			p.Name = name
		}
		id, err := newID()
		if err != nil {
			return err
		}
		// Without a list, stored versions would look like the remains of a lost one.
		if !s.onDisk {
			if err := s.write(current); err != nil {
				return err
			}
		}
		// The content goes first: until the list names it, it does not count.
		if err := s.shelf.CreateVersion(id, p); err != nil {
			return err
		}
		if passport.ID != "" {
			if err := s.shelf.KeepPassport(id, passport); err != nil {
				return err
			}
		}
		next := current
		next.Versions = append(append([]RackVersion{}, current.Versions...), RackVersion{ID: id, Name: name, FromID: origin, CreatedAt: time.Now().UTC().Format(time.RFC3339)})
		return s.write(next)
	})
}

// HandOver notes that a version leaves as it stands, giving it a passport the first time. leaving gives what goes out
// and names that state.
func (s *Store) HandOver(versionID string, leaving func(project.Project) (project.Project, string, error)) (RackVersion, project.Project, Passport, error) {
	var (
		version  RackVersion
		content  project.Project
		passport Passport
	)
	err := s.exclusively(func() (err error) {
		var known bool
		if version, known = s.workspace.Version(versionID); !known {
			return &InvalidError{fmt.Errorf("there is no rack %q", versionID)}
		}
		kept, err := s.content(versionID)
		if err != nil {
			return err
		}
		var fingerprint string
		if content, fingerprint, err = leaving(kept); err != nil {
			return err
		}
		return s.note(versionID, Passport{HandedOver: []string{fingerprint}}, &passport)
	})
	return version, content, passport, err
}

// Arrived notes on a version what came in for it from a file with this passport, and gives the states that are new to it.
func (s *Store) Arrived(versionID string, arrived Passport) ([]string, error) {
	added := []string{}
	err := s.exclusively(func() error {
		if _, known := s.workspace.Version(versionID); !known || !arrived.Valid() {
			return &InvalidError{errors.New("there is nothing to note this on")}
		}
		before, err := s.shelf.Passport(versionID)
		if err != nil {
			return err
		}
		for _, state := range arrived.HandedOver {
			if !slices.Contains(before.HandedOver, state) {
				added = append(added, state)
			}
		}
		var noted Passport
		return s.note(versionID, arrived, &noted)
	})
	return added, err
}

// Restate takes states out of the passport of a version or puts them in again, as what had brought them is undone or
// redone. A version without a passport has nothing to change.
func (s *Store) Restate(versionID string, states []string, present bool) error {
	return s.exclusively(func() error {
		if _, known := s.workspace.Version(versionID); !known {
			return &InvalidError{fmt.Errorf("there is no rack %q", versionID)}
		}
		passport, err := s.shelf.Passport(versionID)
		if err != nil || passport.ID == "" {
			return err
		}
		next := passport.Without(states...)
		if present {
			next = passport.Note(states...)
		}
		if !next.Valid() {
			return &InvalidError{errors.New("these are no states of a rack")}
		}
		return s.shelf.KeepPassport(versionID, next)
	})
}

// note adds states to the passport of a version, which takes the id of what is added if that has one. The caller holds
// the locks.
func (s *Store) note(versionID string, added Passport, kept *Passport) error {
	passport, err := s.shelf.Passport(versionID)
	if err != nil {
		return err
	}
	if added.ID != "" {
		passport.ID = added.ID
	}
	if passport.ID == "" {
		if passport.ID, err = newID(); err != nil {
			return err
		}
	}
	*kept = passport.Note(added.HandedOver...)
	return s.shelf.KeepPassport(versionID, *kept)
}

// emptied is a new rack in the case of another one. What is noted about that case is about that one.
func emptied(p project.Project) project.Project {
	p.Instances = []project.Instance{}
	p.Case.Placements, p.Case.SourceNotes = []project.Placement{}, []string{}
	p.Patch = project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}
	return p
}

// exclusively does work on the latest list while nobody else can change it.
func (s *Store) exclusively(work func() error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.damage != nil {
		return s.damage
	}
	release, err := s.shelf.Exclusive()
	if err != nil {
		return err
	}
	defer release()
	s.refresh()
	if s.damage != nil {
		return s.damage
	}
	return work()
}

// update makes one change based on the latest list. The change itself writes the new one.
func (s *Store) update(revision string, change func(PlanningWorkspace) error) (PlanningWorkspace, string, error) {
	var shown PlanningWorkspace
	err := s.exclusively(func() error {
		if revision != s.view().revision() {
			return &ConflictError{}
		}
		if err := change(s.workspace); err != nil {
			return err
		}
		shown = s.view()
		return nil
	})
	if err != nil {
		return PlanningWorkspace{}, "", err
	}
	return shown, shown.revision(), nil
}

// write saves the list, and first what is kept beside it.
func (s *Store) write(next PlanningWorkspace) error {
	next, away := next.split()
	for patch, kept := range away {
		if before := s.shelf.Away(patch); before != nil && reflect.DeepEqual(*before, kept) {
			continue
		}
		if err := s.shelf.KeepAway(patch, kept); err != nil {
			return err
		}
	}
	replaced, err := s.shelf.Write(s.workspace, next, !s.onDisk)
	if replaced {
		s.workspace, s.onDisk = next, true
	}
	return err
}

// Restore replaces a lost or damaged list with the best one there is.
func (s *Store) Restore() (PlanningWorkspace, string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.damage == nil {
		return PlanningWorkspace{}, "", errNothingLost
	}
	if err := s.shelf.CanSalvage(); err != nil {
		return PlanningWorkspace{}, "", s.damage
	}
	release, err := s.shelf.Exclusive()
	if err != nil {
		return PlanningWorkspace{}, "", err
	}
	defer release()
	// Someone may have repaired the list meanwhile, and nobody can change it from here on.
	if s.load(); s.damage == nil {
		return PlanningWorkspace{}, "", errNothingLost
	}
	restored, err := s.shelf.Salvage()
	if err != nil {
		return PlanningWorkspace{}, "", err
	}
	s.onDisk = false
	if err := s.write(restored); err != nil {
		return PlanningWorkspace{}, "", err
	}
	s.damage = nil
	shown := s.view()
	return shown, shown.revision(), nil
}

// document returns the project behind a version. The caller holds the lock.
func (s *Store) document(id string) (*project.Service, error) {
	if id == RackID {
		return s.rack, nil
	}
	if document := s.documents[id]; document != nil {
		return document, nil
	}
	version, ok := s.workspace.Version(id)
	if !ok {
		return nil, &InvalidError{fmt.Errorf("there is no rack %q", id)}
	}
	document, err := s.shelf.Version(id)
	if err != nil {
		return nil, &DamagedError{What: fmt.Sprintf("The rack %q", version.Name), Err: err}
	}
	s.documents[id] = document
	return document, nil
}

func newID() (string, error) {
	id := make([]byte, 8)
	if _, err := rand.Read(id); err != nil {
		return "", err
	}
	return hex.EncodeToString(id), nil
}
