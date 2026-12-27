package data

import (
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"

	"github.com/devboy/stellwerk/internal/desk"
	"github.com/devboy/stellwerk/internal/example"
	"github.com/devboy/stellwerk/internal/gear"
	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
)

// unstated are the active modules in an example for which the maker gives no currents that we could find. A module of an
// example that is not named here has to say what it draws, unless it is passive.
var unstated = map[string]bool{
	"plum-audio/ujove": true,
	"xor-electronics/nerdseq-trs-a-midi-expander": true,
}

// unsupplied are the racks of examples whose case states no supply, such as one that no maker is named for. The case of
// every other rack has to say what it can give.
var unsupplied = map[string]bool{"vile-tensor/drums": true}

func shippedExamples(t *testing.T) (*example.Shipped, library.Library) {
	t.Helper()
	modules, err := Library()
	if err != nil {
		t.Fatal(err)
	}
	examples, err := Examples(modules)
	if err != nil {
		t.Fatal(err)
	}
	return examples, modules
}

func TestEveryExampleIsSoundAndPatched(t *testing.T) {
	examples, modules := shippedExamples(t)
	devices, err := Gear()
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range examples.All {
		t.Run(e.Name, func(t *testing.T) {
			all, err := e.Everything(modules)
			if err != nil {
				t.Fatal(err)
			}
			if e.Title == "" || e.Description == "" {
				t.Error("the list has nothing to say about it")
			}
			if _, ok := all.Racks[planning.RackID]; !ok {
				t.Fatal("it has no rack.json")
			}
			cables := 0
			for id, rack := range all.Racks {
				t.Run(id, func(t *testing.T) { checkRack(t, rack, !unsupplied[e.Name+"/"+id]) })
				cables += len(rack.Patch.Connections)
			}
			if cables == 0 {
				t.Error("nothing is patched")
			}
			if e.Desk != nil {
				checkDesk(t, e, all.Racks, devices)
			}
		})
	}
}

// The folder of an example that the index does not list would never be seen.
func TestTheIndexListsEveryExample(t *testing.T) {
	examples, _ := shippedExamples(t)
	entries, err := os.ReadDir("examples")
	if err != nil {
		t.Fatal(err)
	}
	// The index itself lies beside them.
	if folders := len(entries) - 1; folders != len(examples.All) {
		t.Errorf("%d folders, %d examples", folders, len(examples.All))
	}
	for _, e := range examples.All {
		if _, err := os.Stat(filepath.Join("examples", e.Name)); err != nil {
			t.Error(err)
		}
	}
}

// Those who came before examples were kept may have cables from a desk of theirs to this very rack.
func TestEarlierVisitorsKeepTheRackTheyHad(t *testing.T) {
	examples, _ := shippedExamples(t)
	if earlier := examples.Begin.Earlier; earlier.Name != "night-shift" || earlier.Desk != nil || len(earlier.Racks) != 1 {
		t.Errorf("they would find %s", earlier.Name)
	}
	if list := examples.Begin.Earlier.List(); !reflect.DeepEqual(list, planning.NewWorkspace()) {
		t.Errorf("their list would say %+v", list)
	}
}

func checkRack(t *testing.T, rack project.Project, isSupplied bool) {
	if _, err := project.Validate(rack); err != nil {
		t.Fatal(err)
	}
	if warnings := project.PlacementIssues(rack); len(warnings) != 0 {
		t.Error(warnings)
	}
	modules, placed := map[string]project.Definition{}, map[string]project.Definition{}
	for _, module := range rack.Definitions {
		modules[module.ID] = module
		if module.StandIn {
			t.Errorf("the library does not have %s", module.ID)
		}
	}
	for _, instance := range rack.Instances {
		placed[instance.ID] = modules[instance.DefinitionID]
	}
	checkCase(t, rack, placed, isSupplied)
	checkCables(t, rack.Patch, placed)
}

// checkCase asks that the case holds the modules and can feed them.
func checkCase(t *testing.T, rack project.Project, placed map[string]project.Definition, isSupplied bool) {
	if len(rack.Case.Placements) != len(rack.Instances) {
		t.Error("a module lies beside the case")
	}
	limits := rack.Case.Limits
	if !isSupplied {
		if limits != nil && limits.SupplyMa != nil {
			t.Error("the case does state a supply: take it off the list")
		}
		return
	}
	if limits == nil || limits.SupplyMa == nil {
		t.Fatal("the case says nothing about its supplies")
	}
	var draw [3]float64
	for _, module := range placed {
		if module.DepthMM > limits.ModuleDepthMM {
			t.Errorf("%s is too deep for the case", module.ID)
		}
		if module.Power == nil {
			if !module.Passive && !unstated[module.ID] {
				t.Errorf("%s does not say what it draws", module.ID)
			}
			continue
		}
		for rail, ma := range []*float64{module.Power.Plus12Ma, module.Power.Minus12Ma, module.Power.Plus5Ma} {
			if ma != nil {
				draw[rail] += *ma
			}
		}
	}
	for rail, ma := range []*float64{limits.SupplyMa.Plus12Ma, limits.SupplyMa.Minus12Ma, limits.SupplyMa.Plus5Ma} {
		if draw[rail] > 0 && (ma == nil || draw[rail] > *ma) {
			t.Errorf("rail %d of the case cannot give %g mA", rail, draw[rail])
		}
	}
}

// checkCables asks for a tag on every cable, and that each fits.
func checkCables(t *testing.T, patch project.Patch, placed map[string]project.Definition) {
	tagged := map[string]bool{}
	for _, tag := range patch.Paths {
		for _, cable := range tag.ConnectionIDs {
			tagged[cable] = true
		}
	}
	plugs := make([]plug[project.Endpoint], len(patch.Connections))
	for i, cable := range patch.Connections {
		plugs[i] = plug[project.Endpoint]{cable.ID, cable.From, cable.To}
		if !tagged[cable.ID] {
			t.Errorf("cable %s has no tag", cable.ID)
		}
	}
	checkPlugs(t, plugs, func(end project.Endpoint) project.PortDirection {
		return directionOf(placed[end.InstanceID], end.PortID)
	})
}

// checkDesk asks that everything on the desk is there, and that its cables fit.
func checkDesk(t *testing.T, e example.Example, racks map[string]project.Project, devices gear.List) {
	if err := e.Desk.Validate(); err != nil {
		t.Fatal(err)
	}
	known := map[string]gear.Gear{}
	for _, device := range devices {
		known[device.ID] = device
	}
	rackOf, gearOf := map[string]project.Project{}, map[string]gear.Gear{}
	standing := map[string]bool{}
	for _, thing := range e.Desk.Things {
		if thing.Rack != "" {
			rack, ok := racks[thing.Rack]
			if !ok {
				t.Errorf("there is no rack %q", thing.Rack)
			}
			rackOf[thing.ID], standing[thing.Rack] = rack, true
			continue
		}
		device, ok := known[thing.Gear]
		if !ok {
			t.Errorf("there is no gear %q", thing.Gear)
		} else if err := device.ValidateValues(thing.Values); err != nil {
			t.Error(err)
		}
		gearOf[thing.ID] = device
	}
	for id := range racks {
		if !standing[id] {
			t.Errorf("the rack %q does not stand on the desk", id)
		}
	}
	direction := func(end desk.DeskEnd) project.PortDirection {
		if device, ok := gearOf[end.Thing]; ok {
			for _, side := range device.Sides() {
				if found := directionOf(device.Face(side), end.Port); found != "" {
					return found
				}
			}
			return ""
		}
		rack := rackOf[end.Thing]
		for _, instance := range rack.Instances {
			if instance.ID == end.Instance {
				at := slices.IndexFunc(rack.Definitions, func(d project.Definition) bool { return d.ID == instance.DefinitionID })
				return directionOf(rack.Definitions[at], end.Port)
			}
		}
		return ""
	}
	plugs := make([]plug[desk.DeskEnd], len(e.Desk.Cables))
	for i, cable := range e.Desk.Cables {
		// What a jack was called does not make it another one.
		cable.From.Was, cable.To.Was = "", ""
		plugs[i] = plug[desk.DeskEnd]{cable.ID, cable.From, cable.To}
	}
	checkPlugs(t, plugs, direction)
}

func directionOf(module project.Definition, jack string) project.PortDirection {
	for _, port := range module.Ports {
		if port.ID == jack {
			return port.Direction
		}
	}
	return ""
}

type plug[End comparable] struct {
	cable    string
	from, to End
}

// checkPlugs asks what a patch of real cables needs. A cable goes from an output to an input. A socket of a passive
// multiple is either. Cables stack, so an input may pass on what it gets to another one. But whatever is joined by cables
// has one output at most, and exactly one if no multiple is among it that could bring it.
func checkPlugs[End comparable](t *testing.T, plugs []plug[End], direction func(End) project.PortDirection) {
	const in, out, both = project.DirectionIn, project.DirectionOut, project.DirectionBoth
	joined := map[End][]End{}
	for _, p := range plugs {
		from, to := direction(p.from), direction(p.to)
		if from != in && from != out && from != both || to != in && to != out && to != both {
			t.Errorf("cable %s goes from %q to %q", p.cable, from, to)
		}
		if from == in && to == out {
			t.Errorf("cable %s goes from an input to an output", p.cable)
		}
		joined[p.from], joined[p.to] = append(joined[p.from], p.to), append(joined[p.to], p.from)
	}
	seen := map[End]bool{}
	for start := range joined {
		if seen[start] {
			continue
		}
		seen[start] = true
		count := map[project.PortDirection]int{}
		for group := []End{start}; len(group) > 0; group = group[1:] {
			count[direction(group[0])]++
			for _, next := range joined[group[0]] {
				if !seen[next] {
					seen[next] = true
					group = append(group, next)
				}
			}
		}
		if count[out] > 1 || count[out] == 0 && count[both] == 0 {
			t.Errorf("%d outputs are joined at %v", count[out], start)
		}
	}
}
