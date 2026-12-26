package main

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/panelasset"
)

func TestWebFilesAreCompressedAndCachedByContentHash(t *testing.T) {
	root, script := t.TempDir(), strings.Repeat("console.log(1);", 200)
	for name, body := range map[string]string{"index.html": "<html></html>", "assets/app-abc.js": script, "studio/oak/color.jpg": "jpeg"} {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(root, name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = io.WriteString(w, `{"ok":true}`)
	})
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatal(err)
	}
	router := newRouter(api, store, nil, nil, root)
	get := func(path, encoding string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		request.Header.Set("Accept-Encoding", encoding)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		return response
	}
	unpack := func(response *httptest.ResponseRecorder) string {
		reader, err := gzip.NewReader(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(reader)
		return string(data)
	}
	packed := get("/assets/app-abc.js", "gzip, br")
	if packed.Header().Get("Content-Encoding") != "gzip" || packed.Body.Len() >= len(script) || unpack(packed) != script {
		t.Errorf("script was not compressed: %v", packed.Header())
	}
	if plain := get("/assets/app-abc.js", ""); plain.Body.String() != script {
		t.Error("a client without gzip got something else")
	}
	if body := unpack(get("/api/project", "gzip")); body != `{"ok":true}` {
		t.Errorf("API answer = %q", body)
	}
	for path, forever := range map[string]bool{"/": false, "/assets/app-abc.js": true, "/studio/oak/color.jpg": false, "/studio/oak/color.jpg?v=1": true} {
		if got := strings.Contains(get(path, "").Header().Get("Cache-Control"), "immutable"); got != forever {
			t.Errorf("%s immutable = %v, want %v", path, got, forever)
		}
	}
	start := get("/", "gzip")
	if start.Header().Get("ETag") == "" || start.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("the start page must be revalidated: %v", start.Header())
	}
	for path, want := range map[string]int{"/some/view": http.StatusOK, "/assets/app-old.js": http.StatusNotFound, "/studio/gone.jpg": http.StatusNotFound} {
		if got := get(path, "gzip").Code; got != want {
			t.Errorf("%s = %d, want %d", path, got, want)
		}
	}
}
