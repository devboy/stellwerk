package project

import "testing"

func TestAKeyboardBeginsAndEndsWithAWhiteKeyAndFits(t *testing.T) {
	good := Keyboard{First: "F", Keys: 37, X: 20, Y: 100, WidthMM: 22 * 23.5, WhiteMM: 140, BlackMM: 90}
	with := func(change func(*Keyboard)) Definition {
		d := hardwareModule()
		d.HP, d.PanelHeightMM = 120, 230
		k := good
		change(&k)
		d.Keyboard = &k
		return d
	}
	// Its white keys hang over the edge by 10 mm.
	if err := ValidateDefinition(with(func(*Keyboard) {})); err != nil {
		t.Error(err)
	}
	for says, change := range map[string]func(*Keyboard){
		"a black key first":        func(k *Keyboard) { k.First = "F#" },
		"a black key last":         func(k *Keyboard) { k.Keys = 35 },
		"too many for the width":   func(k *Keyboard) { k.WidthMM = 100 },
		"beside the panel":         func(k *Keyboard) { k.X = 200 },
		"black keys over the edge": func(k *Keyboard) { k.Y = 145 },
		"far over the edge":        func(k *Keyboard) { k.WhiteMM = 200 },
		"longer black keys":        func(k *Keyboard) { k.BlackMM = 141; k.Y = 60 },
		"no length":                func(k *Keyboard) { k.BlackMM = 0 },
		"a named colour":           func(k *Keyboard) { k.WhiteColor = "ivory" },
	} {
		if ValidateDefinition(with(change)) == nil {
			t.Errorf("a keyboard was taken: %s", says)
		}
	}
}
