package share

import (
	"errors"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/sharepage"
)

// ViewPath is where finished pages can be looked at on this computer.
const ViewPath = "/shared/"

// Write checks a page for private things and puts it into a folder of its own.
func (p *Pages) Write(order contract.PageOrder, files contract.Parts, shown project.Project) (contract.Page, error) {
	name, err := p.write(order, files, shown)
	if err != nil {
		return contract.Page{}, refused(err)
	}
	dir, err := p.path(name)
	if err != nil {
		return contract.Page{}, refused(err)
	}
	return contract.Page{Folder: name, Path: dir, View: ViewPath + name + "/"}, nil
}

func (p *Pages) write(order contract.PageOrder, files contract.Parts, shown project.Project) (string, error) {
	draft, err := p.begin()
	if err != nil {
		return "", err
	}
	// Once published the folder has moved, and there is nothing left to discard.
	defer draft.discard()
	if err := sharepage.Each(files, draft.add); err != nil {
		return "", err
	}
	if err := sharepage.Inspect(os.DirFS(draft.dir), order, shown, filepath.Dir(p.dir)); err != nil {
		return "", err
	}
	return draft.publish(order.Title)
}

func refused(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return contract.Refuse(contract.TooLarge, "The page is too large.")
	}
	return sharepage.Refusal(err)
}

// Reveal opens the folder of a page in the file manager.
func (p *Pages) Reveal(folder string) error {
	dir, err := p.path(folder)
	if err != nil {
		return contract.Refuse(contract.Missing, "There is no such page.")
	}
	command := "xdg-open"
	if runtime.GOOS == "darwin" {
		command = "open"
	}
	if err := exec.Command(command, dir).Run(); err != nil {
		return refused(err)
	}
	return nil
}

// Viewer shows finished pages under ViewPath.
func (p *Pages) Viewer() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET "+ViewPath+"{folder}/{file...}", p.view)
	return mux
}

func (p *Pages) view(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("file")
	if name == "" {
		name = "index.html"
	}
	file, err := p.file(r.PathValue("folder"), name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	header := w.Header()
	header.Set("Cache-Control", "no-cache")
	// Shows here already if a page ever wanted something it does not bring along. Cables carry their colours as styles in the page.
	header.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-ancestors 'self'")
	if strings.HasSuffix(name, ".html") {
		// ServeFile would send index.html to the folder above it.
		serveIndex(w, r, file)
		return
	}
	http.ServeFile(w, r, file)
}

func serveIndex(w http.ResponseWriter, r *http.Request, path string) {
	file, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, "index.html", info.ModTime(), file)
}
