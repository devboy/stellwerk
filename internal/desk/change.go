package desk

import (
	"fmt"
	"maps"
	"slices"
	"strings"
)

// DeskChange is one step of the user. It is named, so that sent twice it is made once, and says which state it was made
// on: Base is that revision, or "" for a desk that is not kept yet.
type DeskChange struct {
	ID   string   `json:"id"`
	Desk string   `json:"desk"`
	Base string   `json:"base"`
	Ops  []DeskOp `json:"ops"`
}

// DeskOp is exactly one of these.
type DeskOp struct {
	Put        *PutThing        `json:"put,omitempty"`
	Place      *PlaceThing      `json:"place,omitempty"`
	Swap       *SwapRack        `json:"swap,omitempty"`
	Set        *SetValues       `json:"set,omitempty"`
	TakeAway   *TakeAway        `json:"takeAway,omitempty"`
	Connect    *ConnectCable    `json:"connect,omitempty"`
	Disconnect *DisconnectCable `json:"disconnect,omitempty"`
	Style      *StyleCable      `json:"style,omitempty"`
	Tag        *PutTag          `json:"tag,omitempty"`
	DropTag    *DropTag         `json:"dropTag,omitempty"`
	// Studio says where a thing of the studio stands or that it is off; with neither it stands as it always does.
	Studio *StudioThing `json:"studio,omitempty"`
	// Holder says where the cable holder is; an empty one puts it back where it always is.
	Holder *Holder     `json:"holder,omitempty"`
	Rename *RenameDesk `json:"rename,omitempty"`
}

// PutThing puts a thing on the desk, with the cables it had if it comes back. At is its index among the things; without
// one it comes last.
type PutThing struct {
	Thing  Thing          `json:"thing"`
	At     *int           `json:"at,omitempty"`
	Cables []ConnectCable `json:"cables,omitempty"`
}

type PlaceThing struct {
	Thing string `json:"thing"`
	Place Place  `json:"place"`
}

// SwapRack shows another rack, such as a variation, in the same place and at the same cables.
type SwapRack struct {
	Thing string `json:"thing"`
	Rack  string `json:"rack"`
}

// SetValues turns controls of gear. Those in Forget go back to how the gear comes.
type SetValues struct {
	Thing  string         `json:"thing"`
	Values map[string]any `json:"values,omitempty"`
	Forget []string       `json:"forget,omitempty"`
}

// TakeAway also takes the cables of the thing.
type TakeAway struct {
	Thing string `json:"thing"`
}

// ConnectCable adds a cable. At is its index among the cables; without one it comes last.
type ConnectCable struct {
	Cable DeskCable `json:"cable"`
	At    *int      `json:"at,omitempty"`
}

type DisconnectCable struct {
	Cable string `json:"cable"`
}

type StyleCable struct {
	Cable      string `json:"cable"`
	Color      string `json:"color,omitempty"`
	Annotation string `json:"annotation,omitempty"`
}

// step is one operation. It changes the desk it is given and says what takes that back.
type step interface {
	apply(*Desk) (DeskOp, error)
}

func (o DeskOp) step() (step, error) {
	var found []step
	add := func(given bool, s step) {
		if given {
			found = append(found, s)
		}
	}
	add(o.Put != nil, o.Put)
	add(o.Place != nil, o.Place)
	add(o.Swap != nil, o.Swap)
	add(o.Set != nil, o.Set)
	add(o.TakeAway != nil, o.TakeAway)
	add(o.Connect != nil, o.Connect)
	add(o.Disconnect != nil, o.Disconnect)
	add(o.Style != nil, o.Style)
	add(o.Tag != nil, o.Tag)
	add(o.DropTag != nil, o.DropTag)
	add(o.Studio != nil, o.Studio)
	add(o.Holder != nil, o.Holder)
	add(o.Rename != nil, o.Rename)
	if len(found) != 1 {
		return nil, fmt.Errorf("an operation does one thing, not %d", len(found))
	}
	return found[0], nil
}

// build is what makes this desk out of an empty one.
func (d Desk) build() []DeskOp {
	ops := []DeskOp{}
	if d.Name != "" {
		ops = append(ops, DeskOp{Rename: &RenameDesk{d.Name}})
	}
	for _, thing := range d.Things {
		ops = append(ops, DeskOp{Put: &PutThing{Thing: thing}})
	}
	for _, cable := range d.Cables {
		ops = append(ops, DeskOp{Connect: &ConnectCable{Cable: cable}})
	}
	for _, tag := range d.Tags {
		ops = append(ops, DeskOp{Tag: &PutTag{Tag: d.whole(tag)}})
	}
	for _, thing := range d.Studio {
		ops = append(ops, DeskOp{Studio: &thing})
	}
	if d.Holder != nil {
		ops = append(ops, DeskOp{Holder: d.Holder})
	}
	return ops
}

// Apply gives the desk after these operations, and those that lead back to d. It is all of them or none.
func (d Desk) Apply(ops []DeskOp) (next Desk, back []DeskOp, err error) {
	next = d.clone()
	for _, op := range ops {
		s, err := op.step()
		if err != nil {
			return d, nil, err
		}
		undo, err := s.apply(&next)
		if err != nil {
			return d, nil, err
		}
		back = append(back, undo)
	}
	next.Format = next.format()
	if err := next.Validate(); err != nil {
		return d, nil, err
	}
	slices.Reverse(back)
	return next, back, nil
}

func missing(sort, id string) error { return fmt.Errorf("there is no %s %q on this desk", sort, id) }

// insert puts a value where it belongs, or last.
func insert[Value any](into []Value, at *int, value Value) ([]Value, error) {
	if at == nil {
		return append(into, value), nil
	}
	if *at < 0 || *at > len(into) {
		return nil, fmt.Errorf("there is no place %d among %d", *at, len(into))
	}
	return slices.Insert(into, *at, value), nil
}

func (o PutThing) apply(d *Desk) (DeskOp, error) {
	things, err := insert(d.Things, o.At, o.Thing)
	if err != nil {
		return DeskOp{}, err
	}
	d.Things = things
	for _, cable := range o.Cables {
		if cable.Cable.From.Thing != o.Thing.ID && cable.Cable.To.Thing != o.Thing.ID {
			return DeskOp{}, fmt.Errorf("cable %q is not one of %q", cable.Cable.ID, o.Thing.ID)
		}
		if _, err := cable.apply(d); err != nil {
			return DeskOp{}, err
		}
	}
	return DeskOp{TakeAway: &TakeAway{o.Thing.ID}}, nil
}

func (o TakeAway) apply(d *Desk) (DeskOp, error) {
	at := d.thing(o.Thing)
	if at < 0 {
		return DeskOp{}, missing("thing", o.Thing)
	}
	back := PutThing{Thing: d.Things[at], At: &at}
	stays := []DeskCable{}
	for i, cable := range d.Cables {
		if cable.From.Thing == o.Thing || cable.To.Thing == o.Thing {
			back.Cables = append(back.Cables, ConnectCable{cable, &i})
		} else {
			stays = append(stays, cable)
		}
	}
	d.Things, d.Cables = slices.Delete(d.Things, at, at+1), stays
	return DeskOp{Put: &back}, nil
}

func (o PlaceThing) apply(d *Desk) (DeskOp, error) {
	at := d.thing(o.Thing)
	if at < 0 {
		return DeskOp{}, missing("thing", o.Thing)
	}
	before := d.Things[at].Place
	d.Things[at].Place = o.Place
	return DeskOp{Place: &PlaceThing{o.Thing, before}}, nil
}

func (o SwapRack) apply(d *Desk) (DeskOp, error) {
	at := d.thing(o.Thing)
	if at < 0 || d.Things[at].Rack == "" {
		return DeskOp{}, missing("rack", o.Thing)
	}
	before := d.Things[at].Rack
	d.Things[at].Rack = o.Rack
	return DeskOp{Swap: &SwapRack{o.Thing, before}}, nil
}

func (o SetValues) apply(d *Desk) (DeskOp, error) {
	at := d.thing(o.Thing)
	if at < 0 || d.Things[at].Gear == "" {
		return DeskOp{}, missing("gear", o.Thing)
	}
	before, now := d.Things[at].Values, map[string]any{}
	maps.Copy(now, before)
	back := SetValues{Thing: o.Thing}
	remember := func(control string) {
		if value, set := before[control]; !set {
			back.Forget = append(back.Forget, control)
		} else {
			if back.Values == nil {
				back.Values = map[string]any{}
			}
			back.Values[control] = value
		}
	}
	for _, control := range slices.Sorted(maps.Keys(o.Values)) {
		remember(control)
		now[control] = o.Values[control]
	}
	for _, control := range o.Forget {
		if _, twice := o.Values[control]; twice {
			return DeskOp{}, fmt.Errorf("%s is set and forgotten at once", control)
		}
		if _, set := before[control]; set {
			remember(control)
			delete(now, control)
		}
	}
	if len(now) == 0 {
		now = nil
	}
	d.Things[at].Values = now
	return DeskOp{Set: &back}, nil
}

func (o ConnectCable) apply(d *Desk) (DeskOp, error) {
	cables, err := insert(d.Cables, o.At, o.Cable)
	if err != nil {
		return DeskOp{}, err
	}
	d.Cables = cables
	return DeskOp{Disconnect: &DisconnectCable{o.Cable.ID}}, nil
}

func (o DisconnectCable) apply(d *Desk) (DeskOp, error) {
	at := d.cable(o.Cable)
	if at < 0 {
		return DeskOp{}, missing("cable", o.Cable)
	}
	before := d.Cables[at]
	d.Cables = slices.Delete(d.Cables, at, at+1)
	return DeskOp{Connect: &ConnectCable{before, &at}}, nil
}

func (o StyleCable) apply(d *Desk) (DeskOp, error) {
	at := d.cable(o.Cable)
	if at < 0 {
		return DeskOp{}, missing("cable", o.Cable)
	}
	cable := &d.Cables[at]
	back := StyleCable{o.Cable, cable.Color, cable.Annotation}
	cable.Color, cable.Annotation = o.Color, o.Annotation
	return DeskOp{Style: &back}, nil
}

func (o Holder) apply(d *Desk) (DeskOp, error) {
	back := Holder{}
	if d.Holder != nil {
		back = *d.Holder
	}
	// Where it always is, nothing is written.
	if d.Holder = nil; o != (Holder{}) {
		d.Holder = &o
	}
	return DeskOp{Holder: &back}, nil
}

func (o StudioThing) apply(d *Desk) (DeskOp, error) {
	at, found := slices.BinarySearchFunc(d.Studio, o.Kind, func(t StudioThing, kind string) int {
		return strings.Compare(t.Kind, kind)
	})
	back := StudioThing{Kind: o.Kind}
	if found {
		back = d.Studio[at]
		d.Studio = slices.Delete(d.Studio, at, at+1)
	}
	if o.Place != nil || o.Off {
		d.Studio = slices.Insert(d.Studio, at, o)
	}
	// Nothing said is written as no list at all.
	if len(d.Studio) == 0 {
		d.Studio = nil
	}
	return DeskOp{Studio: &back}, nil
}
