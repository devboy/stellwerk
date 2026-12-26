package share

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/httpapi"
	"github.com/devboy/stellwerk/internal/project"
)

type oneProject struct {
	app.Rack
	project.Project
}

func (p oneProject) Snapshot() (project.Project, []string, string, error) {
	return p.Project, nil, "", nil
}

type file struct{ name, content string }

func export(t *testing.T, dir string, wanted contract.PageOrder, files ...file) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	text, _ := json.Marshal(wanted)
	form.WriteField("order", string(text))
	for _, f := range files {
		part, _ := form.CreateFormField(f.name)
		part.Write([]byte(f.content))
	}
	form.Close()
	p := project.Project{
		Instances: []project.Instance{{ID: "nerdseq-r5-1", Notes: "bought from a friend"}},
		Patch:     project.Patch{Connections: []project.Connection{{ID: "C1", Annotation: "sounds best at noon"}}},
	}
	request := httptest.NewRequest(http.MethodPost, "/api/share/page", &body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	answer := httptest.NewRecorder()
	httpapi.New(app.New(app.Ports{Pages: NewPages(filepath.Join(dir, "shared")), Rack: func(string) (app.Rack, error) { return oneProject{Project: p}, nil }})).ServeHTTP(answer, request)
	return answer
}

func written(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(filepath.Join(dir, "shared"))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	return names
}

func TestPagesNeverReplaceEachOther(t *testing.T) {
	dir := t.TempDir()
	for _, title := range []string{"Rød night", "Rød night", "../../etc", "🎛"} {
		if got := export(t, dir, contract.PageOrder{Title: title}, file{"index.html", title}); got.Code != http.StatusCreated {
			t.Fatalf("%q: %d %s", title, got.Code, got.Body)
		}
	}
	if got := strings.Join(written(t, dir), " "); got != "etc patch rod-night rod-night-2" {
		t.Fatalf("folders: %s", got)
	}
}

func TestPrivateThingsStopTheExport(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Skip(err)
	}
	for name, f := range map[string]file{
		"internal id":       {"index.html", `<g data-id="nerdseq-r5-1">`},
		"module note":       {"index.html", "bought from a friend"},
		"cable note":        {"page.js", "sounds best at noon"},
		"other version":     {"index.html", "<small>note of another version</small>"},
		"path in a picture": {"cover.jpg", "\xff\xd8\xff\xe1Exif " + home + "/rack.png"},
		"own server":        {"index.html", `<img src="http://127.0.0.1:18127/a.jpg">`},
	} {
		dir := t.TempDir()
		files := []file{f}
		if f.name != "index.html" {
			files = append(files, file{"index.html", "ok"})
		}
		if got := export(t, dir, contract.PageOrder{Title: "Patch", Private: []string{"note of another version"}}, files...); got.Code != http.StatusUnprocessableEntity || len(written(t, dir)) != 0 {
			t.Errorf("%s: %d %s, left %v", name, got.Code, got.Body, written(t, dir))
		}
	}
}

func TestChosenWordsMayBePublished(t *testing.T) {
	dir := t.TempDir()
	if got := export(t, dir, contract.PageOrder{Title: "Patch", Notes: true}, file{"index.html", "sounds best at noon"}); got.Code != http.StatusCreated {
		t.Errorf("chosen note: %d %s", got.Code, got.Body)
	}
	if got := export(t, dir, contract.PageOrder{Title: "Patch", Text: "bought from a friend"}, file{"index.html", "<p>bought from a friend</p>"}); got.Code != http.StatusCreated {
		t.Errorf("typed text: %d %s", got.Code, got.Body)
	}
}

func TestOnlyPageFilesGetInAndOut(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"../project.json", "notes.txt", "panels/../index.html", "/etc/passwd"} {
		if got := export(t, dir, contract.PageOrder{Title: "Patch"}, file{"index.html", "ok"}, file{name, "x"}); got.Code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, got.Code)
		}
	}
	os.WriteFile(filepath.Join(dir, "project.json"), []byte("private"), 0o600)
	export(t, dir, contract.PageOrder{Title: "Patch"}, file{"index.html", "the page"})
	pages := NewPages(filepath.Join(dir, "shared")).Viewer()
	for path, status := range map[string]int{"/shared/patch/": 200, "/shared/patch/%2e%2e/project.json": 404, "/shared/%2e%2e/project.json": 404, "/shared/patch/notes.txt": 404} {
		answer := httptest.NewRecorder()
		pages.ServeHTTP(answer, httptest.NewRequest(http.MethodGet, path, nil))
		if answer.Code != status || strings.Contains(answer.Body.String(), "private") {
			t.Errorf("%s: %d %s", path, answer.Code, answer.Body)
		}
	}
}
