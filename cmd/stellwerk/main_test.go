package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/httpapi"
	"github.com/devboy/stellwerk/internal/panelasset"
)

func testPNG(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestRouterPanelAssetUploadAndRead(t *testing.T) {
	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	h := newRouter(httpapi.New(app.New(app.Ports{Pictures: store})), store, nil, "")
	var body bytes.Buffer
	mw := multipartWriter(t, &body, testPNG(t))
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8000/api/panel-assets", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	r.Header.Set("Origin", "http://127.0.0.1:8000")
	r.Header.Set("X-Stellwerk-Write", "1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusCreated {
		t.Fatalf("upload status %d: %s", w.Code, w.Body.String())
	}
	var response struct {
		Path string `json:"path"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	assetPath := response.Path
	if !strings.HasPrefix(assetPath, "panels/local-") || !strings.HasSuffix(assetPath, ".png") {
		t.Fatalf("unexpected asset path %q", assetPath)
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/"+assetPath, nil))
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("asset read status/content-type: %d %q", w.Code, w.Header().Get("Content-Type"))
	}
}

func TestRouterRejectsCrossOriginUploadAndPanelFallback(t *testing.T) {
	assetDir := filepath.Join(t.TempDir(), "assets")
	store, err := panelasset.NewStore(assetDir)
	if err != nil {
		t.Fatal(err)
	}
	h := guard(newRouter(http.NotFoundHandler(), store, nil, ""))
	var body bytes.Buffer
	mw := multipartWriter(t, &body, testPNG(t))
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8000/api/panel-assets", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	r.Header.Set("Origin", "http://evil.example")
	r.Header.Set("X-Stellwerk-Write", "1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusForbidden {
		t.Fatalf("cross-origin upload status %d", w.Code)
	}
	entries, err := os.ReadDir(assetDir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("cross-origin request wrote assets: entries=%v err=%v", entries, err)
	}
	missingHeader := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8000/api/panel-assets", nil)
	missingHeader.Header.Set("Origin", "http://127.0.0.1:8000")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, missingHeader)
	if w.Code != http.StatusForbidden {
		t.Fatalf("upload without required header status %d", w.Code)
	}
	localRequest := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8000/api/panel-assets", nil)
	localRequest.Header.Set("X-Stellwerk-Write", "1")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, localRequest)
	if w.Code == http.StatusForbidden {
		t.Fatal("explicit loopback upload without Origin was rejected")
	}
	for _, path := range []string{"/panels/not-a-panel.png", "/panels/local-../secret.png", "/panels/local-" + strings.Repeat("a", 63) + ".png"} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8000"+path, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("GET %s status %d, want 404", path, w.Code)
		}
	}
}

func TestRouterMutationOriginAndIntentGate(t *testing.T) {
	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	h := guard(newRouter(api, store, nil, ""))
	routes := []struct {
		name   string
		method string
		path   string
	}{
		{name: "project save", method: http.MethodPut, path: "/api/project"},
		{name: "project import", method: http.MethodPost, path: "/api/import"},
		{name: "panel upload", method: http.MethodPost, path: "/api/panel-assets"},
		{name: "canonical panel PNG upload", method: http.MethodPost, path: "/api/panel-assets/canonical-png"},
		{name: "module bundle export", method: http.MethodPost, path: "/api/module-bundle/export"},
		{name: "module bundle preview", method: http.MethodPost, path: "/api/module-bundle/import/preview"},
		{name: "module bundle apply", method: http.MethodPost, path: "/api/module-bundle/import/apply"},
		{name: "ModularGrid CSV preview", method: http.MethodPost, path: "/api/modulargrid/csv/preview"},
	}
	origins := []struct {
		name   string
		origin string
		wantOK bool
	}{
		{name: "same-origin browser", origin: "http://127.0.0.1:8000", wantOK: true},
		{name: "explicit loopback client", wantOK: true},
		{name: "cross-origin", origin: "http://evil.example"},
	}
	for _, route := range routes {
		for _, origin := range origins {
			t.Run(route.name+"/"+origin.name, func(t *testing.T) {
				r := httptest.NewRequest(route.method, "http://127.0.0.1:8000"+route.path, nil)
				if origin.origin != "" {
					r.Header.Set("Origin", origin.origin)
				}
				r.Header.Set("X-Stellwerk-Write", "1")
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				if (w.Code != http.StatusForbidden) != origin.wantOK {
					t.Fatalf("status %d for origin %q, want allowed=%t", w.Code, origin.origin, origin.wantOK)
				}
			})
		}
		t.Run(route.name+"/missing intent", func(t *testing.T) {
			r := httptest.NewRequest(route.method, "http://127.0.0.1:8000"+route.path, nil)
			r.Header.Set("Origin", "http://127.0.0.1:8000")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != http.StatusForbidden {
				t.Fatalf("status %d without intent header, want 403", w.Code)
			}
		})
	}
	t.Run("non-loopback Host", func(t *testing.T) {
		r := httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8000/api/project", nil)
		r.Host = "evil.example"
		r.Header.Set("X-Stellwerk-Write", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != http.StatusForbidden {
			t.Fatalf("status %d for non-loopback Host, want 403", w.Code)
		}
	})
}

// The guard knows no routes: what holds for these holds for one added tomorrow.
func TestGuardStandsInFrontOfEveryRoute(t *testing.T) {
	reached := false
	spy := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true })
	h := guard(withSharing(spy, spy))
	paths := []string{
		"/", "/assets/app.js", "/panels/a.png", "/panels/display/a.png", "/panels/local-a.png",
		"/api/project", "/api/import", "/api/export", "/api/panel-assets", "/api/panel-assets/canonical-png",
		"/api/modulargrid/csv/preview", "/api/module-bundle/export", "/api/module-bundle/import/preview", "/api/module-bundle/import/apply",
		"/api/planning", "/api/planning/versions", "/api/planning/restore", "/api/planning/locked/project", "/api/planning/versions/v1/project",
		"/api/share/page", "/api/share/reveal", "/shared/page/", "/api/added-tomorrow",
	}
	const own = "127.0.0.1:8000"
	cases := []struct {
		name, host, origin, intent string
		read, write                bool
	}{
		{name: "the app", host: own, origin: "http://" + own, intent: "1", read: true, write: true},
		{name: "localhost", host: "localhost:8000", origin: "http://localhost:8000", intent: "1", read: true, write: true},
		{name: "client without origin", host: own, intent: "1", read: true, write: true},
		{name: "link or download", host: own, read: true},
		{name: "foreign host", host: "attacker.example:8000", intent: "1"},
		{name: "rebound page", host: "attacker.example:8000", origin: "http://attacker.example:8000", intent: "1"},
		// The browser keeps the answer of a read from a foreign page, which gets no permission to see it.
		{name: "foreign origin", host: own, origin: "http://attacker.example", intent: "1", read: true},
		{name: "other local port", host: own, origin: "http://127.0.0.1:9999", intent: "1", read: true},
	}
	for _, c := range cases {
		for _, path := range paths {
			for _, method := range []string{http.MethodGet, http.MethodHead, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodOptions} {
				r := httptest.NewRequest(method, "http://"+own+path, nil)
				r.Host = c.host
				if c.origin != "" {
					r.Header.Set("Origin", c.origin)
				}
				if c.intent != "" {
					r.Header.Set("X-Stellwerk-Write", c.intent)
				}
				want := c.write
				if method == http.MethodGet || method == http.MethodHead {
					want = c.read
				}
				reached = false
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				if reached != want || !want && w.Code != http.StatusForbidden || w.Header().Get("Access-Control-Allow-Origin") != "" {
					t.Errorf("%s: %s %s reached=%t status=%d, want reached=%t", c.name, method, path, reached, w.Code, want)
				}
			}
		}
	}
}

func TestRouterServesOnlyExistingBuiltinPanelImage(t *testing.T) {
	root := t.TempDir()
	panels := filepath.Join(root, "panels")
	if err := os.MkdirAll(panels, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(panels, "known-panel.png"), testPNG(t), 0o644); err != nil {
		t.Fatal(err)
	}
	store, err := panelasset.NewStore(filepath.Join(t.TempDir(), "assets"))
	if err != nil {
		t.Fatal(err)
	}
	h := newRouter(http.NotFoundHandler(), store, nil, root)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/panels/known-panel.png", nil))
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("builtin status/content-type: %d %q", w.Code, w.Header().Get("Content-Type"))
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/panels/missing-panel.png", nil))
	if w.Code != http.StatusNotFound {
		t.Fatalf("missing panel fell through: status %d", w.Code)
	}
}

func multipartWriter(t *testing.T, body *bytes.Buffer, data []byte) *multipart.Writer {
	t.Helper()
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("image", "panel.png")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(data); err != nil {
		t.Fatal(err)
	}
	return writer
}
