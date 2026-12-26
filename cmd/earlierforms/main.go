// Command earlierforms writes internal/library/earlier.json: every form each module of the library had in the history up
// to a revision. Run it at the top of the repository:
//
//	go run ./cmd/earlierforms <revision>
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"

	"github.com/devboy/stellwerk/internal/library"
	"github.com/devboy/stellwerk/internal/project"
)

func git(input string, args ...string) []byte {
	cmd := exec.Command("git", args...)
	cmd.Stdin, cmd.Stderr = strings.NewReader(input), os.Stderr
	out, err := cmd.Output()
	if err != nil {
		log.Fatalf("git %s: %v", args[0], err)
	}
	return out
}

// modules are the contents of every module.json that any commit up to the revision has had.
func modules(revision string) [][]byte {
	var ids strings.Builder
	for line := range strings.Lines(string(git("", "rev-list", "--objects", revision, "--", "data/library"))) {
		id, name, _ := strings.Cut(strings.TrimSpace(line), " ")
		if strings.HasSuffix(name, "/module.json") && !strings.HasPrefix(name, "data/library/cases/") {
			fmt.Fprintln(&ids, id)
		}
	}
	// Each answer is a line "id blob size", then the content and a newline.
	answers := bufio.NewReader(bytes.NewReader(git(ids.String(), "cat-file", "--batch")))
	contents := [][]byte{}
	for {
		head, err := answers.ReadString('\n')
		if err == io.EOF {
			return contents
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
}

func main() {
	log.SetFlags(0)
	if len(os.Args) != 2 {
		log.Fatal("say up to which revision, as in: go run ./cmd/earlierforms d1c060f")
	}
	forms := map[string][]string{}
	for _, content := range modules(os.Args[1]) {
		var d project.Definition
		if err := json.Unmarshal(content, &d); err != nil {
			log.Fatal(err)
		}
		// A data file is brought up to date as it is read, and compared like that.
		list := []project.Definition{d}
		project.UpgradeDefinitions(list)
		if print := library.Fingerprint(list[0]); !slices.Contains(forms[d.ID], print) {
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
	if err := os.WriteFile("internal/library/earlier.json", append(out, '\n'), 0o644); err != nil {
		log.Fatal(err)
	}
}
