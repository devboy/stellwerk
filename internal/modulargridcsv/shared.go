package modulargridcsv

import (
	"fmt"
	"slices"
	"strings"
)

// Sharing are modules that are meant to go by the same names, and why.
type Sharing struct {
	Why     string   `json:"why"`
	Names   []string `json:"names"`
	Modules []string `json:"modules"`
}

// CheckAliases says which of the other names of modules lead the import to a second module without a stated reason,
// and which stated sharing no longer holds. Names are compared as the import compares them.
func CheckAliases(known []Known, stated []Sharing) []string {
	m := NewMatcher(known, nil)
	holders := map[string][]string{}
	for _, e := range m.entries {
		for _, name := range e.names {
			if name != "" && !slices.Contains(holders[name], e.ID) {
				holders[name] = append(holders[name], e.ID)
			}
		}
	}
	// The shared names, each as one of the aliases spells it.
	shared := map[string]string{}
	for _, e := range m.entries {
		for _, alias := range e.Aliases {
			base, _ := unbracketed(alias)
			for _, name := range []string{base, alias} {
				if len(holders[key(name)]) > 1 {
					shared[key(name)] = name
				}
			}
		}
	}
	problems := []string{}
	for k, name := range shared {
		if !slices.ContainsFunc(stated, func(s Sharing) bool {
			return s.Why != "" && slices.ContainsFunc(s.Names, func(n string) bool { return key(n) == k }) &&
				!slices.ContainsFunc(holders[k], func(id string) bool { return !slices.Contains(s.Modules, id) })
		}) {
			problems = append(problems, fmt.Sprintf("%q leads to %s: take it out of the aliases where it is wrong, or, if they are meant to share it, list the name and these modules with the reason", name, strings.Join(holders[k], ", ")))
		}
	}
	for _, s := range stated {
		used := map[string]bool{}
		for _, name := range s.Names {
			if _, found := shared[key(name)]; !found {
				problems = append(problems, fmt.Sprintf("%q is listed as shared, but no alias shares it: take it off the list", name))
				continue
			}
			for _, id := range holders[key(name)] {
				used[id] = true
			}
		}
		for _, id := range s.Modules {
			if !used[id] {
				problems = append(problems, fmt.Sprintf("%s is listed for %s, but shares none of these names: take it off the list", id, strings.Join(s.Names, ", ")))
			}
		}
	}
	slices.Sort(problems)
	return problems
}
