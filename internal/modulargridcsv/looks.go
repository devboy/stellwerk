package modulargridcsv

import (
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/project"
)

// A file has no column for the faceplate. Who listed the module wrote it into its name, in brackets or at the end.

// name is a module's name as the file has it.
type name struct {
	whole, short string
	// words are those outside of brackets.
	words, brackets []string
}

func readName(text string) name {
	base, brackets := unbracketed(text)
	return name{whole: key(text), short: key(base), words: words(base), brackets: brackets}
}

func (n name) isNamed(e entry) bool {
	return slices.Contains(e.names, n.whole) || n.short != "" && slices.Contains(e.names, n.short)
}

// trailing are the words at the end that name a faceplate of the module, after one of its names.
func (n name) trailing(e entry) []string {
	if n.short == key(e.Model) {
		return nil
	}
	for at := len(n.words) - 1; at > 0; at-- {
		rest := n.words[at:]
		if slices.Contains(e.names, strings.Join(n.words[:at], "")) && (hasColour(rest) && aboutLooks(rest) || variantOf(e, rest) >= 0) {
			return rest
		}
	}
	return nil
}

// looks are what the name says about the faceplate of this module, each in its words.
func (n name) looks(e entry) [][]string {
	all := [][]string{}
	for _, bracket := range n.brackets {
		all = append(all, words(bracket))
	}
	if rest := n.trailing(e); rest != nil {
		all = append(all, rest)
	}
	return all
}

var colours = map[string]bool{
	"aluminium": true, "black": true, "gold": true, "grey": true, "natural": true, "silver": true, "white": true,
}

// lookWords are about looks and nothing else, besides the colours.
var lookWords = map[string]bool{"knob": true, "knobs": true}

// sameLook are words for one colour, and how two of them are shortened.
var sameLook = map[string][]string{"aluminum": {"aluminium"}, "gray": {"grey"}, "bw": {"black", "white"}}

// lookOf are the words that are particular about a faceplate.
func lookOf(words []string) []string {
	if slices.Equal(words, []string{"b", "w"}) {
		words = []string{"bw"}
	}
	kept := []string{}
	for _, word := range words {
		if same, found := sameLook[word]; found {
			kept = append(kept, same...)
		} else if word != "panel" && word != "faceplate" && word != "face" && word != "edition" && word != "and" {
			kept = append(kept, word)
		}
	}
	return kept
}

func hasColour(words []string) bool {
	return slices.ContainsFunc(lookOf(words), func(word string) bool { return colours[word] })
}

func aboutLooks(words []string) bool {
	return !slices.ContainsFunc(lookOf(words), func(word string) bool { return !colours[word] && !lookWords[word] })
}

// variantOf is where the module has this faceplate among its own, or -1.
func variantOf(e entry, asked []string) int {
	of := func(words []string) string { return strings.Join(lookOf(words), "") }
	wanted := of(asked)
	if wanted == "" {
		return -1
	}
	return slices.IndexFunc(e.Variants, func(v project.Variant) bool { return of(words(v.Name)) == wanted || of(words(v.ID)) == wanted })
}

// look is the faceplate a file means.
type look struct {
	variant string
	// unmet is one that is asked for and that the module does not have.
	unmet string
	// sure is false if what stands in brackets is about something else than looks.
	sure bool
}

func faceplate(e entry, asked [][]string) look {
	// What any of its names has in brackets is part of what it is called.
	own := []string{}
	for _, name := range append([]string{e.Model}, e.Aliases...) {
		_, inside := unbracketed(name)
		for _, bracket := range inside {
			own = append(own, key(bracket))
		}
	}
	found := look{sure: true}
	for _, words := range asked {
		at := variantOf(e, words)
		switch {
		case at >= 0:
			found.variant = e.Variants[at].ID
		case slices.Contains(own, strings.Join(words, "")):
		case !aboutLooks(words):
			return look{}
		case hasColour(words):
			found.unmet = strings.Join(lookOf(words), " ")
		}
	}
	return found
}
