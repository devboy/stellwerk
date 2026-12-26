package modulargridcsv

import (
	"cmp"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// Status is what becomes of a module of the file.
type Status string

const (
	Found Status = "found"
	// Unsure has suggestions to choose from, Missing none; both get a plain panel unless one is chosen.
	Unsure  Status = "unsure"
	Missing Status = "missing"
	LeftOut Status = "left-out"
)

func (Status) Values() []Status { return []Status{Found, Unsure, Missing, LeftOut} }

// Item is a module of the file with what is made of it.
type Item struct {
	// Kind is the same for modules that the file describes alike; a choice is made for all of them.
	Kind string `json:"kind"`
	// Row counts from 1 over the rows that are kept, 0 for a module that is left out. XHP is where it begins.
	Row         int            `json:"row"`
	XHP         float64        `json:"xHp"`
	Name        string         `json:"name"`
	Maker       string         `json:"maker"`
	HP          float64        `json:"hp"`
	DepthMM     float64        `json:"depthMm,omitempty"`
	Power       *project.Rails `json:"power,omitempty"`
	Passive     bool           `json:"passive,omitempty"`
	Status      Status         `json:"status"`
	Module      *Candidate     `json:"module,omitempty"`
	Suggestions []Candidate    `json:"suggestions"`
	// Overlaps says that the module lies on one before it, so it goes on the desk.
	Overlaps bool `json:"overlaps,omitempty"`
}

// RowOfSheet is a row as the file has it.
type RowOfSheet struct {
	Format project.RowFormat `json:"format,omitempty"`
}

// Sheet is a file as it is shown before anything is saved.
type Sheet struct {
	Rows int `json:"rows"`
	// Formats says of each row what it takes, from the top.
	Formats  []RowOfSheet `json:"formats"`
	WidestHP float64      `json:"widestHp"`
	Items    []Item       `json:"items"`
}

// oneUnit reports whether the name says that this is a module of 1U, and not something that holds such modules.
func oneUnit(line Line) bool {
	said := words(line.Name)
	return (slices.Contains(said, "1u") || slices.Contains(words(line.Maker), "1u")) &&
		!slices.ContainsFunc(said, func(w string) bool { return w == "adapter" || w == "adaptor" || w == "3u" })
}

// shallowRows are the rows that are known to be of 1U, with their format: those where the known 1U modules are not
// outnumbered by known ones of 3U. The file itself does not say a row's height.
func shallowRows(items []Item) map[int]project.RowFormat {
	known := map[int]map[project.RowFormat]int{}
	for _, item := range items {
		if item.Module == nil {
			continue
		}
		if known[item.Row] == nil {
			known[item.Row] = map[project.RowFormat]int{}
		}
		known[item.Row][item.Module.Format]++
	}
	rows := map[int]project.RowFormat{}
	for row, count := range known {
		best := project.FormatIntellijel
		if count[project.FormatPulpLogic] > count[best] {
			best = project.FormatPulpLogic
		}
		if count[best] > 0 && count[best] >= count[project.Format3U] {
			rows[row] = best
		}
	}
	return rows
}

// Look finds every module of the sheet and lays the rows out. A row of 1U modules of which none is known is no row here.
func Look(lines []Line, m Matcher) Sheet {
	type found struct {
		module      *Candidate
		suggestions []Candidate
	}
	cache := map[string]found{}
	sheet := Sheet{Items: []Item{}}
	small, all := map[float64]int{}, map[float64]int{}
	for _, line := range lines {
		item := Item{
			Kind: makerKey(line.Maker) + "/" + key(line.Name) + "/" + strconv.FormatFloat(line.HP, 'f', -1, 64),
			XHP:  line.Col - 1, Name: line.Name, Maker: line.Maker, HP: line.HP, DepthMM: line.DepthMM, Power: line.Power,
			Passive: line.IsPassive, Row: int(line.Row), Suggestions: []Candidate{},
		}
		match, seen := cache[item.Kind]
		if !seen {
			match.module, match.suggestions = m.Find(line.Maker, line.Name, line.HP)
			cache[item.Kind] = match
		}
		switch {
		case match.module != nil:
			item.Status, item.Module = Found, match.module
		case oneUnit(line):
			item.Status = LeftOut
			small[line.Row]++
		case len(match.suggestions) > 0:
			item.Status, item.Suggestions = Unsure, match.suggestions
		default:
			item.Status = Missing
		}
		all[line.Row]++
		sheet.Items = append(sheet.Items, item)
	}
	formats := shallowRows(sheet.Items)
	// Most of a row being 1U makes it a 1U row, and then nothing else fits into it either.
	gone := []int{}
	for row, n := range small {
		if _, known := formats[int(row)]; !known && 2*n > all[row] {
			gone = append(gone, int(row))
		}
	}
	kept := map[int]project.RowFormat{}
	for i := range sheet.Items {
		item := &sheet.Items[i]
		format, shallow := formats[item.Row]
		// In a row known to be of 1U an unknown module is one too, and gets a plain panel of that height.
		if shallow && item.Status == LeftOut {
			item.Status = Missing
		}
		item.Suggestions = slices.DeleteFunc(item.Suggestions, func(c Candidate) bool { return c.Format != format })
		if item.Status == Unsure && len(item.Suggestions) == 0 {
			item.Status = Missing
		}
		if slices.Contains(gone, item.Row) {
			item.Status, item.Module, item.Suggestions = LeftOut, nil, []Candidate{}
		}
		if item.Status == LeftOut {
			item.Row = 0
			continue
		}
		above := 0
		for _, row := range gone {
			if row < item.Row {
				above++
			}
		}
		item.Row -= above
		if shallow {
			kept[item.Row] = format
		}
		sheet.Rows = max(sheet.Rows, item.Row)
		sheet.WidestHP = max(sheet.WidestHP, math.Ceil(item.XHP+item.HP))
	}
	sheet.Formats = make([]RowOfSheet, sheet.Rows)
	for row, format := range kept {
		sheet.Formats[row-1].Format = format
	}
	slices.SortStableFunc(sheet.Items, func(a, b Item) int { return cmp.Or(cmp.Compare(a.Row, b.Row), cmp.Compare(a.XHP, b.XHP)) })
	row, end := 0, 0.0
	for i := range sheet.Items {
		item := &sheet.Items[i]
		if item.Row == 0 {
			continue
		}
		if item.Row != row {
			row, end = item.Row, 0
		}
		if item.Overlaps = item.XHP < end-sameHP; !item.Overlaps {
			end = item.XHP + item.HP
		}
	}
	return sheet
}

// Choice is the module the user picked for a kind; without an id it stays a plain panel.
type Choice struct {
	DefinitionID string `json:"definitionId,omitempty"`
	Variant      string `json:"variant,omitempty"`
}

const unknownMaker = "Unknown maker"

// panelHeights are those of the plain panels, by the row they stand in.
var panelHeights = map[project.RowFormat]float64{project.Format3U: 128.5, project.FormatIntellijel: project.IntellijelPanelMM, project.FormatPulpLogic: project.PulpLogicPanelMM}

// plain is the panel that stands for a module the library does not have.
func plain(item Item, format project.RowFormat) project.Definition {
	maker := cmp.Or(item.Maker, unknownMaker)
	slug := func(name string) string {
		ascii := strings.Map(func(r rune) rune {
			if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
				return r
			}
			return -1
		}, key(name))
		return cmp.Or(ascii[:min(len(ascii), 40)], "x")
	}
	hp := strings.ReplaceAll(strconv.FormatFloat(item.HP, 'f', -1, 64), ".", "-")
	id := "imported/" + slug(maker) + "." + slug(item.Name) + "." + hp
	if format != project.Format3U {
		id += "." + string(format)
	}
	return project.Definition{
		ID: id, Manufacturer: maker, Model: item.Name, HP: item.HP,
		PanelHeightMM: panelHeights[format], DepthMM: item.DepthMM, Passive: item.Passive, Power: item.Power,
		Description: "A plain panel from your ModularGrid file, as the module is not in the library yet.",
		Ports:       []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}, StandIn: true, Imported: true,
	}
}

// Build puts the modules of a sheet into a case: the sheet's rows of each format into the case's rows of that format, in
// their order from the top. What has no place there goes on the desk. base is the rack it starts from: it keeps the modules of the user's own, and library gives the others.
func Build(sheet Sheet, choices map[string]Choice, into project.Case, base project.Project, library []project.Definition) (project.Project, error) {
	known := map[string]project.Definition{}
	for _, list := range [][]project.Definition{library, base.Definitions} {
		for _, d := range list {
			if !d.StandIn {
				known[d.ID] = d
			}
		}
	}
	p := base
	p.Definitions = slices.DeleteFunc(slices.Clone(base.Definitions), func(d project.Definition) bool { return d.StandIn })
	listed := map[string]bool{}
	for _, d := range p.Definitions {
		listed[d.ID] = true
	}
	// The row of the case that each row of the sheet goes into.
	rows, taken := make([]*project.Row, len(sheet.Formats)), map[project.RowFormat]int{}
	for i, of := range sheet.Formats {
		format := of.Format
		skip := taken[format]
		for j := range into.Rows {
			if into.Rows[j].Format != format {
				continue
			}
			if skip == 0 {
				rows[i] = &into.Rows[j]
				break
			}
			skip--
		}
		taken[format]++
	}
	p.Instances, p.Patch = []project.Instance{}, project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}
	p.Case = into
	p.Case.Placements = []project.Placement{}
	for _, item := range sheet.Items {
		if item.Status == LeftOut {
			continue
		}
		var d project.Definition
		var variant string
		choice, chosen := choices[item.Kind]
		if !chosen && item.Module != nil {
			choice = Choice{item.Module.DefinitionID, item.Module.Variant}
		}
		if choice.DefinitionID != "" {
			var found bool
			if d, found = known[choice.DefinitionID]; !found {
				return p, errors.New("a chosen module is not in the library")
			}
			variant = choice.Variant
		} else {
			d = plain(item, sheet.Formats[item.Row-1].Format)
		}
		if !listed[d.ID] {
			listed[d.ID] = true
			p.Definitions = append(p.Definitions, d)
		}
		id := fmt.Sprintf("module-%d", len(p.Instances)+1)
		instance := project.Instance{ID: id, DefinitionID: d.ID, Variant: variant, Status: project.StatusOffRack, Values: map[string]any{}}
		// A module of another width than the file says must not lie over its neighbour.
		row := rows[item.Row-1]
		fits := !item.Overlaps && row != nil && d.Format() == row.Format && item.XHP+max(item.HP, d.HP) <= row.CapacityHP+sameHP
		if fits {
			for _, other := range p.Case.Placements {
				if other.RowID == row.ID {
					width := widthOf(p, other.InstanceID)
					fits = fits && (item.XHP >= other.XHP+width-sameHP || item.XHP+d.HP <= other.XHP+sameHP)
				}
			}
		}
		if fits {
			instance.Status = project.StatusOwned
			p.Case.Placements = append(p.Case.Placements, project.Placement{InstanceID: id, RowID: row.ID, XHP: item.XHP})
		}
		p.Instances = append(p.Instances, instance)
	}
	return p, nil
}

func widthOf(p project.Project, instanceID string) float64 {
	for _, i := range p.Instances {
		if i.ID == instanceID {
			for _, d := range p.Definitions {
				if d.ID == i.DefinitionID {
					return d.HP
				}
			}
		}
	}
	return 0
}

// Upgrade is a plain panel of an import that the library now has.
type Upgrade struct {
	StandInID  string             `json:"standInId"`
	Variant    string             `json:"variant,omitempty"`
	Definition project.Definition `json:"definition"`
}

// Upgrades finds the plain panels that can become the module. One with a cable, which only another program can have
// given it, is left alone.
func Upgrades(p project.Project, m Matcher, library []project.Definition) []Upgrade {
	cabled := map[string]bool{}
	for _, c := range p.Patch.Connections {
		cabled[c.From.InstanceID], cabled[c.To.InstanceID] = true, true
	}
	upgrades := []Upgrade{}
	for _, d := range p.Definitions {
		if !d.StandIn || !d.Imported || slices.ContainsFunc(p.Instances, func(i project.Instance) bool { return i.DefinitionID == d.ID && cabled[i.ID] }) {
			continue
		}
		maker := d.Manufacturer
		if maker == unknownMaker {
			maker = ""
		}
		found, _ := m.Find(maker, d.Model, d.HP)
		if found == nil {
			continue
		}
		at := slices.IndexFunc(library, func(real project.Definition) bool { return real.ID == found.DefinitionID && !real.StandIn })
		// A panel of another height would not stay in its row.
		if at >= 0 && library[at].Format() == d.Format() {
			upgrades = append(upgrades, Upgrade{StandInID: d.ID, Variant: found.Variant, Definition: library[at]})
		}
	}
	return upgrades
}
