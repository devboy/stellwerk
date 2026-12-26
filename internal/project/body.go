package project

import (
	"errors"
	"fmt"
	"math"
)

// The sizes a travel case is made in.
const (
	TravelMinHP, TravelMaxHP     = 42, 208
	TravelMinRows, TravelMaxRows = 1, 6
)

// A folding case has two halves of the same width. The upper one stands on the lower one and leans back.
const (
	FoldMinRows, FoldMaxRows = 1, 3
	FoldMaxTiltDeg           = 30
)

// A skiff is one low box whose rows share one plane, lying on the desk or raised at the back.
const (
	SkiffMinHP, SkiffMaxHP           = 42, 168
	SkiffMinRows, SkiffMaxRows       = 1, 2
	SkiffMinDepthMM, SkiffMaxDepthMM = 40, 90
	SkiffMaxTiltDeg                  = 15
	// skiffFloorMM is what of the depth of the box is no room behind the panels.
	skiffFloorMM = 10
)

// travelBanks are the banks of a travel case and how far each leans back. The last two are its base.
var travelBanks = map[string]float64{"bank-upright": 0, "bank-angled": 45, "bank-flat": 90}

// validateBody makes sure that the size of a travel case can be read from its banks and rows alone.
func validateBody(c Case) error {
	switch c.Body {
	case "", BodyLake:
		return validateUpright(c)
	case BodyFold:
		return validateFold(c)
	case BodySkiff:
		return validateSkiff(c)
	case BodyTravel:
	default:
		return fmt.Errorf("unknown case body %q", c.Body)
	}
	for _, bank := range c.Banks {
		if tilt, known := travelBanks[bank.ID]; !known || bank.TiltDeg != tilt {
			return fmt.Errorf("a Doepfer case has no bank %s at %g degrees", bank.ID, bank.TiltDeg)
		}
	}
	banks := map[string]bool{}
	for _, bank := range c.Banks {
		banks[bank.ID] = true
	}
	if !banks["bank-upright"] || banks["bank-angled"] != banks["bank-flat"] {
		return errors.New("a Doepfer case has an upright part, with or without both banks of its base")
	}
	rows, err := rowsOfOneWidth(c, "Doepfer case")
	if err != nil {
		return err
	}
	for _, row := range c.Rows {
		if row.Format != Format3U && row.BankID != "bank-upright" {
			return errors.New("the base of a Doepfer case has no 1U rows")
		}
	}
	if rows["bank-upright"] < TravelMinRows || rows["bank-upright"] > TravelMaxRows {
		return fmt.Errorf("a Doepfer case has %d to %d upright rows", TravelMinRows, TravelMaxRows)
	}
	if banks["bank-angled"] && (rows["bank-angled"] != 1 || rows["bank-flat"] != 1) {
		return errors.New("the base of a Doepfer case has one angled and one flat row")
	}
	return nil
}

// rowsOfOneWidth counts the 3U rows of each bank of a case that comes in sizes.
func rowsOfOneWidth(c Case, kind string) (map[string]int, error) {
	rows := map[string]int{}
	for _, row := range c.Rows {
		if row.Format == Format3U {
			rows[row.BankID]++
		}
		if row.CapacityHP != c.Rows[0].CapacityHP || row.CapacityHP != math.Trunc(row.CapacityHP) || row.CapacityHP < TravelMinHP || row.CapacityHP > TravelMaxHP {
			return nil, fmt.Errorf("all rows of a %s have the same width from %d to %d HP", kind, TravelMinHP, TravelMaxHP)
		}
	}
	return rows, nil
}

// validateFold makes sure that rows and angle of a folding case can be read from its banks and rows alone.
func validateFold(c Case) error {
	if len(c.Banks) != 2 || c.Banks[0].ID != "bank-upper" || c.Banks[1].ID != "bank-lower" {
		return errors.New("a folding case has an upper and a lower half")
	}
	if upper, lower := c.Banks[0].TiltDeg, c.Banks[1].TiltDeg; upper < 0 || upper > FoldMaxTiltDeg || lower != 90 {
		return fmt.Errorf("the lower half of a folding case lies flat and the upper one leans back by at most %d degrees", FoldMaxTiltDeg)
	}
	rows, err := rowsOfOneWidth(c, "folding case")
	if err != nil {
		return err
	}
	if upper := rows["bank-upper"]; upper != rows["bank-lower"] || upper < FoldMinRows || upper > FoldMaxRows {
		return fmt.Errorf("both halves of a folding case have the same %d to %d rows", FoldMinRows, FoldMaxRows)
	}
	// Halves of unequal height would not close.
	shallow := map[RowFormat]int{}
	for _, row := range c.Rows {
		if row.BankID == "bank-upper" {
			shallow[row.Format]++
		} else {
			shallow[row.Format]--
		}
	}
	for _, count := range shallow {
		if count != 0 {
			return errors.New("both halves of a folding case have the same 1U rows")
		}
	}
	return nil
}

// validateSkiff makes sure that rows, depth and tilt of a skiff can be read from its bank and rows alone.
func validateSkiff(c Case) error {
	if len(c.Banks) != 1 || c.Banks[0].ID != "bank-deck" {
		return errors.New("a skiff has one deck")
	}
	deck := c.Banks[0]
	if deck.TiltDeg < 90-SkiffMaxTiltDeg || deck.TiltDeg > 90 {
		return fmt.Errorf("a skiff lies flat or rises by at most %d degrees", SkiffMaxTiltDeg)
	}
	if depth := deck.WallDepthMM + skiffFloorMM; depth < SkiffMinDepthMM || depth > SkiffMaxDepthMM {
		return fmt.Errorf("a skiff is %d to %d mm deep", SkiffMinDepthMM, SkiffMaxDepthMM)
	}
	rows, err := rowsOfOneWidth(c, "skiff")
	if err != nil {
		return err
	}
	if count := rows[deck.ID]; count < SkiffMinRows || count > SkiffMaxRows {
		return fmt.Errorf("a skiff has %d to %d rows", SkiffMinRows, SkiffMaxRows)
	}
	if width := c.Rows[0].CapacityHP; width > SkiffMaxHP {
		return fmt.Errorf("a skiff is %d to %d HP wide", SkiffMinHP, SkiffMaxHP)
	}
	return nil
}

// validateUpright keeps one upright row for 3U modules, where there is an upright part: the sizes of a case are counted
// in those rows. In a case of one plane all rows count as upright.
func validateUpright(c Case) error {
	upright := map[string]bool{}
	for _, bank := range c.Banks {
		upright[bank.ID] = len(c.Banks) == 1 || bank.TiltDeg < 45
	}
	rows, threeU := 0, 0
	for _, row := range c.Rows {
		if upright[row.BankID] {
			rows++
			if row.Format == Format3U {
				threeU++
			}
		}
	}
	if rows > 0 && threeU == 0 {
		return errors.New("a case keeps at least one upright row for 3U modules")
	}
	return nil
}
