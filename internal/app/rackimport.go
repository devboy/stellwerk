package app

import (
	"context"

	makers "github.com/devboy/stellwerk/data/library"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

// matching looks among the modules of the rack first, which has the user's own, and then among the shipped ones.
func (a App) matching(rack []project.Definition) modulargridcsv.Matcher {
	return modulargridcsv.NewMatcher(modulargridcsv.KnownModules(rack, a.ports.Published), makers.Aliases)
}

func (a App) sheet(csv []byte, rack []project.Definition) (modulargridcsv.Sheet, error) {
	lines, err := modulargridcsv.Read(csv)
	if err != nil {
		return modulargridcsv.Sheet{}, contract.Because(contract.Invalid, err)
	}
	return modulargridcsv.Look(lines, a.matching(rack)), nil
}

func (a App) definitionsOf(id string) ([]project.Definition, error) {
	rack, err := a.rack(id)
	if err != nil {
		return nil, err
	}
	p, _, _, err := rack.Snapshot()
	if err != nil {
		return nil, classify(err)
	}
	return p.Definitions, nil
}

func (a App) PreviewRackSheet(_ context.Context, q contract.RackSheetUpload) (modulargridcsv.Sheet, error) {
	rack, err := a.definitionsOf(q.Rack)
	if err != nil {
		return modulargridcsv.Sheet{}, err
	}
	return a.sheet(q.CSV, rack)
}

// built puts the rack of a sheet together, for looking at it and for keeping it alike.
func (a App) built(csv string, choices map[string]modulargridcsv.Choice, into *project.Case) (func(project.Project) (project.Project, error), error) {
	if into == nil || len(into.Rows) == 0 {
		return nil, contract.Refuse(contract.Invalid, "A rack needs a case with rows.")
	}
	lines, err := modulargridcsv.Read([]byte(csv))
	if err != nil {
		return nil, contract.Because(contract.Invalid, err)
	}
	return func(base project.Project) (project.Project, error) {
		sheet := modulargridcsv.Look(lines, a.matching(base.Definitions))
		return modulargridcsv.Build(sheet, choices, *into, base, a.ports.Published)
	}, nil
}

func (a App) importRack(q contract.VersionCopy) (contract.PlanningState, error) {
	build, err := a.built(q.CSV, q.Choices, q.Case)
	if err != nil {
		return contract.PlanningState{}, err
	}
	return planned(a.ports.Versions.Build(q.FromID, q.Name, q.Revision, build))
}

func (a App) BuildRackSheet(_ context.Context, q contract.RackSheetBuild) (contract.RackPreview, error) {
	none := contract.RackPreview{}
	build, err := a.built(q.CSV, q.Choices, &q.Case)
	if err != nil {
		return none, err
	}
	rack, err := a.rack(q.Rack)
	if err != nil {
		return none, err
	}
	base, _, _, err := rack.Snapshot()
	if err != nil {
		return none, classify(err)
	}
	p, err := build(base)
	if err != nil {
		return none, contract.Because(contract.Invalid, err)
	}
	return contract.RackPreview{Project: p}, nil
}

func (a App) StandInUpgrades(_ context.Context, q contract.RackQuery) (contract.Upgrades, error) {
	rack, err := a.rack(q.Rack)
	if err != nil {
		return contract.Upgrades{}, err
	}
	p, _, _, err := rack.Snapshot()
	if err != nil {
		return contract.Upgrades{}, classify(err)
	}
	// What the user has added to the rack's own library wins over the shipped form.
	library := append(append([]project.Definition{}, p.Definitions...), a.ports.Published...)
	return contract.Upgrades{Upgrades: modulargridcsv.Upgrades(p, a.matching(p.Definitions), library)}, nil
}
