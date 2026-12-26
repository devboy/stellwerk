package project

import (
	"reflect"
	"strings"
	"testing"
)

func milli(v float64) *float64 { return &v }

func TestPowerDrawValidation(t *testing.T) {
	for name, change := range map[string]func(*Definition){
		"negative":      func(d *Definition) { d.Power = &Rails{Minus12Ma: milli(-1)} },
		"absurd":        func(d *Definition) { d.Power = &Rails{Plus5Ma: milli(maxRailMa + 1)} },
		"passive draws": func(d *Definition) { d.Passive, d.Power = true, &Rails{Plus12Ma: milli(5)} },
		"unsafe source": func(d *Definition) { d.PowerSource = &Source{URL: "javascript:alert(1)"} },
	} {
		p := fixture()
		change(&p.Definitions[0])
		if _, err := Validate(p); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
}

func TestCaseLimitsValidation(t *testing.T) {
	for name, limits := range map[string]CaseLimits{
		"negative supply": {SupplyMa: &Rails{Plus12Ma: milli(-1)}},
		"negative depth":  {ModuleDepthMM: -1},
		"unsafe source":   {SupplySource: &Source{URL: "javascript:alert(1)"}},
	} {
		for _, other := range []bool{false, true} {
			p := fixture()
			if other {
				p.Case.OtherLimits = &limits
			} else {
				p.Case.Limits = &limits
			}
			if _, err := Validate(p); err == nil {
				t.Errorf("%s accepted", name)
			}
		}
	}
}

func TestPowerSurvivesYAMLAndKeepsUnknownApartFromZero(t *testing.T) {
	p := fixture()
	p.Definitions[0].Power = &Rails{Plus12Ma: milli(60), Plus5Ma: milli(0)}
	p.Definitions[0].PowerSource = &Source{URL: "https://example.com/manual", Label: "manual"}
	data, err := EncodeYAML(p)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "minus12Ma") {
		t.Fatalf("unknown rail written:\n%s", data)
	}
	back, err := DecodeYAML(data)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(back.Definitions[0].Power, p.Definitions[0].Power) || !reflect.DeepEqual(back.Definitions[0].PowerSource, p.Definitions[0].PowerSource) {
		t.Fatalf("power changed: %#v", back.Definitions[0].Power)
	}
}
