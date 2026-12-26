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
}

// KnownModules are the modules that can be recognised, stand-ins left out. The first one of an id counts.
func KnownModules(lists ...[]project.Definition) []Known {
	known, seen := []Known{}, map[string]bool{}
	for _, list := range lists {
		for _, d := range list {
			if !d.StandIn && !seen[d.ID] {
				seen[d.ID] = true
				known = append(known, Known{ID: d.ID, Maker: d.Manufacturer, Model: d.Model, HP: d.HP, Format: d.Format(), Variants: d.Variants, Aliases: d.Aliases})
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
}

// Matcher finds the modules of a file among the known ones.
type Matcher struct {
	entries []entry
	// makers maps every spelling of a maker to one.
	makers map[string]string
}

type entry struct {
	Known
	maker string
	names []string
	words []string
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
		e := entry{Known: k, maker: m.maker(k.Maker), words: words(k.Model)}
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

func candidate(e entry, variant string) Candidate {
	return Candidate{DefinitionID: e.ID, Variant: variant, Maker: e.Maker, Model: e.Model, HP: e.HP, Format: e.Format}
}

const (
	sameHP         = 0.01
	maxSuggestions = 5
)

// Find gives the module if there is no doubt about it, and otherwise what it may be, the likeliest first.
func (m Matcher) Find(maker, name string, hp float64) (found *Candidate, suggestions []Candidate) {
	base, brackets := unbracketed(name)
	whole, short, from := key(name), key(base), m.maker(maker)
	exact := []entry{}
	for _, e := range m.entries {
		if e.maker == from && (slices.Contains(e.names, whole) || short != "" && slices.Contains(e.names, short)) {
			exact = append(exact, e)
		}
	}
	// A name in full, brackets and all, is more telling than one without them.
	if full := slices.DeleteFunc(slices.Clone(exact), func(e entry) bool { return key(e.Model) != whole }); len(full) > 0 {
		exact = full
	}
	if len(exact) == 1 && math.Abs(exact[0].HP-hp) < sameHP {
		if variant, sure := faceplate(exact[0], brackets); sure {
			c := candidate(exact[0], variant)
			return &c, nil
		}
	}
	return nil, m.suggest(from, maker == "", short, words(base), brackets, hp)
}

// faceplate is the variant the brackets name. They are not sure if they say something else than a look.
func faceplate(e entry, brackets []string) (variant string, sure bool) {
	// What any of its names has in brackets is part of what it is called.
	own := []string{}
	for _, name := range append([]string{e.Model}, e.Aliases...) {
		_, inside := unbracketed(name)
		own = append(own, inside...)
	}
	for _, bracket := range brackets {
		asked := lookKey(bracket)
		at := slices.IndexFunc(e.Variants, func(v project.Variant) bool { return lookKey(v.Name) == asked || lookKey(v.ID) == asked })
		switch {
		case at >= 0:
			variant = e.Variants[at].ID
		case slices.ContainsFunc(own, func(o string) bool { return key(o) == key(bracket) }), aboutLooks(bracket):
		default:
			return "", false
		}
	}
	return variant, true
}

// suggest ranks the modules by how much of the name, the maker and the width agree.
func (m Matcher) suggest(maker string, unnamed bool, short string, asked, brackets []string, hp float64) []Candidate {
	type ranked struct {
		Candidate
		score float64
	}
	all := []ranked{}
	for _, e := range m.entries {
		likeness := 0.0
		for _, name := range e.names {
			switch {
			case name == short:
				likeness = 1
			case len(name) > 2 && len(short) > 2 && (strings.Contains(name, short) || strings.Contains(short, name)):
				likeness = max(likeness, 0.6)
			}
		}
		common := 0
		for _, word := range asked {
			if slices.Contains(e.words, word) {
				common++
			}
		}
		if total := len(asked) + len(e.words) - common; total > 0 {
			likeness = max(likeness, float64(common)/float64(total))
		}
		sameMaker := !unnamed && e.maker == maker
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
		variant, _ := faceplate(e, brackets)
		all = append(all, ranked{candidate(e, variant), score})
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
