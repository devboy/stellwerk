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

func (a App) importRack(q contract.VersionCopy) (contract.PlanningState, error) {
	if q.Case == nil || len(q.Case.Rows) == 0 {
		return contract.PlanningState{}, contract.Refuse(contract.Invalid, "A rack needs a case with rows.")
	}
	lines, err := modulargridcsv.Read([]byte(q.CSV))
	if err != nil {
		return contract.PlanningState{}, contract.Because(contract.Invalid, err)
	}
	return planned(a.ports.Versions.Build(q.FromID, q.Name, q.Revision, func(base project.Project) (project.Project, error) {
		sheet := modulargridcsv.Look(lines, a.matching(base.Definitions))
		return modulargridcsv.Build(sheet, q.Choices, *q.Case, base, a.ports.Published)
	}))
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
