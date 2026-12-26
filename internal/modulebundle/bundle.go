// Package modulebundle implements the portable, versioned ZIP representation
// used to move module definitions and their referenced raster assets.
package modulebundle

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strings"

	"github.com/devboy/stellwerk/internal/panelimage"
	"github.com/devboy/stellwerk/internal/project"
)

const (
	Version        = 1
	MaxBundleBytes = 64 << 20
	MaxEntries     = 128
	ManifestPath   = "manifest.json"
)

type Asset struct {
	DefinitionID string `json:"definitionId"`
	// Variant is the faceplate the picture shows; empty for the module's own.
	Variant      string `json:"variant,omitempty"`
	Kind         string `json:"kind"`
	Entry        string `json:"entry"`
	SourceSHA256 string `json:"sourceSha256"`
	SizeBytes    int    `json:"sizeBytes"`
}
type manifest struct {
	Version     int                  `json:"version"`
	Definitions []project.Definition `json:"definitions"`
	Assets      []Asset              `json:"assets"`
}
type BundlePreview struct {
	Definitions []DefinitionPreview `json:"definitions"`
}
type DefinitionPreview struct {
	Definition project.Definition `json:"definition"`
	Assets     []AssetSummary     `json:"assets"`
}
type AssetSummary struct {
	Kind      string `json:"kind"`
	SHA256    string `json:"sha256"`
	SizeBytes int    `json:"sizeBytes"`
}
type Decoded struct {
	Preview      BundlePreview
	Images       map[string][]byte
	SourceSHA256 map[string]string
	Definitions  []project.Definition
}

// Export serializes every selected definition and includes all local raster
// references. The callback must resolve only trusted, existing application assets.
func Export(p project.Project, ids []string, readAsset func(string) ([]byte, error)) ([]byte, error) {
	selected := make(map[string]bool)
	if len(ids) > 0 {
		for _, id := range ids {
			if id == "" || selected[id] {
				return nil, errors.New("invalid or duplicate definition id")
			}
			selected[id] = true
		}
	}
	defs := make([]project.Definition, 0, len(p.Definitions))
	for _, d := range p.Definitions {
		if len(ids) == 0 || selected[d.ID] {
			if d.ModelAsset != nil {
				return nil, fmt.Errorf("definition %s has an unsupported local model asset", d.ID)
			}
			defs = append(defs, own(d))
			delete(selected, d.ID)
		}
	}
	if len(selected) > 0 {
		return nil, errors.New("unknown definition id")
	}
	if len(defs) == 0 {
		return nil, errors.New("no definitions to export")
	}
	files := map[string][]byte{}
	for i := range defs {
		d := &defs[i]
		for _, face := range faces(d) {
			ref := *face.asset
			if ref == nil {
				continue
			}
			assetPath := ref.Path
			if !strings.HasPrefix(assetPath, "panels/") || strings.Contains(assetPath, "..") || strings.Contains(assetPath, "\\") || path.Clean(assetPath) != assetPath || readAsset == nil {
				return nil, fmt.Errorf("definition %s has unresolved local asset %q", d.ID, assetPath)
			}
			b, err := readAsset(assetPath)
			// A built-in picture this installation does not have is left out; a missing upload is lost data.
			if errors.Is(err, fs.ErrNotExist) && !strings.HasPrefix(assetPath, "panels/local-") {
				*face.asset = nil
				continue
			}
			if err != nil {
				return nil, fmt.Errorf("definition %s asset %q: %w", d.ID, assetPath, err)
			}
			if err := validateImage(b); err != nil {
				return nil, fmt.Errorf("asset on %s: %w", d.ID, err)
			}
			sum := sha256.Sum256(b)
			digest := hex.EncodeToString(sum[:])
			if old, ok := files["assets/"+digest]; ok && !bytes.Equal(old, b) {
				return nil, errors.New("asset digest collision")
			}
			files["assets/"+digest] = b
			ref.Path = "bundle-assets/" + digest
		}
	}
	return write(defs, files)
}

// write packs definitions whose pictures are named "bundle-assets/<digest>" with those pictures.
func write(defs []project.Definition, files map[string][]byte) ([]byte, error) {
	m := manifest{Version: Version, Definitions: defs}
	entries := map[string]bool{}
	var total int64
	for i := range defs {
		for _, face := range faces(&defs[i]) {
			if *face.asset == nil {
				continue
			}
			digest := strings.TrimPrefix((*face.asset).Path, "bundle-assets/")
			entry := "assets/" + digest
			if !entries[entry] {
				entries[entry] = true
				total += int64(len(files[entry]))
			}
			m.Assets = append(m.Assets, Asset{DefinitionID: defs[i].ID, Variant: face.variant, Kind: "panel", Entry: entry, SourceSHA256: digest, SizeBytes: len(files[entry])})
		}
	}
	manifestBytes, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	if total+int64(len(manifestBytes)) > MaxBundleBytes {
		return nil, errors.New("bundle exceeds aggregate size limit")
	}
	if len(entries)+1 > MaxEntries {
		return nil, errors.New("bundle entry count exceeds limit")
	}
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	if err = writeEntry(zw, ManifestPath, manifestBytes); err != nil {
		return nil, err
	}
	for _, name := range slices.Sorted(maps.Keys(entries)) {
		if err = writeEntry(zw, name, files[name]); err != nil {
			return nil, err
		}
	}
	if err = zw.Close(); err != nil {
		return nil, err
	}
	if out.Len() > MaxBundleBytes {
		return nil, errors.New("bundle exceeds aggregate size limit")
	}
	return out.Bytes(), nil
}

// face is one place in a definition that names a picture.
type face struct {
	variant string
	asset   **project.Asset
}

// faces are the pictures of a module: its own first, then those of its faceplates.
func faces(d *project.Definition) []face {
	out := []face{{"", &d.PanelAsset}}
	for i := range d.Variants {
		out = append(out, face{d.Variants[i].ID, &d.Variants[i].PanelAsset})
	}
	return out
}

// own is a definition whose picture references can be changed without touching the given one.
func own(d project.Definition) project.Definition {
	d.Variants = slices.Clone(d.Variants)
	for _, face := range faces(&d) {
		*face.asset = cloneAsset(*face.asset)
	}
	return d
}

func key(definitionID, variant string) string { return definitionID + ":" + variant }

func cloneAsset(a *project.Asset) *project.Asset {
	if a == nil {
		return nil
	}
	c := *a
	return &c
}
func writeEntry(w *zip.Writer, name string, b []byte) error {
	f, e := w.Create(name)
	if e != nil {
		return e
	}
	_, e = f.Write(b)
	return e
}

// Decode validates archive structure, source hashes and image limits without
// registering files or mutating local asset storage.
func Decode(data []byte) (*Decoded, error) {
	if len(data) == 0 || len(data) > MaxBundleBytes {
		return nil, errors.New("bundle exceeds size limit")
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("invalid ZIP bundle: %w", err)
	}
	if len(zr.File) == 0 || len(zr.File) > MaxEntries {
		return nil, errors.New("bundle entry count is invalid")
	}
	files := make(map[string][]byte, len(zr.File))
	var total int64
	for _, f := range zr.File {
		name := f.Name
		if name == "" || strings.Contains(name, "\\") || strings.HasPrefix(name, "/") || path.Clean(name) != name || name == ".." || strings.HasPrefix(name, "../") || strings.HasSuffix(name, "/") || !f.Mode().IsRegular() {
			return nil, errors.New("bundle contains unsafe entry path")
		}
		if _, exists := files[name]; exists {
			return nil, errors.New("bundle contains duplicate entry")
		}
		if f.UncompressedSize64 > MaxBundleBytes || total+int64(f.UncompressedSize64) > MaxBundleBytes {
			return nil, errors.New("bundle exceeds aggregate size limit")
		}
		r, e := f.Open()
		if e != nil {
			return nil, e
		}
		b, e := io.ReadAll(io.LimitReader(r, MaxBundleBytes+1))
		ce := r.Close()
		if e != nil {
			return nil, e
		}
		if ce != nil {
			return nil, ce
		}
		if uint64(len(b)) != f.UncompressedSize64 {
			return nil, errors.New("bundle entry size mismatch")
		}
		total += int64(len(b))
		files[name] = b
	}
	mb, ok := files[ManifestPath]
	if !ok {
		return nil, errors.New("bundle manifest missing")
	}
	var m manifest
	dec := json.NewDecoder(bytes.NewReader(mb))
	dec.DisallowUnknownFields()
	if err = dec.Decode(&m); err != nil {
		return nil, fmt.Errorf("invalid bundle manifest: %w", err)
	}
	if err = dec.Decode(&struct{}{}); err != io.EOF {
		return nil, errors.New("bundle manifest must contain one JSON object")
	}
	if m.Version != Version || m.Definitions == nil || len(m.Definitions) == 0 {
		return nil, errors.New("unsupported or invalid bundle manifest")
	}
	project.UpgradeDefinitions(m.Definitions)
	validEntries := map[string]bool{ManifestPath: true}
	out := &Decoded{Images: map[string][]byte{}, SourceSHA256: map[string]string{}, Definitions: append([]project.Definition(nil), m.Definitions...)}
	seenDefs := map[string]bool{}
	for _, d := range m.Definitions {
		if d.ID == "" || seenDefs[d.ID] {
			return nil, errors.New("duplicate or empty definition id")
		}
		if d.ModelAsset != nil {
			return nil, fmt.Errorf("definition %s has an unsupported model asset", d.ID)
		}
		seenDefs[d.ID] = true
		if err := project.ValidateDefinition(d); err != nil {
			return nil, fmt.Errorf("definition %s: %w", d.ID, err)
		}
		preview := own(d)
		out.Preview.Definitions = append(out.Preview.Definitions, DefinitionPreview{Definition: preview, Assets: []AssetSummary{}})
	}
	index := map[string]int{}
	for i, d := range m.Definitions {
		index[d.ID] = i
	}
	for _, a := range m.Assets {
		i, known := index[a.DefinitionID]
		if !known || a.Kind != "panel" || a.Entry == "" || out.Images[key(a.DefinitionID, a.Variant)] != nil {
			return nil, errors.New("invalid asset manifest record")
		}
		definition := m.Definitions[i]
		at := slices.IndexFunc(faces(&definition), func(f face) bool { return f.variant == a.Variant })
		if at < 0 {
			return nil, errors.New("invalid asset manifest record")
		}
		if ref := *faces(&definition)[at].asset; ref == nil || ref.Path != "bundle-assets/"+a.SourceSHA256 {
			return nil, errors.New("asset manifest does not match portable definition")
		}
		b, ok := files[a.Entry]
		if !ok || !strings.HasPrefix(a.Entry, "assets/") || len(b) != a.SizeBytes || len(b) == 0 || len(b) > panelimage.MaxCanonicalBytes {
			return nil, errors.New("asset entry missing or has invalid size")
		}
		sum := sha256.Sum256(b)
		digest := hex.EncodeToString(sum[:])
		if digest != a.SourceSHA256 || path.Base(a.Entry) != digest {
			return nil, errors.New("asset source digest mismatch")
		}
		if err := validateImage(b); err != nil {
			return nil, fmt.Errorf("asset %s: %w", a.Entry, err)
		}
		// Store keys combine definition and faceplate to prevent path-like user keys.
		out.Images[key(a.DefinitionID, a.Variant)] = b
		out.SourceSHA256[key(a.DefinitionID, a.Variant)] = digest
		out.Preview.Definitions[i].Assets = append(out.Preview.Definitions[i].Assets, AssetSummary{Kind: a.Kind, SHA256: digest, SizeBytes: len(b)})
		validEntries[a.Entry] = true
	}
	if len(validEntries) != len(files) {
		return nil, errors.New("bundle contains unreferenced entries")
	}
	for i := range out.Preview.Definitions {
		d := &out.Preview.Definitions[i].Definition
		for _, face := range faces(d) {
			if *face.asset == nil {
				continue
			}
			if out.Images[key(d.ID, face.variant)] == nil {
				return nil, errors.New("definition references an asset missing from bundle")
			}
			(*face.asset).Path = ""
		}
	}
	return out, nil
}

// Registrar keeps pictures and gives back the paths modules refer to them by.
type Registrar interface {
	Register([]byte) (string, error)
	RegisterCanonicalPNG([]byte) (string, string, error)
}

// RegisterAssets stores validated image bytes and returns canonical local paths.
func RegisterAssets(decoded *Decoded, store Registrar) ([]project.Definition, error) {
	if decoded == nil || store == nil {
		return nil, errors.New("bundle and asset store are required")
	}
	defs := make([]project.Definition, len(decoded.Definitions))
	for i, d := range decoded.Definitions {
		defs[i] = own(d)
		for _, face := range faces(&defs[i]) {
			ref := *face.asset
			if ref == nil {
				continue
			}
			key := key(d.ID, face.variant)
			b, ok := decoded.Images[key]
			if !ok {
				return nil, fmt.Errorf("missing panel asset for %s", d.ID)
			}
			sourceSum := sha256.Sum256(b)
			sourceDigest := hex.EncodeToString(sourceSum[:])
			if sourceDigest != decoded.SourceSHA256[key] {
				return nil, errors.New("bundle source digest changed before registration")
			}
			var local string
			var err error
			if len(b) > panelimage.MaxBytes {
				var registeredSourceDigest string
				local, registeredSourceDigest, err = store.RegisterCanonicalPNG(b)
				if err == nil && registeredSourceDigest != sourceDigest {
					return nil, errors.New("stored PNG source digest mismatch")
				}
			} else {
				local, err = store.Register(b)
			}
			if err != nil {
				return nil, err
			}
			ref.Path = local
		}
	}
	return defs, nil
}

func validateImage(data []byte) error {
	if len(data) == 0 || len(data) > panelimage.MaxCanonicalBytes {
		return errors.New("image exceeds byte limit")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "png" && format != "jpeg") || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > panelimage.MaxWidth || cfg.Height > panelimage.MaxHeight || int64(cfg.Width)*int64(cfg.Height) > panelimage.MaxPixels {
		return errors.New("unsupported or oversized raster image")
	}
	_, decodedFormat, err := image.Decode(bytes.NewReader(data))
	if err != nil || decodedFormat != format {
		return errors.New("malformed raster image")
	}
	if len(data) > panelimage.MaxBytes && format != "png" {
		return errors.New("oversized source images must be PNGs")
	}
	return nil
}
