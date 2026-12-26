package panelasset

import (
	"bytes"
	"github.com/devboy/stellwerk/internal/panelimage"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func encode(t *testing.T, img image.Image) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestDisplayHandlerCachesCopiesAndRejectsOtherPaths(t *testing.T) {
	small, reads := pngBytes(t, 12, 8), 0
	large := encode(t, image.NewNRGBA(image.Rect(0, 0, 40, panelimage.DisplayHeight*2)))
	dir := t.TempDir()
	displays := NewDisplays(dir, nil, func(name string) ([]byte, error) {
		reads++
		switch name {
		case "panels/small.png":
			return small, nil
		case "panels/large.png":
			return large, nil
		}
		return nil, os.ErrNotExist
	})
	get := func(path string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		NewDisplayHandler(displays).ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		return response
	}
	if response := get("/panels/display/small.png"); !bytes.Equal(response.Body.Bytes(), small) || response.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("a small image should be served as it is and revalidated: %v", response.Header())
	}
	first := get("/panels/display/large.png?v=1")
	if first.Code != http.StatusOK || !strings.Contains(first.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("status %d, headers %v", first.Code, first.Header())
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 2 {
		t.Fatalf("cache entries = %v, %v", entries, err)
	}
	if again := get("/panels/display/large.png?v=1"); !bytes.Equal(again.Body.Bytes(), first.Body.Bytes()) {
		t.Error("the cached copy differs")
	}
	request := httptest.NewRequest(http.MethodGet, "/panels/display/large.png", nil)
	request.Header.Set("If-None-Match", first.Header().Get("ETag"))
	response := httptest.NewRecorder()
	NewDisplayHandler(displays).ServeHTTP(response, request)
	if response.Code != http.StatusNotModified {
		t.Errorf("revalidation = %d", response.Code)
	}
	before := reads
	for _, path := range []string{"/panels/display/missing.png", "/panels/display/a/b.png", "/panels/display/%2e%2e/small.png"} {
		if response := get(path); response.Code != http.StatusNotFound {
			t.Errorf("%s = %d", path, response.Code)
		}
	}
	if reads != before+1 {
		t.Errorf("a malformed name reached the image source")
	}
}

func TestDisplayCopiesAreEncodedWhereAnEncoderIsAtHand(t *testing.T) {
	webp := []byte("RIFF\x00\x00\x00\x00WEBPVP8 ")
	large := encode(t, image.NewNRGBA(image.Rect(0, 0, 40, panelimage.DisplayHeight*2)))
	displays := NewDisplays(t.TempDir(), func([]byte) ([]byte, error) { return webp, nil }, func(string) ([]byte, error) { return large, nil })
	response := httptest.NewRecorder()
	NewDisplayHandler(displays).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/panels/display/large.png", nil))
	if response.Header().Get("Content-Type") != "image/webp" || !bytes.Equal(response.Body.Bytes(), webp) {
		t.Errorf("served %q as %v", response.Body.Bytes(), response.Header())
	}
}
