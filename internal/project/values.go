package project

import (
	"fmt"
	"math"
)

func hasControl(d Definition, key string) bool {
	for _, c := range d.Controls {
		if c.ID == key {
			return true
		}
	}
	return false
}

// ValidateControlValue validates a saved control value against its descriptor.
func ValidateControlValue(c Control, value any) error {
	if c.PhysicalType != TypeRotarySelector {
		if controlValueValid(c, value) {
			return nil
		}
		return fmt.Errorf("invalid control value")
	}
	if !validDetents(c) {
		return fmt.Errorf("invalid rotary-selector descriptor")
	}
	var n float64
	switch v := value.(type) {
	case float64:
		n = v
	case int:
		n = float64(v)
	case int64:
		n = float64(v)
	default:
		return fmt.Errorf("rotary-selector value must be numeric")
	}
	if !finite(n) {
		return fmt.Errorf("rotary-selector value outside range")
	}
	rangeEps := 1e-9 * math.Max(1, math.Max(math.Abs(n), math.Max(math.Abs(*c.Min), math.Abs(*c.Max))))
	if n < *c.Min-rangeEps || n > *c.Max+rangeEps {
		return fmt.Errorf("rotary-selector value outside range")
	}
	q := (n - *c.Min) / *c.Step
	if math.Abs(q-math.Round(q)) > 1e-9*math.Max(1, math.Abs(q)) {
		return fmt.Errorf("rotary-selector value is off step lattice")
	}
	return nil
}

func controlValueValid(c Control, value any) bool {
	if c.PhysicalType == TypeRotarySelector {
		return ValidateControlValue(c, value) == nil
	}
	switch v := value.(type) {
	case float64:
		return finite(v) && (c.Min == nil || v >= *c.Min) && (c.Max == nil || v <= *c.Max)
	case int:
		n := float64(v)
		return (c.Min == nil || n >= *c.Min) && (c.Max == nil || n <= *c.Max)
	case string:
		if len(v) > MaxTextBytes {
			return false
		}
		if len(c.Options) == 0 {
			return true
		}
		for _, option := range c.Options {
			if option == v {
				return true
			}
		}
		return false
	case bool:
		return c.Kind == KindSwitch || c.Kind == KindButton
	default:
		return false
	}
}
