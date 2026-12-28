package project

type Source struct {
	URL     string `json:"url" yaml:"url"`
	Label   string `json:"label" yaml:"label"`
	License string `json:"license,omitempty" yaml:"license,omitempty"`
}

type Asset struct {
	Path          string                   `json:"path" yaml:"path"`
	Source        Source                   `json:"source" yaml:"source"`
	Registration  AssetRegistration        `json:"registration,omitempty" yaml:"registration,omitempty"`
	OriginalFrame *PanelAssetOriginalFrame `json:"originalFrame,omitempty" yaml:"originalFrame,omitempty"`
	// Permission is what is allowed for this picture; its Source says where it came from.
	Permission Permission `json:"permission,omitempty" yaml:"permission,omitempty"`
}

type PhysicalBinding struct {
	ActuatorControlID string `json:"actuatorControlId" yaml:"actuatorControlId"`
	ModifierControlID string `json:"modifierControlId" yaml:"modifierControlId"`
}

type SizePx struct {
	Width  float64 `json:"width" yaml:"width"`
	Height float64 `json:"height" yaml:"height"`
}

// RectPx is a half-open crop rectangle in unrotated source pixel-edge coordinates.
type RectPx struct {
	X      float64 `json:"x" yaml:"x"`
	Y      float64 `json:"y" yaml:"y"`
	Width  float64 `json:"width" yaml:"width"`
	Height float64 `json:"height" yaml:"height"`
}

type SizeMm struct {
	Width  float64 `json:"width" yaml:"width"`
	Height float64 `json:"height" yaml:"height"`
}

type PointMm struct {
	X float64 `json:"x" yaml:"x"`
	Y float64 `json:"y" yaml:"y"`
}

type RectMm struct {
	X      float64 `json:"x" yaml:"x"`
	Y      float64 `json:"y" yaml:"y"`
	Width  float64 `json:"width" yaml:"width"`
	Height float64 `json:"height" yaml:"height"`
}

// PanelAssetOriginalFrame records the original raster frame used to normalize a panel asset; it stores no image bytes.
type PanelAssetOriginalFrame struct {
	SourceSHA256         string      `json:"sourceSha256" yaml:"sourceSha256"`
	SourceSizePx         SizePx      `json:"sourceSizePx" yaml:"sourceSizePx"`
	CropPx               RectPx      `json:"cropPx" yaml:"cropPx"`
	SourceOrientationDeg Orientation `json:"sourceOrientationDeg" yaml:"sourceOrientationDeg"`
	EnvelopeMM           SizeMm      `json:"envelopeMm" yaml:"envelopeMm"`
	FaceRectMM           RectMm      `json:"faceRectMm" yaml:"faceRectMm"`
}

type Port struct {
	ID           string        `json:"id" yaml:"id"`
	Label        string        `json:"label" yaml:"label"`
	XMM          float64       `json:"xMm" yaml:"xMm"`
	YMM          float64       `json:"yMm" yaml:"yMm"`
	Direction    PortDirection `json:"direction" yaml:"direction"`
	PhysicalType PortType      `json:"physicalType,omitempty" yaml:"physicalType,omitempty"`
	Signal       string        `json:"signal,omitempty" yaml:"signal,omitempty"`
	Voltage      string        `json:"voltage,omitempty" yaml:"voltage,omitempty"`
	DiameterMM   float64       `json:"diameterMm,omitempty" yaml:"diameterMm,omitempty"`
	Color        string        `json:"color,omitempty" yaml:"color,omitempty"`
	// Nut is "hex" for a six-sided nut, "slotted" for a smooth round one with two notches or "round" for one without; TurnDeg is how far it or a socket's flange is turned.
	Nut string `json:"nut,omitempty" yaml:"nut,omitempty"`
	// SleeveColor is the threaded collar inside the nut, around the hole, where it is not bare metal.
	SleeveColor string  `json:"sleeveColor,omitempty" yaml:"sleeveColor,omitempty"`
	TurnDeg     float64 `json:"turnDeg,omitempty" yaml:"turnDeg,omitempty"`
	// NutColor is the finish of a nut that is not bare metal.
	NutColor string `json:"nutColor,omitempty" yaml:"nutColor,omitempty"`
	// Socket is "din" for a five-pin DIN socket on a metal flange with screws or "din-ring" for one in a plain round ring,
	// DiameterMM then being the flange or ring, or "6.35" for a quarter-inch jack, "rca" for a phono jack in Color, "xlr"
	// for a three-pin socket (an output has pins, an input holes), "combo" for one that takes XLR and quarter-inch,
	// "bnc" for a bayonet socket, "usb-a", "usb-b", "usb-c", "usb-mini" or "usb-micro", "hdmi" of any size, or "toslink"
	// for an optical one; DiameterMM is the width of the last three kinds. "pin" is a bare metal pin that a crocodile clip
	// holds on to, DiameterMM then being the width of its foot; several clips share one, and its Direction is "both"
	// where the maker gives none.
	Socket Socket `json:"socket,omitempty" yaml:"socket,omitempty"`
	// MidiType is how a MIDI jack of 3.5 or 6.35 mm is wired, "A" or "B" or "switchable"; empty where no source says.
	MidiType MidiType `json:"midiType,omitempty" yaml:"midiType,omitempty"`
	// Level is set where the maker states it; empty leaves it to what the socket and the kind of module tell.
	Level Level `json:"level,omitempty" yaml:"level,omitempty"`
	// Kept marks a jack the library no longer has, which a rack holds on to for its cable.
	Kept bool `json:"kept,omitempty" yaml:"kept,omitempty"`
}

// Display is the glass of a screen.
type Display struct {
	X      float64 `json:"x" yaml:"x"`
	Y      float64 `json:"y" yaml:"y"`
	Width  float64 `json:"width" yaml:"width"`
	Height float64 `json:"height" yaml:"height"`
	// Color tints the glass; without it the glass is dark.
	Color string `json:"color,omitempty" yaml:"color,omitempty"`
}

// ScrewHead is a screw seen on the panel that holds no rail, unlike the mounting screws.
type ScrewHead struct {
	X          float64 `json:"x" yaml:"x"`
	Y          float64 `json:"y" yaml:"y"`
	DiameterMM float64 `json:"diameterMm" yaml:"diameterMm"`
	Color      string  `json:"color,omitempty" yaml:"color,omitempty"`
	// Drive is what turns it: "slot" or "hex"; a cross without one.
	Drive string `json:"drive,omitempty" yaml:"drive,omitempty"`
}

// PanelSocket is a socket seen on the panel that no patch cable goes into, such as one for a memory stick.
type PanelSocket struct {
	// Socket is a kind a Port can have.
	Socket  Socket  `json:"socket" yaml:"socket"`
	X       float64 `json:"x" yaml:"x"`
	Y       float64 `json:"y" yaml:"y"`
	WidthMM float64 `json:"widthMm" yaml:"widthMm"`
	TurnDeg float64 `json:"turnDeg,omitempty" yaml:"turnDeg,omitempty"`
	Color   string  `json:"color,omitempty" yaml:"color,omitempty"`
}

// Keyboard is a row of piano keys. It has no value and takes no cable, so it is only seen.
type Keyboard struct {
	// First is the lowest note, a white one; Keys counts the white and the black ones, up to another white one.
	First Note `json:"first" yaml:"first"`
	Keys  int  `json:"keys" yaml:"keys"`
	// X and Y are the top left corner of the field the white keys fill, WidthMM how wide that is.
	X       float64 `json:"x" yaml:"x"`
	Y       float64 `json:"y" yaml:"y"`
	WidthMM float64 `json:"widthMm" yaml:"widthMm"`
	// WhiteMM and BlackMM are how long the keys are. White ones may hang over the lower edge.
	WhiteMM float64 `json:"whiteMm" yaml:"whiteMm"`
	BlackMM float64 `json:"blackMm" yaml:"blackMm"`
	// RiseMM is how far the white keys stand above the panel, where that is not usual.
	RiseMM     float64 `json:"riseMm,omitempty" yaml:"riseMm,omitempty"`
	WhiteColor string  `json:"whiteColor,omitempty" yaml:"whiteColor,omitempty"`
	BlackColor string  `json:"blackColor,omitempty" yaml:"blackColor,omitempty"`
}

// Keycap is the cap of a rectangular button or touch key, or the rocker of a switch.
type Keycap struct {
	WidthMM  float64 `json:"widthMm" yaml:"widthMm"`
	HeightMM float64 `json:"heightMm" yaml:"heightMm"`
	// Oval rounds the ends fully; Dish is a shallow round hollow for the finger.
	Oval bool `json:"oval,omitempty" yaml:"oval,omitempty"`
	Dish bool `json:"dish,omitempty" yaml:"dish,omitempty"`
	// Point makes the key a triangle pointing "left" or "right".
	Point string `json:"point,omitempty" yaml:"point,omitempty"`
	// Flat is a pad that is part of the panel: no rim, shade or gloss.
	Flat bool `json:"flat,omitempty" yaml:"flat,omitempty"`
}

// Skirt is the wider round foot of a knob. DiameterMM is then the skirt's, and Knob the share of it the knob takes.
type Skirt struct {
	Color string  `json:"color" yaml:"color"`
	Knob  float64 `json:"knob" yaml:"knob"`
	// Ink makes it a dial numbered in this colour, which stands still; without it the skirt turns with the knob.
	Ink string `json:"ink,omitempty" yaml:"ink,omitempty"`
	// Dot colours the sign where a turning skirt points; Sign is "triangle" where that is not a dot.
	Dot  string `json:"dot,omitempty" yaml:"dot,omitempty"`
	Sign string `json:"sign,omitempty" yaml:"sign,omitempty"`
	// Ribs counts the notches around a turning skirt's rim.
	Ribs int `json:"ribs,omitempty" yaml:"ribs,omitempty"`
	// Finish is what a turning skirt is made of: "clear" is see-through, tinted in Color.
	Finish Finish `json:"finish,omitempty" yaml:"finish,omitempty"`
}

type Control struct {
	ID              string           `json:"id" yaml:"id"`
	Label           string           `json:"label" yaml:"label"`
	XMM             float64          `json:"xMm" yaml:"xMm"`
	YMM             float64          `json:"yMm" yaml:"yMm"`
	Kind            ControlKind      `json:"kind" yaml:"kind"`
	PhysicalType    ControlType      `json:"physicalType,omitempty" yaml:"physicalType,omitempty"`
	PhysicalBinding *PhysicalBinding `json:"physicalBinding,omitempty" yaml:"physicalBinding,omitempty"`

	Min        *float64 `json:"min,omitempty" yaml:"min,omitempty"`
	Max        *float64 `json:"max,omitempty" yaml:"max,omitempty"`
	Step       *float64 `json:"step,omitempty" yaml:"step,omitempty"`
	Options    []string `json:"options,omitempty" yaml:"options,omitempty"`
	Default    any      `json:"default,omitempty" yaml:"default,omitempty"`
	DiameterMM float64  `json:"diameterMm,omitempty" yaml:"diameterMm,omitempty"`
	// RiseMM is how far a knob, button, key or lever stands out of the panel, where that is not usual for its size.
	RiseMM   float64 `json:"riseMm,omitempty" yaml:"riseMm,omitempty"`
	TravelMM float64 `json:"travelMm,omitempty" yaml:"travelMm,omitempty"`
	Axis     Axis    `json:"axis,omitempty" yaml:"axis,omitempty"`
	// AngleDeg tilts the travel of a lever or cap, clockwise from upright. Axis "horizontal" is its way of saying 90.
	AngleDeg    float64 `json:"angleDeg,omitempty" yaml:"angleDeg,omitempty"`
	CapWidthMM  float64 `json:"capWidthMm,omitempty" yaml:"capWidthMm,omitempty"`
	CapLengthMM float64 `json:"capLengthMm,omitempty" yaml:"capLengthMm,omitempty"`
	Color       string  `json:"color,omitempty" yaml:"color,omitempty"`
	// What a knob is made of where its photograph misleads: its cap takes Color, the rest is said here.
	CapFinish  Finish `json:"capFinish,omitempty" yaml:"capFinish,omitempty"`
	BodyColor  string `json:"bodyColor,omitempty" yaml:"bodyColor,omitempty"`
	BodyFinish Finish `json:"bodyFinish,omitempty" yaml:"bodyFinish,omitempty"`
	// Grip is the outline of a knob, for a fader cap "ball" (oval), "lit" (a lamp in it), "rounded" or "crossfader" (tall,
	// hollowed for a finger on each side), for a joystick "stick" (a long one in a round well), and for a button with a
	// keycap "pad" (soft, to be played); Flutes how many cuts it has.
	Grip   string `json:"grip,omitempty" yaml:"grip,omitempty"`
	Flutes int    `json:"flutes,omitempty" yaml:"flutes,omitempty"`
	// Mark is how a knob shows where it points.
	Mark      string `json:"mark,omitempty" yaml:"mark,omitempty"`
	MarkColor string `json:"markColor,omitempty" yaml:"markColor,omitempty"`
	// Drive makes a knob a trimmer, a screw head turned by a "slot" or "hex" tool.
	Drive string `json:"drive,omitempty" yaml:"drive,omitempty"`
	// Nut is "round" for a toggle on a round nut; a hex one without it.
	Nut string `json:"nut,omitempty" yaml:"nut,omitempty"`
	// NutColor is the finish of a toggle's nut that is not bare metal, TurnDeg how far its hex nut is turned.
	NutColor string  `json:"nutColor,omitempty" yaml:"nutColor,omitempty"`
	TurnDeg  float64 `json:"turnDeg,omitempty" yaml:"turnDeg,omitempty"`
	// FaceShare is the part of a knob's radius its face takes.
	FaceShare float64 `json:"faceShare,omitempty" yaml:"faceShare,omitempty"`
	Skirt     *Skirt  `json:"skirt,omitempty" yaml:"skirt,omitempty"`
	Keycap    *Keycap `json:"keycap,omitempty" yaml:"keycap,omitempty"`
	// Bezel is the rim around a button or key, Collar the ring under a toggle.
	Bezel  string `json:"bezel,omitempty" yaml:"bezel,omitempty"`
	Collar string `json:"collar,omitempty" yaml:"collar,omitempty"`
	// StartDeg and EndDeg are the clock angles of the ends of a knob's or rotary selector's turn, clockwise from 12.
	StartDeg *float64 `json:"startDeg,omitempty" yaml:"startDeg,omitempty"`
	EndDeg   *float64 `json:"endDeg,omitempty" yaml:"endDeg,omitempty"`
}

type Definition struct {
	ID            string  `json:"id" yaml:"id"`
	Manufacturer  string  `json:"manufacturer" yaml:"manufacturer"`
	Model         string  `json:"model" yaml:"model"`
	Variant       string  `json:"variant" yaml:"variant"`
	HP            float64 `json:"hp" yaml:"hp"`
	PanelHeightMM float64 `json:"panelHeightMm" yaml:"panelHeightMm"`
	DepthMM       float64 `json:"depthMm,omitempty" yaml:"depthMm,omitempty"`
	Description   string  `json:"description,omitempty" yaml:"description,omitempty"`
	// Does is what the module does, the main kind first. A user's own module may leave it out.
	Does []ModuleKind `json:"does,omitempty" yaml:"does,omitempty"`
	// Accessory marks a module made to go with another one: an expander, a panel for its back-side connections or an
	// add-on to it. A search lists it after a module that matches the words as well.
	Accessory        bool      `json:"accessory,omitempty" yaml:"accessory,omitempty"`
	Passive          bool      `json:"passive,omitempty" yaml:"passive,omitempty"`
	Power            *Rails    `json:"power,omitempty" yaml:"power,omitempty"`
	PowerSource      *Source   `json:"powerSource,omitempty" yaml:"powerSource,omitempty"`
	Finish           string    `json:"finish,omitempty" yaml:"finish,omitempty"`
	Ports            []Port    `json:"ports" yaml:"ports"`
	Controls         []Control `json:"controls" yaml:"controls"`
	Sources          []Source  `json:"sources" yaml:"sources"`
	PanelAsset       *Asset    `json:"panelAsset,omitempty" yaml:"panelAsset,omitempty"`
	ModelAsset       *Asset    `json:"modelAsset,omitempty" yaml:"modelAsset,omitempty"`
	AnnotationStatus string    `json:"annotationStatus,omitempty" yaml:"annotationStatus,omitempty"`
	// Screens are the glass areas in panel millimetres.
	Screens    *[]Display    `json:"screens,omitempty" yaml:"screens,omitempty"`
	ScrewHeads []ScrewHead   `json:"screwHeads,omitempty" yaml:"screwHeads,omitempty"`
	Sockets    []PanelSocket `json:"sockets,omitempty" yaml:"sockets,omitempty"`
	Keyboard   *Keyboard     `json:"keyboard,omitempty" yaml:"keyboard,omitempty"`
	// ScrewColor is the finish of the mounting screws where they are not bare metal.
	ScrewColor string `json:"screwColor,omitempty" yaml:"screwColor,omitempty"`
	// Screws are the mounting screws in panel millimetres. Absent places them by width; empty means none.
	Screws *[]PointMm `json:"screws,omitempty" yaml:"screws,omitempty"`
	// StandIn marks a module that is not in the library. It has only what the rack knows about it.
	StandIn bool `json:"standIn,omitempty" yaml:"standIn,omitempty"`
	// Imported marks a stand-in that came with a ModularGrid rack; it turns into the module once the library has it.
	Imported bool `json:"imported,omitempty" yaml:"imported,omitempty"`
	// Aliases are other names the module is known by.
	Aliases []string `json:"aliases,omitempty" yaml:"aliases,omitempty"`
	// CoMakers are those a file may list the module under besides its manufacturer: who designed it or made it with them.
	CoMakers []string `json:"coMakers,omitempty" yaml:"coMakers,omitempty"`
	// Variants are the faceplates the module comes with, if there is more than one look to tell apart.
	Variants       []Variant `json:"variants,omitempty" yaml:"variants,omitempty"`
	DefaultVariant string    `json:"defaultVariant,omitempty" yaml:"defaultVariant,omitempty"`
}

type Instance struct {
	ID           string `json:"id" yaml:"id"`
	DefinitionID string `json:"definitionId" yaml:"definitionId"`
	// Variant is the faceplate this one has; none, or one the module no longer has, means the default.
	Variant string         `json:"variant,omitempty" yaml:"variant,omitempty"`
	Status  InstanceStatus `json:"status" yaml:"status"`
	// Values are the positions of controls: a number on the control's own range (without one, 0 is fully left or down and
	// 10 fully right or up), one of its options, or true (up) or false (down) for a switch without options.
	Values      map[string]any `json:"values" yaml:"values"`
	Settings    map[string]any `json:"settings,omitempty" yaml:"settings,omitempty"`
	RotationDeg Rotation       `json:"rotationDeg,omitempty" yaml:"rotationDeg,omitempty"`
	Locked      bool           `json:"locked,omitempty" yaml:"locked,omitempty"`
	Notes       string         `json:"notes,omitempty" yaml:"notes,omitempty"`
}

type Bank struct {
	ID          string  `json:"id" yaml:"id"`
	Label       string  `json:"label" yaml:"label"`
	TiltDeg     float64 `json:"tiltDeg" yaml:"tiltDeg"`
	XMM         float64 `json:"xMm" yaml:"xMm"`
	YMM         float64 `json:"yMm" yaml:"yMm"`
	ZMM         float64 `json:"zMm" yaml:"zMm"`
	WallDepthMM float64 `json:"wallDepthMm" yaml:"wallDepthMm"`
}

type Row struct {
	ID         string  `json:"id" yaml:"id"`
	BankID     string  `json:"bankId" yaml:"bankId"`
	Label      string  `json:"label" yaml:"label"`
	CapacityHP float64 `json:"capacityHp" yaml:"capacityHp"`
	PitchMM    float64 `json:"pitchMm" yaml:"pitchMm"`
	OffsetMM   float64 `json:"offsetMm" yaml:"offsetMm"`
	// Format is missing for a 3U row.
	Format RowFormat `json:"format,omitempty" yaml:"format,omitempty"`
}

type Placement struct {
	InstanceID string  `json:"instanceId" yaml:"instanceId"`
	RowID      string  `json:"rowId" yaml:"rowId"`
	XHP        float64 `json:"xHp" yaml:"xHp"`
}

type Dimensions3 struct {
	WidthMM  float64 `json:"widthMm" yaml:"widthMm"`
	HeightMM float64 `json:"heightMm" yaml:"heightMm"`
	DepthMM  float64 `json:"depthMm" yaml:"depthMm"`
}

type CaseSpecification struct {
	Manufacturer     string      `json:"manufacturer" yaml:"manufacturer"`
	Model            string      `json:"model" yaml:"model"`
	Finish           string      `json:"finish,omitempty" yaml:"finish,omitempty"`
	OpenMM           Dimensions3 `json:"openMm" yaml:"openMm"`
	ClosedMM         Dimensions3 `json:"closedMm" yaml:"closedMm"`
	PowerSupplyCount int         `json:"powerSupplyCount" yaml:"powerSupplyCount"`
	PowerSupplyLabel string      `json:"powerSupplyLabel" yaml:"powerSupplyLabel"`
	BusBoardCount    int         `json:"busBoardCount" yaml:"busBoardCount"`
}

// CaseLimits is what a case can take: the current its supplies give and the room behind the panels.
type CaseLimits struct {
	// SupplyMa is what all supplies give together.
	SupplyMa     *Rails  `json:"supplyMa,omitempty" yaml:"supplyMa,omitempty"`
	SupplySource *Source `json:"supplySource,omitempty" yaml:"supplySource,omitempty"`
	// ModuleDepthMM is the least room behind a panel; above a power supply only DepthAboveSupplyMM is left.
	ModuleDepthMM      float64 `json:"moduleDepthMm,omitempty" yaml:"moduleDepthMm,omitempty"`
	DepthAboveSupplyMM float64 `json:"depthAboveSupplyMm,omitempty" yaml:"depthAboveSupplyMm,omitempty"`
}

type Case struct {
	// Body is the kind of case: missing or BodyLake for the own one, BodyTravel for a travel case, BodyFold for one in two halves, BodySkiff for a low one.
	Body               CaseBody           `json:"body,omitempty" yaml:"body,omitempty"`
	Name               string             `json:"name" yaml:"name"`
	Banks              []Bank             `json:"banks" yaml:"banks"`
	Rows               []Row              `json:"rows" yaml:"rows"`
	Placements         []Placement        `json:"placements" yaml:"placements"`
	SourceNotes        []string           `json:"sourceNotes" yaml:"sourceNotes"`
	GeometryConfidence string             `json:"geometryConfidence" yaml:"geometryConfidence"`
	Specification      *CaseSpecification `json:"specification,omitempty" yaml:"specification,omitempty"`
	Limits             *CaseLimits        `json:"limits,omitempty" yaml:"limits,omitempty"`
	// OtherLimits are those of the other kind of case, kept for the way back.
	OtherLimits *CaseLimits `json:"otherLimits,omitempty" yaml:"otherLimits,omitempty"`
}

type Endpoint struct {
	InstanceID string `json:"instanceId" yaml:"instanceId"`
	PortID     string `json:"portId" yaml:"portId"`
}

type Connection struct {
	ID         string   `json:"id" yaml:"id"`
	From       Endpoint `json:"from" yaml:"from"`
	To         Endpoint `json:"to" yaml:"to"`
	Color      string   `json:"color,omitempty" yaml:"color,omitempty"`
	Annotation string   `json:"annotation,omitempty" yaml:"annotation,omitempty"`
}

type Path struct {
	ID            string   `json:"id" yaml:"id"`
	Label         string   `json:"label" yaml:"label"`
	Annotation    string   `json:"annotation" yaml:"annotation"`
	Color         string   `json:"color" yaml:"color"`
	ConnectionIDs []string `json:"connectionIds" yaml:"connectionIds"`
}

type Patch struct {
	Connections []Connection `json:"connections" yaml:"connections"`
	Paths       []Path       `json:"paths" yaml:"paths"`
}

type Project struct {
	Version int `json:"version" yaml:"version"`
	// Name is for whoever has nothing but this content: a file, a link or an older Stellwerk. The rack of a list is called
	// what the list says, and this is written from there with every save.
	Name        string       `json:"name" yaml:"name"`
	Definitions []Definition `json:"definitions" yaml:"definitions"`
	Instances   []Instance   `json:"instances" yaml:"instances"`
	Case        Case         `json:"case" yaml:"case"`
	Patch       Patch        `json:"patch" yaml:"patch"`
}

type ProjectResponse struct {
	Project  Project  `json:"project"`
	Warnings []string `json:"warnings"`
}
