package planning

import (
	"errors"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

var (
	// ErrLocked and ErrDeleted refuse a change of a version.
	ErrLocked  = errors.New("The modules are locked. Unlock them to change modules or case.")
	ErrDeleted = errors.New("This version was deleted in another window. Bring it back under Versions to go on with it.")
)

// Document is the project of one version. It behaves like the project service, but refuses to change the locked real rack.
type Document struct {
	*project.Service
	id    string
	store *Store
}

// Rack is the version kept in the project file. It is there even if planning is off.
func (s *Store) Rack() Document { return Document{Service: s.rack, id: RackID, store: s} }

// Document finds the project of a version, including one marked as deleted: it can still be looked at and compared.
func (s *Store) Document(id string) (Document, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.refresh()
	if s.damage != nil {
		return Document{}, s.damage
	}
	service, err := s.document(id)
	return Document{Service: service, id: id, store: s}, err
}

// allows refuses to change a deleted version, or modules and case while the real rack is locked. It is asked at the moment of
// the save, when no other server can change the list or the rack. The caller holds the lock of the list.
func (d Document) allows(current, next project.Project) error {
	d.store.refresh()
	if version, ok := d.store.workspace.Version(d.id); ok && version.DeletedAt != "" {
		return &project.InvalidProjectError{Err: ErrDeleted}
	}
	if build := buildOf(next); d.store.workspace.locked(d.id) && build != buildOf(current) && !d.store.workspace.RealRack.agreed(build) {
		return &project.InvalidProjectError{Err: ErrLocked}
	}
	return nil
}

// tag puts the version into the revision. Copies have the same content, and a save made for one must not fit the other.
func (d Document) tag(revision string) string {
	if d.id == RackID || revision == "" {
		return revision
	}
	return `"` + d.id + "." + strings.TrimPrefix(revision, `"`)
}

func (d Document) untag(etag string) string {
	if revision, own := strings.CutPrefix(etag, `"`+d.id+"."); own {
		return `"` + revision
	}
	if d.id == RackID {
		return etag
	}
	return ""
}

func (d Document) Snapshot() (project.Project, []string, string, error) {
	p, warnings, revision, err := d.Service.Snapshot()
	return p, warnings, d.tag(revision), err
}

func (d Document) SaveIfMatch(p project.Project, etag string) ([]string, string, error) {
	d.store.mu.Lock()
	defer d.store.mu.Unlock()
	warnings, revision, err := d.Service.SaveIfAllowed(p, d.untag(etag), d.allows)
	return warnings, d.tag(revision), err
}

func (d Document) ImportYAMLIfMatch(data []byte, etag string) ([]string, project.Project, string, error) {
	d.store.mu.Lock()
	defer d.store.mu.Unlock()
	warnings, p, revision, err := d.Service.ImportYAMLIfAllowed(data, d.untag(etag), d.allows)
	return warnings, p, d.tag(revision), err
}
