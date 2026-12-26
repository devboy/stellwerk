package site

import (
	"errors"
	"fmt"
	"io/fs"
	"path"
	"path/filepath"
	"slices"
	"strings"
)

var pictureTypes = []string{".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg"}

// own are the folders of the site that may hold pictures: the app's artwork and textures, and the faces it draws itself.
var own = []string{"assets/", "studio/", "faces/"}

// Check fails if the built site holds any other picture, such as one of the user's own that lay in the build folder.
func Check(out string) error {
	var problems []error
	err := filepath.WalkDir(out, func(file string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		name, err := filepath.Rel(out, file)
		if err != nil {
			return err
		}
		name = filepath.ToSlash(name)
		if slices.Contains(pictureTypes, strings.ToLower(path.Ext(name))) && !slices.ContainsFunc(own, func(folder string) bool { return strings.HasPrefix(name, folder) }) {
			problems = append(problems, fmt.Errorf("%s is a picture that does not belong to the app", name))
		}
		return nil
	})
	return errors.Join(append(problems, err)...)
}
