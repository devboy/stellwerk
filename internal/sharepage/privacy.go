package sharepage

import (
	"bytes"
	"fmt"
	"io/fs"
	"os"
	"path"
	"regexp"
	"strings"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/project"
)

// secret is something that must not appear in an exported file.
type secret struct{ what, text string }

// PrivacyError says what private thing was about to get into a page.
type PrivacyError struct{ File, What string }

func (e *PrivacyError) Error() string {
	return fmt.Sprintf("Nothing was exported: %s would have contained %s.", e.File, e.What)
}

// shortestID is the length from which an id cannot turn up in a text by chance.
const shortestID = 8

var ipAddress = regexp.MustCompile(`\b(?:127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|localhost:\d+)\b`)

// secretsOf lists what is private about a project and this computer. The page is
// built from an allow-list; this looks at the finished files independently of it.
func secretsOf(p project.Project, dir string, withNotes bool) []secret {
	var all []secret
	add := func(what, text string) { all = addSecret(all, what, text) }
	if home, err := os.UserHomeDir(); err == nil {
		add("a path on this computer", home)
	}
	if host, err := os.Hostname(); err == nil {
		add("the name of this computer", host)
	}
	add("a path on this computer", dir)
	for _, path := range []string{"file:///", "/Users/", "/home/", "/private/var", "/Volumes/", `C:\Users`} {
		all = append(all, secret{"a path on this computer", path})
	}
	for _, instance := range p.Instances {
		add("an internal id", instance.ID)
		add("a note on a module", instance.Notes)
	}
	for _, definition := range p.Definitions {
		for _, source := range definition.Sources {
			add("the source of a module's data", source.URL)
		}
		if definition.PowerSource != nil {
			add("the source of a module's data", definition.PowerSource.URL)
		}
		if definition.PanelAsset != nil {
			add("the file of a faceplate", definition.PanelAsset.Path)
			add("the source of a faceplate", definition.PanelAsset.Source.URL)
		}
	}
	for _, limits := range []*project.CaseLimits{p.Case.Limits, p.Case.OtherLimits} {
		if limits != nil && limits.SupplySource != nil {
			add("the source of the case's data", limits.SupplySource.URL)
		}
	}
	for _, note := range p.Case.SourceNotes {
		add("a note on the case", note)
	}
	for _, connection := range p.Patch.Connections {
		add("an internal id", connection.ID)
		if !withNotes {
			add("a note on a cable", connection.Annotation)
		}
	}
	if !withNotes {
		for _, path := range p.Patch.Paths {
			add("a note on a tag", path.Annotation)
		}
	}
	return all
}

// named turns what the app calls private into secrets.
func named(texts []string) []secret {
	var all []secret
	for _, text := range texts {
		all = addSecret(all, "something private of this version", text)
	}
	return all
}

func addSecret(all []secret, what, text string) []secret {
	if text = strings.TrimSpace(text); len(text) >= shortestID {
		all = append(all, secret{what, text})
	}
	return all
}

// Inspect reads every file of a page, pictures and films included, and refuses it if something private is in one. It
// knows the rack the page shows by itself; dir is a folder on this computer that must not show up, if there is one. What
// the user typed for the page is theirs to publish and is left out of the search.
func Inspect(page fs.FS, order contract.PageOrder, shown project.Project, dir string) error {
	secrets := append(secretsOf(shown, dir, order.Notes), named(order.Private)...)
	typed := []string{order.Address, order.Title, order.Text}
	return fs.WalkDir(page, ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := fs.ReadFile(page, name)
		if err != nil {
			return err
		}
		readable := path.Ext(name) == ".html"
		if readable {
			for _, text := range typed {
				if text != "" {
					content = bytes.ReplaceAll(content, []byte(escaped.Replace(text)), nil)
				}
			}
		}
		for _, secret := range secrets {
			if bytes.Contains(content, []byte(secret.text)) || readable && bytes.Contains(content, []byte(escaped.Replace(secret.text))) {
				return &PrivacyError{File: name, What: secret.what}
			}
		}
		if readable && ipAddress.Match(content) {
			return &PrivacyError{File: name, What: "the address of a computer in your network"}
		}
		return nil
	})
}

// escaped writes text the way the page does.
var escaped = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&#x27;")
