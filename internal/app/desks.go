package app

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/gear"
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

func (a App) ChangeDesk(_ context.Context, change desk.DeskChange) (contract.ChangedDesk, error) {
	if a.ports.Desks == nil {
		return contract.ChangedDesk{}, unsupported(noDesks)
	}
	next, back, err := a.ports.Desks.Change(change, a.judgeDesk)
	if err != nil {
		return contract.ChangedDesk{}, classifyPlanning(err)
	}
	return contract.ChangedDesk{Desk: next, Revision: next.Revision(), Back: back}, nil
}

// judgeDesk looks at what a change puts on the desk or sets, and leaves alone what was there before: that may be of a
// newer Stellwerk.
func (a App) judgeDesk(before, next desk.Desk) error {
	for _, thing := range next.Things {
		was, stood := before.Thing(thing.ID)
		var err error
		switch {
		case stood && was.Rack == thing.Rack && was.Gear == thing.Gear && maps.Equal(was.Values, thing.Values):
		case thing.Rack != "":
			err = a.judgeRack(thing.Rack)
		default:
			err = a.judgeGear(thing)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func (a App) judgeRack(id string) error {
	if a.ports.Versions == nil {
		return unsupported(noVersions)
	}
	list, _, err := a.ports.Versions.Snapshot()
	if err != nil {
		return classifyPlanning(err)
	}
	if _, ok := list.Version(id); !ok {
		return contract.Refuse(contract.Invalid, fmt.Sprintf("There is no rack %q.", id))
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
