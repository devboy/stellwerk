package project

import "testing"

func TestTravelCaseSizeIsReadableFromBanksAndRows(t *testing.T) {
	travel := func() Case {
		return Case{Body: BodyTravel,
			Banks: []Bank{{ID: "bank-upright"}},
			Rows:  []Row{{ID: "a", BankID: "bank-upright", CapacityHP: 104}, {ID: "b", BankID: "bank-upright", CapacityHP: 104}}}
	}
	for name, valid := range map[string]func(*Case){
		"upright only": func(*Case) {},
		"with base": func(c *Case) {
			c.Banks = append(c.Banks, Bank{ID: "bank-angled", TiltDeg: 45}, Bank{ID: "bank-flat", TiltDeg: 90})
			c.Rows = append(c.Rows, Row{ID: "c", BankID: "bank-angled", CapacityHP: 104}, Row{ID: "d", BankID: "bank-flat", CapacityHP: 104})
		},
		"own case of any shape": func(c *Case) { c.Body, c.Rows[1].CapacityHP = "", 60 },
	} {
		c := travel()
		valid(&c)
		if err := validateBody(c); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	for name, spoil := range map[string]func(*Case){
		"unknown body":    func(c *Case) { c.Body = "suitcase" },
		"uneven rows":     func(c *Case) { c.Rows[1].CapacityHP = 84 },
		"too narrow":      func(c *Case) { c.Rows[0].CapacityHP, c.Rows[1].CapacityHP = 30, 30 },
		"half a base":     func(c *Case) { c.Banks = append(c.Banks, Bank{ID: "bank-angled", TiltDeg: 45}) },
		"leaning upright": func(c *Case) { c.Banks[0].TiltDeg = 10 },
		"no upright row":  func(c *Case) { c.Rows = []Row{} },
		"an unknown bank": func(c *Case) { c.Banks = append(c.Banks, Bank{ID: "bank-top"}) },
		"seven upright rows": func(c *Case) {
			for _, id := range []string{"c", "d", "e", "f", "g"} {
				c.Rows = append(c.Rows, Row{ID: id, BankID: "bank-upright", CapacityHP: 104})
			}
		},
	} {
		c := travel()
		spoil(&c)
		if validateBody(c) == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestFoldingCaseSizeIsReadableFromBanksAndRows(t *testing.T) {
	fold := func() Case {
		return Case{Body: BodyFold,
			Banks: []Bank{{ID: "bank-upper", TiltDeg: 10}, {ID: "bank-lower", TiltDeg: 90}},
			Rows:  []Row{{ID: "a", BankID: "bank-upper", CapacityHP: 104}, {ID: "b", BankID: "bank-lower", CapacityHP: 104}}}
	}
	if err := validateBody(fold()); err != nil {
		t.Fatal(err)
	}
	for name, broken := range map[string]func(*Case){
		"leaning too far": func(c *Case) { c.Banks[0].TiltDeg = 40 },
		"one half":        func(c *Case) { c.Banks = c.Banks[:1] },
		"unlike halves":   func(c *Case) { c.Rows = append(c.Rows, Row{ID: "c", BankID: "bank-lower", CapacityHP: 104}) },
		"two widths":      func(c *Case) { c.Rows[1].CapacityHP = 84 },
	} {
		c := fold()
		broken(&c)
		if validateBody(c) == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestSkiffIsReadableFromItsDeckAndRows(t *testing.T) {
	skiff := func() Case {
		return Case{Body: BodySkiff,
			Banks: []Bank{{ID: "bank-deck", TiltDeg: 83, WallDepthMM: 50}},
			Rows:  []Row{{ID: "a", BankID: "bank-deck", CapacityHP: 84}}}
	}
	if err := validateBody(skiff()); err != nil {
		t.Fatal(err)
	}
	for name, broken := range map[string]func(*Case){
		"standing":  func(c *Case) { c.Banks[0].TiltDeg = 0 },
		"too deep":  func(c *Case) { c.Banks[0].WallDepthMM = 140 },
		"too wide":  func(c *Case) { c.Rows[0].CapacityHP = 208 },
		"no 3U row": func(c *Case) { c.Rows[0].Format = FormatIntellijel },
		"three rows": func(c *Case) {
			c.Rows = append(c.Rows, Row{ID: "b", BankID: "bank-deck", CapacityHP: 84}, Row{ID: "c", BankID: "bank-deck", CapacityHP: 84})
		},
	} {
		c := skiff()
		broken(&c)
		if validateBody(c) == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestAMeasuredCaseKeepsAnUprightRowFor3U(t *testing.T) {
	c := Case{Banks: []Bank{{ID: "up"}, {ID: "low", TiltDeg: 45}},
		Rows: []Row{{ID: "a", BankID: "up", Format: FormatIntellijel}, {ID: "b", BankID: "low"}}}
	if validateBody(c) == nil {
		t.Fatal("an upright part of 1U rows alone was accepted")
	}
	c.Rows = append(c.Rows, Row{ID: "c", BankID: "up"})
	if err := validateBody(c); err != nil {
		t.Fatal(err)
	}
}
