package project

import (
	"fmt"
	"slices"
)

// ValidateDefinition enforces constraints local to a module definition.
func ValidateDefinition(d Definition) error {
	if !ValidModuleID(d.ID) {
		return fmt.Errorf("invalid definition id %q", d.ID)
	}
	if d.Manufacturer == "" || d.Model == "" || d.Ports == nil || d.Controls == nil || d.Sources == nil {
		return fmt.Errorf("definition %s is missing required metadata or collections", d.ID)
	}
	if !finite(d.HP) || d.HP <= 0 || d.HP > MaxRowHP || !finite(d.PanelHeightMM) || d.PanelHeightMM <= 0 || d.PanelHeightMM > 1000 || !finite(d.DepthMM) || d.DepthMM < 0 || d.DepthMM > 1000 {
		return fmt.Errorf("definition %s has invalid dimensions", d.ID)
	}
	for _, check := range []func(Definition) error{validPorts, validControls, validBindings, validKinds, validFaces, validKeyboard, validPower, validProvenance} {
		if err := check(d); err != nil {
			return err
		}
	}
	return nil
}

// onPanel reports whether a point lies on the module's face.
func onPanel(d Definition, x, y float64) bool {
	return finite(x) && finite(y) && x >= 0 && y >= 0 && x <= d.HP*HPMillimetres && y <= d.PanelHeightMM
}

func validPorts(d Definition) error {
	ports := unique("port")
	for _, x := range d.Ports {
		if err := ports.add(x.ID); err != nil {
			return err
		}
		if x.Label == "" || !onPanel(d, x.XMM, x.YMM) || x.DiameterMM < 0 || x.DiameterMM > 100 || !validPortLook(x) {
			return fmt.Errorf("definition %s has invalid port %s", d.ID, x.ID)
		}
		if !slices.Contains(x.Direction.Values(), x.Direction) {
			return fmt.Errorf("invalid port direction %s", x.Direction)
		}
		if !validMidiType(x) {
			return fmt.Errorf("definition %s: only a MIDI jack of 3.5 or 6.35 mm has a MIDI type, port %s", d.ID, x.ID)
		}
		if x.Level != "" && !slices.Contains(x.Level.Values(), x.Level) {
			return fmt.Errorf("invalid port level %s", x.Level)
		}
		if x.PhysicalType != "" && !slices.Contains(x.PhysicalType.Values(), x.PhysicalType) {
			return fmt.Errorf("invalid port physical type %s", x.PhysicalType)
		}
	}
	return nil
}

func validControls(d Definition) error {
	controls := unique("control")
	for _, x := range d.Controls {
		if err := controls.add(x.ID); err != nil {
			return err
		}
		if err := validControl(d, x); err != nil {
			return err
		}
	}
	return nil
}

func validControl(d Definition, x Control) error {
	if x.Label == "" || !onPanel(d, x.XMM, x.YMM) {
		return fmt.Errorf("definition %s has invalid control %s", d.ID, x.ID)
	}
	if !slices.Contains(x.Kind.Values(), x.Kind) {
		return fmt.Errorf("invalid control kind %s", x.ID)
	}
	if x.PhysicalType != "" && KindOfType[x.PhysicalType] != x.Kind {
		return fmt.Errorf("invalid control physical type %s", x.ID)
	}
	if x.DiameterMM < 0 || x.DiameterMM > 100 || !finite(x.DiameterMM) || len(x.Options) > 128 {
		return fmt.Errorf("invalid control geometry/options %s", x.ID)
	}
	if err := validControlHardware(x); err != nil {
		return err
	}
	if x.PhysicalType == TypeRotarySelector && !validDetents(x) {
		return fmt.Errorf("invalid rotary-selector descriptor %s", x.ID)
	}
	if x.Default != nil && !controlValueValid(x, x.Default) {
		return fmt.Errorf("invalid control default %s", x.ID)
	}
	if x.Min != nil && !finite(*x.Min) || x.Max != nil && !finite(*x.Max) || x.Step != nil && (!finite(*x.Step) || *x.Step <= 0) || x.Min != nil && x.Max != nil && *x.Min > *x.Max {
		return fmt.Errorf("invalid control range %s", x.ID)
	}
	return nil
}

func validBindings(d Definition) error {
	byID := make(map[string]Control, len(d.Controls))
	for _, x := range d.Controls {
		byID[x.ID] = x
	}
	for _, x := range d.Controls {
		binding := x.PhysicalBinding
		if binding == nil {
			continue
		}
		actuatorID, modifierID := binding.ActuatorControlID, binding.ModifierControlID
		if actuatorID == "" || modifierID == "" || actuatorID == modifierID || actuatorID == x.ID || modifierID == x.ID {
			return fmt.Errorf("invalid physical binding on control %s", x.ID)
		}
		actuator, actuatorExists := byID[actuatorID]
		modifier, modifierExists := byID[modifierID]
		if !actuatorExists || !modifierExists {
			return fmt.Errorf("physical binding on control %s references a missing control", x.ID)
		}
		if actuator.PhysicalBinding != nil || modifier.PhysicalBinding != nil {
			return fmt.Errorf("physical binding on control %s must reference unbound controls", x.ID)
		}
	}
	return nil
}

func validKinds(d Definition) error {
	if len(d.Does) > MaxModuleKinds {
		return fmt.Errorf("definition %s does more than %d things", d.ID, MaxModuleKinds)
	}
	for i, kind := range d.Does {
		if !slices.Contains(kind.Values(), kind) || slices.Contains(d.Does[:i], kind) {
			return fmt.Errorf("definition %s has invalid or repeated kind %q", d.ID, kind)
		}
	}
	return nil
}

// validFaces checks what the face of a module is drawn from.
func validFaces(d Definition) error {
	if err := validVariants(d); err != nil {
		return err
	}
	if !validScreens(d) {
		return fmt.Errorf("invalid screen area on %s", d.ID)
	}
	if !validScrewHeads(d) {
		return fmt.Errorf("invalid screw head on %s", d.ID)
	}
	if !validSockets(d) {
		return fmt.Errorf("invalid socket on %s", d.ID)
	}
	if !validScrews(d) {
		return fmt.Errorf("invalid screw position on %s", d.ID)
	}
	return nil
}

// validProvenance checks where the facts and pictures of a module are said to come from.
func validProvenance(d Definition) error {
	for _, s := range d.Sources {
		if !safeURL(s.URL) {
			return fmt.Errorf("unsafe source URL on %s", d.ID)
		}
	}
	if !validAsset(d.PanelAsset, true) || !validAsset(d.ModelAsset, false) {
		return fmt.Errorf("unsafe asset on %s", d.ID)
	}
	if d.ModelAsset != nil && d.ModelAsset.OriginalFrame != nil {
		return fmt.Errorf("originalFrame is only valid on panelAsset for %s", d.ID)
	}
	if d.PanelAsset != nil && !validOriginalFrame(d.PanelAsset.OriginalFrame) {
		return fmt.Errorf("invalid originalFrame on panelAsset for %s", d.ID)
	}
	return nil
}
