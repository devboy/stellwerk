package project

import (
	"fmt"
	"slices"
)

// Note is a white key of the piano.
type Note string

func (Note) Values() []Note { return []Note{"C", "D", "E", "F", "G", "A", "B"} }

const (
	minKeys, maxKeys = 5, 128
	// The width a white key takes, from the smallest toy to more than a grand piano.
	minKeyMM, maxKeyMM = 6, 30
	maxHangMM          = 40
	maxKeyRiseMM       = 40
)

// whites counts the white keys, or gives 0 where the last key would be a black one.
func (k Keyboard) whites() int {
	notes := k.First.Values()
	count := 0
	for at, left := slices.Index(notes, k.First), k.Keys; left > 0; at++ {
		count++
		left--
		if note := notes[at%len(notes)]; note != "E" && note != "B" && left > 0 {
			if left--; left == 0 {
				return 0
			}
		}
	}
	return count
}

// Hang is how far the white keys reach over the lower edge of a panel this high.
func (k Keyboard) Hang(heightMM float64) float64 { return max(0, k.Y+k.WhiteMM-heightMM) }

// validKeyboard checks that the keys are those of a piano and lie on the panel, but for the ends that may hang over it.
func validKeyboard(d Definition) error {
	k := d.Keyboard
	if k == nil {
		return nil
	}
	if !slices.Contains(k.First.Values(), k.First) || k.Keys < minKeys || k.Keys > maxKeys || k.whites() == 0 {
		return fmt.Errorf("the keyboard of %s does not begin and end with a white key, or not with one of %d to %d", d.ID, minKeys, maxKeys)
	}
	if each := k.WidthMM / float64(k.whites()); !(each >= minKeyMM && each <= maxKeyMM) {
		return fmt.Errorf("the white keys of %s are %.1f mm wide: check their number and the width", d.ID, each)
	}
	if !onPanel(d, k.X, k.Y) || !onPanel(d, k.X+k.WidthMM, k.Y+k.BlackMM) || !(k.BlackMM > 0 && k.BlackMM < k.WhiteMM) || !(k.Hang(d.PanelHeightMM) <= maxHangMM) {
		return fmt.Errorf("the keyboard of %s does not fit on it", d.ID)
	}
	if !(k.RiseMM >= 0 && k.RiseMM <= maxKeyRiseMM) || !optionalColor(k.WhiteColor) || !optionalColor(k.BlackColor) {
		return fmt.Errorf("invalid keyboard on %s", d.ID)
	}
	return nil
}
