package panelasset

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"github.com/devboy/stellwerk/internal/panelimage"
	"hash/crc32"
	"image"
	"image/png"
	"io"
	"path/filepath"
	"testing"
)

func TestRegisterStoredPNGHashesBeforeSanitizing(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 2200, 2200))
	state := uint32(0x13579bdf)
	for i := 0; i < len(img.Pix); i += 4 {
		state ^= state << 13
		state ^= state >> 17
		state ^= state << 5
		img.Pix[i] = byte(state)
		state ^= state << 13
		state ^= state >> 17
		state ^= state << 5
		img.Pix[i+1] = byte(state)
		state ^= state << 13
		state ^= state >> 17
		state ^= state << 5
		img.Pix[i+2] = byte(state)
		img.Pix[i+3] = 255
	}
	var base bytes.Buffer
	if err := png.Encode(&base, img); err != nil {
		t.Fatal(err)
	}
	if base.Len() <= panelimage.MaxBytes || base.Len() > panelimage.MaxCanonicalBytes {
		t.Fatalf("test PNG size out of range: %d", base.Len())
	}
	data := insertLargeTextChunk(t, base.Bytes(), 128)
	if len(data) <= panelimage.MaxBytes || len(data) > panelimage.MaxCanonicalBytes {
		t.Fatalf("test PNG size out of range: %d", len(data))
	}

	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	path, sourceDigest, err := store.RegisterCanonicalPNG(data)
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(data)
	if sourceDigest != hex.EncodeToString(sum[:]) {
		t.Fatalf("source digest=%s, want pre-normalization %s", sourceDigest, hex.EncodeToString(sum[:]))
	}
	if path == "panels/local-"+sourceDigest+".png" {
		t.Fatal("stored digest still identifies the metadata-bearing source bytes")
	}

	f, err := store.Open(filepath.Base(path))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	canonical, err := io.ReadAll(f)
	if err != nil {
		t.Fatal(err)
	}
	canonicalSum := sha256.Sum256(canonical)
	if path != "panels/local-"+hex.EncodeToString(canonicalSum[:])+".png" {
		t.Fatalf("stored path=%q does not identify sanitized bytes", path)
	}
	if len(canonical) >= len(data) {
		t.Fatalf("PNG metadata was not sanitized: source=%d, stored=%d", len(data), len(canonical))
	}
	decoded, format, err := image.Decode(bytes.NewReader(canonical))
	if err != nil || format != "png" || decoded.Bounds().Dx() != 2200 || decoded.Bounds().Dy() != 2200 {
		t.Fatalf("sanitized image format=%q bounds=%v err=%v", format, decoded.Bounds(), err)
	}
}

func insertLargeTextChunk(t *testing.T, data []byte, payloadSize int) []byte {
	t.Helper()
	insertAt := 0
	for pos := 8; pos+12 <= len(data); {
		length := int(binary.BigEndian.Uint32(data[pos : pos+4]))
		end := pos + 12 + length
		if end > len(data) {
			t.Fatal("invalid PNG chunk in test fixture")
		}
		if string(data[pos+4:pos+8]) == "IDAT" {
			insertAt = pos
			break
		}
		pos = end
	}
	if insertAt == 0 {
		t.Fatal("PNG IDAT chunk not found")
	}
	payload := make([]byte, payloadSize)
	copy(payload, []byte("Comment\x00"))
	for i := len("Comment\x00"); i < len(payload); i++ {
		payload[i] = 'x'
	}
	chunkData := make([]byte, 4+len(payload))
	copy(chunkData[:4], []byte("tEXt"))
	copy(chunkData[4:], payload)
	chunk := make([]byte, 4+len(chunkData)+4)
	binary.BigEndian.PutUint32(chunk[:4], uint32(len(payload)))
	copy(chunk[4:], chunkData)
	binary.BigEndian.PutUint32(chunk[4+len(chunkData):], crc32.ChecksumIEEE(chunkData))
	result := make([]byte, 0, len(data)+len(chunk))
	result = append(result, data[:insertAt]...)
	result = append(result, chunk...)
	result = append(result, data[insertAt:]...)
	return result
}
