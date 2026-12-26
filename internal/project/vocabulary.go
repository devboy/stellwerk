package project

// The words and limits a project is written in. The TypeScript contract takes them from here.

const (
	// HPMillimetres is the width of one HP.
	HPMillimetres = 5.08
	// MaxRowHP is the widest row a case can have.
	MaxRowHP = 500
	// MaxTextBytes is the longest text a control or setting can hold.
	MaxTextBytes = 4096
)

// UnsafeQueryKeys name the parts of an address that carry a secret.
var UnsafeQueryKeys = []string{"access_token", "api_key", "apikey", "authorization", "key", "password", "secret", "signature", "token"}

// Permission says what may be done with a picture. Only a cleared one can go into a public build.
type Permission string

const (
	PermissionUnclear Permission = "unclear"
	PermissionOwn     Permission = "own"
	PermissionOpen    Permission = "open-licence"
	PermissionMaker   Permission = "maker"
)

func (Permission) Values() []Permission {
	return []Permission{PermissionUnclear, PermissionOwn, PermissionOpen, PermissionMaker}
}

// Cleared reports whether a picture may be published. Saying nothing is the same as unclear.
func (p Permission) Cleared() bool {
	return p == PermissionOwn || p == PermissionOpen || p == PermissionMaker
}

type AssetRegistration string

const AssetRegistrationMapped AssetRegistration = "mapped"

func (AssetRegistration) Values() []AssetRegistration {
	return []AssetRegistration{AssetRegistrationMapped}
}

type CaseBody string

const (
	BodyLake   CaseBody = "lake"
	BodyTravel CaseBody = "travel"
)

func (CaseBody) Values() []CaseBody { return []CaseBody{BodyLake, BodyTravel} }

type InstanceStatus string

const (
	StatusOwned   InstanceStatus = "owned"
	StatusOffRack InstanceStatus = "off-rack"
	StatusPlanned InstanceStatus = "planned"
	// StatusExternal is gear beside the rack, StatusSourceOnly a record of a source that is no real module.
	StatusExternal   InstanceStatus = "external"
	StatusSourceOnly InstanceStatus = "source-only"
)

func (InstanceStatus) Values() []InstanceStatus {
	return []InstanceStatus{StatusOwned, StatusOffRack, StatusPlanned, StatusExternal, StatusSourceOnly}
}

type PortDirection string

const (
	DirectionIn      PortDirection = "in"
	DirectionOut     PortDirection = "out"
	DirectionBoth    PortDirection = "both"
	DirectionUnknown PortDirection = "unknown"
)

func (PortDirection) Values() []PortDirection {
	return []PortDirection{DirectionIn, DirectionOut, DirectionBoth, DirectionUnknown}
}

type PortType string

const (
	PortJack    PortType = "jack"
	PortContact PortType = "contact"
)

func (PortType) Values() []PortType { return []PortType{PortJack, PortContact} }

// ControlKind is what a control does.
type ControlKind string

const (
	KindKnob     ControlKind = "knob"
	KindFader    ControlKind = "fader"
	KindSwitch   ControlKind = "switch"
	KindButton   ControlKind = "button"
	KindEncoder  ControlKind = "encoder"
	KindJoystick ControlKind = "joystick"
)

func (ControlKind) Values() []ControlKind {
	return []ControlKind{KindKnob, KindFader, KindSwitch, KindButton, KindEncoder, KindJoystick}
}

// ControlType is the hardware a button or switch is built as.
type ControlType string

const (
	TypePushbutton     ControlType = "pushbutton"
	TypeTouchpad       ControlType = "touchpad"
	TypeToggle         ControlType = "toggle"
	TypeRotarySelector ControlType = "rotary-selector"
	TypeSlide          ControlType = "slide"
)

func (ControlType) Values() []ControlType {
	return []ControlType{TypePushbutton, TypeTouchpad, TypeToggle, TypeRotarySelector, TypeSlide}
}

// KindOfType is the kind of control each type of hardware is for.
var KindOfType = map[ControlType]ControlKind{
	TypePushbutton: KindButton, TypeTouchpad: KindButton, TypeToggle: KindSwitch, TypeRotarySelector: KindSwitch, TypeSlide: KindSwitch,
}

type Axis string

const AxisHorizontal Axis = "horizontal"

func (Axis) Values() []Axis { return []Axis{AxisHorizontal} }

type Finish string

const (
	FinishPlastic Finish = "plastic"
	FinishMetal   Finish = "metal"
)

func (Finish) Values() []Finish { return []Finish{FinishPlastic, FinishMetal} }

// Rotation is how a module is turned in its row, Orientation how a source picture was turned.
type (
	Rotation    int
	Orientation int
)

func (Rotation) Values() []Rotation { return []Rotation{0, 180} }

func (Orientation) Values() []Orientation { return []Orientation{0, 90, 180, 270} }
