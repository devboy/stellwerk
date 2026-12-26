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

// travelBanks are the banks of a travel case and how far each leans back. The last two are its base.
var travelBanks = map[string]float64{"bank-upright": 0, "bank-angled": 45, "bank-flat": 90}

// validateBody makes sure that the size of a travel case can be read from its banks and rows alone.
func validateBody(c Case) error {
	switch c.Body {
	case "", BodyLake:
		return nil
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
	rows := map[string]int{}
	for _, row := range c.Rows {
		rows[row.BankID]++
		if row.CapacityHP != c.Rows[0].CapacityHP || row.CapacityHP != math.Trunc(row.CapacityHP) || row.CapacityHP < TravelMinHP || row.CapacityHP > TravelMaxHP {
			return fmt.Errorf("all rows of a Doepfer case have the same width from %d to %d HP", TravelMinHP, TravelMaxHP)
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
