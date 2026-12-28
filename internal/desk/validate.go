package desk

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/project"
)

var idPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

// ValidID reports whether a desk, a thing, a cable or a change may be called this.
func ValidID(id string) bool { return idPattern.MatchString(id) }

// ErrNewer means that a desk was written by a newer Stellwerk.
var ErrNewer = errors.New("this desk is of a newer Stellwerk")

// Decode reads a desk that comes from outside.
func Decode(data []byte) (Desk, error) {
	var version struct {
		Format int `json:"format"`
	}
	if err := json.Unmarshal(data, &version); err != nil {
		return Desk{}, err
	}
	if version.Format > Format {
		return Desk{}, ErrNewer
	}
	var d Desk
	if err := decodeStrictly(data, &d); err != nil {
		return d, err
	}
	return d, d.Validate()
}

// decodeStrictly refuses a field it does not know: a newer Stellwerk wrote it.
func decodeStrictly(data []byte, into any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		return errors.New("trailing JSON data")
	}
	return nil
}

// Validate checks what holds without knowing the racks and the gear. Whether things fit beside each other is for the
// views to say; a desk where they overlap is still kept.
func (d Desk) Validate() error {
	if d.Format != d.format() {
		return fmt.Errorf("desk format %d is not known here", d.Format)
	}
	if !ValidID(d.ID) {
		return fmt.Errorf("invalid desk id %q", d.ID)
	}
	if d.Things == nil || d.Cables == nil {
		return errors.New("a desk has things and cables, if only none")
	}
	if err := d.validateName(); err != nil {
		return err
	}
	if err := d.validateThings(); err != nil {
		return err
	}
	if err := d.validateStudio(); err != nil {
		return err
	}
	if h := d.Holder; h != nil && (*h == (Holder{}) || h.Right && h.Stand != nil || h.Stand != nil && !h.Stand.valid()) {
		return errors.New("invalid place of the cable holder")
	}
	if err := d.validateCables(); err != nil {
		return err
	}
	return d.validateTags()
}

func (d Desk) validateThings() error {
	if len(d.Things) > MaxThings {
		return fmt.Errorf("a desk holds up to %d things", MaxThings)
	}
	ids, racks := map[string]bool{}, map[string]bool{}
	for _, t := range d.Things {
		if !ValidID(t.ID) || t.ID == Speakers || ids[t.ID] {
			return fmt.Errorf("invalid or repeated thing %q", t.ID)
		}
		ids[t.ID] = true
		if err := t.validate(); err != nil {
			return err
		}
		if t.Rack == "" {
			continue
		}
		if racks[t.Rack] {
			return errors.New("a rack stands on a desk once")
		}
		racks[t.Rack] = true
	}
	if len(racks) > MaxRacks {
		return fmt.Errorf("a desk holds up to %d racks", MaxRacks)
	}
	return nil
}

func (t Thing) validate() error {
	if (t.Rack == "") == (t.Gear == "") {
		return fmt.Errorf("%s is either a rack or gear", t.ID)
	}
	if t.Rack != "" && (!ValidID(t.Rack) || t.Values != nil) {
		return fmt.Errorf("invalid rack at %s", t.ID)
	}
	if t.Gear != "" && !project.ValidModuleID(t.Gear) {
		return fmt.Errorf("invalid gear at %s", t.ID)
	}
	if !t.Place.valid() {
		return fmt.Errorf("invalid place of %s", t.ID)
	}
	return project.ValidateStored("value", t.ID, t.Values)
}

func (p Place) valid() bool {
	return p.X >= -maxSteps && p.X <= maxSteps && p.Z >= -maxSteps && p.Z <= maxSteps && p.Turn >= 0 && p.Turn < turnSteps
}

func (d Desk) validateStudio() error {
	for i, t := range d.Studio {
		// In the order of their kinds, each once, so that one desk is written in one way.
		if !slices.Contains(StudioKinds, t.Kind) || i > 0 && d.Studio[i-1].Kind >= t.Kind {
			return fmt.Errorf("invalid or repeated thing of the studio %q", t.Kind)
		}
		if (t.Place == nil) == !t.Off || t.Place != nil && !t.Place.valid() {
			return fmt.Errorf("invalid place of the %s", t.Kind)
		}
	}
	return nil
}

func (d Desk) validateCables() error {
	if len(d.Cables) > MaxCables {
		return fmt.Errorf("a desk holds up to %d cables", MaxCables)
	}
	ids := map[string]bool{}
	for i, c := range d.Cables {
		if !ValidID(c.ID) || ids[c.ID] {
			return fmt.Errorf("invalid or repeated cable %q", c.ID)
		}
		ids[c.ID] = true
		if !project.ValidColor(c.Color) || len(c.Annotation) > project.MaxTextBytes || !utf8.ValidString(c.Annotation) {
			return fmt.Errorf("invalid colour or note of cable %s", c.ID)
		}
		for _, end := range []DeskEnd{c.From, c.To} {
			if err := d.validateEnd(end); err != nil {
				return fmt.Errorf("cable %s: %w", c.ID, err)
			}
		}
		if same(c.From, c.To) {
			return fmt.Errorf("cable %s ends where it begins", c.ID)
		}
		if c.From.Thing == c.To.Thing && (c.From.Instance != "" || c.From.Thing == Speakers) {
			return fmt.Errorf("cable %s stays within %s", c.ID, c.From.Thing)
		}
		if slices.ContainsFunc(d.Cables[:i], func(other DeskCable) bool {
			return same(c.From, other.From) && same(c.To, other.To) || same(c.From, other.To) && same(c.To, other.From)
		}) {
			return fmt.Errorf("cable %s is there twice", c.ID)
		}
	}
	return nil
}

func same(a, b DeskEnd) bool {
	return a.Thing == b.Thing && a.Instance == b.Instance && a.Port == b.Port
}

func (d Desk) validateEnd(end DeskEnd) error {
	if len(end.Was) > project.MaxTextBytes || !utf8.ValidString(end.Was) {
		return errors.New("the name of a jack is too long")
	}
	if end.Thing == Speakers {
		if end.Instance != "" || !slices.Contains(SpeakerPorts, end.Port) {
			return fmt.Errorf("the speakers have no jack %q", end.Port)
		}
		return nil
	}
	at := d.thing(end.Thing)
	if at < 0 {
		return missing("thing", end.Thing)
	}
	inRack := d.Things[at].Rack != ""
	if !project.ValidPartID(end.Port) || inRack != (end.Instance != "") || inRack && !project.ValidPartID(end.Instance) {
		return fmt.Errorf("invalid jack at %s", end.Thing)
	}
	return nil
}
