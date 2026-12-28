package sharelink

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

// table is what the link of a desk says: the desk, the modules of all its racks once, and each rack as the link of one
// rack would say it, naming its modules by their places in that one list.
type table struct {
	Desk    desk.Desk          `json:"d"`
	Modules []module           `json:"m"`
	Racks   map[string]content `json:"r"`
}

// Table is a desk as a link gives it, with its racks under the names the desk has for them.
type Table struct {
	Desk  desk.Desk
	Racks map[string]project.Project
}

// linkedDesk is what every desk out of a link is called; whoever keeps it gives it a name of their own.
const linkedDesk = "linked"

// IsDesk reports whether a code is that of a desk.
func IsDesk(code string) bool {
	return slices.ContainsFunc([]int{deskFormat, taggedFormat, holderFormat, namedFormat}, func(format int) bool {
		return strings.HasPrefix(code, fmt.Sprintf("%d.", format))
	})
}

// tableFormat is the oldest format that can say all of a desk.
func tableFormat(d desk.Desk) int {
	if d.Name != "" || !d.HasRack() {
		return namedFormat
	}
	if d.Holder != nil {
		return holderFormat
	}
	if len(d.Tags) > 0 {
		return taggedFormat
	}
	return deskFormat
}

// EncodeDesk writes a desk as the code of a link. racks are those it names, by these names. Gear goes by its name only:
// whoever opens the link has it from the page.
func EncodeDesk(d desk.Desk, racks map[string]project.Project, published library.Library, notes bool) (code string, standIns []string, err error) {
	if len(d.Things) == 0 {
		return "", nil, desk.ErrEmpty
	}
	out := table{Desk: desk.Desk{Format: d.Format, ID: linkedDesk, Name: d.Name, Things: []desk.Thing{}, Cables: []desk.DeskCable{}, Studio: d.Studio, Holder: d.Holder}, Modules: []module{}, Racks: map[string]content{}}
	// Ids are made short: the ones here say nothing to anybody else.
	things, names := map[string]string{desk.Speakers: desk.Speakers}, map[string]string{}
	for i, thing := range d.Things {
		things[thing.ID] = fmt.Sprintf("t%d", i+1)
		thing.ID = things[thing.ID]
		if thing.Rack != "" {
			names[thing.Rack] = fmt.Sprintf("r%d", len(names)+1)
			thing.Rack = names[thing.Rack]
		}
		out.Desk.Things = append(out.Desk.Things, thing)
	}
	tags := map[string]string{}
	for i, tag := range d.Tags {
		tags[tag.ID] = fmt.Sprintf("g%d", i+1)
		tag.ID = tags[tag.ID]
		if !notes {
			tag.Annotation = ""
		}
		out.Desk.Tags = append(out.Desk.Tags, tag)
	}
	// The jacks of each rack that cables of the desk end in.
	outside := map[string]map[string][]string{}
	for _, cable := range d.Cables {
		for _, end := range []desk.DeskEnd{cable.From, cable.To} {
			if thing, ok := d.Thing(end.Thing); ok && thing.Rack != "" {
				if outside[thing.Rack] == nil {
					outside[thing.Rack] = map[string][]string{}
				}
				outside[thing.Rack][end.Instance] = append(outside[thing.Rack][end.Instance], end.Port)
			}
		}
	}
	shared := map[string]int{}
	// What each instance of a rack is called once the link is read.
	instances := map[string]map[string]string{}
	for _, id := range slices.Sorted(maps.Keys(names)) {
		p, ok := racks[id]
		if !ok {
			return "", nil, fmt.Errorf("the rack %q of the desk is missing", id)
		}
		said, missing := contentOf(p, published, notes, outside[id])
		standIns = append(standIns, missing...)
		instances[id] = map[string]string{}
		for _, instance := range p.Instances {
			if instance.Status != "source-only" {
				instances[id][instance.ID] = linkedInstance(len(instances[id]))
			}
		}
		at := make([]int, len(said.Modules))
		for i, m := range said.Modules {
			known, listed := shared[m.ID]
			if !listed {
				known = len(out.Modules)
				shared[m.ID] = known
				out.Modules = append(out.Modules, m)
			} else {
				out.Modules[known] = merged(out.Modules[known], m)
			}
			at[i] = known
		}
		for i := range said.Instances {
			said.Instances[i].Module = at[said.Instances[i].Module]
		}
		said.Modules = nil
		out.Racks[names[id]] = said
	}
	for i, cable := range d.Cables {
		cable.ID = fmt.Sprintf("c%d", i+1)
		if !notes {
			cable.Annotation = ""
		}
		cable.Tags = slices.Clone(cable.Tags)
		for at, tag := range cable.Tags {
			cable.Tags[at] = tags[tag]
		}
		kept := true
		for _, end := range []*desk.DeskEnd{&cable.From, &cable.To} {
			if thing, ok := d.Thing(end.Thing); ok && thing.Rack != "" {
				end.Instance = instances[thing.Rack][end.Instance]
				kept = kept && end.Instance != ""
			}
			end.Thing = things[end.Thing]
		}
		if kept {
			out.Desk.Cables = append(out.Desk.Cables, cable)
		}
	}
	code, err = seal(tableFormat(d), out)
	if err != nil {
		return "", nil, err
	}
	slices.Sort(standIns)
	return code, slices.Compact(standIns), nil
}

func linkedInstance(at int) string { return fmt.Sprintf("linked-%d", at+1) }

// merged is one module as two racks say it: with the jacks that either has a cable in.
func merged(a, b module) module {
	if a.Maker == "" {
		a.Maker, a.Model = b.Maker, b.Model
	}
	for _, jackOfB := range b.Jacks {
		if !slices.ContainsFunc(a.Jacks, func(j jack) bool { return j.ID == jackOfB.ID }) {
			a.Jacks = append(a.Jacks, jackOfB)
		}
	}
	return a
}

func unpackTable(code string) (table, error) {
	var out table
	format, data, err := open(code)
	if err != nil {
		return out, err
	}
	if format < deskFormat {
		return out, ErrBroken
	}
	if err := read(data, &out); err != nil {
		return out, err
	}
	if out.Desk.Format > desk.Format {
		return out, ErrNewer
	}
	if len(out.Modules) > maxModules || len(out.Racks) > desk.MaxRacks {
		return out, ErrBroken
	}
	return out, nil
}

// alone is one rack of a table as the link of that rack would say it: with only the modules it has.
func alone(said content, shared []module) (content, error) {
	at := map[int]int{}
	said.Modules = []module{}
	said.Instances = slices.Clone(said.Instances)
	for i, x := range said.Instances {
		if x.Module < 0 || x.Module >= len(shared) {
			return said, ErrBroken
		}
		own, has := at[x.Module]
		if !has {
			own = len(said.Modules)
			at[x.Module] = own
			said.Modules = append(said.Modules, shared[x.Module])
		}
		said.Instances[i].Module = own
	}
	return said, nil
}

// DecodeDesk reads the code of the link of a desk, as Decode does that of a rack.
func DecodeDesk(code string, have library.Library) (Table, []string, error) {
	in, err := unpackTable(code)
	if err != nil {
		return Table{}, nil, err
	}
	if err := in.Desk.Validate(); err != nil {
		return Table{}, nil, fmt.Errorf("%w (%w)", ErrBroken, err)
	}
	out := Table{Desk: in.Desk, Racks: map[string]project.Project{}}
	standIns := []string{}
	for _, thing := range in.Desk.Things {
		if thing.Rack == "" {
			continue
		}
		said, ok := in.Racks[thing.Rack]
		if !ok {
			return Table{}, nil, ErrBroken
		}
		said, err = alone(said, in.Modules)
		if err != nil {
			return Table{}, nil, err
		}
		p, missing, err := rackOf(said, have)
		if err != nil {
			return Table{}, nil, err
		}
		out.Racks[thing.Rack], standIns = p, append(standIns, missing...)
	}
	if len(out.Racks) != len(in.Racks) {
		return Table{}, nil, ErrBroken
	}
	if len(in.Desk.Things) == 0 {
		return Table{}, nil, desk.ErrEmpty
	}
	slices.Sort(standIns)
	return out, slices.Compact(standIns), nil
}
