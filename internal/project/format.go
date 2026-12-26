package project

import (
	"math"
	"slices"
)

// RowFormat is the panel height a row takes: 3U, or one of the two kinds of 1U, which don't fit each other's rows.
type RowFormat string

const (
	Format3U         RowFormat = ""
	FormatIntellijel RowFormat = "1u-intellijel"
	FormatPulpLogic  RowFormat = "1u-pulplogic"
)

func (RowFormat) Values() []RowFormat { return []RowFormat{FormatIntellijel, FormatPulpLogic} }

// The panels of 1U (Intellijel's measured from front pictures, see CONTRIBUTING.md), and the pitch of a row of 3U and of 1U.
const (
	IntellijelPanelMM = 39.65
	PulpLogicPanelMM  = 43.18
	PitchMM           = 133.35
	ShallowPitchMM    = 44.45
)

// PanelFormatNames are the words the user reads for each format.
var PanelFormatNames = map[RowFormat]string{Format3U: "3U", FormatIntellijel: "Intellijel 1U", FormatPulpLogic: "Pulp Logic 1U"}

// Format is the kind of row the module goes into. Its panel height says it: no two formats share one.
func (d Definition) Format() RowFormat {
	const tolerance = 0.5
	switch {
	case math.Abs(d.PanelHeightMM-IntellijelPanelMM) < tolerance:
		return FormatIntellijel
	case math.Abs(d.PanelHeightMM-PulpLogicPanelMM) < tolerance:
		return FormatPulpLogic
	}
	return Format3U
}

// NeedsNewerFormat says whether an older Stellwerk can't read a rack in this case: it has 1U rows, or is a skiff. A
// link and a file with such a rack say so, and an old version asks for a reload instead of calling them broken.
func (c Case) NeedsNewerFormat() bool {
	return c.Body == BodySkiff || slices.ContainsFunc(c.Rows, func(r Row) bool { return r.Format != Format3U })
}
