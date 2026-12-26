package panelasset

import (
	"net/http"
	"strings"
	"time"
)

// immutable is for URLs whose content can never change.
const immutable = "public, max-age=31536000, immutable"

// NewAssetHandler handles GET /panels/local-<64 lowercase hex>.png only.
func NewAssetHandler(store *Store) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		const prefix = "/panels/"
		if !strings.HasPrefix(r.URL.Path, prefix) || strings.Contains(r.URL.RawPath, "%") {
			http.NotFound(w, r)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, prefix)
		f, err := store.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
		w.Header().Set("Cache-Control", immutable)
		http.ServeContent(w, r, name, time.Time{}, f)
	})
}
