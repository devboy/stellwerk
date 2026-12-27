package app

import (
	"cmp"
	"context"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/sharelink"
	"github.com/devboy/stellwerk/internal/sharepage"
)

// shown is the content of a rack as it is stored, "" being the current one.
func (a App) shown(id string) (project.Project, error) {
	rack, err := a.rack(id)
	if err != nil {
		return project.Project{}, err
	}
	p, _, _, err := rack.Snapshot()
	if err != nil {
		return project.Project{}, classify(err)
	}
	return p, nil
}

// handedOut is a rack as it leaves by any way: under the name it has in the list, which is where it is renamed.
func (a App) handedOut(id string) (project.Project, error) {
	p, err := a.shown(id)
	if err != nil || a.ports.Versions == nil {
		return p, err
	}
	// With a damaged list the rack still goes by what it says itself.
	if list, _, err := a.ports.Versions.Snapshot(); err == nil {
		if version, ok := list.Version(cmp.Or(id, planning.RackID)); ok {
			p.Name = version.Name
		}
	}
	return p, nil
}

// linked reads a link over the modules of the current rack and of the library. member names the rack that is meant of the
// link of a desk; without one it is the first that stands on it.
func (a App) linked(code, member string) (contract.LinkedRack, error) {
	current, err := a.shown("")
	if err != nil {
		return contract.LinkedRack{}, err
	}
	current, err = a.withLibrary(current, sharelink.Modules(code))
	if err != nil {
		return contract.LinkedRack{}, err
	}
	if !sharelink.IsDesk(code) {
		p, standIns, err := sharelink.Decode(code, current.Definitions)
		if err != nil {
			return contract.LinkedRack{}, contract.Because(contract.Invalid, err)
		}
		p, err = a.followed(p)
		return contract.LinkedRack{Project: p, StandIns: standIns}, err
	}
	table, standIns, err := sharelink.DecodeDesk(code, current.Definitions)
	if err != nil {
		return contract.LinkedRack{}, contract.Because(contract.Invalid, err)
	}
	for name, p := range table.Racks {
		if table.Racks[name], err = a.followed(p); err != nil {
			return contract.LinkedRack{}, err
		}
	}
	for _, thing := range table.Desk.Things {
		if thing.Rack != "" && (member == "" || member == thing.Rack) {
			return contract.LinkedRack{Project: table.Racks[thing.Rack], StandIns: standIns, Table: &contract.LinkedTable{Desk: table.Desk, Racks: table.Racks}}, nil
		}
	}
	return contract.LinkedRack{}, contract.Refuse(contract.Invalid, "The link has no such rack.")
}

func (a App) MakeLink(_ context.Context, q contract.LinkOrder) (contract.Link, error) {
	var (
		code     string
		standIns []string
		err      error
	)
	if q.Desk != "" {
		code, standIns, err = a.deskLink(q.Desk, q.Notes)
	} else {
		code, standIns, err = a.rackLink(q.Rack, q.Notes)
	}
	if err != nil {
		return contract.Link{}, err
	}
	if standIns == nil {
		standIns = []string{}
	}
	return contract.Link{Code: code, StandIns: standIns}, nil
}

func (a App) rackLink(id string, notes bool) (string, []string, error) {
	p, err := a.handedOut(id)
	if err != nil {
		return "", nil, err
	}
	published, err := a.published(library.Used(p.Instances))
	if err != nil {
		return "", nil, err
	}
	code, standIns, err := sharelink.Encode(p, published, notes)
	if err != nil {
		return "", nil, contract.Because(contract.Invalid, err)
	}
	return code, standIns, nil
}

func (a App) deskLink(id string, notes bool) (string, []string, error) {
	d, err := a.keptDesk(id)
	if err != nil {
		return "", nil, err
	}
	racks, used := map[string]project.Project{}, []project.Instance{}
	for _, thing := range d.Things {
		if thing.Rack == "" {
			continue
		}
		p, err := a.handedOut(thing.Rack)
		if err != nil {
			return "", nil, err
		}
		racks[thing.Rack], used = p, append(used, p.Instances...)
	}
	published, err := a.published(library.Used(used))
	if err != nil {
		return "", nil, err
	}
	code, standIns, err := sharelink.EncodeDesk(d, racks, published, notes)
	if err != nil {
		return "", nil, contract.Because(contract.Invalid, err)
	}
	return code, standIns, nil
}

func (a App) ReadLink(_ context.Context, q contract.LinkCode) (contract.LinkedRack, error) {
	return a.linked(q.Code, "")
}

func (a App) WritePage(_ context.Context, q contract.PageRequest) (contract.Page, error) {
	if a.ports.Pages == nil {
		return contract.Page{}, unsupported(noPages)
	}
	shown, err := a.shown("")
	if err != nil {
		return contract.Page{}, err
	}
	return a.ports.Pages.Write(q.Order, q.Files, shown)
}

func (a App) RevealPage(_ context.Context, q contract.PageFolder) (contract.None, error) {
	if a.ports.Pages == nil {
		return contract.None{}, unsupported(noPages)
	}
	return contract.None{}, a.ports.Pages.Reveal(q.Folder)
}

func (a App) PackPage(_ context.Context, q contract.PageRequest) (contract.File, error) {
	shown, err := a.shown("")
	if err != nil {
		return contract.File{}, err
	}
	return sharepage.Download(q.Order, q.Files, shown)
}
