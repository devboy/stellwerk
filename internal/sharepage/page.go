// Package sharepage holds the rules of a share page: which files it may have, how large it may be, and that nothing
// private is in them. Writing it into a folder and packing it into a download both go through them.
package sharepage

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
	"unicode"

	"github.com/devboy/stellwerk/internal/contract"
	"github.com/devboy/stellwerk/internal/project"
)

var (
	errNotPart = errors.New("this file is not part of a share page")
	errNoIndex = errors.New("a share page needs an index.html")
	errTooBig  = fmt.Errorf("a share page may have up to %d MB", contract.MaxPageBytes>>20)
	// Every file a page can have. Anything else is refused, whoever asks.
	pageFile = regexp.MustCompile(`^(index\.html|page\.css|page\.js|icon\.svg|font\.woff2|font-license\.txt|cover(-tall)?\.jpg|preview\.jpg|film(-tall)?\.mp4|(turn|panels)/[1-9][0-9]{0,2}\.jpg)$`)
)

// Allowed reports whether a page may have a file of this name.
func Allowed(name string) bool { return pageFile.MatchString(name) }

// Name turns a title into a name that is safe in a path and in an address.
func Name(title string) string {
	replaced := strings.NewReplacer("ø", "o", "æ", "ae", "å", "a", "ä", "ae", "ö", "oe", "ü", "ue", "ß", "ss", "é", "e", "è", "e").Replace(strings.ToLower(title))
	words := strings.FieldsFunc(replaced, func(r rune) bool { return r > unicode.MaxASCII || !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	name := strings.Join(words, "-")
	if len(name) > 48 {
		name = strings.TrimRight(name[:48], "-")
	}
	if name == "" {
		return "patch"
	}
	return name
}

// Each hands over the files of an upload one after another, and refuses what a page can't have.
func Each(files contract.Parts, take func(name string, content io.Reader) error) error {
	left, index := int64(contract.MaxPageBytes), false
	seen := map[string]bool{}
	for {
		name, content, err := files.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		if !Allowed(name) || seen[name] {
			return fmt.Errorf("%w: %q", errNotPart, name)
		}
		seen[name], index = true, index || name == "index.html"
		bounded := &io.LimitedReader{R: content, N: left + 1}
		if err := take(name, bounded); err != nil {
			return err
		}
		if left = bounded.N - 1; left < 0 {
			return errTooBig
		}
	}
	if !index {
		return errNoIndex
	}
	return nil
}

// Download packs a page into one file, after looking at it like at a folder.
func Download(order contract.PageOrder, files contract.Parts, shown project.Project) (contract.File, error) {
	var buffer bytes.Buffer
	packed := zip.NewWriter(&buffer)
	err := Each(files, func(name string, content io.Reader) error {
		entry, err := packed.Create(name)
		if err == nil {
			_, err = io.Copy(entry, content)
		}
		return err
	})
	if err == nil {
		err = packed.Close()
	}
	if err != nil {
		return contract.File{}, Refusal(err)
	}
	reader, err := zip.NewReader(bytes.NewReader(buffer.Bytes()), int64(buffer.Len()))
	if err == nil {
		err = Inspect(reader, order, shown, "")
	}
	if err != nil {
		return contract.File{}, Refusal(err)
	}
	return contract.File{Name: Name(order.Title) + ".zip", MediaType: "application/zip", Content: buffer.Bytes()}, nil
}

// Refusal says why a page was not made, in the words of the contract.
func Refusal(err error) error {
	var private *PrivacyError
	var known *contract.Error
	switch {
	case errors.As(err, &known):
		return known
	case errors.As(err, &private), errors.Is(err, errNoIndex):
		return contract.Because(contract.Invalid, err)
	case errors.Is(err, errTooBig):
		return contract.Because(contract.TooLarge, errTooBig)
	case errors.Is(err, errNotPart):
		return contract.Because(contract.Malformed, err)
	}
	return &contract.Error{Kind: contract.Storage, Message: "The page could not be made. Check the free space.", Cause: err}
}
