// Command site prepares the app for running from plain files.
//
//	site library  writes a project's modules and photographs as library folders, outside the repository
//	site build     adds the first rack and the library to a built web app
package main

import (
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/devboy/stellwerk/internal/site"
)

type list []string

func (l *list) String() string { return fmt.Sprint(*l) }
func (l *list) Set(value string) error {
	if value != "" {
		*l = append(*l, value)
	}
	return nil
}

func main() {
	log.SetFlags(0)
	if len(os.Args) < 2 {
		log.Fatal("usage: site library|build [flags]")
	}
	flags := flag.NewFlagSet(os.Args[1], flag.ExitOnError)
	project := flags.String("project", "", "project with the first rack and its modules; without one, the demonstration rack")
	switch os.Args[1] {
	case "library":
		into := flags.String("into", "", "folder to write the library to")
		var pictures list
		flags.Var(&pictures, "pictures", "folder of panel pictures, repeatable")
		_ = flags.Parse(os.Args[2:])
		if *into == "" || *project == "" {
			log.Fatal("-project and -into are required")
		}
		modules, photos, err := site.Export(*project, *into, pictures)
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("%d modules and %d photographs in %s", modules, photos, *into)
	case "build":
		o := site.Options{}
		flags.StringVar(&o.Out, "out", "build/site", "built web app to add to")
		flags.StringVar(&o.Shipped, "shipped", "web/public", "folder of the shipped pictures")
		flags.BoolVar(&o.Public, "public", false, "only drawn faces and cleared photographs")
		var libraries list
		flags.Var(&libraries, "library", "folder of module folders, repeatable; a later one wins")
		_ = flags.Parse(os.Args[2:])
		o.Project, o.Libraries = *project, libraries
		report, err := site.Build(o)
		if err != nil {
			log.Fatal(err)
		}
		// The faces drawn from the descriptions are not counted here: tools/faceplates draws them beside this.
		log.Printf("%d modules; picture files added to the drawn faces: %d photographs and %d drawings; %d photographs withheld as not cleared, %d not found", report.Modules, report.Photos, report.Drawings, report.Withheld, report.Missing)
	default:
		log.Fatalf("unknown command %q", os.Args[1])
	}
}
