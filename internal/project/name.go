package project

import (
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// MaxNameRunes is the longest name the user can give something that is listed by it.
const MaxNameRunes = 500

// ValidateName judges such a name, as that of a rack in the list or of a desk.
func ValidateName(name string) error {
	if strings.TrimSpace(name) == "" {
		return errors.New("a name is required")
	}
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) > MaxNameRunes || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return fmt.Errorf("a name can have up to %d characters on one line", MaxNameRunes)
	}
	return nil
}
