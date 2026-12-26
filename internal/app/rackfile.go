package app

import (
	"bytes"
	"context"
	"slices"
	"strings"
	"time"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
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
	version, content, passport, err := a.ports.Versions.HandOver(id, func(kept project.Project) (project.Project, string, error) {
		p, err := a.followed(kept)
		if err != nil {
			return p, "", err
		}
		state, err := a.state(p)
		return p, state, err
	})
	if err != nil {
		return contract.File{}, classifyPlanning(err)
	}
	what := archive.Archive{Kind: archive.KindRack, Rack: &archive.Rack{Name: version.Name, Project: content, Passport: passport}}
	return a.packed(what, []project.Project{content}, fileName(version.Name), time.Now())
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

// arrived reads a file and says what it holds. Of one with a rack, a project file among them, it gives that rack and
// keeps its pictures.
func (a App) arrived(data []byte) (*arrival, archive.Kind, error) {
	var in arrival
	// Every file Stellwerk saves is a zip but the project file, which is text.
	if bytes.HasPrefix(data, []byte("PK")) {
		file, err := archive.Read(data)
		if err != nil {
			return nil, "", contract.Because(contract.Invalid, err)
		}
		switch file.Kind {
		case archive.KindRack:
		case archive.KindEverything:
			return nil, file.Kind, nil
		}
		in.rack, in.savedAt = *file.Rack, file.SavedAt
		in.rack.Project.Definitions = repictured(in.rack.Project.Definitions, a.restored(file.Pictures))
	} else {
		p, err := project.DecodeYAML(data)
		if err != nil {
			return nil, "", contract.Because(contract.Invalid, err)
		}
		in.rack = archive.Rack{Name: p.Name, Project: p}
	}
	p, err := a.followed(in.rack.Project)
	if err != nil {
		return nil, "", err
	}
	if _, err := project.Validate(p); err != nil {
		return nil, "", contract.Because(contract.Invalid, err)
	}
	in.rack.Project = p
	in.state, err = a.state(p)
	return &in, archive.KindRack, err
}

// ReadRackFile says what a file holds and how its rack stands to those here. No rack is changed.
func (a App) ReadRackFile(_ context.Context, q contract.FileLook) (contract.FileContent, error) {
	none := contract.FileContent{Replaced: []string{}}
	if a.ports.Versions == nil || a.ports.Pictures == nil {
		return none, unsupported(noVersions)
	}
	in, kind, err := a.arrived(q.File)
	if err != nil {
		return none, err
	}
	if kind != archive.KindRack {
		none.Kind = kind
		return none, nil
	}
	found := contract.FileContent{Kind: kind, Name: in.rack.Name, SavedAt: in.savedAt, Relation: planning.RelationNew, Replaced: []string{}}
	all, err := a.ports.Versions.Everything()
	if err != nil {
		return none, classifyPlanning(err)
	}
	if q.Target != "" {
		found.Target, found.Relation = q.Target, planning.RelationUnlinked
	} else if in.rack.Passport.ID != "" {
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
			kept = append(kept, planning.Kept{ID: version.ID, Passport: passport, State: state, Modules: planning.Modules(p)})
		}
		found.Target, found.Relation = planning.Match(in.rack.Passport, in.state, planning.Modules(in.rack.Project), kept)
	}
	if found.Target == "" {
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
	in, kind, err := a.arrived(q.File)
	if err != nil {
		return contract.PlanningState{}, err
	}
	if kind != archive.KindRack {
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
	in, kind, err := a.arrived(q.File)
	if err != nil {
		return none, err
	}
	if kind != archive.KindRack || in.passport().ID == "" {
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
