package modulebundle

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"io/fs"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/project"
)

func tinyPNG(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func definition() project.Definition {
	return project.Definition{ID: "bundle-test", Manufacturer: "Maker", Model: "Unit", HP: 2, PanelHeightMM: 128.5, Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}, PanelAsset: &project.Asset{Path: "panels/local-source.png", Source: project.Source{URL: "https://example.invalid/source", Label: "source"}}}
}
func TestRoundTripImagesAndCanonicalRegistration(t *testing.T) {
	original := tinyPNG(t)
	def := definition()
	frame := project.PanelAssetOriginalFrame{
		SourceSHA256:         sum([]byte("raw-original-image-bytes")),
		SourceSizePx:         project.SizePx{Width: 2400, Height: 1800},
		CropPx:               project.RectPx{X: 120, Y: 80, Width: 2160, Height: 1600},
		SourceOrientationDeg: 90,
		EnvelopeMM:           project.SizeMm{Width: 80, Height: 120},
		FaceRectMM:           project.RectMm{X: 4, Y: 5, Width: 72, Height: 110},
	}
	def.PanelAsset.OriginalFrame = &frame
	bundle, err := Export(project.Project{Definitions: []project.Definition{def}}, nil, func(string) ([]byte, error) { return original, nil })
	if err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(bundle), int64(len(bundle)))
	if err != nil {
		t.Fatal(err)
	}
	var manifestBytes []byte
	for _, entry := range zr.File {
		if entry.Name == ManifestPath {
			f, e := entry.Open()
			if e != nil {
				t.Fatal(e)
			}
			manifestBytes, e = io.ReadAll(f)
			f.Close()
			if e != nil {
				t.Fatal(e)
			}
		}
	}
	if bytes.Contains(manifestBytes, []byte("local-source.png")) {
		t.Fatal("bundle contains machine-local asset path")
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	if len(zr.File) != 2 {
		t.Fatalf("bundle has %d entries; want manifest and canonical panel PNG", len(zr.File))
	}
	var bundledPNG []byte
	for _, entry := range zr.File {
		if entry.Name != "assets/"+sum(original) {
			continue
		}
		assetEntry, err := entry.Open()
		if err != nil {
			t.Fatal(err)
		}
		bundledPNG, err = io.ReadAll(assetEntry)
		assetEntry.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	if !bytes.Equal(bundledPNG, original) {
		t.Fatal("bundle does not contain the canonical panel PNG")
	}
	if got := decoded.Definitions[0].PanelAsset.OriginalFrame; got == nil || *got != frame {
		t.Fatalf("decoded original frame = %#v, want %#v", got, frame)
	}
	if len(decoded.Preview.Definitions) != 1 || decoded.Preview.Definitions[0].Definition.PanelAsset.Path != "" || decoded.Preview.Definitions[0].Assets[0].SHA256 != sum(original) || decoded.Definitions[0].PanelAsset.Path != "bundle-assets/"+sum(original) {
		t.Fatalf("bad preview or import definition: %#v %#v", decoded.Preview, decoded.Definitions)
	}
	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	registered, err := RegisterAssets(decoded, store)
	if err != nil {
		t.Fatal(err)
	}
	if got := registered[0].PanelAsset.OriginalFrame; got == nil || *got != frame {
		t.Fatalf("registered original frame = %#v, want %#v", got, frame)
	}
	if registered[0].PanelAsset.Path == "" || registered[0].PanelAsset.Path == def.PanelAsset.Path {
		t.Fatalf("asset path not rewritten: %#v", registered[0].PanelAsset)
	}
	f, err := store.Open(filepath.Base(registered[0].PanelAsset.Path))
	if err != nil {
		t.Fatal(err)
	}
	canonical, err := io.ReadAll(f)
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(registered[0].PanelAsset.Path) != "local-"+sum(canonical)+".png" {
		t.Fatalf("canonical digest not represented by stored path: %s", registered[0].PanelAsset.Path)
	}
	bundle2, err := Export(project.Project{Definitions: registered}, nil, func(string) ([]byte, error) { return canonical, nil })
	if err != nil {
		t.Fatal(err)
	}
	decoded2, err := Decode(bundle2)
	if err != nil {
		t.Fatal(err)
	}
	if got := decoded2.Definitions[0].PanelAsset.OriginalFrame; got == nil || *got != frame {
		t.Fatalf("second decode original frame = %#v, want %#v", got, frame)
	}
	store2, err := panelasset.NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	registered2, err := RegisterAssets(decoded2, store2)
	if err != nil {
		t.Fatal(err)
	}
	if registered2[0].PanelAsset.Path != registered[0].PanelAsset.Path {
		t.Fatalf("canonical round-trip was not idempotent: %s != %s", registered2[0].PanelAsset.Path, registered[0].PanelAsset.Path)
	}
}
func TestEmptyAssetSourceRoundTripsAndUnsafeSourceRejects(t *testing.T) {
	original := tinyPNG(t)
	d := definition()
	d.PanelAsset.Source = project.Source{}
	bundle, err := Export(project.Project{Definitions: []project.Definition{d}}, nil, func(string) ([]byte, error) { return original, nil })
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	if decoded.Preview.Definitions[0].Definition.PanelAsset.Source != (project.Source{}) {
		t.Fatalf("unknown source was changed in preview: %#v", decoded.Preview.Definitions[0].Definition.PanelAsset.Source)
	}
	if err := project.ValidateDefinition(decoded.Definitions[0]); err != nil {
		t.Fatalf("unknown local panel source should validate: %v", err)
	}

	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "source-store"))
	if err != nil {
		t.Fatal(err)
	}
	registered, err := RegisterAssets(decoded, store)
	if err != nil {
		t.Fatal(err)
	}
	f, err := store.Open(filepath.Base(registered[0].PanelAsset.Path))
	if err != nil {
		t.Fatal(err)
	}
	canonical, err := io.ReadAll(f)
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	bundleAgain, err := Export(project.Project{Definitions: registered}, nil, func(string) ([]byte, error) { return canonical, nil })
	if err != nil {
		t.Fatal(err)
	}
	decodedAgain, err := Decode(bundleAgain)
	if err != nil {
		t.Fatal(err)
	}
	if decodedAgain.Definitions[0].PanelAsset.Source != (project.Source{}) {
		t.Fatalf("unknown source was invented on re-export: %#v", decodedAgain.Definitions[0].PanelAsset.Source)
	}

	unsafe := d
	unsafe.PanelAsset = cloneAsset(d.PanelAsset)
	unsafe.PanelAsset.Source = project.Source{URL: "file:///tmp/private-panel.png", Label: "local image"}
	unsafeBundle, err := Export(project.Project{Definitions: []project.Definition{unsafe}}, nil, func(string) ([]byte, error) { return original, nil })
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Decode(unsafeBundle); err == nil {
		t.Fatal("accepted populated source with an unsafe URL")
	}
}

func TestControlPhysicalTypeRoundTripsAndInvalidCombinationsReject(t *testing.T) {
	def := definition()
	def.PanelAsset = nil
	def.Controls = []project.Control{
		{ID: "button", Label: "Button", Kind: "button", PhysicalType: "touchpad"},
		{ID: "switchA", Label: "Rotary selector A", Kind: "switch", PhysicalType: "rotary-selector", Min: floatPointer(1), Max: floatPointer(4), Step: floatPointer(1)},
	}
	bundle, err := Export(project.Project{Definitions: []project.Definition{def}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	if got := decoded.Definitions[0].Controls[0].PhysicalType; got != "touchpad" {
		t.Fatalf("decoded physical type = %q", got)
	}
	if got := decoded.Definitions[0].Controls[1]; got.PhysicalType != "rotary-selector" || got.Min == nil || *got.Min != 1 || got.Max == nil || *got.Max != 4 || got.Step == nil || *got.Step != 1 {
		t.Fatalf("decoded rotary descriptor = %#v", got)
	}
	reexported, err := Export(project.Project{Definitions: decoded.Definitions}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	decodedAgain, err := Decode(reexported)
	if err != nil {
		t.Fatal(err)
	}
	if got := decodedAgain.Definitions[0].Controls[0].PhysicalType; got != "touchpad" {
		t.Fatalf("re-exported physical type = %q", got)
	}
	if got := decodedAgain.Definitions[0].Controls[1].PhysicalType; got != "rotary-selector" {
		t.Fatalf("re-exported rotary physical type = %q", got)
	}

	for _, tc := range []struct {
		name         string
		kind         project.ControlKind
		physicalType project.ControlType
	}{
		{name: "incompatible button descriptor", kind: "button", physicalType: "toggle"},
		{name: "descriptor on another kind", kind: "knob", physicalType: "pushbutton"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			invalid := def
			invalid.Controls = []project.Control{{ID: "control", Label: "Control", Kind: tc.kind, PhysicalType: tc.physicalType}}
			manifestBytes, err := json.Marshal(manifest{Version: Version, Definitions: []project.Definition{invalid}})
			if err != nil {
				t.Fatal(err)
			}
			var archive bytes.Buffer
			zw := zip.NewWriter(&archive)
			if err := writeEntry(zw, ManifestPath, manifestBytes); err != nil {
				t.Fatal(err)
			}
			if err := zw.Close(); err != nil {
				t.Fatal(err)
			}
			if _, err := Decode(archive.Bytes()); err == nil {
				t.Fatal("Decode accepted malformed control kind/physical type combination")
			}
		})
	}
}

func TestPhysicalControlBindingRoundTripsInNativeBundle(t *testing.T) {
	def := definition()
	def.PanelAsset = nil
	def.Controls = []project.Control{
		{ID: "cvType", Label: "CV Type", Kind: "button", PhysicalBinding: &project.PhysicalBinding{ActuatorControlID: "stageButton8", ModifierControlID: "alt"}},
		{ID: "stageButton8", Label: "Stage 8", Kind: "button"},
		{ID: "alt", Label: "ALT", Kind: "button"},
	}
	bundle, err := Export(project.Project{Definitions: []project.Definition{def}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	want := project.PhysicalBinding{ActuatorControlID: "stageButton8", ModifierControlID: "alt"}
	if got := decoded.Definitions[0].Controls[0].PhysicalBinding; got == nil || *got != want {
		t.Fatalf("decoded physical binding = %#v, want %#v", got, want)
	}
	reexported, err := Export(project.Project{Definitions: decoded.Definitions}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	decodedAgain, err := Decode(reexported)
	if err != nil {
		t.Fatal(err)
	}
	if got := decodedAgain.Definitions[0].Controls[0].PhysicalBinding; got == nil || *got != want {
		t.Fatalf("re-exported physical binding = %#v, want %#v", got, want)
	}
}

// Everything a definition can say about how its hardware looks survives export, import and export again.
func TestHardwareLookRoundTripsInNativeBundle(t *testing.T) {
	def := definition()
	def.PanelAsset = nil
	def.Ports = []project.Port{{ID: "in", Label: "In", XMM: 5, YMM: 100, Direction: "in", Color: "#c8232c"}}
	def.Controls = []project.Control{
		{ID: "range", Label: "Range", Kind: "switch", Axis: "horizontal", Color: "#1f5fbf", Options: []string{"lo", "hi"}},
		{ID: "wave", Label: "Wave", Kind: "switch", PhysicalType: "rotary-selector", Min: floatPointer(1), Max: floatPointer(4), Step: floatPointer(1), StartDeg: floatPointer(-60), EndDeg: floatPointer(0)},
		{ID: "level", Label: "Level", Kind: "fader", Color: "#f0efe9", AngleDeg: -45, CapWidthMM: 9, CapLengthMM: 3},
		{ID: "gain", Label: "Gain", Kind: "knob", Color: "#c8232c", CapFinish: "plastic", BodyColor: "#141517", BodyFinish: "metal"},
		{ID: "vector", Label: "Vector", Kind: "joystick", DiameterMM: 8, Default: "centre"},
	}
	def.Screens = &[]project.Display{{X: 1, Y: 10, Width: 8, Height: 6}}
	def.Screws = &[]project.PointMm{}
	want := []project.Definition{def}
	for range 2 {
		bundle, err := Export(project.Project{Definitions: want}, nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		decoded, err := Decode(bundle)
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(decoded.Definitions, want) {
			t.Fatalf("decoded = %#v, want %#v", decoded.Definitions, want)
		}
		want = decoded.Definitions
	}
}
func floatPointer(value float64) *float64 { return &value }

func TestDecodeRejectsTraversalEntry(t *testing.T) {
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	if _, err := zw.Create("../outside"); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := Decode(b.Bytes()); err == nil {
		t.Fatal("accepted traversal entry")
	}
}
func TestDecodeRejectsAssetDigestMismatch(t *testing.T) {
	good := tinyPNG(t)
	sumGood := sum(good)
	bad := append([]byte(nil), good...)
	bad[len(bad)-1] ^= 1
	d := definition()
	d.PanelAsset.Path = "bundle-assets/" + sumGood
	m := manifest{Version: Version, Definitions: []project.Definition{d}, Assets: []Asset{{DefinitionID: d.ID, Kind: "panel", Entry: "assets/" + sumGood, SourceSHA256: sumGood, SizeBytes: len(bad)}}}
	mb, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	var b bytes.Buffer
	zw := zip.NewWriter(&b)
	if err = writeEntry(zw, ManifestPath, mb); err != nil {
		t.Fatal(err)
	}
	if err = writeEntry(zw, "assets/"+sumGood, bad); err != nil {
		t.Fatal(err)
	}
	if err = zw.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err = Decode(b.Bytes()); err == nil {
		t.Fatal("accepted asset whose source digest does not match")
	}
}
func sum(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }

func TestExportLeavesOutABuiltinPictureThatIsNotThere(t *testing.T) {
	missing := func(string) ([]byte, error) { return nil, fs.ErrNotExist }
	def := definition()
	def.PanelAsset.Path = "panels/shipped.png"
	bundle, err := Export(project.Project{Definitions: []project.Definition{def}}, nil, missing)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	if decoded.Definitions[0].PanelAsset != nil {
		t.Fatalf("exported a picture that is not there: %#v", decoded.Definitions[0].PanelAsset)
	}
	if _, err := Export(project.Project{Definitions: []project.Definition{definition()}}, nil, missing); err == nil {
		t.Fatal("exported a module whose uploaded picture is lost")
	}
}
