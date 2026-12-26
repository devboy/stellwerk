package project

import "fmt"

// Power draw of modules and what the case's supplies give, in mA per rail. A rail that is not set is unknown.

const maxRailMa = 100000

type Rails struct {
	Plus12Ma  *float64 `json:"plus12Ma,omitempty" yaml:"plus12Ma,omitempty"`
	Minus12Ma *float64 `json:"minus12Ma,omitempty" yaml:"minus12Ma,omitempty"`
	Plus5Ma   *float64 `json:"plus5Ma,omitempty" yaml:"plus5Ma,omitempty"`
}

func (r *Rails) each() []*float64 {
	if r == nil {
		return nil
	}
	return []*float64{r.Plus12Ma, r.Minus12Ma, r.Plus5Ma}
}

func validRails(r *Rails) bool {
	for _, ma := range r.each() {
		if ma != nil && (!finite(*ma) || *ma < 0 || *ma > maxRailMa) {
			return false
		}
	}
	return true
}

func validPower(d Definition) error {
	if !validRails(d.Power) {
		return fmt.Errorf("definition %s has an invalid power draw", d.ID)
	}
	for _, ma := range d.Power.each() {
		if d.Passive && ma != nil && *ma != 0 {
			return fmt.Errorf("passive definition %s cannot draw power", d.ID)
		}
	}
	if d.PowerSource != nil && !safeURL(d.PowerSource.URL) {
		return fmt.Errorf("unsafe power source URL on %s", d.ID)
	}
	return nil
}

func validLimits(limits *CaseLimits) bool {
	if limits == nil {
		return true
	}
	for _, mm := range []float64{limits.ModuleDepthMM, limits.DepthAboveSupplyMM} {
		if !finite(mm) || mm < 0 || mm > 1000 {
			return false
		}
	}
	return validRails(limits.SupplyMa) && (limits.SupplySource == nil || safeURL(limits.SupplySource.URL))
}
