package modulebundle

import (
	"archive/zip"
	"bytes"
	"github.com/devboy/stellwerk/internal/panelimage"
	"image"
	"image/jpeg"
	"io"
	"path/filepath"
	"testing"

	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/project"
)

func TestBundleRejectsCanonicalImageOver32MiB(t *testing.T) {
	data := make([]byte, panelimage.MaxCanonicalBytes+1)
	if err := validateImage(data); err == nil {
		t.Fatal("accepted image larger than 32 MiB")
	}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = store.RegisterCanonicalPNG(data); err == nil {
		t.Fatal("registered PNG larger than 32 MiB")
	}
}

type repeatedByteReader struct{}

func (repeatedByteReader) Read(p []byte) (int, error) {
	for i := range p {
		p[i] = 'x'
	}
	return len(p), nil
}

func TestBundleRejectsUncompressedAggregateOver64MiB(t *testing.T) {
	var data bytes.Buffer
	zw := zip.NewWriter(&data)
	entry, err := zw.Create("assets/large")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = io.CopyN(entry, repeatedByteReader{}, int64(MaxBundleBytes)+1); err != nil {
		t.Fatal(err)
	}
	if err = zw.Close(); err != nil {
		t.Fatal(err)
	}
	if data.Len() >= MaxBundleBytes {
		t.Fatalf("test archive was not compressed: %d", data.Len())
	}
	if _, err = Decode(data.Bytes()); err == nil {
		t.Fatal("accepted ZIP whose uncompressed aggregate exceeds 64 MiB")
	}
}

func TestLargeCanonicalStoreImageRoundTrip(t *testing.T) {
	// A lossy, noisy source JPEG stays below the raw-upload limit while its
	// normalized PNG derivative is intentionally larger than 8 MiB.
	img := image.NewRGBA(image.Rect(0, 0, 1750, 1750))
	rng := uint32(0x12345678)
	for i := 0; i < len(img.Pix); i += 4 {
		rng ^= rng << 13
		rng ^= rng >> 17
		rng ^= rng << 5
		img.Pix[i] = byte(rng)
		rng ^= rng << 13
		rng ^= rng >> 17
		rng ^= rng << 5
		img.Pix[i+1] = byte(rng)
		rng ^= rng << 13
		rng ^= rng >> 17
		rng ^= rng << 5
		img.Pix[i+2] = byte(rng)
		img.Pix[i+3] = 255
	}
	var source bytes.Buffer
	if err := jpeg.Encode(&source, img, &jpeg.Options{Quality: 65}); err != nil {
		t.Fatal(err)
	}
	if source.Len() > panelimage.MaxBytes {
		t.Fatalf("test JPEG exceeds raw input limit: %d", source.Len())
	}

	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "source-store"))
	if err != nil {
		t.Fatal(err)
	}
	assetPath, err := store.Register(source.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	file, err := store.Open(filepath.Base(assetPath))
	if err != nil {
		t.Fatal(err)
	}
	canonical, err := io.ReadAll(file)
	file.Close()
	if err != nil {
		t.Fatal(err)
	}
	if len(canonical) <= panelimage.MaxBytes {
		t.Fatalf("test derivative did not exceed raw limit: %d", len(canonical))
	}
	wantCanonicalPath := "panels/local-" + sum(canonical) + ".png"
	if assetPath != wantCanonicalPath {
		t.Fatalf("sanitized path=%q, want %q", assetPath, wantCanonicalPath)
	}

	definition := project.Definition{ID: "large-image", Manufacturer: "Maker", Model: "Noisy", HP: 2, PanelHeightMM: 128.5, Ports: []project.Port{}, Controls: []project.Control{}, Sources: []project.Source{}, PanelAsset: &project.Asset{Path: assetPath, Source: project.Source{URL: "https://example.invalid/panel", Label: "fixture"}}}
	bundle, err := Export(project.Project{Definitions: []project.Definition{definition}}, nil, func(string) ([]byte, error) { return canonical, nil })
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := Decode(bundle)
	if err != nil {
		t.Fatal(err)
	}
	other, err := panelasset.NewStore(filepath.Join(t.TempDir(), "target-store"))
	if err != nil {
		t.Fatal(err)
	}
	registered, err := RegisterAssets(decoded, other)
	if err != nil {
		t.Fatal(err)
	}
	if registered[0].PanelAsset.Path != assetPath {
		t.Fatalf("canonical import changed path: %q != %q", registered[0].PanelAsset.Path, assetPath)
	}
	f, err := other.Open(filepath.Base(registered[0].PanelAsset.Path))
	if err != nil {
		t.Fatal(err)
	}
	canonical2, err := io.ReadAll(f)
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	bundle2, err := Export(project.Project{Definitions: registered}, nil, func(string) ([]byte, error) { return canonical2, nil })
	if err != nil {
		t.Fatal(err)
	}
	decoded2, err := Decode(bundle2)
	if err != nil {
		t.Fatal(err)
	}
	third, err := panelasset.NewStore(filepath.Join(t.TempDir(), "third-store"))
	if err != nil {
		t.Fatal(err)
	}
	registered2, err := RegisterAssets(decoded2, third)
	if err != nil {
		t.Fatal(err)
	}
	if registered2[0].PanelAsset.Path != assetPath {
		t.Fatalf("canonical import-export-import was not idempotent: %q != %q", registered2[0].PanelAsset.Path, assetPath)
	}
}
