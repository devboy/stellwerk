package wallpictures

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func ask(dir, path string) *httptest.ResponseRecorder {
	answer := httptest.NewRecorder()
	Handler(dir).ServeHTTP(answer, httptest.NewRequest(http.MethodGet, path, nil))
	return answer
}

func TestOnlyPicturesOfTheFolderAreListedAndServed(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "posters")
	png := "\x89PNG\r\n\x1a\n rest"
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if got := ask(dir, Path).Body.String(); got != "[]\n" {
		t.Fatalf("a missing folder lists %q", got)
	}
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	write("secret.png", png)
	for _, name := range []string{"b.png", "a.PNG", "c.png", "d.png", "e.png"} {
		write("posters/"+name, png)
	}
	write("posters/.hidden.png", png)
	write("posters/notes.txt", png)
	write("posters/0-fake.png", "<script>")
	if err := os.Symlink(filepath.Join(root, "secret.png"), filepath.Join(dir, "0-link.png")); err != nil {
		t.Fatal(err)
	}
	if got := ask(dir, Path).Body.String(); got != `["a.PNG","b.png","c.png","d.png"]`+"\n" {
		t.Fatalf("listed %s", got)
	}
	if answer := ask(dir, Path+"b.png"); answer.Code != http.StatusOK || answer.Body.String() != png {
		t.Fatalf("b.png: %d %q", answer.Code, answer.Body.String())
	}
	for _, name := range []string{"e.png", "0-link.png", "0-fake.png", "notes.txt", "../secret.png", "%2e%2e/secret.png"} {
		if code := ask(dir, Path+name).Code; code != http.StatusNotFound {
			t.Errorf("%s: %d", name, code)
		}
	}
}
