package panelasset

import (
	"bytes"
	"github.com/devboy/stellwerk/internal/panelimage"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func pngBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	img.Set(0, 0, color.RGBA{R: 220, G: 80, B: 20, A: 255})
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestRegisterAcceptsJPEGAndNormalizesIt(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var source bytes.Buffer
	if err := jpeg.Encode(&source, image.NewRGBA(image.Rect(0, 0, 7, 5)), nil); err != nil {
		t.Fatal(err)
	}
	path, err := store.Register(source.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	f, err := store.Open(strings.TrimPrefix(path, "panels/"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	_, format, err := image.Decode(f)
	if err != nil || format != "png" {
		t.Fatalf("normalized format=%q err=%v", format, err)
	}
}

func TestRegisterNormalizesAndStores(t *testing.T) {
	store, err := NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	data := pngBytes(t, 12, 8)
	got, err := store.Register(data)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(got, "panels/local-") || !strings.HasSuffix(got, ".png") || len(got) != len("panels/local-")+64+len(".png") {
		t.Fatalf("unexpected path %q", got)
	}
	again, err := store.Register(data)
	if err != nil || again != got {
		t.Fatalf("repeat register = %q, %v; want %q", again, err, got)
	}
	f, err := store.Open(strings.TrimPrefix(got, "panels/"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	img, format, err := image.Decode(f)
	if err != nil || format != "png" || img.Bounds().Dx() != 12 || img.Bounds().Dy() != 8 {
		t.Fatalf("decoded normalized image: format=%q bounds=%v err=%v", format, img.Bounds(), err)
	}
}

func TestRegisterRejectsInvalidAndOversizedDimensions(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range [][]byte{nil, []byte("<svg><script/></svg>"), bytes.Repeat([]byte{'x'}, panelimage.MaxBytes+1), pngBytes(t, panelimage.MaxWidth+1, 1)} {
		if _, err := store.Register(input); err == nil {
			t.Fatalf("accepted invalid input (%d bytes)", len(input))
		}
	}
	entries, err := os.ReadDir(store.dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("invalid imports wrote files: %v", entries)
	}
}

func TestStoredPicturesAreServedByStrictPaths(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	stored, err := store.Register(pngBytes(t, 4, 3))
	if err != nil {
		t.Fatal(err)
	}
	get := httptest.NewRecorder()
	NewAssetHandler(store).ServeHTTP(get, httptest.NewRequest(http.MethodGet, "/"+stored, nil))
	if get.Code != http.StatusOK || get.Header().Get("Content-Type") != "image/png" || get.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("asset response status=%d headers=%v", get.Code, get.Header())
	}
	for _, path := range []string{"/panels/../secret", "/panels/local-abc.png", "/panels/%2e%2e/secret", "/panels/local-" + strings.Repeat("a", 64) + ".png/extra"} {
		w := httptest.NewRecorder()
		NewAssetHandler(store).ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("path %q status=%d, want 404", path, w.Code)
		}
	}
}
