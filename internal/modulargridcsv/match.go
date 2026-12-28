package modulargridcsv

import (
	"cmp"
	"math"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// Known is a module as far as it takes to recognise it.
type Known struct {
	ID, Maker, Model string
	HP               float64
	Format           project.RowFormat
	Variants         []project.Variant
	Aliases          []string
	// CoMakers are those a file may list the module under besides its Maker.
	CoMakers []string
}

// KnownModules are the modules that can be recognised, stand-ins left out. The first one of an id counts.
func KnownModules(lists ...[]project.Definition) []Known {
	known, seen := []Known{}, map[string]bool{}
	for _, list := range lists {
		for _, d := range list {
			if !d.StandIn && !seen[d.ID] {
				seen[d.ID] = true
				known = append(known, Known{ID: d.ID, Maker: d.Manufacturer, Model: d.Model, HP: d.HP, Format: d.Format(), Variants: d.Variants, Aliases: d.Aliases, CoMakers: d.CoMakers})
			}
		}
	}
	return known
}

// Candidate is a module that the one of the file may be.
type Candidate struct {
	DefinitionID string  `json:"definitionId"`
	Variant      string  `json:"variant,omitempty"`
	Maker        string  `json:"maker"`
	Model        string  `json:"model"`
	HP           float64 `json:"hp"`
	// Format is the kind of row the module goes into.
	Format project.RowFormat `json:"format,omitempty"`
	// AskedLook is the faceplate the file names where the module has none like it. Looks are then the names of those it
	// has, none where it has one that nobody named.
	AskedLook string   `json:"askedLook,omitempty"`
	Looks     []string `json:"looks,omitempty"`
}

// Matcher finds the modules of a file among the known ones.
type Matcher struct {
	entries []entry
	// makers maps every spelling of a maker to one.
	makers map[string]string
}

type entry struct {
	Known
	// makers are whom a file may list the module under: its maker, its co-makers and those of its faceplates.
	makers []string
	names  []string
	words  []string
}

// NewMatcher takes the other names of makers under the name the library uses.
func NewMatcher(known []Known, makerAliases map[string][]string) Matcher {
	m := Matcher{makers: map[string]string{}}
	for name, aliases := range makerAliases {
		for _, alias := range aliases {
			m.makers[makerKey(alias)] = makerKey(name)
		}
	}
	for _, k := range known {
		e := entry{Known: k, makers: []string{m.maker(k.Maker)}, words: words(k.Model)}
		for _, maker := range k.CoMakers {
			e.makers = append(e.makers, m.maker(maker))
		}
		for _, v := range k.Variants {
			if v.PanelMaker != "" {
				e.makers = append(e.makers, m.maker(v.PanelMaker))
			}
		}
		for _, name := range append([]string{k.Model}, k.Aliases...) {
			base, _ := unbracketed(name)
			e.names = append(e.names, key(name), key(base))
			// Some list a module with its maker's name in front.
			e.names = append(e.names, key(k.Maker+" "+base))
		}
		m.entries = append(m.entries, e)
	}
	return m
}

func (m Matcher) maker(name string) string {
	k := makerKey(name)
	if one, found := m.makers[k]; found {
		return one
	}
	return k
}

func candidate(e entry, l look) Candidate {
	c := Candidate{DefinitionID: e.ID, Variant: l.variant, Maker: e.Maker, Model: e.Model, HP: e.HP, Format: e.Format, AskedLook: l.unmet}
	if l.unmet != "" {
		for _, v := range e.Variants {
			c.Looks = append(c.Looks, v.Name)
		}
	}
	return c
}

const (
	sameHP         = 0.01
	maxSuggestions = 5
)

// Find gives the module if there is no doubt about it, and otherwise what it may be, the likeliest first.
func (m Matcher) Find(maker, name string, hp float64) (found *Candidate, suggestions []Candidate) {
	n, from := readName(name), m.maker(maker)
	exact := m.called(from, n.isNamed)
	if len(exact) == 0 {
		exact = m.called(from, func(e entry) bool { return len(n.trailing(e)) > 0 })
	}
	// A name in full, brackets and all, is more telling than one without them.
	if full := slices.DeleteFunc(slices.Clone(exact), func(e entry) bool { return key(e.Model) != n.whole }); len(full) > 0 {
		exact = full
	}
	if len(exact) == 1 && math.Abs(exact[0].HP-hp) < sameHP {
		if look := faceplate(exact[0], n.looks(exact[0])); look.sure {
			c := candidate(exact[0], look)
			return &c, nil
		}
	}
	return nil, m.suggest(from, maker == "", n, hp)
}

// called are the modules of a maker that go by the name.
func (m Matcher) called(maker string, by func(entry) bool) []entry {
	all := []entry{}
	for _, e := range m.entries {
		if slices.Contains(e.makers, maker) && by(e) {
			all = append(all, e)
		}
	}
	return all
}

// suggest ranks the modules by how much of the name, the maker and the width agree.
func (m Matcher) suggest(maker string, unnamed bool, n name, hp float64) []Candidate {
	type ranked struct {
		Candidate
		score float64
	}
	all := []ranked{}
	for _, e := range m.entries {
		likeness := 0.0
		for _, name := range e.names {
			switch {
			case name == n.short:
				likeness = 1
			case len(name) > 2 && len(n.short) > 2 && (strings.Contains(name, n.short) || strings.Contains(n.short, name)):
				likeness = max(likeness, 0.6)
			}
		}
		common := 0
		for _, word := range n.words {
			if slices.Contains(e.words, word) {
				common++
			}
		}
		if total := len(n.words) + len(e.words) - common; total > 0 {
			likeness = max(likeness, float64(common)/float64(total))
		}
		sameMaker := !unnamed && slices.Contains(e.makers, maker)
		if likeness < 0.3 && !(sameMaker && likeness > 0) {
			continue
		}
		score := likeness
		if sameMaker {
			score++
		} else if !unnamed && likeness < 1 {
			continue
		}
		if math.Abs(e.HP-hp) < sameHP {
			score += 0.25
		}
		all = append(all, ranked{candidate(e, faceplate(e, n.looks(e))), score})
	}
	slices.SortStableFunc(all, func(a, b ranked) int {
		return cmp.Or(cmp.Compare(b.score, a.score), strings.Compare(a.DefinitionID, b.DefinitionID))
	})
	list := []Candidate{}
	for _, r := range all[:min(len(all), maxSuggestions)] {
		list = append(list, r.Candidate)
	}
	return list
}
