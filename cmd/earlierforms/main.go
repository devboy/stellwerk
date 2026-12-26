// Command earlierforms adds to internal/library/earlier.json the forms of modules that it does not list yet: those in the
// history of the current commit and those in data/library now. Nothing is ever taken out, as a data file of anyone may
// hold any form that was once published. `make format` runs it, and its test fails while a form is missing.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

func git(repository, input string, args ...string) []byte {
	cmd := exec.Command("git", args...)
	cmd.Dir, cmd.Stdin, cmd.Stderr = repository, strings.NewReader(input), os.Stderr
	out, err := cmd.Output()
	if err != nil {
		log.Fatalf("git %s: %v", args[0], err)
	}
	return out
}

// modules are the contents of every module.json that the current commit and those before it have had, and of the ones
// in the working tree.
func modules(repository string) [][]byte {
	var ids strings.Builder
	for line := range strings.Lines(string(git(repository, "", "rev-list", "--objects", "HEAD", "--", "data/library"))) {
		id, name, _ := strings.Cut(strings.TrimSpace(line), " ")
		if isModule(name) {
			fmt.Fprintln(&ids, id)
		}
	}
	// Each answer is a line "id blob size", then the content and a newline.
	answers := bufio.NewReader(bytes.NewReader(git(repository, ids.String(), "cat-file", "--batch")))
	contents := [][]byte{}
	for {
		head, err := answers.ReadString('\n')
		if err == io.EOF {
			break
		}
		fields := strings.Fields(head)
		if err != nil || len(fields) != 3 {
			log.Fatalf("git cat-file: %q %v", head, err)
		}
		size, err := strconv.Atoi(fields[2])
		if err != nil {
			log.Fatal(err)
		}
		content := make([]byte, size+1)
		if _, err := io.ReadFull(answers, content); err != nil {
			log.Fatal(err)
		}
		contents = append(contents, content[:size])
	}
	err := filepath.WalkDir(filepath.Join(repository, "data/library"), func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || !isModule(filepath.ToSlash(path)) {
			return err
		}
		content, err := os.ReadFile(path)
		contents = append(contents, content)
		return err
	})
	if err != nil {
		log.Fatal(err)
	}
	return contents
}

func isModule(path string) bool {
	return strings.HasSuffix(path, "/module.json") && !strings.Contains(path, "data/library/cases/")
}

// list is the content of the file with what is missing added.
func list(repository string, kept []byte) []byte {
	forms := map[string][]string{}
	if err := json.Unmarshal(kept, &forms); err != nil {
		log.Fatal(err)
	}
	for _, content := range modules(repository) {
		var d project.Definition
		if err := json.Unmarshal(content, &d); err != nil {
			log.Fatal(err)
		}
		// A data file is brought up to date as it is read, and compared like that.
		upgraded := []project.Definition{d}
		project.UpgradeDefinitions(upgraded)
		if print := library.Fingerprint(upgraded[0]); !slices.Contains(forms[d.ID], print) {
			forms[d.ID] = append(forms[d.ID], print)
		}
	}
	for _, prints := range forms {
		slices.Sort(prints)
	}
	out, err := json.MarshalIndent(forms, "", "\t")
	if err != nil {
		log.Fatal(err)
	}
	return append(out, '\n')
}

func main() {
	log.SetFlags(0)
	const file = "internal/library/earlier.json"
	kept, err := os.ReadFile(file)
	if err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile(file, list(".", kept), 0o644); err != nil {
		log.Fatal(err)
	}
}
