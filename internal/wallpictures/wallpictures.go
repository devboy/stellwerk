// Package wallpictures serves the pictures a user keeps for the walls of their studio: the images in one folder beside
// their data, read only.
package wallpictures

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

const (
	// Path is where the handler expects to be mounted.
	Path = "/posters/"
	// The studio has this many free stretches of wall for them.
	most     = 4
	maxBytes = 12 << 20
)

var types = map[string]string{".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}

// Handler lists the pictures of the folder at Path, and serves those. A missing folder lists none.
func Handler(dir string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		header := w.Header()
		header.Set("Cache-Control", "no-cache")
		header.Set("X-Content-Type-Options", "nosniff")
		names := list(dir)
		name := strings.TrimPrefix(r.URL.Path, Path)
		if name == "" {
			header.Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(names)
			return
		}
		// Only what is listed is served, so no name can lead out of the folder.
		if !slices.Contains(names, name) {
			http.NotFound(w, r)
			return
		}
		file, err := os.Open(filepath.Join(dir, name))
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
		header.Set("Content-Type", types[strings.ToLower(filepath.Ext(name))])
		http.ServeContent(w, r, name, info.ModTime(), file)
	})
}

// list names the first pictures of the folder in the order of their names.
func list(dir string) []string {
	names := []string{}
	// ReadDir sorts by name.
	entries, err := os.ReadDir(dir)
	if err != nil {
		return names
	}
	for _, entry := range entries {
		if len(names) == most {
			break
		}
		if isPicture(dir, entry) {
			names = append(names, entry.Name())
		}
	}
	return names
}

// isPicture holds for a plain file, no link, that is small enough and starts like the image its name says.
func isPicture(dir string, entry os.DirEntry) bool {
	kind := types[strings.ToLower(filepath.Ext(entry.Name()))]
	if kind == "" || strings.HasPrefix(entry.Name(), ".") || !entry.Type().IsRegular() {
		return false
	}
	if info, err := entry.Info(); err != nil || info.Size() > maxBytes {
		return false
	}
	file, err := os.Open(filepath.Join(dir, entry.Name()))
	if err != nil {
		return false
	}
	defer file.Close()
	start := make([]byte, 512)
	n, _ := io.ReadFull(file, start)
	return http.DetectContentType(start[:n]) == kind
}
