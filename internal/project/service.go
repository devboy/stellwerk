package project

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sync"
)

// StorageError marks failures of the storage, so that transport layers do not expose its details.
type StorageError struct {
	Err error
}

func (e *StorageError) Error() string { return e.Err.Error() }
func (e *StorageError) Unwrap() error { return e.Err }

// InvalidProjectError identifies malformed snapshots and rejected project edits.
type InvalidProjectError struct {
	Err error
}

func (e *InvalidProjectError) Error() string { return e.Err.Error() }
func (e *InvalidProjectError) Unwrap() error { return e.Err }

// Storage is where one rack is kept. Files, a browser and a database each implement it.
type Storage interface {
	// Exclusive keeps every other writer out until release is called.
	Exclusive() (release func(), err error)
	// Newer gives what someone else has saved since it was last read or written here, or nil.
	Newer() (*Project, error)
	// Write reports whether the content was replaced, which can be so even if it then fails.
	Write(Project) (replaced bool, err error)
}

// Service serializes canonical project snapshots over a storage.
type Service struct {
	mu      sync.Mutex
	storage Storage
	current Project
	// revision and issues belong to current and are worked out when it changes, not on every read.
	revision string
	issues   []Issue
	// baseline is how bad the rack was when it was taken over. A save must not make it worse.
	baseline map[string]float64
}

// NewService serves what the storage holds at the moment.
func NewService(storage Storage, current Project) *Service {
	s := &Service{storage: storage}
	s.takeOver(current)
	return s
}

// adopt makes this the present content.
func (s *Service) adopt(p Project) {
	// The revision is the strong opaque ETag of the canonical snapshot.
	data, _ := json.Marshal(p)
	sum := sha256.Sum256(data)
	s.current, s.revision, s.issues = p, `"`+hex.EncodeToString(sum[:])+`"`, Issues(p)
}

// takeOver adopts a content that came as a whole, with whatever is wrong with it.
func (s *Service) takeOver(p Project) {
	s.adopt(p)
	s.baseline = severities(s.issues)
}

// Blank is the project of someone who has none yet.
func Blank() Project {
	return Project{
		Version: 1, Name: "Stellwerk", Definitions: []Definition{}, Instances: []Instance{},
		Case:  Case{Name: "Case", Banks: []Bank{}, Rows: []Row{}, Placements: []Placement{}, SourceNotes: []string{}, GeometryConfidence: "unmeasured"},
		Patch: Patch{Connections: []Connection{}, Paths: []Path{}},
	}
}

// refresh takes over what someone else has saved. A content that cannot be read stays as it is and is never written over.
func (s *Service) refresh() error {
	p, err := s.storage.Newer()
	if err != nil {
		return &StorageError{Err: err}
	}
	if p != nil {
		s.takeOver(*p)
	}
	return nil
}

// begin starts a write: nobody else writes meanwhile, and the write is judged by what is stored now.
func (s *Service) begin() (end func(), err error) {
	unlock, err := s.storage.Exclusive()
	if err != nil {
		return nil, &StorageError{Err: err}
	}
	if err := s.refresh(); err != nil {
		unlock()
		return nil, err
	}
	return unlock, nil
}

// change is the one way the content is replaced: judged against what is stored, written, then adopted.
func (s *Service) change(next Project, judge func() ([]string, error), adopt func(Project)) ([]string, string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	end, err := s.begin()
	if err != nil {
		return nil, "", err
	}
	defer end()
	warnings, err := judge()
	if err != nil {
		return nil, "", err
	}
	replaced, err := s.storage.Write(next)
	if replaced {
		adopt(next)
	}
	if err != nil {
		return nil, "", &StorageError{Err: err}
	}
	return warnings, s.revision, nil
}

// judged checks a conditional write. It is called by change, under the lock.
func (s *Service) judged(next Project, etag string, allowed Allowed) ([]string, error) {
	if etag != s.revision {
		return nil, &RevisionConflictError{}
	}
	if allowed != nil {
		if err := allowed(s.current, next); err != nil {
			return nil, err
		}
	}
	return valid(next)
}

func valid(p Project) ([]string, error) {
	warnings, err := Validate(p)
	if err != nil {
		return nil, &InvalidProjectError{Err: err}
	}
	return warnings, nil
}

// WhileUnchanged does something that relies on the present content. Nobody can save it until that is done.
func (s *Service) WhileUnchanged(work func(current Project) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	end, err := s.begin()
	if err != nil {
		return err
	}
	defer end()
	return work(s.current)
}

// Snapshot returns a project and its revision from one consistent service state.
func (s *Service) Snapshot() (Project, []string, string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.refresh(); err != nil {
		return Project{}, nil, "", err
	}
	return s.current, messages(s.issues), s.revision, nil
}

// RevisionConflictError indicates that a conditional write was based on an older snapshot.
type RevisionConflictError struct{}

func (e *RevisionConflictError) Error() string { return "project has changed since it was loaded" }

// SaveIfMatch atomically compares the revision and persists a valid project.
func (s *Service) SaveIfMatch(p Project, etag string) ([]string, string, error) {
	return s.SaveIfAllowed(p, etag, nil)
}

// Allowed decides about a save by what is stored at that moment. Nobody else can save in between.
type Allowed func(current, next Project) error

// SaveIfAllowed is SaveIfMatch with one more condition.
func (s *Service) SaveIfAllowed(p Project, etag string, allowed Allowed) ([]string, string, error) {
	return s.change(p, func() ([]string, error) {
		warnings, err := s.judged(p, etag, allowed)
		if err != nil {
			return nil, err
		}
		if issue, worse := worsened(s.baseline, Issues(p)); worse {
			return nil, &InvalidProjectError{Err: fmt.Errorf("new or worsened rack placement issue: %s", issue.Key)}
		}
		return warnings, nil
	}, s.adopt)
}

// ImportYAMLIfMatch checks the revision and replaces the project under the same lock.
func (s *Service) ImportYAMLIfMatch(data []byte, etag string) ([]string, Project, string, error) {
	return s.ImportYAMLIfAllowed(data, etag, nil)
}

// ImportYAMLIfAllowed is ImportYAMLIfMatch with one more condition. An opened file may bring defects of its own.
func (s *Service) ImportYAMLIfAllowed(data []byte, etag string, allowed Allowed) ([]string, Project, string, error) {
	p, err := DecodeYAML(data)
	if err != nil {
		return nil, Project{}, "", &InvalidProjectError{Err: err}
	}
	warnings, revision, err := s.change(p, func() ([]string, error) { return s.judged(p, etag, allowed) }, s.takeOver)
	if err != nil {
		return nil, Project{}, "", err
	}
	return warnings, p, revision, nil
}

// Replace puts another project in the place of this one, whatever it was, as when everything is opened from a file.
func (s *Service) Replace(p Project) error {
	_, _, err := s.change(p, func() ([]string, error) { return valid(p) }, s.takeOver)
	return err
}

func (s *Service) ExportYAML() ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.refresh(); err != nil {
		return nil, err
	}
	return EncodeYAML(s.current)
}
