package project

import (
	"errors"
	"fmt"
	"math"
	"slices"
)

// ids tells apart the things of one sort, or of several that share their names.
type ids struct {
	sort string
	seen map[string]bool
}

func unique(sort string) ids { return ids{sort, map[string]bool{}} }

func (u ids) add(key string) error {
	if !id(key) {
		return fmt.Errorf("invalid %s id %q", u.sort, key)
	}
	if u.seen[key] {
		return fmt.Errorf("duplicate %s id %q", u.sort, key)
	}
	u.seen[key] = true
	return nil
}

// Validate enforces structural integrity; rack placement issues are returned separately for repairable imports.
func Validate(p Project) ([]string, error) {
	if err := validateShape(p); err != nil {
		return nil, err
	}
	// Modules and their definitions share one set of names.
	named := map[string]bool{}
	definitions, err := validateDefinitions(p, named)
	if err != nil {
		return nil, err
	}
	instances, err := validateInstances(p, definitions, ids{"instance", named})
	if err != nil {
		return nil, err
	}
	if err := validateCase(p.Case, instances); err != nil {
		return nil, err
	}
	if err := validatePatch(p.Patch, definitions, instances); err != nil {
		return nil, err
	}
	return PlacementIssues(p), nil
}

func validateShape(p Project) error {
	if p.Version != 1 {
		return errors.New("this file is in a format that this version of Stellwerk cannot read")
	}
	if p.Name == "" {
		return errors.New("project name is required")
	}
	if p.Definitions == nil || p.Instances == nil || p.Case.Banks == nil || p.Case.Rows == nil || p.Case.Placements == nil || p.Case.SourceNotes == nil || p.Patch.Connections == nil || p.Patch.Paths == nil {
		return errors.New("project collections must be arrays")
	}
	if p.Case.Name == "" || p.Case.GeometryConfidence == "" {
		return errors.New("case name and geometry confidence are required")
	}
	if err := validateSpecification(p.Case.Specification); err != nil {
		return err
	}
	if !validLimits(p.Case.Limits) || !validLimits(p.Case.OtherLimits) {
		return errors.New("invalid case power supply or module depth")
	}
	return nil
}

func validateSpecification(spec *CaseSpecification) error {
	if spec == nil {
		return nil
	}
	for _, d := range []Dimensions3{spec.OpenMM, spec.ClosedMM} {
		if !finite(d.WidthMM) || !finite(d.HeightMM) || !finite(d.DepthMM) || d.WidthMM <= 0 || d.HeightMM <= 0 || d.DepthMM <= 0 || d.WidthMM > 10000 || d.HeightMM > 10000 || d.DepthMM > 10000 {
			return errors.New("invalid case specification dimensions")
		}
	}
	if spec.Manufacturer == "" || spec.Model == "" || spec.PowerSupplyCount < 0 || spec.PowerSupplyCount > 100 || spec.BusBoardCount < 0 || spec.BusBoardCount > 100 || spec.PowerSupplyCount > 0 && spec.PowerSupplyLabel == "" {
		return errors.New("invalid case specification metadata or counts")
	}
	return nil
}

func validateDefinitions(p Project, named map[string]bool) (map[string]Definition, error) {
	definitions := map[string]Definition{}
	for _, d := range p.Definitions {
		if named[d.ID] {
			return nil, fmt.Errorf("duplicate definition id %q", d.ID)
		}
		named[d.ID] = true
		if err := ValidateDefinition(d); err != nil {
			return nil, err
		}
		definitions[d.ID] = d
	}
	return definitions, nil
}

func validateInstances(p Project, definitions map[string]Definition, named ids) (map[string]Instance, error) {
	instances := map[string]Instance{}
	for _, x := range p.Instances {
		if x.Values == nil {
			return nil, fmt.Errorf("instance %s values must be an object", x.ID)
		}
		if len(x.Notes) > MaxNoteBytes {
			return nil, fmt.Errorf("instance %s notes exceed %d UTF-8 bytes", x.ID, MaxNoteBytes)
		}
		if err := named.add(x.ID); err != nil {
			return nil, err
		}
		definition, ok := definitions[x.DefinitionID]
		if !ok {
			return nil, fmt.Errorf("instance %s references missing definition", x.ID)
		}
		if !slices.Contains(x.Status.Values(), x.Status) {
			return nil, fmt.Errorf("invalid instance status %s", x.ID)
		}
		if x.Variant != "" && !id(x.Variant) {
			return nil, fmt.Errorf("invalid variant on instance %s", x.ID)
		}
		if !slices.Contains(x.RotationDeg.Values(), x.RotationDeg) {
			return nil, fmt.Errorf("invalid rotation on instance %s: expected 0 or 180 degrees", x.ID)
		}
		if err := ValidateStored("value", x.ID, x.Values); err != nil {
			return nil, err
		}
		if err := ValidateStored("setting", x.ID, x.Settings); err != nil {
			return nil, err
		}
		if err := validateControlled(x, definition); err != nil {
			return nil, err
		}
		instances[x.ID] = x
	}
	return instances, nil
}

// ValidateStored checks that what is kept on a module or a device can be written and read again.
func ValidateStored(sort, on string, values map[string]any) error {
	if len(values) > 512 {
		return fmt.Errorf("too many %ss on %s", sort, on)
	}
	for k, v := range values {
		valid := false
		switch n := v.(type) {
		case string:
			valid = len(n) <= MaxTextBytes
		case bool:
			valid = true
		case float64:
			valid = finite(n)
		case int:
			valid = true
		}
		if !id(k) || !valid {
			return fmt.Errorf("invalid %s %s on %s", sort, k, on)
		}
	}
	return nil
}

// validateControlled checks the saved values against the controls of the module.
func validateControlled(x Instance, definition Definition) error {
	// A stand-in keeps the values for when the real module is there again.
	if definition.StandIn {
		return nil
	}
	for k, v := range x.Values {
		if !hasControl(definition, k) {
			return fmt.Errorf("unknown physical control %s on %s", k, x.ID)
		}
		for _, control := range definition.Controls {
			if control.ID == k && !controlValueValid(control, v) {
				return fmt.Errorf("invalid physical control value %s on %s", k, x.ID)
			}
		}
	}
	return nil
}

func validateCase(c Case, instances map[string]Instance) error {
	if err := validateBody(c); err != nil {
		return err
	}
	banks := unique("bank")
	for _, b := range c.Banks {
		if b.Label == "" {
			return fmt.Errorf("bank %s label is required", b.ID)
		}
		if err := banks.add(b.ID); err != nil {
			return err
		}
		if !finite(b.TiltDeg) || math.Abs(b.TiltDeg) > 90 || !finite(b.XMM) || !finite(b.YMM) || !finite(b.ZMM) || !finite(b.WallDepthMM) || b.WallDepthMM < 0 || b.WallDepthMM > 1000 {
			return fmt.Errorf("invalid bank %s geometry", b.ID)
		}
	}
	rows := unique("row")
	for _, r := range c.Rows {
		if r.Label == "" {
			return fmt.Errorf("row %s label is required", r.ID)
		}
		if err := rows.add(r.ID); err != nil {
			return err
		}
		if r.Format != Format3U && !slices.Contains(r.Format.Values(), r.Format) || !banks.seen[r.BankID] || !finite(r.CapacityHP) || r.CapacityHP <= 0 || r.CapacityHP > MaxRowHP || !finite(r.PitchMM) || r.PitchMM <= 0 || r.PitchMM > 500 || !finite(r.OffsetMM) {
			return fmt.Errorf("invalid row %s", r.ID)
		}
	}
	placed := map[string]bool{}
	for _, placement := range c.Placements {
		instance, ok := instances[placement.InstanceID]
		if !ok {
			return fmt.Errorf("placement references missing instance %s", placement.InstanceID)
		}
		if !rows.seen[placement.RowID] {
			return fmt.Errorf("placement references missing row %s", placement.RowID)
		}
		if !finite(placement.XHP) {
			return fmt.Errorf("placement %s has invalid xHp", placement.InstanceID)
		}
		if instance.Status == StatusExternal || instance.Status == StatusSourceOnly {
			return fmt.Errorf("%s instance %s cannot have a rack placement", instance.Status, placement.InstanceID)
		}
		if placed[placement.InstanceID] {
			return fmt.Errorf("instance %s has duplicate placements", placement.InstanceID)
		}
		placed[placement.InstanceID] = true
	}
	return nil
}

func validatePatch(patch Patch, definitions map[string]Definition, instances map[string]Instance) error {
	connections := unique("connection")
	for _, c := range patch.Connections {
		if err := connections.add(c.ID); err != nil {
			return err
		}
		if !ValidColor(c.Color) {
			return fmt.Errorf("connection %s has an invalid colour", c.ID)
		}
		for _, end := range []Endpoint{c.From, c.To} {
			instance, ok := instances[end.InstanceID]
			if !ok {
				return fmt.Errorf("connection %s references missing instance", c.ID)
			}
			if instance.Status == StatusSourceOnly {
				return fmt.Errorf("source-only instance %s cannot be a cable endpoint", instance.ID)
			}
			if !slices.ContainsFunc(definitions[instance.DefinitionID].Ports, func(port Port) bool { return port.ID == end.PortID }) {
				return fmt.Errorf("connection %s references missing port", c.ID)
			}
		}
	}
	paths := unique("path")
	for _, route := range patch.Paths {
		if err := paths.add(route.ID); err != nil {
			return err
		}
		if !ValidColor(route.Color) {
			return fmt.Errorf("path %s has an invalid colour", route.ID)
		}
		local := map[string]bool{}
		for _, connection := range route.ConnectionIDs {
			if !connections.seen[connection] || local[connection] {
				return fmt.Errorf("path %s has invalid connection reference", route.ID)
			}
			local[connection] = true
		}
	}
	return nil
}
