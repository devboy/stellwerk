package project

import (
	"slices"
	"testing"
)

func TestUpgradeTurnsContactPortsIntoTouchPointsAndLeavesOutTheirCables(t *testing.T) {
	cable := func(id, from, to string) Connection {
		return Connection{ID: id, From: Endpoint{InstanceID: "a", PortID: from}, To: Endpoint{InstanceID: "a", PortID: to}}
	}
	shared := []Port{{ID: "out", Label: "Out"}, {ID: "pad", Label: "Pad", PhysicalType: "contact", DiameterMM: 6}, {ID: "in", Label: "In"}}
	p := Project{
		Definitions: []Definition{{ID: "d", Ports: shared}},
		Instances:   []Instance{{ID: "a", DefinitionID: "d"}},
		Patch: Patch{
			Connections: []Connection{cable("keep", "out", "in"), cable("drop", "pad", "in")},
			Paths:       []Path{{ID: "tag", ConnectionIDs: []string{"keep", "drop"}}},
		},
	}
	Upgrade(&p)
	d := p.Definitions[0]
	if len(d.Ports) != 2 || len(d.Controls) != 1 || d.Controls[0].Kind != KindTouchPoint || !d.TouchPoint("pad") || d.Controls[0].DiameterMM != 6 {
		t.Fatalf("definition: %+v", d)
	}
	if shared[1].ID != "pad" {
		t.Fatal("the ports of the earlier form were changed")
	}
	if len(p.Patch.Connections) != 1 || p.Patch.Connections[0].ID != "keep" || !slices.Equal(p.Patch.Paths[0].ConnectionIDs, []string{"keep"}) {
		t.Fatalf("patch: %+v", p.Patch)
	}
}
