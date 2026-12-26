package modulargridcsv

import (
	"regexp"
	"strings"
	"unicode"
)

// Names are compared as ModularGrid, the library and makers themselves write them, which differs in more than spelling.

var folded = strings.NewReplacer(
	"µ", "u", "μ", "u", "²", "2", "³", "3", "&", " and ", "+", " plus ", "'", "", "’", "",
	"ß", "ss", "ø", "o", "ł", "l", "æ", "ae", "œ", "oe",
	"à", "a", "á", "a", "â", "a", "ã", "a", "ä", "a", "å", "a", "ą", "a",
	"ç", "c", "ć", "c", "č", "c", "è", "e", "é", "e", "ê", "e", "ë", "e", "ę", "e", "ě", "e",
	"ì", "i", "í", "i", "î", "i", "ï", "i", "ñ", "n", "ń", "n",
	"ò", "o", "ó", "o", "ô", "o", "õ", "o", "ö", "o",
	"ù", "u", "ú", "u", "û", "u", "ü", "u", "ý", "y", "ż", "z", "ź", "z", "ž", "z", "ś", "s", "š", "s", "ř", "r",
)

var roman = map[string]string{"ii": "2", "iii": "3", "iv": "4", "vi": "6", "vii": "7", "viii": "8", "ix": "9"}

var mark = regexp.MustCompile(`^(mk|mark)(ii|iii|iv|\d*)$`)

// words are the parts of a name in one spelling.
func words(name string) []string {
	parts := strings.FieldsFunc(folded.Replace(strings.ToLower(name)), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	for i, word := range parts {
		if m := mark.FindStringSubmatch(word); m != nil {
			parts[i] = "mk"
			word = m[2]
			if word == "" {
				continue
			}
			if arabic, found := roman[word]; found {
				word = arabic
			}
			parts[i] += word
		} else if arabic, found := roman[word]; found {
			parts[i] = arabic
		}
	}
	return parts
}

// key is a name without anything that two writers of it might do differently.
func key(name string) string { return strings.Join(words(name), "") }

// generic are the words that makers add to their name and others leave out.
var generic = map[string]bool{
	"and": true, "audio": true, "co": true, "company": true, "designs": true, "devices": true, "electronics": true,
	"engineering": true, "gmbh": true, "inc": true, "instruments": true, "llc": true, "ltd": true, "modular": true,
	"music": true, "synth": true, "synths": true, "synthesizers": true, "synthesisers": true, "system": true,
	"systems": true, "the": true,
}

func makerKey(name string) string {
	all := words(name)
	kept := []string{}
	for _, word := range all {
		if !generic[word] {
			kept = append(kept, word)
		}
	}
	if len(kept) == 0 {
		kept = all
	}
	return strings.Join(kept, "")
}

var bracketed = regexp.MustCompile(`[(\[]([^)\]]*)[)\]]`)

// unbracketed is a name without what stands in brackets, and what stands there.
func unbracketed(name string) (string, []string) {
	inside := []string{}
	for _, m := range bracketed.FindAllStringSubmatch(name, -1) {
		inside = append(inside, m[1])
	}
	return strings.TrimSpace(bracketed.ReplaceAllString(name, " ")), inside
}

// lookWords say that a bracket is about the faceplate and nothing else.
var lookWords = map[string]bool{
	"aluminium": true, "aluminum": true, "black": true, "edition": true, "face": true, "faceplate": true, "gold": true,
	"grey": true, "gray": true, "knob": true, "knobs": true, "natural": true, "panel": true, "silver": true, "white": true,
}

// lookKey names a faceplate by what is particular about it.
func lookKey(name string) string {
	kept := []string{}
	for _, word := range words(name) {
		if word != "panel" && word != "faceplate" && word != "face" && word != "edition" {
			kept = append(kept, word)
		}
	}
	return strings.Join(kept, "")
}

func aboutLooks(bracket string) bool {
	for _, word := range words(bracket) {
		if !lookWords[word] {
			return false
		}
	}
	return true
}
