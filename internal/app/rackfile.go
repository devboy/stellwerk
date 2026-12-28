package app

import (
	"bytes"
	"cmp"
	"context"
	"slices"
	"strings"
	"time"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// SaveRackFile gives one rack as a file for somebody else, and notes on its passport that this state left.
func (a App) SaveRackFile(_ context.Context, q contract.RackQuery) (contract.File, error) {
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return contract.File{}, unsupported(noVersions)
	}
	id := q.Rack
	if id == "" {
		id = planning.RackID
	}
	rack, err := a.leaving(id)
	if err != nil {
		return contract.File{}, err
	}
	return a.packed(archive.Archive{Kind: archive.KindRack, Rack: &rack}, []project.Project{rack.Project}, fileName(rack.Name), time.Now())
}

// SaveDeskFile gives a desk with its racks as a file, and notes on every passport that this state left.
func (a App) SaveDeskFile(_ context.Context, q contract.DeskQuery) (contract.File, error) {
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return contract.File{}, unsupported(noVersions)
	}
	d, err := a.keptDesk(q.Desk)
	if err != nil {
		return contract.File{}, err
	}
	table := archive.Table{Desk: d, Racks: map[string]archive.Rack{}}
	racks, names := []project.Project{}, []string{}
	for _, thing := range table.Desk.Things {
		if thing.Rack == "" {
			continue
		}
		rack, err := a.leaving(thing.Rack)
		if err != nil {
			return contract.File{}, err
		}
		table.Racks[thing.Rack] = rack
		racks, names = append(racks, rack.Project), append(names, rack.Name)
	}
	return a.packed(archive.Archive{Kind: archive.KindDesk, Table: &table}, racks, fileName(cmp.Or(d.Name, "Desk "+strings.Join(names, " "))), time.Now())
}

// keptDesk is a desk worth handing on, by its id, as it is seen: a deleted rack keeps its place there and does not go along.
func (a App) keptDesk(id string) (desk.Desk, error) {
	if a.ports.Desks == nil {
		return desk.Desk{}, unsupported(noDesks)
	}
	desks, err := a.ports.Desks.Kept()
	if err != nil {
		return desk.Desk{}, classifyPlanning(err)
	}
	at := slices.IndexFunc(desks, func(d desk.Desk) bool { return d.ID == id })
	if at < 0 {
		return desk.Desk{}, contract.Refuse(contract.Invalid, "There is no such desk.")
	}
	if a.ports.Versions == nil {
		return desks[at], nil
	}
	list, _, err := a.ports.Versions.Snapshot()
	if err != nil {
		return desk.Desk{}, classifyPlanning(err)
	}
	deleted := map[string]bool{}
	for _, version := range list.Versions {
		deleted[version.ID] = version.DeletedAt != ""
	}
	return desks[at].Without(deleted), nil
}

// leaving is a rack as it goes into a file, with this state noted on its passport.
func (a App) leaving(id string) (archive.Rack, error) {
	version, content, passport, err := a.ports.Versions.HandOver(id, func(kept project.Project) (project.Project, string, error) {
		p, err := a.followed(kept)
		if err != nil {
			return p, "", err
		}
		state, err := a.state(p)
		return p, state, err
	})
	if err != nil {
		return archive.Rack{}, classifyPlanning(err)
	}
	content.Name = version.Name
	return archive.Rack{Name: version.Name, Project: content, Passport: passport}, nil
}

// fileName is the name of a rack as far as every system takes it for a file.
func fileName(rack string) string {
	words := strings.FieldsFunc(strings.ToLower(rack), func(r rune) bool { return (r < 'a' || r > 'z') && (r < '0' || r > '9') })
	if len(words) == 0 {
		words = []string{"rack"}
	}
	name := strings.Join(words, "-")
	return name[:min(len(name), 80)]
}

// own are the modules of a rack that are the user's and not the library's.
func (a App) own(p project.Project) (library.Library, error) {
	used := library.Used(p.Instances)
	published, err := a.published(used)
	if err != nil {
		return nil, err
	}
	_, own := library.Split(p, published)
	return own, nil
}

// state is the fingerprint of a rack as it follows the library.
func (a App) state(p project.Project) (string, error) {
	own, err := a.own(p)
	if err != nil {
		return "", err
	}
	return planning.Fingerprint(p, own), nil
}

// arrival is one rack that came in a file, as it reads here.
type arrival struct {
	rack    archive.Rack
	savedAt string
	// state is its fingerprint here.
	state string
}

// passport is the file's with this state noted, or none.
func (in arrival) passport() planning.Passport {
	if in.rack.Passport.ID == "" {
		return planning.Passport{}
	}
	// What the sender called the state stays the latest.
	latest := in.rack.Passport.Latest()
	return in.rack.Passport.Note(in.state, latest)
}

// arrived reads the rack of a file, a project file among them, or of one with a desk the member that is asked for, and
// keeps its pictures. Of any other file, and of a desk without a member, it gives the file.
func (a App) arrived(data []byte, member string) (*arrival, archive.Archive, error) {
	var in arrival
	file := archive.Archive{Kind: archive.KindRack}
	// Every file Stellwerk saves is a zip but the project file, which is text.
	if bytes.HasPrefix(data, []byte("PK")) {
		var err error
		if file, err = archive.Read(data); err != nil {
			return nil, file, contract.Because(contract.Invalid, err)
		}
		switch {
		case file.Kind == archive.KindRack:
			in.rack = *file.Rack
		case file.Kind == archive.KindDesk && member != "":
			rack, there := file.Table.Racks[member]
			if !there {
				return nil, file, contract.Refuse(contract.Invalid, "That rack is not in the file.")
			}
			in.rack = rack
		default:
			return nil, file, nil
		}
		in.savedAt = file.SavedAt
		in.rack.Project.Definitions = repictured(in.rack.Project.Definitions, a.restored(file.Pictures))
	} else {
		p, err := project.DecodeYAML(data)
		if err != nil {
			return nil, file, contract.Because(contract.Invalid, err)
		}
		in.rack = archive.Rack{Name: p.Name, Project: p}
	}
	p, err := a.followed(in.rack.Project)
	if err != nil {
		return nil, file, err
	}
	if _, err := project.Validate(p); err != nil {
		return nil, file, contract.Because(contract.Invalid, err)
	}
	in.rack.Project = p
	in.state, err = a.state(p)
	return &in, file, err
}

// ReadRackFile says what a file holds and how its rack stands to those here. No rack is changed.
func (a App) ReadRackFile(_ context.Context, q contract.FileLook) (contract.FileContent, error) {
	none := contract.FileContent{Replaced: []string{}}
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return none, unsupported(noVersions)
	}
	in, file, err := a.arrived(q.File, q.Member)
	if err != nil {
		return none, err
	}
	if in == nil {
		none.Kind = file.Kind
		if table := file.Table; table != nil {
			if err := a.knows(table.Desk); err != nil {
				return none, err
			}
			none.SavedAt, none.Desk = file.SavedAt, &table.Desk
			for _, thing := range table.Desk.Things {
				if thing.Rack != "" {
					none.Members = append(none.Members, contract.FileMember{ID: thing.Rack, Name: table.Racks[thing.Rack].Name})
				}
			}
		}
		return none, nil
	}
	found := contract.FileContent{Kind: archive.KindRack, Name: in.rack.Name, SavedAt: in.savedAt, Relation: planning.RelationNew, Replaced: []string{}}
	all, err := a.ports.Versions.Everything()
	if err != nil {
		return none, classifyPlanning(err)
	}
	if q.Target != "" {
		found.Target, found.Relation = q.Target, planning.RelationUnlinked
	} else if in.rack.Passport.ID != "" {
		onDesk := func(id string) bool {
			return slices.ContainsFunc(all.Desks, func(d desk.Desk) bool {
				return slices.ContainsFunc(d.Things, func(thing desk.Thing) bool { return thing.Rack == id })
			})
		}
		kept := []planning.Kept{}
		for _, version := range all.Workspace.Versions {
			passport := all.Passports[version.ID]
			if version.DeletedAt != "" || passport.ID != in.rack.Passport.ID {
				continue
			}
			p, err := a.followed(all.Racks[version.ID])
			if err != nil {
				return none, err
			}
			state, err := a.state(p)
			if err != nil {
				return none, err
			}
			kept = append(kept, planning.Kept{ID: version.ID, Passport: passport, State: state, Modules: planning.Modules(p), OnDesk: onDesk(version.ID)})
		}
		found.Target, found.Relation = planning.Match(in.rack.Passport, in.state, planning.Modules(in.rack.Project), kept)
	}
	if found.Target == "" {
		found.Taken = &in.rack.Project
		return found, nil
	}
	here, known := all.Racks[found.Target]
	if !known {
		return none, contract.Refuse(contract.Invalid, "That rack is not here any more.")
	}
	if here, err = a.followed(here); err != nil {
		return none, err
	}
	taken, replaced, err := a.taken(here, in.rack.Project)
	if err != nil {
		return none, err
	}
	taken = unnamed(taken)
	found.Taken, found.Replaced = &taken, replaced
	return found, nil
}

// taken is a rack after it took over the one of a file. It keeps its name and the user's own modules that the file does
// not have. replaced names those of them that the file has in another form.
func (a App) taken(here, theirs project.Project) (project.Project, []string, error) {
	own, err := a.own(here)
	if err != nil {
		return theirs, nil, err
	}
	next, replaced := theirs, []string{}
	next.Name = here.Name
	for _, mine := range own {
		at := slices.IndexFunc(theirs.Definitions, func(d project.Definition) bool { return d.ID == mine.ID })
		switch {
		case at < 0:
			next.Definitions = append(slices.Clip(next.Definitions), mine)
		case library.Fingerprint(theirs.Definitions[at]) != library.Fingerprint(mine):
			replaced = append(replaced, mine.Manufacturer+" "+mine.Model)
		}
	}
	if _, err := project.Validate(next); err != nil {
		return next, nil, contract.Because(contract.Invalid, err)
	}
	return next, replaced, nil
}

// OpenRackFile adds the rack of a file.
func (a App) OpenRackFile(_ context.Context, q contract.FileOpening) (contract.PlanningState, error) {
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return contract.PlanningState{}, unsupported(noVersions)
	}
	in, _, err := a.arrived(q.File, q.Member)
	if err != nil {
		return contract.PlanningState{}, err
	}
	if in == nil {
		return contract.PlanningState{}, contract.Refuse(contract.Invalid, "This file does not hold one rack.")
	}
	switch q.As {
	case contract.OpenNew:
		return planned(a.ports.Versions.Receive(in.rack.Name, "", q.Revision, in.rack.Project, in.passport()))
	case contract.OpenVariation:
		return planned(a.ports.Versions.Receive(in.rack.Name, q.Target, q.Revision, in.rack.Project, in.passport()))
	}
	return contract.PlanningState{}, contract.Refuse(contract.Malformed, "There is no such way to open a file.")
}

// NoteRackFile notes on a rack here that it has what is in a file: it takes it, or had it already.
func (a App) NoteRackFile(_ context.Context, q contract.FileNote) (contract.PassportStates, error) {
	none := contract.PassportStates{States: []string{}}
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return none, unsupported(noVersions)
	}
	in, _, err := a.arrived(q.File, q.Member)
	if err != nil {
		return none, err
	}
	if in == nil || in.passport().ID == "" {
		return none, nil
	}
	added, err := a.ports.Versions.Arrived(q.Target, in.passport())
	if err != nil {
		return none, classifyPlanning(err)
	}
	return contract.PassportStates{States: added}, nil
}

// RestatePassport follows an Undo or Redo of what a file had brought.
func (a App) RestatePassport(_ context.Context, q contract.PassportChange) (contract.None, error) {
	if a.ports.Versions == nil {
		return contract.None{}, unsupported(noVersions)
	}
	id := q.Rack
	if id == "" {
		id = planning.RackID
	}
	if err := a.ports.Versions.Restate(id, q.States, q.Present); err != nil {
		return contract.None{}, classifyPlanning(err)
	}
	return contract.None{}, nil
}
