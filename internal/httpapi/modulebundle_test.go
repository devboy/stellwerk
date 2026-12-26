package httpapi

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/devboy/stellwerk/internal/modulebundle"
	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/project"
)

func bundleTestProject() project.Project {
	return project.Project{Version: 1, Name: "test", Definitions: []project.Definition{}, Instances: []project.Instance{}, Case: project.Case{Name: "case", GeometryConfidence: "nominal", Banks: []project.Bank{}, Rows: []project.Row{}, Placements: []project.Placement{}, SourceNotes: []string{}}, Patch: project.Patch{Connections: []project.Connection{}, Paths: []project.Path{}}}
}
func bundleTestDefinition() project.Definition {
	return project.Definition{ID: "maker/module-a", Manufacturer: "Maker", Model: "Module", HP: 2, PanelHeightMM: 128.5, Ports: []project.Port{{ID: "audio-in", Label: "Audio", XMM: 2, YMM: 100, Direction: "in"}}, Controls: []project.Control{{ID: "level", Label: "Level", XMM: 10, YMM: 20, Kind: "knob"}}, Sources: []project.Source{}}
}
func bundleUpload(t *testing.T, bundle []byte, choices string) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("bundle", "bundle.zip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = part.Write(bundle); err != nil {
		t.Fatal(err)
	}
	if choices != "" {
		if err = mw.WriteField("choices", choices); err != nil {
			t.Fatal(err)
		}
	}
	if err = mw.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPost, "/api/module-bundle/import/apply", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	r.Header.Set("If-Match", `"test-revision"`)
	return r
}
func makeBundle(t *testing.T, d project.Definition) []byte {
	t.Helper()
	b, err := modulebundle.Export(project.Project{Definitions: []project.Definition{d}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func TestBundlePreviewAndApplyChoices(t *testing.T) {
	data := makeBundle(t, bundleTestDefinition())
	var up bytes.Buffer
	mw := multipart.NewWriter(&up)
	f, err := mw.CreateFormFile("bundle", "bundle.zip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = f.Write(data); err != nil {
		t.Fatal(err)
	}
	if err = mw.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPost, "/api/module-bundle/import/preview", &up)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	w := httptest.NewRecorder()
	newHandler(t, &fake{}).ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("preview status %d: %s", w.Code, w.Body.String())
	}
	var preview struct {
		Definitions []struct {
			Definition project.Definition `json:"definition"`
			Assets     []any              `json:"assets"`
		} `json:"definitions"`
	}
	if err = json.Unmarshal(w.Body.Bytes(), &preview); err != nil || len(preview.Definitions) != 1 || preview.Definitions[0].Definition.ID != "maker/module-a" {
		t.Fatalf("unexpected preview: %s (%v)", w.Body.String(), err)
	}

	base := bundleTestProject()
	fsvc := &fake{p: base}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	choices := `[{"definitionId":"maker/module-a","mode":"create","targetId":"maker/module-new"}]`
	w = httptest.NewRecorder()
	newHandler(t, fsvc, store).ServeHTTP(w, bundleUpload(t, data, choices))
	if w.Code != http.StatusOK {
		t.Fatalf("apply status %d: %s", w.Code, w.Body.String())
	}
	if w.Header().Get("ETag") != `"test-result"` {
		t.Fatalf("ETag=%q", w.Header().Get("ETag"))
	}
	var applied project.Project
	if err = json.Unmarshal(w.Body.Bytes(), &applied); err != nil {
		t.Fatal(err)
	}
	if applied.Name != "test" || len(applied.Definitions) != 1 || applied.Definitions[0].ID != "maker/module-new" || len(applied.Definitions[0].Ports) != 1 || applied.Definitions[0].Ports[0].ID != "audio-in" || len(applied.Definitions[0].Controls) != 1 || applied.Definitions[0].Controls[0].ID != "level" {
		t.Fatalf("unexpected plain project or rewritten nested IDs: %#v", applied)
	}
}
func TestBundleApplyRequiresReviewedChoices(t *testing.T) {
	data := makeBundle(t, bundleTestDefinition())
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	newHandler(t, &fake{p: bundleTestProject()}, store).ServeHTTP(w, bundleUpload(t, data, "[]"))
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
}
func TestBundleCreateRequiresFreshTargetID(t *testing.T) {
	data := makeBundle(t, bundleTestDefinition())
	for _, choices := range []string{`[{"definitionId":"maker/module-a","mode":"create"}]`, `[{"definitionId":"maker/module-a","mode":"create","targetId":"bad id"}]`} {
		store, err := panelasset.NewStore(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		newHandler(t, &fake{p: bundleTestProject()}, store).ServeHTTP(w, bundleUpload(t, data, choices))
		if w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("invalid create targetId %s status=%d body=%s", choices, w.Code, w.Body.String())
		}
	}
}

func TestBundleApplyRequiresIfMatch(t *testing.T) {
	data := makeBundle(t, bundleTestDefinition())
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	r := bundleUpload(t, data, `[{"definitionId":"maker/module-a","mode":"create","targetId":"maker/module-new"}]`)
	r.Header.Del("If-Match")
	w := httptest.NewRecorder()
	newHandler(t, &fake{p: bundleTestProject()}, store).ServeHTTP(w, r)
	if w.Code != http.StatusPreconditionRequired {
		t.Fatalf("missing If-Match status=%d body=%s", w.Code, w.Body.String())
	}
}

func TestBundleApplyRejectsStaleIfMatch(t *testing.T) {
	data := makeBundle(t, bundleTestDefinition())
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	r := bundleUpload(t, data, `[{"definitionId":"maker/module-a","mode":"create","targetId":"maker/module-new"}]`)
	r.Header.Set("If-Match", `"old-revision"`)
	w := httptest.NewRecorder()
	newHandler(t, &fake{p: bundleTestProject()}, store).ServeHTTP(w, r)
	if w.Code != http.StatusPreconditionFailed {
		t.Fatalf("stale If-Match status=%d body=%s", w.Code, w.Body.String())
	}
}

func TestBundleCreateCannotImplicitlyOverwrite(t *testing.T) {
	old := bundleTestDefinition()
	old.Model = "Existing"
	base := bundleTestProject()
	base.Definitions = []project.Definition{old}
	svc := &fake{p: base}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	newHandler(t, svc, store).ServeHTTP(w, bundleUpload(t, makeBundle(t, bundleTestDefinition()), `[{"definitionId":"maker/module-a","mode":"create","targetId":"maker/module-a"}]`))
	if w.Code != http.StatusUnprocessableEntity || svc.p.Definitions[0].Model != "Existing" {
		t.Fatalf("implicit overwrite accepted: status=%d body=%s", w.Code, w.Body.String())
	}
}

func TestInvalidBundleUpdateDoesNotMutateSnapshotBackingSlice(t *testing.T) {
	old := bundleTestDefinition()
	old.Model = "Existing"
	base := bundleTestProject()
	base.Definitions = []project.Definition{old}
	base.Instances = []project.Instance{{ID: "instance-a", DefinitionID: old.ID, Status: "off-rack", Values: map[string]any{"level": float64(0)}}}
	svc := &fake{p: base}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	incoming := bundleTestDefinition()
	incoming.Controls = []project.Control{}
	choices := `[{"definitionId":"maker/module-a","mode":"update","targetId":"maker/module-a"}]`
	w := httptest.NewRecorder()
	newHandler(t, svc, store).ServeHTTP(w, bundleUpload(t, makeBundle(t, incoming), choices))
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected project validation failure, got %d: %s", w.Code, w.Body.String())
	}
	if svc.p.Definitions[0].Model != "Existing" || len(svc.p.Definitions[0].Controls) != 1 || svc.p.Definitions[0].Controls[0].ID != "level" {
		t.Fatalf("failed apply mutated service snapshot: %#v", svc.p.Definitions[0])
	}
}

func TestBundleUpdateRequiresAndUsesNamedTarget(t *testing.T) {
	old := bundleTestDefinition()
	old.Model = "Existing"
	base := bundleTestProject()
	base.Definitions = []project.Definition{old}
	svc := &fake{p: base}
	store, err := panelasset.NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	choices := `[{"definitionId":"maker/module-a","mode":"update","targetId":"maker/module-a"}]`
	w := httptest.NewRecorder()
	newHandler(t, svc, store).ServeHTTP(w, bundleUpload(t, makeBundle(t, bundleTestDefinition()), choices))
	if w.Code != http.StatusOK || svc.p.Definitions[0].Model != "Module" {
		t.Fatalf("explicit update failed: status=%d body=%s", w.Code, w.Body.String())
	}
}
func TestBundleCodecRejectsNonZip(t *testing.T) {
	if _, err := modulebundle.Decode([]byte("not zip")); err == nil {
		t.Fatal("accepted malformed archive")
	}
}
func TestBundleExportResponseIsPortableZip(t *testing.T) {
	p := bundleTestProject()
	p.Definitions = []project.Definition{bundleTestDefinition()}
	r := httptest.NewRequest(http.MethodPost, "/api/module-bundle/export", bytes.NewBufferString(`{"definitionIds":["maker/module-a"]}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	newHandler(t, &fake{p: p}).ServeHTTP(w, r)
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "application/zip" {
		t.Fatalf("status/content type: %d %q %s", w.Code, w.Header().Get("Content-Type"), w.Body.String())
	}
	zr, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil {
		t.Fatalf("not ZIP: %v", err)
	}
	found := false
	for _, entry := range zr.File {
		if entry.Name == "manifest.json" {
			found = true
		}
	}
	if !found {
		t.Fatal("portable manifest missing")
	}
}
