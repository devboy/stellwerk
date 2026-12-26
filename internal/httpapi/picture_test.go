package httpapi

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/panelimage"
)

func pngBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, w, h))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func post(t *testing.T, path, mediaType string, body []byte) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body))
	r.Header.Set("Content-Type", mediaType)
	w := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(w, r)
	return w
}

func storedPath(t *testing.T, w *httptest.ResponseRecorder) {
	t.Helper()
	var result struct {
		Path string `json:"path"`
	}
	if w.Code != http.StatusCreated {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || !strings.HasPrefix(result.Path, "panels/local-") || !strings.HasSuffix(result.Path, ".png") {
		t.Fatalf("unexpected answer %s (%v)", w.Body, err)
	}
}

func TestUploadedPictureIsStored(t *testing.T) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("image", "panel.jpg")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(pngBytes(t, 4, 3)); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	storedPath(t, post(t, "/api/panel-assets", form.FormDataContentType(), body.Bytes()))
}

func TestPreparedPicture(t *testing.T) {
	storedPath(t, post(t, "/api/panel-assets/canonical-png", "image/png", pngBytes(t, 8, 6)))
	for name, c := range map[string]struct {
		mediaType string
		body      []byte
		want      int
	}{
		"empty":      {"image/png", nil, http.StatusBadRequest},
		"not a PNG":  {"image/png", []byte("not a PNG"), http.StatusUnprocessableEntity},
		"wrong type": {"application/octet-stream", []byte("not a png"), http.StatusUnsupportedMediaType},
		"too large":  {"image/png", bytes.Repeat([]byte{'x'}, panelimage.MaxCanonicalBytes+1), http.StatusRequestEntityTooLarge},
	} {
		if w := post(t, "/api/panel-assets/canonical-png", c.mediaType, c.body); w.Code != c.want {
			t.Errorf("%s: status=%d, want %d: %s", name, w.Code, c.want, w.Body)
		}
	}
}
