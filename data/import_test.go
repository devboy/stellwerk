package data

import (
	"bytes"
	"encoding/csv"
	"strconv"
	"testing"

	makers "github.com/devboy/stellwerk/data/library"
	"github.com/devboy/stellwerk/internal/modulargridcsv"
	"github.com/devboy/stellwerk/internal/project"
)

// listing is a module as a ModularGrid export may name it, and the module it is; none where it must stay a question.
type listing struct {
	makers []string
	name   string
	hp     float64
	module string
}

// Modules that are designed, made or given a faceplate by another are listed under that one too.
var listedUnderOthers = []listing{
	{hexinverter, "Mutant Hihats", 13, "erica-synths/mutant-hihats"},
	{hexinverter, "Mutant Hi-Hats", 13, "erica-synths/mutant-hihats"},
	{hexinverter, "Mutant Bassdrum", 13, "erica-synths/mutant-bassdrum"},
	{hexinverter, "Mutant Brain", 8, "erica-synths/mutant-brain"},
	{hexinverter, "Mindphaser", 30, "erica-synths/mindphaser"},
	{hexinverter, "Mutant BD9", 13, "erica-synths/mutant-bd9"},
	{hexinverter, "Mutant Clap", 13, "erica-synths/mutant-clap"},
	{soundhack, "Echophon", 20, "make-noise/echophon"},
	{soundhack, "Erbe-Verb", 20, "make-noise/erbe-verb"},
	{soundhack, "Mimeophon", 16, "make-noise/mimeophon"},
	{soundhack, "Morphagene", 20, "make-noise/morphagene"},
	{soundhack, "Phonogene", 20, "make-noise/phonogene"},
	{soundhack, "Spectraphon", 34, "make-noise/spectraphon"},
	{soundhack, "Telharmonic", 14, "make-noise/telharmonic"},
	{[]string{"Grayscale"}, "MATHS", 20, "make-noise/maths"},
	{steadyStateFate, "RND STEP", 4, "divkid/rnd-step"},
	// Another's name is good for what they had a hand in, and for nothing else of the maker.
	{hexinverter, "Black VCO", 10, ""},
	{[]string{"soundhack"}, "MATHS", 20, ""},
	{[]string{"Grayscale"}, "Echophon", 20, ""},
	{steadyStateFate, "Ochd", 4, ""},
}

var (
	hexinverter     = []string{"Hexinverter", "Hexinverter Électronique"}
	soundhack       = []string{"soundhack", "Make Noise/soundhack"}
	steadyStateFate = []string{"SSF", "Steady State Fate"}
)

// sheetOf is a ModularGrid export with a row for every maker of every listing, and the module expected of each row.
func sheetOf(t *testing.T, listings []listing) (sheet []byte, expected []string) {
	t.Helper()
	var b bytes.Buffer
	w := csv.NewWriter(&b)
	write := func(record ...string) {
		if err := w.Write(record); err != nil {
			t.Fatal(err)
		}
	}
	write("ModulesRack.row", "ModulesRack.col", "Module.name", "Module.te", "Module.Vendor.name")
	for _, l := range listings {
		for _, maker := range l.makers {
			expected = append(expected, l.module)
			write(strconv.Itoa(len(expected)), "1", l.name, strconv.FormatFloat(l.hp, 'f', -1, 64), maker)
		}
	}
	w.Flush()
	return b.Bytes(), expected
}

func TestImportFindsModulesUnderOtherMakers(t *testing.T) {
	modules, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	// The app recognises modules by what the index of the library says of them.
	entries, err := modules.Index()
	if err != nil {
		t.Fatal(err)
	}
	outlines := make([]project.Definition, len(entries))
	for i, e := range entries {
		outlines[i] = e.Outline()
	}
	sheet, expected := sheetOf(t, listedUnderOthers)
	lines, err := modulargridcsv.Read(sheet)
	if err != nil {
		t.Fatal(err)
	}
	items := modulargridcsv.Look(lines, modulargridcsv.NewMatcher(modulargridcsv.KnownModules(outlines), makers.Aliases)).Items
	if len(items) != len(expected) {
		t.Fatalf("%d of %d rows are kept", len(items), len(expected))
	}
	for i, item := range items {
		found := ""
		if item.Module != nil {
			found = item.Module.DefinitionID
		}
		if found != expected[i] {
			t.Errorf("%s %s: want %q, got %q, suggestions %+v", item.Maker, item.Name, expected[i], found, item.Suggestions)
		}
	}
}
