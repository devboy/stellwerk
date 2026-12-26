package desk

import (
	"errors"
	"io/fs"
	"maps"
	"slices"
	"testing"
)

// memory is a shelf without a disk.
type memory map[string]Kept

func (memory) Exclusive() (func(), error) { return func() {}, nil }
func (m memory) IDs() ([]string, error)   { return slices.Sorted(maps.Keys(m)), nil }
func (m memory) Read(id string) (Kept, error) {
	kept, ok := m[id]
	if !ok {
		return kept, fs.ErrNotExist
	}
	if kept.Desk.Format != FormatPlain {
		return kept, &DamagedError{errors.New("another format")}
	}
	return kept, nil
}
func (m memory) Write(k Kept) error { m[k.Desk.ID] = k; return nil }

// unkept reports whether no desk is kept; the shelf may still remember what did away with one.
func unkept(t *testing.T, s *Store) bool {
	desks, damaged, err := s.All()
	if err != nil {
		t.Fatal(err)
	}
	return len(desks) == 0 && len(damaged) == 0
}

// box is gear put on a desk, which is enough for it to be kept.
func box(id string) DeskOp {
	return DeskOp{Put: &PutThing{Thing: Thing{ID: id, Gear: "maker/box"}}}
}

func anything(Desk, Desk) error { return nil }

func TestAChangeIsMadeOnceAndOnlyOnTheStateItWasMadeOn(t *testing.T) {
	shelf := memory{}
	store := Open(shelf)
	first := DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{box("left")}}
	desk, back, err := store.Change(first, anything)
	if err != nil || len(desk.Things) != 1 {
		t.Fatalf("the first change does not make the desk: %v", err)
	}
	again, backAgain, err := store.Change(first, anything)
	if err != nil || again.Revision() != desk.Revision() {
		t.Errorf("the same change sent twice: %v", err)
	}
	equal(t, "the way back of a change sent twice", backAgain, back)
	if _, _, err := store.Change(DeskChange{ID: "two", Desk: "d", Ops: []DeskOp{box("right")}}, anything); !errors.Is(err, ErrConflict) {
		t.Errorf("a change on an older state: %v", err)
	}
	undone, _, err := store.Change(DeskChange{ID: "three", Desk: "d", Base: desk.Revision(), Ops: back}, anything)
	if err != nil || len(undone.Things) != 0 {
		t.Errorf("the change is not taken back: %v", err)
	}
}

func TestARefusedChangeKeepsTheDesk(t *testing.T) {
	shelf := memory{}
	store := Open(shelf)
	no := errors.New("no such rack")
	_, _, err := store.Change(DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{rack("left", "gone")}}, func(before, next Desk) error {
		if len(before.Things) != 0 || len(next.Things) != 1 {
			t.Error("the judge does not see both states")
		}
		return no
	})
	if !errors.Is(err, no) || len(shelf) != 0 {
		t.Errorf("kept %v, %v", shelf, err)
	}
	var invalid *InvalidError
	for _, change := range []DeskChange{{ID: "one", Desk: "d"}, {ID: "", Desk: "d", Ops: []DeskOp{rack("left", "real")}}, {ID: "one", Desk: "../d", Ops: []DeskOp{rack("left", "real")}}} {
		if _, _, err := store.Change(change, anything); !errors.As(err, &invalid) {
			t.Errorf("%+v: %v", change, err)
		}
	}
}

func TestADeskThatCannotBeReadIsNamedAndLeftAlone(t *testing.T) {
	newer := Empty("newer")
	newer.Format = Format + 1
	shelf := memory{"d": {Desk: Empty("d")}, "newer": {Desk: newer}, "wrong": {Desk: Empty("other")}}
	store := Open(shelf)
	desks, damaged, err := store.All()
	if err != nil || len(desks) != 1 || !slices.Equal(damaged, []string{"newer", "wrong"}) {
		t.Fatalf("%v %v %v", desks, damaged, err)
	}
	var unreadable *DamagedError
	if _, _, err := store.Change(DeskChange{ID: "one", Desk: "newer", Ops: []DeskOp{rack("left", "real")}}, anything); !errors.As(err, &unreadable) {
		t.Errorf("a damaged desk was changed: %v", err)
	}
	if shelf["newer"].Desk.Format != newer.Format {
		t.Error("a damaged desk was written over")
	}
}

func TestADeskLeftWithOnlyItsRackIsNotKeptAndCanBeMadeAnew(t *testing.T) {
	shelf := memory{}
	store := Open(shelf)
	cable := DeskOp{Connect: &ConnectCable{Cable: DeskCable{ID: "c", From: DeskEnd{Thing: "left", Instance: "vco", Port: "out"}, To: DeskEnd{Thing: "ot", Port: "in"}}}}
	made, _, err := store.Change(DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{rack("left", "real"), box("ot"), cable}}, anything)
	if err != nil {
		t.Fatal(err)
	}
	alone, back, err := store.Change(DeskChange{ID: "two", Desk: "d", Base: made.Revision(), Ops: []DeskOp{{TakeAway: &TakeAway{Thing: "ot"}}}}, anything)
	if err != nil || !unkept(t, store) || len(alone.Things) != 0 {
		t.Fatalf("kept %v, gave %+v, %v", shelf, alone, err)
	}
	again, forth, err := store.Change(DeskChange{ID: "three", Desk: "d", Ops: back}, anything)
	if err != nil || again.Revision() != made.Revision() {
		t.Fatalf("not as it was: %+v, %v", again, err)
	}
	if _, _, err := store.Change(DeskChange{ID: "four", Desk: "d", Base: again.Revision(), Ops: forth}, anything); err != nil || !unkept(t, store) {
		t.Errorf("taken away again, it is kept: %v, %v", shelf, err)
	}
}

func TestAChangeThatEmptiedADeskCanBeSentAgain(t *testing.T) {
	store := Open(memory{})
	made, _, err := store.Change(DeskChange{ID: "one", Desk: "d", Ops: []DeskOp{box("ot")}}, anything)
	if err != nil {
		t.Fatal(err)
	}
	emptied := DeskChange{ID: "two", Desk: "d", Base: made.Revision(), Ops: []DeskOp{{TakeAway: &TakeAway{Thing: "ot"}}}}
	_, back, err := store.Change(emptied, anything)
	if err != nil {
		t.Fatal(err)
	}
	again, backAgain, err := store.Change(emptied, anything)
	if err != nil || len(again.Things) != 0 {
		t.Fatalf("sent again: %+v, %v", again, err)
	}
	equal(t, "the way back of a change sent twice", backAgain, back)
	if restored, _, err := store.Change(DeskChange{ID: "three", Desk: "d", Ops: back}, anything); err != nil || restored.Revision() != made.Revision() {
		t.Errorf("the desk is not made anew: %+v, %v", restored, err)
	}
}
