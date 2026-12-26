package modulargridcsv_test

import (
	"testing"

	makers "github.com/devboy/stellwerk/data/library"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

func module(id, maker, model string, hp float64) project.Definition {
	return project.Definition{ID: id, Manufacturer: maker, Model: model, HP: hp}
}

func TestFind(t *testing.T) {
	maths := module("make-noise/maths", "Make Noise", "MATHS", 20)
	maths.Variants = []project.Variant{{ID: "black", Name: "Black panel"}, {ID: "silver", Name: "Silver"}}
	old := module("mutable/ripples-old", "Mutable Instruments", "Ripples", 8)
	ripples := module("mutable/ripples", "Mutable Instruments", "Ripples (2020)", 8)
	uoc := module("sylph/uo-c", "Sylph Modular", "uO_c (micro Ornament & Crime)", 8)
	uoc.Aliases = []string{"Ornament & Crime"}
	scope := module("intellijel/zeroscope-1u", "Intellijel", "Zeroscope 1U", 16)
	scope.Aliases = []string{"Zeroscope (with vpme.de)"}
	library := []project.Definition{
		maths, old, ripples, uoc, scope,
		module("flame/uqmcv", "Flame", "µQMCV", 5),
		module("wmd/4tten", "WMD", "4tten", 4),
		module("intellijel/dixie", "Intellijel", "Dixie II+", 8),
		module("eowave/tempete", "Eowave", "Tempête Magnétique", 22),
		module("ime/honda", "Industrial Music Electronics", "Piston Honda Mark III", 17),
		module("make-noise/sto", "Make Noise", "STO", 8),
	}
	m := modulargridcsv.NewMatcher(modulargridcsv.KnownModules(library), makers.Aliases)
	for _, c := range []struct {
		maker, name string
		hp          float64
		id, variant string
	}{
		{"Flame", "uQMCV", 5, "flame/uqmcv", ""},
		{"Flame", "μQMCV", 5, "flame/uqmcv", ""},
		{"make noise music", "Maths", 20, "make-noise/maths", ""},
		{"Make Noise", "MATHS (black panel)", 20, "make-noise/maths", "black"},
		{"Make Noise", "MATHS (white knobs)", 20, "make-noise/maths", ""},
		{"Make Noise", "Maths (Silver)", 20, "make-noise/maths", "silver"},
		{"Mutable Instruments", "Ripples (2020)", 8, "mutable/ripples", ""},
		{"Intellijel Designs Inc.", "Dixie 2+", 8, "intellijel/dixie", ""},
		{"Eowave", "Tempete Magnetique", 22, "eowave/tempete", ""},
		{"The Harvestman", "Piston Honda mkIII", 17, "ime/honda", ""},
		{"Harvestman", "Piston Honda Mark 3", 17, "ime/honda", ""},
		{"After Later", "Ornament & Crime", 8, "", ""},
		{"Sylph", "uO_c", 8, "sylph/uo-c", ""},
		{"Sylph Modular", "Ornament and Crime", 8, "sylph/uo-c", ""},
		{"Intellijel", "Zeroscope (with vpme.de)", 16, "intellijel/zeroscope-1u", ""},
		// HP that differs, a missing maker and a bracket that says more than a look are questions.
		{"Make Noise", "STO", 10, "", ""},
		{"", "STO", 8, "", ""},
		{"Make Noise", "STO (first run)", 8, "", ""},
		{"Make Noise", "ST", 8, "", ""},
	} {
		found, suggestions := m.Find(c.maker, c.name, c.hp)
		switch {
		case c.id == "" && found != nil:
			t.Errorf("%s %s: guessed %s", c.maker, c.name, found.DefinitionID)
		case c.id != "" && (found == nil || found.DefinitionID != c.id || found.Variant != c.variant):
			t.Errorf("%s %s: want %s %s, got %+v, suggestions %+v", c.maker, c.name, c.id, c.variant, found, suggestions)
		}
	}
	for _, c := range []struct{ maker, name, first string }{
		{"Make Noise", "STO (first run)", "make-noise/sto"},
		{"", "STO", "make-noise/sto"},
		{"Make Noise", "Maths 2", "make-noise/maths"},
	} {
		if _, s := m.Find(c.maker, c.name, 8); len(s) == 0 || s[0].DefinitionID != c.first {
			t.Errorf("%s %s: suggestions %+v", c.maker, c.name, s)
		}
	}
}
