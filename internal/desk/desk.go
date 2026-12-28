// Package desk is what stands on one desk and how it is wired: racks by their id, gear by its name in the shipped
// gear, their places, and the cables between them. What a rack holds stays with the rack.
package desk

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"maps"
	"slices"
)

// Format counts the changes that an older reader would get wrong. A newer one is not read. A desk says the oldest one
// that can say all of it: the second only once it says where something of the studio stands, the third only once its
// cables have tags, the fourth once it says where the holder of the cables is, the fifth only while it has a name.
const (
	Format       = 5
	formatHolder = 4
	formatTags   = 3
	FormatStudio = 2
	FormatPlain  = 1
)

const (
	MaxRacks  = 8
	MaxThings = 24
	MaxCables = 512
	MaxTags   = 500

	// GridMM is a step of a place, TurnStepDeg one of a turn.
	GridMM      = 25
	TurnStepDeg = 15
	turnSteps   = 360 / TurnStepDeg
	maxSteps    = 400

	MinWidthMM, MaxWidthMM = 2000, 3200
	MinDepthMM, MaxDepthMM = 900, 1400
)

// Speakers is the thing every desk has without holding it: cables end there, but it is neither put nor taken away.
// Its jacks are SpeakerPorts.
const Speakers = "speakers"

var SpeakerPorts = []string{"left", "right"}

// Desk goes by its racks, and is as large as its things need.
type Desk struct {
	Format int    `json:"format"`
	ID     string `json:"id"`
	// Name is what the user calls the desk, if anything.
	Name   string      `json:"name,omitempty"`
	Things []Thing     `json:"things"`
	Cables []DeskCable `json:"cables"`
	// Tags are the words on the cables; each cable says which of them it carries. One may be on none.
	Tags []DeskTag `json:"tags,omitempty"`
	// Studio says by kind where each thing of the studio on the desk stands, or that it is off. Without a word about
	// one it stands at its starting place, which the client writes down with the first change that could move it.
	Studio []StudioThing `json:"studio,omitempty"`
	// Holder is where the holder of the cables is, if not where it always is: at the left side of the first rack.
	Holder *Holder `json:"holder,omitempty"`
}

// Holder hangs at the right side of the first rack, or stands on the desk at Stand, where it was put.
type Holder struct {
	Right bool   `json:"right,omitempty"`
	Stand *Place `json:"stand,omitempty"`
}

// UnmarshalJSON passes over what format 2 once also said, where the holder of the cables was moved to: it is gone with
// the next save, and a desk that said nothing else is of the first format again.
func (d *Desk) UnmarshalJSON(data []byte) error {
	type written Desk
	read := written(*d)
	if err := decodeStrictly(data, &read); err != nil {
		return err
	}
	*d = Desk(read)
	held := len(d.Studio)
	if d.Studio = slices.DeleteFunc(d.Studio, func(t StudioThing) bool { return t.Kind == "holder" }); len(d.Studio) == held {
		return nil
	}
	if len(d.Studio) == 0 {
		d.Studio = nil
	}
	d.Format = min(d.Format, d.format())
	return nil
}

// The things of the studio that stand on a desk.
const (
	Cactus     = "cactus"
	Headphones = "headphones"
	Lamp       = "lamp"
	Plant      = "plant"
)

var StudioKinds = []string{Cactus, Headphones, Lamp, Plant}

// StudioThing is where one of them was put, or that it was taken off.
type StudioThing struct {
	Kind  string `json:"kind"`
	Place *Place `json:"place,omitempty"`
	Off   bool   `json:"off,omitempty"`
}

// Thing is either a rack, by the id of its version, or gear, by its name in the shipped gear.
type Thing struct {
	ID    string `json:"id"`
	Rack  string `json:"rack,omitempty"`
	Gear  string `json:"gear,omitempty"`
	Place Place  `json:"place"`
	// Values are the settings of gear by control. A rack keeps those of its modules itself.
	Values map[string]any `json:"values,omitempty"`
}

// Place is where the middle of a thing's outline is, in steps of GridMM right of (X) and in front of (Z) the middle of
// the first thing, and how far it is turned clockwise seen from above, in steps of TurnStepDeg.
type Place struct {
	X    int `json:"x"`
	Z    int `json:"z"`
	Turn int `json:"turn,omitempty"`
}

// DeskCable runs from one thing to another, or between two jacks of the same gear. One within a rack is the rack's.
type DeskCable struct {
	ID         string  `json:"id"`
	From       DeskEnd `json:"from"`
	To         DeskEnd `json:"to"`
	Color      string  `json:"color,omitempty"`
	Annotation string  `json:"annotation,omitempty"`
	// Tags are those of the desk it carries, by their ids.
	Tags []string `json:"tags,omitempty"`
}

// DeskTag is a word on any number of the desk's cables, with a colour and a note of its own, as project.Path is one on
// those of a rack. The two are one tag to whoever reads them if they are called the same.
type DeskTag struct {
	ID         string `json:"id"`
	Label      string `json:"label"`
	Annotation string `json:"annotation"`
	Color      string `json:"color"`
}

// DeskEnd names a jack. Whether it is still there only shows with the rack at hand, so a cable without one stays.
type DeskEnd struct {
	Thing string `json:"thing"`
	// Instance is the module, for a jack in a rack.
	Instance string `json:"instance,omitempty"`
	Port     string `json:"port"`
	// Was is what the jack was called, to say so once it is gone.
	Was string `json:"was,omitempty"`
}

// Empty is a desk before anything is put on it.
func Empty(id string) Desk {
	return Desk{Format: FormatPlain, ID: id, Things: []Thing{}, Cables: []DeskCable{}}
}

// format is the oldest one that can say all of the desk.
func (d Desk) format() int {
	switch {
	case d.Name != "":
		return Format
	case d.Holder != nil:
		return formatHolder
	case len(d.Tags) > 0:
		return formatTags
	case len(d.Studio) > 0:
		return FormatStudio
	}
	return FormatPlain
}

// Bare reports whether there is nothing to a desk beyond a rack by itself, which needs none. A name is reason enough to
// keep it; tags that are on no cable are not.
func (d Desk) Bare() bool {
	alone := len(d.Things) == 0 || len(d.Things) == 1 && d.Things[0].Rack != "" && len(d.Cables) == 0
	return alone && len(d.Studio) == 0 && d.Holder == nil && d.Name == ""
}

// ErrEmpty refuses a link or a file of a desk with nothing standing on it.
var ErrEmpty = errors.New("There is nothing on this desk yet.")

// HasRack reports whether a rack stands on the desk. Versions from before the link and the file of a desk without one
// take the first rack as what to show and call such a desk newer, so it is written under a number they know as that.
func (d Desk) HasRack() bool {
	return slices.ContainsFunc(d.Things, func(t Thing) bool { return t.Rack != "" })
}

// Without is the desk without these racks, the cables that end in them and the tags only those cables have.
func (d Desk) Without(racks map[string]bool) Desk {
	gone := map[string]bool{}
	for _, t := range d.Things {
		if t.Rack != "" && racks[t.Rack] {
			gone[t.ID] = true
		}
	}
	if len(gone) == 0 {
		return d
	}
	next, bare := d.clone(), map[string]bool{}
	next.Things = slices.DeleteFunc(next.Things, func(t Thing) bool { return gone[t.ID] })
	next.Cables = slices.DeleteFunc(next.Cables, func(c DeskCable) bool {
		ends := gone[c.From.Thing] || gone[c.To.Thing]
		for _, tag := range c.Tags {
			bare[tag] = bare[tag] || ends
		}
		return ends
	})
	for _, c := range next.Cables {
		for _, tag := range c.Tags {
			delete(bare, tag)
		}
	}
	next.Tags = slices.DeleteFunc(next.Tags, func(t DeskTag) bool { return bare[t.ID] })
	next.Format = next.format()
	return next
}

// Revision names this state of the desk.
func (d Desk) Revision() string {
	data, _ := json.Marshal(d)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// Thing gives a thing by its id.
func (d Desk) Thing(id string) (Thing, bool) {
	if at := d.thing(id); at >= 0 {
		return d.Things[at], true
	}
	return Thing{}, false
}

func (d Desk) thing(id string) int {
	return slices.IndexFunc(d.Things, func(t Thing) bool { return t.ID == id })
}

func (d Desk) cable(id string) int {
	return slices.IndexFunc(d.Cables, func(c DeskCable) bool { return c.ID == id })
}

func (d Desk) tag(id string) int {
	return slices.IndexFunc(d.Tags, func(t DeskTag) bool { return t.ID == id })
}

// clone can be changed without changing d. The tags of a cable are replaced, never written into.
func (d Desk) clone() Desk {
	d.Things, d.Cables, d.Tags, d.Studio = slices.Clone(d.Things), slices.Clone(d.Cables), slices.Clone(d.Tags), slices.Clone(d.Studio)
	for i := range d.Things {
		d.Things[i].Values = maps.Clone(d.Things[i].Values)
	}
	return d
}
