// Package sharelink writes a rack into the part of an address behind the "#" and reads it again. What a link says is
// input from outside: it is bounded, and what comes of it has to pass the same rules as every project.
package sharelink

import (
	"bytes"
	"compress/flate"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// Format is the newest version of what a link says. A link begins with the oldest one that can say all of it, so that
// only a rack with 1U rows, a desk, one with tags on its cables, one that says where the cable holder is, or one with a
// name, needs a reader that knows them.
const (
	Format       = 6
	namedFormat  = 6
	holderFormat = 5
	taggedFormat = 4
	deskFormat   = 3
	rackFormat   = 2
	plainFormat  = 1
)

// Limits of a link that is read. They are far above any rack and far below what would hurt.
const (
	maxCode      = 256 << 10
	maxContent   = 4 << 20
	maxModules   = 2000
	maxCables    = 4000
	maxTags      = 500
	maxRows      = 64
	maxText      = 4096
	maxJacks     = 512
	sentStandIns = ".sent"
)

var (
	// ErrNewer is a link of a later version of the app.
	ErrNewer = errors.New("This link was made by a newer Stellwerk. Reload the page and open it again.")
	// ErrBroken is a link that says nothing that can be used.
	ErrBroken = errors.New("This link is broken or was cut off.")
)

// content is what a link of this format says. Modules, rows, instances and cables are named by their position.
type content struct {
	Name      string     `json:"n"`
	Modules   []module   `json:"m"`
	Instances []instance `json:"i"`
	// Case is without placements and sources; the instances say where they are.
	Case   project.Case `json:"c"`
	Cables []cable      `json:"k,omitempty"`
	Tags   []tag        `json:"t,omitempty"`
}

// module is a reference to a module. Its names and jacks are only carried if whoever opens the link may not have it.
type module struct {
	ID     string  `json:"d"`
	HP     float64 `json:"w"`
	Height float64 `json:"h,omitempty"`
	Maker  string  `json:"a,omitempty"`
	Model  string  `json:"o,omitempty"`
	Jacks  []jack  `json:"j,omitempty"`
}

type jack struct {
	ID        string  `json:"d"`
	Label     string  `json:"l,omitempty"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Direction string  `json:"r,omitempty"`
}

type place struct {
	Row int     `json:"r"`
	X   float64 `json:"x"`
}

type instance struct {
	Module   int            `json:"m"`
	Variant  string         `json:"v,omitempty"`
	Status   string         `json:"s,omitempty"`
	Turned   bool           `json:"u,omitempty"`
	Locked   bool           `json:"l,omitempty"`
	Place    *place         `json:"p,omitempty"`
	Values   map[string]any `json:"k,omitempty"`
	Settings map[string]any `json:"e,omitempty"`
	Notes    string         `json:"t,omitempty"`
}

type end struct {
	Instance int    `json:"i"`
	Port     string `json:"p"`
}

type cable struct {
	From  end    `json:"a"`
	To    end    `json:"b"`
	Color string `json:"c,omitempty"`
	Note  string `json:"n,omitempty"`
}

type tag struct {
	Label  string `json:"l"`
	Color  string `json:"c,omitempty"`
	Note   string `json:"n,omitempty"`
	Cables []int  `json:"k"`
}

const panelHeight = 128.5

func short(v float64) float64 { return math.Round(v*100) / 100 }

// defaultPlain leaves out what a reader assumes.
func defaultPlain(status string) string {
	if status == "owned" {
		return ""
	}
	return status
}

// Encode writes a rack as the code of a link. published are the modules whoever opens it can be expected to have; the
// others travel as stand-ins, and are named. Notes on modules, cables and tags only travel if asked for, and sources
// never do.
func Encode(p project.Project, published library.Library, notes bool) (code string, standIns []string, err error) {
	out, standIns := contentOf(p, published, notes, nil)
	code, err = seal(formatOf(p.Case), out)
	if err != nil {
		return "", nil, err
	}
	slices.Sort(standIns)
	return code, standIns, nil
}

// contentOf is what a link says of a rack. elsewhere are the jacks by instance that cables from outside the rack end in.
func contentOf(p project.Project, published library.Library, notes bool, elsewhere map[string][]string) (out content, standIns []string) {
	definitions := map[string]project.Definition{}
	for _, d := range p.Definitions {
		definitions[d.ID] = d
	}
	known := map[string]project.Definition{}
	for _, d := range published {
		known[d.ID] = d
	}
	note := func(text string) string {
		if !notes {
			return ""
		}
		return text
	}
	out = content{Name: p.Name, Modules: []module{}, Instances: []instance{}, Case: bare(p.Case)}

	rows := map[string]int{}
	for i, r := range p.Case.Rows {
		rows[r.ID] = i
	}
	places := map[string]project.Placement{}
	for _, x := range p.Case.Placements {
		places[x.InstanceID] = x
	}
	// The jacks each instance, and each module, has a cable in.
	plugged, used := map[string][]string{}, map[string]bool{}
	of := map[string]string{}
	for _, x := range p.Instances {
		of[x.ID] = x.DefinitionID
	}
	ends := maps.Clone(elsewhere)
	if ends == nil {
		ends = map[string][]string{}
	}
	for _, c := range p.Patch.Connections {
		for _, e := range []project.Endpoint{c.From, c.To} {
			ends[e.InstanceID] = append(ends[e.InstanceID], e.PortID)
		}
	}
	for instance, ports := range ends {
		plugged[instance] = ports
		for _, port := range ports {
			used[of[instance]+" "+port] = true
		}
	}

	modules, instances := map[string]int{}, map[string]int{}
	carried := map[string]bool{}
	for _, x := range p.Instances {
		if x.Status == "source-only" {
			continue
		}
		d := definitions[x.DefinitionID]
		at, listed := modules[d.ID]
		if !listed {
			at = len(out.Modules)
			modules[d.ID] = at
			ref := module{ID: d.ID, HP: d.HP}
			if d.PanelHeightMM != panelHeight {
				ref.Height = d.PanelHeightMM
			}
			out.Modules = append(out.Modules, ref)
		}
		if shared, has := known[d.ID]; !carried[d.ID] && (!has || d.StandIn || !hasPorts(shared, plugged[x.ID])) {
			carried[d.ID] = true
			ref := &out.Modules[at]
			ref.Maker, ref.Model = d.Manufacturer, d.Model
			// Only the jacks with a cable travel; the others would make the link several times as long.
			for _, port := range d.Ports {
				if used[d.ID+" "+port.ID] {
					ref.Jacks = append(ref.Jacks, jack{ID: port.ID, Label: port.Label, X: short(port.XMM), Y: short(port.YMM), Direction: string(port.Direction)})
				}
			}
			standIns = append(standIns, d.Manufacturer+" "+d.Model)
		}
		sent := instance{Module: at, Variant: x.Variant, Status: defaultPlain(string(x.Status)), Turned: x.RotationDeg == 180, Locked: x.Locked, Values: x.Values, Settings: x.Settings, Notes: note(x.Notes)}
		if placed, ok := places[x.ID]; ok {
			sent.Place = &place{Row: rows[placed.RowID], X: placed.XHP}
		}
		instances[x.ID] = len(out.Instances)
		out.Instances = append(out.Instances, sent)
	}

	cables := map[string]int{}
	for _, c := range p.Patch.Connections {
		from, fromOK := instances[c.From.InstanceID]
		to, toOK := instances[c.To.InstanceID]
		if !fromOK || !toOK {
			continue
		}
		cables[c.ID] = len(out.Cables)
		out.Cables = append(out.Cables, cable{From: end{from, c.From.PortID}, To: end{to, c.To.PortID}, Color: c.Color, Note: note(c.Annotation)})
	}
	for _, path := range p.Patch.Paths {
		sent := tag{Label: path.Label, Color: path.Color, Note: note(path.Annotation), Cables: []int{}}
		for _, id := range path.ConnectionIDs {
			if at, ok := cables[id]; ok {
				sent.Cables = append(sent.Cables, at)
			}
		}
		out.Tags = append(out.Tags, sent)
	}

	return out, standIns
}

// seal packs what a link says behind the number of the format it takes.
func seal(format int, said any) (string, error) {
	data, err := json.Marshal(said)
	if err != nil {
		return "", err
	}
	var packed bytes.Buffer
	writer, err := flate.NewWriter(&packed, flate.BestCompression)
	if err != nil {
		return "", err
	}
	if _, err := writer.Write(data); err != nil {
		return "", err
	}
	if err := writer.Close(); err != nil {
		return "", err
	}
	return fmt.Sprintf("%d.%s", format, base64.RawURLEncoding.EncodeToString(packed.Bytes())), nil
}

func formatOf(c project.Case) int {
	if c.NeedsNewerFormat() {
		return rackFormat
	}
	return plainFormat
}

// bare is a case without what is private about it or said elsewhere in a link.
func bare(c project.Case) project.Case {
	c.Placements, c.SourceNotes, c.OtherLimits = []project.Placement{}, []string{}, nil
	if c.Limits != nil {
		limits := *c.Limits
		limits.SupplySource = nil
		c.Limits = &limits
	}
	return c
}

func hasPorts(d project.Definition, ids []string) bool {
	for _, id := range ids {
		if !slices.ContainsFunc(d.Ports, func(p project.Port) bool { return p.ID == id }) && !d.TouchPoint(id) {
			return false
		}
	}
	return true
}

// open takes the format of a link and what it says out of its code.
func open(code string) (format int, data []byte, err error) {
	if len(code) > maxCode {
		return 0, nil, ErrBroken
	}
	version, packed, ok := strings.Cut(code, ".")
	if !ok || version == "" || len(version) > 6 || strings.TrimLeft(version, "0123456789") != "" || version[0] == '0' {
		return 0, nil, ErrBroken
	}
	format, err = strconv.Atoi(version)
	if err != nil {
		return 0, nil, ErrBroken
	}
	if format > Format {
		return 0, nil, ErrNewer
	}
	compressed, err := base64.RawURLEncoding.Strict().DecodeString(packed)
	if err != nil {
		return 0, nil, ErrBroken
	}
	data, err = io.ReadAll(io.LimitReader(flate.NewReader(bytes.NewReader(compressed)), maxContent+1))
	if err != nil || len(data) > maxContent {
		return 0, nil, ErrBroken
	}
	return format, data, nil
}

// read fills into with what a link says. A field it does not know is refused.
func read(data []byte, into any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return ErrBroken
	}
	if _, err := decoder.Token(); err != io.EOF {
		return ErrBroken
	}
	return nil
}

// unpack is what the link of one rack says.
func unpack(code string) (content, error) {
	var out content
	format, data, err := open(code)
	if err != nil {
		return out, err
	}
	if format >= deskFormat {
		return out, ErrBroken
	}
	return out, read(data, &out)
}

// bounded reports whether the parts of a link are few and short enough.
func (c content) bounded() bool {
	if len(c.Modules) > maxModules || len(c.Instances) > maxModules || len(c.Cables) > maxCables || len(c.Tags) > maxTags || len(c.Case.Rows) > maxRows || len(c.Case.Banks) > maxRows {
		return false
	}
	ok := true
	text := func(values ...string) {
		for _, v := range values {
			ok = ok && len(v) <= maxText && utf8.ValidString(v)
		}
	}
	text(c.Name, c.Case.Name, c.Case.GeometryConfidence)
	for _, b := range c.Case.Banks {
		text(b.ID, b.Label)
	}
	for _, r := range c.Case.Rows {
		text(r.ID, r.BankID, r.Label)
	}
	if spec := c.Case.Specification; spec != nil {
		text(spec.Manufacturer, spec.Model, spec.Finish, spec.PowerSupplyLabel)
	}
	for _, m := range c.Modules {
		ok = ok && len(m.Jacks) <= maxJacks
		text(m.ID, m.Maker, m.Model)
		for _, j := range m.Jacks {
			text(j.ID, j.Label, j.Direction)
		}
	}
	for _, x := range c.Instances {
		text(x.Variant, x.Status, x.Notes)
	}
	for _, k := range c.Cables {
		text(k.From.Port, k.To.Port, k.Note)
	}
	for _, t := range c.Tags {
		text(t.Label, t.Note)
		ok = ok && len(t.Cables) <= maxCables
	}
	return ok
}

// Modules names the modules a link speaks of; none for a link that cannot be read.
func Modules(code string) []string {
	var listed []module
	if IsDesk(code) {
		in, err := unpackTable(code)
		if err != nil {
			return nil
		}
		listed = in.Modules
	} else {
		in, err := unpack(code)
		if err != nil || !in.bounded() {
			return nil
		}
		listed = in.Modules
	}
	ids := make([]string, len(listed))
	for i, m := range listed {
		ids[i] = m.ID
	}
	return ids
}

// Decode reads the code of a link. have are the modules at hand; a module that is not among them, or does not have the
// jacks the link plugs into, stands in. It gives the rack and the names of the stand-ins.
func Decode(code string, have library.Library) (project.Project, []string, error) {
	in, err := unpack(code)
	if err != nil {
		return project.Project{}, nil, err
	}
	return rackOf(in, have)
}

// rackOf is the rack a link speaks of, built over the modules at hand.
func rackOf(in content, have library.Library) (project.Project, []string, error) {
	if !in.bounded() {
		return project.Project{}, nil, ErrBroken
	}
	plugged := make([][]string, len(in.Instances))
	for _, k := range in.Cables {
		for _, e := range []end{k.From, k.To} {
			if e.Instance < 0 || e.Instance >= len(in.Instances) {
				return project.Project{}, nil, ErrBroken
			}
			plugged[e.Instance] = append(plugged[e.Instance], e.Port)
		}
	}
	jacks := make([][]string, len(in.Modules))
	for i, x := range in.Instances {
		if x.Module < 0 || x.Module >= len(in.Modules) || x.Place != nil && (x.Place.Row < 0 || x.Place.Row >= len(in.Case.Rows)) {
			return project.Project{}, nil, ErrBroken
		}
		jacks[x.Module] = append(jacks[x.Module], plugged[i]...)
	}

	known := map[string]project.Definition{}
	for _, d := range have {
		known[d.ID] = d
	}
	p := project.Project{Version: 1, Name: in.Name, Definitions: slices.Clone([]project.Definition(have)), Instances: []project.Instance{}, Case: bare(in.Case),
		Patch: project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}}
	if p.Definitions == nil {
		p.Definitions = []project.Definition{}
	}
	if p.Case.Banks == nil {
		p.Case.Banks = []project.Bank{}
	}
	if p.Case.Rows == nil {
		p.Case.Rows = []project.Row{}
	}

	standIns := []string{}
	chosen := make([]project.Definition, len(in.Modules))
	listed := map[string]bool{}
	for i, m := range in.Modules {
		if listed[m.ID] {
			return project.Project{}, nil, ErrBroken
		}
		listed[m.ID] = true
		own, has := known[m.ID]
		if has && hasPorts(own, jacks[i]) {
			chosen[i] = own
			continue
		}
		ref := reference(m, jacks[i])
		if has {
			ref.ID += sentStandIns
			if _, taken := known[ref.ID]; taken || listed[ref.ID] {
				return project.Project{}, nil, ErrBroken
			}
		}
		chosen[i] = library.StandIn(ref)
		p.Definitions = append(p.Definitions, chosen[i])
		standIns = append(standIns, ref.Manufacturer+" "+ref.Model)
	}

	for i, x := range in.Instances {
		d := chosen[x.Module]
		id := fmt.Sprintf("linked-%d", i+1)
		sent := project.Instance{ID: id, DefinitionID: d.ID, Variant: x.Variant, Status: project.InstanceStatus(x.Status), Values: map[string]any{}, Settings: x.Settings, Locked: x.Locked, Notes: x.Notes}
		if sent.Status == "" {
			sent.Status = "owned"
		}
		if x.Turned {
			sent.RotationDeg = 180
		}
		for control, value := range x.Values {
			// A module of one's own may differ from the sender's; what it can't take is left at rest.
			if d.StandIn || takes(d, control, value) {
				sent.Values[control] = value
			}
		}
		p.Instances = append(p.Instances, sent)
		if x.Place != nil {
			p.Case.Placements = append(p.Case.Placements, project.Placement{InstanceID: id, RowID: p.Case.Rows[x.Place.Row].ID, XHP: x.Place.X})
		}
	}
	for i, k := range in.Cables {
		p.Patch.Connections = append(p.Patch.Connections, project.Connection{ID: fmt.Sprintf("linked-cable-%d", i+1),
			From: project.Endpoint{InstanceID: p.Instances[k.From.Instance].ID, PortID: k.From.Port}, To: project.Endpoint{InstanceID: p.Instances[k.To.Instance].ID, PortID: k.To.Port},
			Color: k.Color, Annotation: k.Note})
	}
	for i, t := range in.Tags {
		path := project.Path{ID: fmt.Sprintf("linked-tag-%d", i+1), Label: t.Label, Color: t.Color, Annotation: t.Note, ConnectionIDs: []string{}}
		for _, at := range t.Cables {
			if at < 0 || at >= len(p.Patch.Connections) {
				return project.Project{}, nil, ErrBroken
			}
			path.ConnectionIDs = append(path.ConnectionIDs, p.Patch.Connections[at].ID)
		}
		p.Patch.Paths = append(p.Patch.Paths, path)
	}
	project.Upgrade(&p)
	if _, err := project.Validate(p); err != nil {
		return project.Project{}, nil, fmt.Errorf("%w (%w)", ErrBroken, err)
	}
	slices.Sort(standIns)
	return p, standIns, nil
}

func takes(d project.Definition, control string, value any) bool {
	for _, c := range d.Controls {
		if c.ID == control {
			return project.ValidateControlValue(c, value) == nil
		}
	}
	return false
}

// reference is what a link knows about a module, completed where it only names it.
func reference(m module, plugged []string) library.ModuleRef {
	maker, model, two := strings.Cut(m.ID, "/")
	if !two {
		maker, model = "unknown", m.ID
	}
	ref := library.ModuleRef{ID: m.ID, Manufacturer: m.Maker, Model: m.Model, HP: m.HP, PanelHeightMM: m.Height, Jacks: []library.Jack{}}
	if ref.Manufacturer == "" {
		ref.Manufacturer = maker
	}
	if ref.Model == "" {
		ref.Model = model
	}
	if ref.PanelHeightMM == 0 {
		ref.PanelHeightMM = panelHeight
	}
	carried := map[string]bool{}
	for _, j := range m.Jacks {
		label, direction := j.Label, j.Direction
		if label == "" {
			label = j.ID
		}
		if direction == "" {
			direction = "unknown"
		}
		carried[j.ID] = true
		ref.Jacks = append(ref.Jacks, library.Jack{ID: j.ID, Label: label, XMM: j.X, YMM: j.Y, Direction: project.PortDirection(direction)})
	}
	// Jacks the link plugs into but does not describe are lined up down the middle.
	for _, id := range plugged {
		if !carried[id] {
			carried[id] = true
			ref.Jacks = append(ref.Jacks, library.Jack{ID: id, Label: id, XMM: short(m.HP * 5.08 / 2), YMM: short(min(ref.PanelHeightMM-8, 20+10*float64(len(carried)-1))), Direction: project.DirectionUnknown})
		}
	}
	return ref
}
