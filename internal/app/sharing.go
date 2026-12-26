package app

import (
	"context"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/library"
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

// linked reads a link over the modules of the current rack and of the library.
func (a App) linked(code string) (project.Project, []string, error) {
	current, err := a.shown("")
	if err != nil {
		return project.Project{}, nil, err
	}
	current, err = a.withLibrary(current, sharelink.Modules(code))
	if err != nil {
		return project.Project{}, nil, err
	}
	p, standIns, err := sharelink.Decode(code, current.Definitions)
	if err != nil {
		return project.Project{}, nil, contract.Because(contract.Invalid, err)
	}
	p, err = a.followed(p, current.Definitions)
	return p, standIns, err
}

func (a App) MakeLink(_ context.Context, q contract.LinkOrder) (contract.Link, error) {
	p, err := a.shown(q.Rack)
	if err != nil {
		return contract.Link{}, err
	}
	published, err := a.published(library.Used(p.Instances))
	if err != nil {
		return contract.Link{}, err
	}
	code, standIns, err := sharelink.Encode(p, published, q.Notes)
	if err != nil {
		return contract.Link{}, contract.Because(contract.Invalid, err)
	}
	if standIns == nil {
		standIns = []string{}
	}
	return contract.Link{Code: code, StandIns: standIns}, nil
}

func (a App) ReadLink(_ context.Context, q contract.LinkCode) (contract.LinkedRack, error) {
	p, standIns, err := a.linked(q.Code)
	return contract.LinkedRack{Project: p, StandIns: standIns}, err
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
