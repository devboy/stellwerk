package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/devboy/stellwerk/internal/project"
)

type fake struct {
	p        project.Project
	warnings []string
	saveErr  error
}

func (f *fake) Snapshot() (project.Project, []string, string, error) {
	return f.p, f.warnings, `"test-revision"`, nil
}
func (f *fake) SaveAdapted(p, _ project.Project, etag string) ([]string, string, error) {
	return f.SaveIfMatch(p, etag)
}
func (f *fake) SaveIfMatch(p project.Project, etag string) ([]string, string, error) {
	if etag != `"test-revision"` {
		return nil, "", &project.RevisionConflictError{}
	}
	if f.saveErr != nil {
		return nil, "", f.saveErr
	}
	f.p = p
	return f.warnings, `"test-result"`, nil
}
func (f *fake) Load() (project.Project, []string, error) { return f.p, f.warnings, nil }
func (f *fake) Save(p project.Project) ([]string, error) {
	if f.saveErr != nil {
		return nil, f.saveErr
	}
	f.p = p
	return f.warnings, nil
}
func (f *fake) ExportYAML() ([]byte, error) { return []byte("version: 1\n"), nil }
func TestConditionalWritePreconditions(t *testing.T) {
	f := &fake{p: project.Project{Version: 1, Name: "x"}}
	h := newHandler(t, f)
	encoded, _ := json.Marshal(f.p)
	for _, tc := range []struct {
		name, etag string
		want       int
	}{
		{name: "missing", want: http.StatusPreconditionRequired},
		{name: "stale", etag: `"old"`, want: http.StatusPreconditionFailed},
		{name: "matching", etag: `"test-revision"`, want: http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPut, "/api/project", bytes.NewReader(encoded))
			if tc.etag != "" {
				r.Header.Set("If-Match", tc.etag)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.want {
				t.Fatalf("status %d, want %d: %s", w.Code, tc.want, w.Body.String())
			}
			if tc.name == "matching" && w.Header().Get("ETag") != `"test-result"` {
				t.Fatalf("resulting ETag %q", w.Header().Get("ETag"))
			}
		})
	}
}
func TestProjectGetPutResponseShape(t *testing.T) {
	f := &fake{p: project.Project{Version: 1, Name: "x"}, warnings: []string{"repair"}}
	h := newHandler(t, f)
	r := httptest.NewRequest(http.MethodGet, "/api/project", nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatal(w.Code)
	}
	if w.Header().Get("ETag") != `"test-revision"` {
		t.Fatalf("GET missing ETag: %q", w.Header().Get("ETag"))
	}
	var body struct {
		Project  project.Project `json:"project"`
		Warnings []string        `json:"warnings"`
	}
	if e := json.Unmarshal(w.Body.Bytes(), &body); e != nil || body.Project.Name != "x" || len(body.Warnings) != 1 {
		t.Fatalf("bad GET response: %s (%v)", w.Body.String(), e)
	}
	encoded, _ := json.Marshal(f.p)
	r = httptest.NewRequest(http.MethodPut, "/api/project", bytes.NewReader(encoded))
	r.Header.Set("If-Match", `"test-revision"`)
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("PUT failed: %d %s", w.Code, w.Body.String())
	}
	if !bytes.Contains(w.Body.Bytes(), []byte(`"warnings":["repair"]`)) {
		t.Fatalf("PUT lacks warnings: %s", w.Body.String())
	}
}
func TestPersistenceFailureIsSanitizedAndActionable(t *testing.T) {
	f := &fake{p: project.Project{Version: 1, Name: "x"}, saveErr: &project.StorageError{Err: errors.New("open /private/.project-123.tmp: permission denied")}}
	h := newHandler(t, f)
	encoded, _ := json.Marshal(f.p)
	r := httptest.NewRequest(http.MethodPut, "/api/project", bytes.NewReader(encoded))
	r.Header.Set("If-Match", `"test-revision"`)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusInternalServerError {
		t.Fatalf("storage failure status %d: %s", w.Code, w.Body.String())
	}
	if bytes.Contains(w.Body.Bytes(), []byte("/private")) || !bytes.Contains(w.Body.Bytes(), []byte("permissions")) || !bytes.Contains(w.Body.Bytes(), []byte("available disk space")) || !bytes.Contains(w.Body.Bytes(), []byte("could not be confirmed")) {
		t.Fatalf("unexpected persistence error response: %s", w.Body.String())
	}
}

func TestInvalidSnapshotErrorRemainsUseful(t *testing.T) {
	f := &fake{p: project.Project{Version: 1, Name: "x"}, saveErr: &project.InvalidProjectError{Err: errors.New("new or worsened rack placement issue: collision")}}
	encoded, _ := json.Marshal(f.p)
	r := httptest.NewRequest(http.MethodPut, "/api/project", bytes.NewReader(encoded))
	r.Header.Set("If-Match", `"test-revision"`)
	w := httptest.NewRecorder()
	newHandler(t, f).ServeHTTP(w, r)
	if w.Code != http.StatusUnprocessableEntity || !bytes.Contains(w.Body.Bytes(), []byte("new or worsened rack placement issue")) {
		t.Fatalf("validation issue should remain visible: %d %s", w.Code, w.Body.String())
	}
}

func TestExportNamesItsType(t *testing.T) {
	w := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/export", nil))
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") == "" {
		t.Fatalf("bad export: %d", w.Code)
	}
}
