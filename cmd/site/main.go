// Command site adds the first rack and the library to a built web app, so that it runs from plain files.
package main

import (
	"flag"
	"log"

	"github.com/devboy/stellwerk/internal/site"
)

func main() {
	log.SetFlags(0)
	out := flag.String("out", "build/site", "built web app to add to")
	project := flag.String("project", "", "project with the first rack and its modules; without one, the demonstration rack")
	flag.Parse()
	modules, err := site.Build(site.Options{Out: *out, Project: *project})
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("%d modules in %s", modules, *out)
}
