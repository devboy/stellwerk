package app

import (
	"context"
	"slices"

	makers "github.com/devboy/stellwerk/data/library"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

// outlines are the modules of the library as far as its index knows them.
func (a App) outlines() ([]project.Definition, error) {
	if a.ports.Library == nil {
		return nil, nil
	}
	entries, err := a.ports.Library.Index()
	if err != nil {
		return nil, classify(err)
	}
	outlines := make([]project.Definition, len(entries))
	for i, e := range entries {
		outlines[i] = e.Outline()
	}
	return outlines, nil
}

// matching looks among the modules of the rack first, which has the user's own, and then among those of the library.
func matching(rack, outlines []project.Definition) modulargridcsv.Matcher {
	// A module the rack has held since before the library knew other names and makers of it still goes by those.
	also := map[string]project.Definition{}
	for _, d := range outlines {
		also[d.ID] = d
	}
	rack = slices.Clone(rack)
	for i := range rack {
		if rack[i].Aliases == nil {
			rack[i].Aliases = also[rack[i].ID].Aliases
		}
		if rack[i].CoMakers == nil {
			rack[i].CoMakers = also[rack[i].ID].CoMakers
		}
	}
	return modulargridcsv.NewMatcher(modulargridcsv.KnownModules(rack, outlines), makers.Aliases)
}

func (a App) sheet(csv []byte, rack []project.Definition) (modulargridcsv.Sheet, error) {
	lines, err := modulargridcsv.Read(csv)
	if err != nil {
		return modulargridcsv.Sheet{}, contract.Because(contract.Invalid, err)
	}
	outlines, err := a.outlines()
	if err != nil {
		return modulargridcsv.Sheet{}, err
	}
	return modulargridcsv.Look(lines, matching(rack, outlines)), nil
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
	outlines, err := a.outlines()
	if err != nil {
		return nil, err
	}
	return func(base project.Project) (project.Project, error) {
		sheet := modulargridcsv.Look(lines, matching(base.Definitions, outlines))
		// Only the modules that go into the rack are read in full.
		wanted := []string{}
		for _, item := range sheet.Items {
			if item.Module != nil {
				wanted = append(wanted, item.Module.DefinitionID)
			}
		}
		for _, choice := range choices {
			wanted = append(wanted, choice.DefinitionID)
		}
		modules, err := a.published(wanted)
		if err != nil {
			return base, err
		}
		p, err := modulargridcsv.Build(sheet, choices, *into, base, modules)
		if err != nil {
			return p, err
		}
		return a.followed(p)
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
	return contract.RackPreview{Project: unnamed(p)}, nil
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
	outlines, err := a.outlines()
	if err != nil {
		return contract.Upgrades{}, err
	}
	// What the user has added to the rack's own library wins over the shipped form, which is then read in full.
	held := map[string]bool{}
	for _, d := range p.Definitions {
		held[d.ID] = true
	}
	upgrades := modulargridcsv.Upgrades(p, matching(p.Definitions, outlines), append(append([]project.Definition{}, p.Definitions...), outlines...))
	wanted := []string{}
	for _, u := range upgrades {
		if !held[u.Definition.ID] {
			wanted = append(wanted, u.Definition.ID)
		}
	}
	modules, err := a.published(wanted)
	if err != nil {
		return contract.Upgrades{}, err
	}
	for _, m := range modules {
		for i := range upgrades {
			if upgrades[i].Definition.ID == m.ID {
				upgrades[i].Definition = m
			}
		}
	}
	return contract.Upgrades{Upgrades: upgrades}, nil
}
