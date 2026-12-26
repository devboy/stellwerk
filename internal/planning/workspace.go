// Package planning keeps named versions of the rack and saved patches beside the project.
//
// The project file stays the rack that is open by default. Every other version is a complete project in a file of its own,
// so a save can only ever reach the version it was made for.
package planning

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/project"
)

// RackID is the version whose content is the project file itself.
const RackID = "rack"

const (
	format        = 1
	maxName       = 500
	maxNote       = 20000
	maxGuideSteps = 5000
)

// PlanningWorkspace lists everything that is planned. The content of the versions is not in it.
type PlanningWorkspace struct {
	Format   int           `json:"format"`
	Versions []RackVersion `json:"versions"`
	Patches  []SavedPatch  `json:"patches"`
	RealRack *RealRack     `json:"realRack,omitempty"`
}

type RackVersion struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CreatedAt string `json:"createdAt"`
	// FromID is the version this one started as a copy of.
	FromID    string `json:"fromId,omitempty"`
	DeletedAt string `json:"deletedAt,omitempty"`
	// GuideDone holds the steps of the patch guide that are done on the real rack.
	GuideDone []string `json:"guideDone,omitempty"`
}

// RealRack marks the version that shows the rack as it is built. While it is locked, its modules and its case cannot be changed.
type RealRack struct {
	VersionID string `json:"versionId"`
	Unlocked  bool   `json:"unlocked"`
	// LockedBuild identifies how it was built when it was locked. Only locking sets it.
	LockedBuild string `json:"lockedBuild,omitempty"`
	// EarlierBuild is how it was built before it was unlocked for one agreed change. Undo and redo go between the two while it is locked.
	EarlierBuild string `json:"earlierBuild,omitempty"`
	// ChangedOutside says that another program has changed modules or case since. It is worked out for every answer and never stored.
	ChangedOutside bool `json:"changedOutside,omitempty"`
}

// SavedPatch is a set of cables that can be plugged into any version with the same modules.
type SavedPatch struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Note      string          `json:"note,omitempty"`
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
	DeletedAt string          `json:"deletedAt,omitempty"`
	Patch     project.Patch   `json:"patch"`
	Modules   []PatchedModule `json:"modules"`
	// Away are the cables from the rack's jacks to other things of its desk. A list with none of them is read by an older
	// Stellwerk too.
	Away []AwayCable `json:"away,omitempty"`
}

// AwayCable is a cable of the desk as a saved patch of one rack keeps it.
type AwayCable struct {
	ID         string `json:"id"`
	Color      string `json:"color,omitempty"`
	Annotation string `json:"annotation,omitempty"`
	// Jack is the end in the rack of the patch.
	Jack project.Endpoint `json:"jack"`
	// Into means that the cable runs into that jack rather than out of it.
	Into bool   `json:"into,omitempty"`
	Far  FarEnd `json:"far"`
}

// FarEnd is a jack outside the rack. Name and Was say what it was once it is gone.
type FarEnd struct {
	Thing string `json:"thing"`
	// Gear is the device and Rack the rack that the thing was; the speakers are neither.
	Gear     string `json:"gear,omitempty"`
	Rack     string `json:"rack,omitempty"`
	Instance string `json:"instance,omitempty"`
	Port     string `json:"port"`
	Name     string `json:"name"`
	Was      string `json:"was,omitempty"`
}

// HasAway reports whether a patch keeps cables to the desk.
func (w PlanningWorkspace) HasAway() bool {
	return slices.ContainsFunc(w.Patches, func(p SavedPatch) bool { return len(p.Away) > 0 })
}

// PatchedModule is what a patch needs from one module. The names say what is missing in a rack without it.
type PatchedModule struct {
	InstanceID string            `json:"instanceId"`
	Name       string            `json:"name"`
	Jacks      map[string]string `json:"jacks"`
	Values     map[string]any    `json:"values"`
	Settings   map[string]any    `json:"settings,omitempty"`
}

// NewWorkspace is the list of someone who has planned nothing.
func NewWorkspace() PlanningWorkspace {
	return PlanningWorkspace{Format: format, Versions: []RackVersion{{ID: RackID, Name: "My rack"}}, Patches: []SavedPatch{}}
}

// Version finds a version of the list.
func (w PlanningWorkspace) Version(id string) (RackVersion, bool) {
	for _, version := range w.Versions {
		if version.ID == id {
			return version, true
		}
	}
	return RackVersion{}, false
}

func (w PlanningWorkspace) locked(versionID string) bool {
	return w.RealRack != nil && w.RealRack.VersionID == versionID && !w.RealRack.Unlocked
}

// agreed reports whether the rack was meant to be built like this.
func (r RealRack) agreed(build string) bool {
	return build == r.LockedBuild || r.EarlierBuild != "" && build == r.EarlierBuild
}

func (w PlanningWorkspace) revision() string {
	data, _ := json.Marshal(w)
	sum := sha256.Sum256(data)
	return `"` + hex.EncodeToString(sum[:]) + `"`
}

// freeName is what a rack from outside is called that wants to be named so: with a number if the name is taken.
func (w PlanningWorkspace) freeName(wanted string) string {
	if validateName(wanted) != nil {
		wanted = "Rack from a file"
	}
	taken := func(name string) bool {
		return slices.ContainsFunc(w.Versions, func(v RackVersion) bool { return v.DeletedAt == "" && strings.EqualFold(v.Name, name) })
	}
	name := wanted
	for number := 2; taken(name); number++ {
		name = fmt.Sprintf("%s %d", wanted, number)
	}
	return name
}

// WithFound adds versions whose content was found but that the list does not name.
func (w PlanningWorkspace) WithFound(ids []string) PlanningWorkspace {
	w.Versions = slices.Clone(w.Versions)
	for _, id := range ids {
		if _, known := w.Version(id); !known && ValidID(id) {
			w.Versions = append(w.Versions, RackVersion{ID: id, Name: "Found rack", CreatedAt: time.Now().UTC().Format(time.RFC3339)})
		}
	}
	return w
}

// DecodeWorkspace reads a stored list.
func DecodeWorkspace(data []byte) (PlanningWorkspace, error) {
	var w PlanningWorkspace
	if err := decodeStrictly(bytes.NewReader(data), &w); err != nil {
		return w, err
	}
	return w, w.validate()
}

func decodeStrictly(r io.Reader, into any) error {
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	if err := d.Decode(into); err != nil {
		return err
	}
	if err := d.Decode(&struct{}{}); err != io.EOF {
		return errors.New("trailing JSON data")
	}
	return nil
}

var idPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

// ValidID reports whether a version or patch may be called this.
func ValidID(id string) bool { return idPattern.MatchString(id) }

func validateName(name string) error {
	if strings.TrimSpace(name) == "" {
		return errors.New("a name is required")
	}
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) > maxName || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return fmt.Errorf("a name can have up to %d characters on one line", maxName)
	}
	return nil
}

func (w PlanningWorkspace) validate() error {
	if w.Format != format {
		return fmt.Errorf("unknown format %d", w.Format)
	}
	if w.Versions == nil || w.Patches == nil {
		return errors.New("racks and patches must be lists")
	}
	seen := map[string]bool{}
	for _, version := range w.Versions {
		if !idPattern.MatchString(version.ID) || seen[version.ID] {
			return fmt.Errorf("invalid or repeated version id %q", version.ID)
		}
		seen[version.ID] = true
		if err := validateName(version.Name); err != nil {
			return err
		}
		if len(version.GuideDone) > maxGuideSteps {
			return errors.New("too many steps in the patch guide")
		}
	}
	if _, ok := w.Version(RackID); !ok {
		return errors.New("the first rack is missing from the list")
	}
	if !slices.ContainsFunc(w.Versions, func(v RackVersion) bool { return v.DeletedAt == "" }) {
		return errors.New("the last rack cannot be deleted")
	}
	if w.RealRack != nil {
		if real, ok := w.Version(w.RealRack.VersionID); !ok || real.DeletedAt != "" {
			return errors.New("a rack with locked modules cannot be deleted; unlock them first")
		}
	}
	seen = map[string]bool{}
	for _, patch := range w.Patches {
		if !idPattern.MatchString(patch.ID) || seen[patch.ID] {
			return fmt.Errorf("invalid or repeated patch id %q", patch.ID)
		}
		seen[patch.ID] = true
		if err := patch.validate(); err != nil {
			return err
		}
	}
	return nil
}

func (p SavedPatch) validate() error {
	if err := validateName(p.Name); err != nil {
		return err
	}
	if len(p.Note) > maxNote {
		return errors.New("the note of a patch is too long")
	}
	if p.Patch.Connections == nil || p.Patch.Paths == nil || p.Modules == nil {
		return fmt.Errorf("patch %q is incomplete", p.Name)
	}
	cables := map[string]bool{}
	for _, cable := range p.Patch.Connections {
		if cable.ID == "" || cables[cable.ID] || cable.From.InstanceID == "" || cable.From.PortID == "" || cable.To.InstanceID == "" || cable.To.PortID == "" || !project.ValidColor(cable.Color) {
			return fmt.Errorf("patch %q has an invalid cable", p.Name)
		}
		cables[cable.ID] = true
	}
	for _, cable := range p.Away {
		if cable.ID == "" || cables[cable.ID] || cable.Jack.InstanceID == "" || cable.Jack.PortID == "" || cable.Far.Thing == "" || cable.Far.Port == "" ||
			cable.Far.Gear != "" && cable.Far.Rack != "" || !project.ValidColor(cable.Color) {
			return fmt.Errorf("patch %q has an invalid cable to the desk", p.Name)
		}
		cables[cable.ID] = true
	}
	for _, tag := range p.Patch.Paths {
		if !project.ValidColor(tag.Color) {
			return fmt.Errorf("patch %q has an invalid tag", p.Name)
		}
	}
	return nil
}

// validateSuccessor makes sure that replacing the list cannot lose a version or a patch. Deleting only marks them.
func (w PlanningWorkspace) validateSuccessor(next PlanningWorkspace) error {
	if err := next.validate(); err != nil {
		return err
	}
	if len(next.Versions) != len(w.Versions) {
		return errors.New("racks can only be added as a copy, and are only marked when deleted")
	}
	for _, old := range w.Versions {
		version, ok := next.Version(old.ID)
		// A variation can become a rack of its own, which forgets what it was a copy of.
		if !ok || version.CreatedAt != old.CreatedAt || version.FromID != old.FromID && version.FromID != "" {
			return errors.New("racks can only be renamed, made their own or marked as deleted")
		}
	}
	kept := map[string]bool{}
	for _, patch := range next.Patches {
		kept[patch.ID] = true
	}
	for _, old := range w.Patches {
		if !kept[old.ID] {
			return errors.New("patches are only marked when deleted")
		}
	}
	return nil
}
