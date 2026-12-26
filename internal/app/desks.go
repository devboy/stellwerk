package app

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/devboy/stellwerk/internal/archive"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/planning"
)

func (a App) LoadDesks(context.Context, contract.None) (contract.DeskList, error) {
	if a.ports.Desks == nil {
		return contract.DeskList{}, unsupported(noDesks)
	}
	desks, damaged, err := a.ports.Desks.All()
	if err != nil {
		return contract.DeskList{}, classifyPlanning(err)
	}
	list := contract.DeskList{Desks: make([]contract.DeskState, len(desks)), Damaged: damaged}
	for i, d := range desks {
		list.Desks[i] = contract.DeskState{Desk: d, Revision: d.Revision()}
	}
	return list, nil
}

func (a App) ChangeDesk(ctx context.Context, change desk.DeskChange) (contract.ChangedDesk, error) {
	if a.ports.Desks == nil {
		return contract.ChangedDesk{}, unsupported(noDesks)
	}
	list, err := a.LoadPlanning(ctx, contract.None{})
	if err != nil {
		return contract.ChangedDesk{}, err
	}
	next, back, err := a.ports.Desks.Change(change, func(before, next desk.Desk) error { return a.judgeDesk(before, next, list.Workspace) })
	if err != nil {
		return contract.ChangedDesk{}, classifyPlanning(err)
	}
	// A desk left bare is not kept, so it has no revision to build on.
	revision := ""
	if !next.Bare() {
		revision = next.Revision()
	}
	return contract.ChangedDesk{Desk: next, Revision: revision, Back: back}, nil
}

// judgeDesk looks at what a change puts on the desk or sets, and leaves alone what was there before: that may be of a
// newer Stellwerk.
func (a App) judgeDesk(before, next desk.Desk, list planning.PlanningWorkspace) error {
	for _, thing := range next.Things {
		was, stood := before.Thing(thing.ID)
		var err error
		switch {
		case stood && was.Rack == thing.Rack && was.Gear == thing.Gear && maps.Equal(was.Values, thing.Values):
		case thing.Rack != "":
			if _, ok := list.Version(thing.Rack); !ok {
				err = contract.Refuse(contract.Invalid, fmt.Sprintf("There is no rack %q.", thing.Rack))
			}
		default:
			err = a.judgeGear(thing)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// knows refuses a desk from a file with gear, or a control of it, that only a newer Stellwerk has.
func (a App) knows(theirs desk.Desk) error {
	if _, err := a.LoadGear(context.Background(), contract.None{}); err != nil {
		return err
	}
	for _, thing := range theirs.Things {
		if thing.Gear != "" && a.judgeGear(thing) != nil {
			return contract.Because(contract.Invalid, archive.ErrNewer)
		}
	}
	return nil
}

func (a App) judgeGear(thing desk.Thing) error {
	list, err := a.LoadGear(context.Background(), contract.None{})
	if err != nil {
		return err
	}
	at := slices.IndexFunc(list.Gear, func(g gear.Gear) bool { return g.ID == thing.Gear })
	if at < 0 {
		return contract.Refuse(contract.Invalid, fmt.Sprintf("There is no gear %q.", thing.Gear))
	}
	if err := list.Gear[at].ValidateValues(thing.Values); err != nil {
		return contract.Because(contract.Invalid, err)
	}
	return nil
}

func (a App) LoadGear(context.Context, contract.None) (contract.GearList, error) {
	if a.ports.Gear == nil {
		return contract.GearList{}, unsupported(noGear)
	}
	devices, err := a.ports.Gear.Gear()
	if err != nil {
		return contract.GearList{}, classify(err)
	}
	return contract.GearList{Gear: devices}, nil
}
