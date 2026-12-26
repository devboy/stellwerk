package main

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/share"
)

func newRouter(api http.Handler, store *panelasset.Store, displays *panelasset.Displays, webRoot string) http.Handler {
	assets := panelasset.NewAssetHandler(store)
	display := panelasset.NewDisplayHandler(displays)
	files := newWebFiles(webRoot)
	api = compressJSON(api)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/panels/") {
			name := strings.TrimPrefix(r.URL.Path, "/panels/")
			if strings.HasPrefix(name, "display/") {
				display.ServeHTTP(w, r)
				return
			}
			if strings.HasPrefix(name, "local-") {
				assets.ServeHTTP(w, r)
				return
			}
			if webRoot != "" && builtinPanelName.MatchString(name) && !strings.Contains(r.URL.RawPath, "%") {
				path := filepath.Join(webRoot, "panels", name)
				if info, err := os.Stat(path); err == nil && !info.IsDir() {
					files.serve(w, r, "panels/"+name)
					return
				}
			}
			http.NotFound(w, r)
			return
		}
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			api.ServeHTTP(w, r)
			return
		}
		if webRoot == "" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Path == "/" {
			files.serve(w, r, "index.html")
			return
		}
		rel := filepath.Clean(filepath.FromSlash(strings.TrimPrefix(r.URL.Path, "/")))
		candidate := filepath.Join(webRoot, rel)
		resolved, resolveErr := filepath.EvalSymlinks(candidate)
		if resolveErr == nil {
			within, relErr := filepath.Rel(webRoot, resolved)
			info, statErr := os.Stat(resolved)
			if relErr == nil && within != ".." && !strings.HasPrefix(within, ".."+string(filepath.Separator)) && statErr == nil && !info.IsDir() {
				files.serve(w, r, filepath.ToSlash(rel))
				return
			}
		}
		// Answering a file of an older build with the start page would hand scripts HTML and hide the update.
		if strings.HasPrefix(r.URL.Path, "/assets/") || strings.HasPrefix(r.URL.Path, "/studio/") || strings.HasPrefix(r.URL.Path, "/faces/") {
			http.NotFound(w, r)
			return
		}
		files.serve(w, r, "index.html")
	})
}

// withSharing shows the finished share pages on this computer.
func withSharing(app, viewer http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, share.ViewPath) {
			viewer.ServeHTTP(w, r)
			return
		}
		app.ServeHTTP(w, r)
	})
}
