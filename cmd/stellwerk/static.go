package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const immutable = "public, max-age=31536000, immutable"

// webFiles serves the built frontend. Bundled files carry a content hash in their
// name and everything else can carry one as ?v=, so browsers keep both for good.
type webFiles struct {
	root       string
	mu         sync.Mutex
	compressed map[string]compressedFile
}

type compressedFile struct {
	modified time.Time
	tag      string
	data     []byte
}

func newWebFiles(root string) *webFiles {
	return &webFiles{root: root, compressed: map[string]compressedFile{}}
}

func compressible(name string) bool {
	switch path.Ext(name) {
	case ".js", ".css", ".html", ".json", ".svg":
		return true
	}
	return false
}

func acceptsGzip(r *http.Request) bool {
	return strings.Contains(r.Header.Get("Accept-Encoding"), "gzip")
}

// serve sends the file at a path below the web root that the caller has vetted.
func (f *webFiles) serve(w http.ResponseWriter, r *http.Request, name string) {
	header := w.Header()
	if strings.HasPrefix(name, "assets/") || strings.HasPrefix(name, "faces/") && path.Ext(name) == ".webp" || r.URL.Query().Has("v") {
		header.Set("Cache-Control", immutable)
	} else {
		header.Set("Cache-Control", "no-cache")
	}
	file := filepath.Join(f.root, filepath.FromSlash(name))
	if compressible(name) {
		header.Add("Vary", "Accept-Encoding")
		if acceptsGzip(r) && r.Header.Get("Range") == "" {
			if packed, err := f.pack(file); err == nil {
				header.Set("Content-Encoding", "gzip")
				header.Set("ETag", packed.tag)
				http.ServeContent(w, r, name, packed.modified, bytes.NewReader(packed.data))
				return
			}
		}
	}
	content, err := os.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer content.Close()
	info, err := content.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	header.Set("ETag", fmt.Sprintf(`"%x-%x"`, info.ModTime().UnixNano(), info.Size()))
	http.ServeContent(w, r, name, info.ModTime(), content)
}

func (f *webFiles) pack(file string) (compressedFile, error) {
	info, err := os.Stat(file)
	if err != nil {
		return compressedFile{}, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if known, ok := f.compressed[file]; ok && known.modified.Equal(info.ModTime()) {
		return known, nil
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return compressedFile{}, err
	}
	var out bytes.Buffer
	writer := gzip.NewWriter(&out)
	if _, err := writer.Write(data); err != nil {
		return compressedFile{}, err
	}
	if err := writer.Close(); err != nil {
		return compressedFile{}, err
	}
	packed := compressedFile{modified: info.ModTime(), tag: fmt.Sprintf(`"%x"`, sha256.Sum256(out.Bytes())), data: out.Bytes()}
	f.compressed[file] = packed
	return packed, nil
}

// compressJSON gzips JSON answers as they are written, at a speed that beats sending them plain.
func compressJSON(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !acceptsGzip(r) {
			next.ServeHTTP(w, r)
			return
		}
		packed := &jsonGzipWriter{ResponseWriter: w}
		defer packed.close()
		next.ServeHTTP(packed, r)
	})
}

type jsonGzipWriter struct {
	http.ResponseWriter
	body    io.WriteCloser
	started bool
}

func (w *jsonGzipWriter) WriteHeader(status int) {
	if !w.started {
		w.started = true
		header := w.Header()
		if strings.HasPrefix(header.Get("Content-Type"), "application/json") && status != http.StatusNoContent && status != http.StatusNotModified {
			header.Set("Content-Encoding", "gzip")
			header.Add("Vary", "Accept-Encoding")
			header.Del("Content-Length")
			w.body, _ = gzip.NewWriterLevel(w.ResponseWriter, gzip.BestSpeed)
		}
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *jsonGzipWriter) Write(data []byte) (int, error) {
	if !w.started {
		w.WriteHeader(http.StatusOK)
	}
	if w.body != nil {
		return w.body.Write(data)
	}
	return w.ResponseWriter.Write(data)
}

func (w *jsonGzipWriter) close() {
	if w.body != nil {
		w.body.Close()
	}
}
