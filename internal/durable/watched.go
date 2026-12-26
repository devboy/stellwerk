package durable

import "os"

// Seen remembers which state of a file is known, to notice when another process has replaced it.
type Seen struct{ info os.FileInfo }

// Remember notes the present state of the file.
func (s *Seen) Remember(path string) { s.info, _ = os.Stat(path) }

// Changed reports whether the file exists and is not the one that was remembered.
func (s *Seen) Changed(path string) bool {
	info, err := os.Stat(path)
	if err != nil {
		return false
	}
	return s.info == nil || !os.SameFile(s.info, info) || !info.ModTime().Equal(s.info.ModTime()) || info.Size() != s.info.Size()
}
