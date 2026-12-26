package panelasset

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/devboy/stellwerk/internal/panelimage"
	"github.com/devboy/stellwerk/internal/webp"
)

// displayVersion changes whenever the same source would produce different bytes.
const displayVersion = 1

// Displays serves reduced copies of panel images, as WebP where an encoder is at hand and else as
// PNG, kept in a cache that can be deleted at any time.
type Displays struct {
	dir    string
	encode webp.Encoder
	source func(name string) ([]byte, error)
	slots  chan struct{}
	mu     sync.Mutex
	active map[string]*displayJob
}

type displayJob struct {
	done chan struct{}
	data []byte
	err  error
}

// NewDisplays keeps copies in dir and reads originals, named "panels/…", through source.
// Without an encoder the copies stay PNG.
func NewDisplays(dir string, encode webp.Encoder, source func(name string) ([]byte, error)) *Displays {
	return &Displays{dir: dir, encode: encode, source: source, slots: make(chan struct{}, max(1, runtime.NumCPU()-2)), active: map[string]*displayJob{}}
}

// Get returns the display copy of a panel image and a tag that identifies its bytes.
func (d *Displays) Get(name string) ([]byte, string, error) {
	original, err := d.source(name)
	if err != nil {
		return nil, "", err
	}
	sum := sha256.Sum256(original)
	format := "png"
	if d.encode != nil {
		format = "webp"
	}
	key := fmt.Sprintf("%s-%dv%d.%s", hex.EncodeToString(sum[:]), panelimage.DisplayHeight, displayVersion, format)
	d.mu.Lock()
	job := d.active[key]
	if job == nil {
		job = &displayJob{done: make(chan struct{})}
		d.active[key] = job
		go func() {
			d.slots <- struct{}{}
			job.data, job.err = d.load(key, original)
			<-d.slots
			d.mu.Lock()
			delete(d.active, key)
			d.mu.Unlock()
			close(job.done)
		}()
	}
	d.mu.Unlock()
	<-job.done
	return job.data, key, job.err
}

func (d *Displays) load(key string, original []byte) ([]byte, error) {
	path := filepath.Join(d.dir, key)
	if cached, err := os.ReadFile(path); err == nil {
		return cached, nil
	}
	data, err := panelimage.DisplayCopy(original)
	if err != nil {
		return nil, err
	}
	if d.encode != nil {
		if data, err = d.encode(data); err != nil {
			return nil, err
		}
	}
	if err := writeAtomically(path, data); err != nil {
		log.Printf("display copy not cached: %v", err)
	}
	return data, nil
}

// Prepare makes missing copies ahead of the first request.
func (d *Displays) Prepare(names []string) {
	var group sync.WaitGroup
	for _, name := range names {
		group.Add(1)
		go func() {
			defer group.Done()
			if _, _, err := d.Get(name); err != nil && !errors.Is(err, os.ErrNotExist) {
				log.Printf("display copy of %s: %v", name, err)
			}
		}()
	}
	group.Wait()
}

func writeAtomically(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".display-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// NewDisplayHandler handles GET /panels/display/<name>.png.
func NewDisplayHandler(displays *Displays) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name, ok := strings.CutPrefix(r.URL.Path, "/panels/display/")
		if !ok || strings.ContainsAny(name, `/\`) || strings.Contains(r.URL.RawPath, "%") {
			http.NotFound(w, r)
			return
		}
		data, tag, err := displays.Get("panels/" + name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		header := w.Header()
		// The address says .png whatever the copy is.
		header.Set("Content-Type", http.DetectContentType(data))
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Content-Security-Policy", "default-src 'none'; sandbox")
		header.Set("ETag", `"`+tag+`"`)
		if panelimage.Name.MatchString(name) || r.URL.Query().Has("v") {
			header.Set("Cache-Control", immutable)
		} else {
			header.Set("Cache-Control", "no-cache")
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
	})
}
