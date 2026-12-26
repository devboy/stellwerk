package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	shipped "github.com/devboy/stellwerk/data"
	"github.com/devboy/stellwerk/internal/app"
	"github.com/devboy/stellwerk/internal/filestore"
	"github.com/devboy/stellwerk/internal/httpapi"
	"github.com/devboy/stellwerk/internal/panelasset"
	"github.com/devboy/stellwerk/internal/planning"
	"github.com/devboy/stellwerk/internal/project"
	"github.com/devboy/stellwerk/internal/share"
	"github.com/devboy/stellwerk/internal/wallpictures"
	"github.com/devboy/stellwerk/internal/webp"
)

const defaultData = "stellwerk-project.json"

func main() {
	addr := flag.String("addr", "127.0.0.1:8000", "HTTP listen address (loopback only)")
	data := flag.String("data", defaultData, "durable project snapshot file")
	seed := flag.String("seed", "", "optional JSON or YAML project to start a new data file with, instead of the first example")
	web := flag.String("web", "", "optional built web directory to serve")
	assetsDir := flag.String("panel-assets-dir", "", "optional directory for imported panel images")
	cacheDir := flag.String("cache-dir", "", "optional directory for regenerable files; defaults to the user cache")
	flag.Parse()

	if !loopbackListenAddress(*addr) {
		log.Fatal("HTTP listen address must be a loopback address")
	}
	published, err := shipped.Library()
	if err != nil {
		log.Fatal(err)
	}
	examples, err := shipped.Examples(published)
	if err != nil {
		log.Fatal(err)
	}
	if *seed == "" {
		first := func(kept bool) (planning.Everything, error) { return examples.Begin.For(kept).Everything(published) }
		if err := filestore.Start(*data, planningDir(filepath.Dir(*data)), first); err != nil {
			log.Fatal(err)
		}
	}
	devices, err := shipped.Gear()
	if err != nil {
		log.Fatal(err)
	}
	rack, err := filestore.OpenProject(*data, *seed, published)
	if err != nil {
		log.Fatal(err)
	}
	dataPath, err := filepath.Abs(*data)
	if err != nil {
		log.Fatal(err)
	}
	assetPath := *assetsDir
	if assetPath == "" {
		assetPath = filepath.Join(filepath.Dir(dataPath), "panel-assets")
	}
	store, err := panelasset.NewStore(assetPath)
	if err != nil {
		log.Fatal(err)
	}
	webRoot, err := webDirectory(*web)
	if err != nil {
		log.Fatal(err)
	}
	displays := newDisplays(*cacheDir, store)
	pages := share.NewPages(filepath.Join(filepath.Dir(dataPath), "shared"))
	api := newAPI(filepath.Dir(dataPath), rack, app.Ports{Pictures: store, Pages: pages, Library: published, Gear: devices, Examples: examples})
	handler := guard(withSharing(newRouter(api, store, displays, wallpictures.Handler(filepath.Join(filepath.Dir(dataPath), "posters")), webRoot), pages.Viewer()))
	log.Printf("Stellwerk listening on http://%s", *addr)
	// Only a slow header is cut off: a film or a page of many megabytes may take its time.
	server := &http.Server{Addr: *addr, Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(server.ListenAndServe())
}

// webDirectory resolves the built frontend to serve; "" serves none.
func webDirectory(path string) (string, error) {
	if path == "" {
		return "", nil
	}
	root, err := filepath.Abs(path)
	if err != nil {
		return "", err
	}
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return "", err
	}
	if stat, err := os.Stat(root); err != nil || !stat.IsDir() {
		return "", fmt.Errorf("web directory is unavailable: %s", root)
	}
	return root, nil
}

// newDisplays makes the small panel pictures and begins with those of the uploads.
func newDisplays(cacheDir string, store *panelasset.Store) *panelasset.Displays {
	if cacheDir == "" {
		userCache, err := os.UserCacheDir()
		if err != nil {
			userCache = os.TempDir()
		}
		cacheDir = filepath.Join(userCache, "stellwerk")
	}
	encode := webp.Find()
	if encode == nil {
		log.Print("cwebp is not installed: small panel pictures stay PNG and are several times larger")
	}
	displays := panelasset.NewDisplays(filepath.Join(cacheDir, "panel-display"), encode, store.Read)
	if paths, err := store.Paths(); err == nil {
		go displays.Prepare(paths)
	}
	return displays
}

// planningDir holds the versions, patches and desks of a data folder.
func planningDir(dataDir string) string { return filepath.Join(dataDir, "planning") }

// newAPI serves the contract over the files of the data folder, which add the rack and its versions to the ports.
func newAPI(dataDir string, rack *project.Service, ports app.Ports) http.Handler {
	planned := planningDir(dataDir)
	desks := filestore.OpenDesks(filestore.DesksIn(planned))
	versions := filestore.OpenPlanning(planned, rack, ports.Library, desks)
	ports.Versions, ports.Desks = versions, desks
	ports.Rack = func(id string) (app.Rack, error) {
		if id == "" {
			return versions.Rack(), nil
		}
		document, err := versions.Document(id)
		if err != nil {
			return nil, err
		}
		return document, nil
	}
	return httpapi.New(app.New(ports))
}
