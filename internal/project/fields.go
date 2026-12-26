package project

import (
	"math"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

func id(v string) bool {
	if v == "" || len(v) > 128 {
		return false
	}
	for _, r := range v {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '_' || r == '-' || r == '.' || r == ':') {
			return false
		}
	}
	return true
}

// ValidPartID reports whether a module in a rack, or a jack or control, may be called this.
func ValidPartID(v string) bool { return id(v) }

// ValidModuleID is a module's name in a library: "maker/model", with a variant where there are several. One part alone is
// accepted too.
func ValidModuleID(v string) bool {
	maker, model, two := strings.Cut(v, "/")
	if !two {
		return id(v)
	}
	return id(maker) && id(model) && len(v) <= 128 && maker != "." && maker != ".." && model != "." && model != ".."
}

func safeURL(s string) bool {
	u, e := url.Parse(s)
	if e != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.Fragment != "" || strings.IndexFunc(s, unicode.IsControl) >= 0 {
		return false
	}
	for key := range u.Query() {
		if slices.Contains(UnsafeQueryKeys, strings.ToLower(key)) {
			return false
		}
	}
	return true
}

// A cable or tag has no colour of its own, or one as CSS writes it in hex: with three, four, six or eight digits.
var color = regexp.MustCompile(`^(#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))?$`)

// ValidColor reports whether a cable or tag may be drawn in this. It goes into styles of the app and of shared pages.
func ValidColor(s string) bool { return color.MatchString(s) }

func safeAsset(s string) bool {
	return s != "" && !path.IsAbs(s) && path.Clean(s) == s && s != ".." && !strings.HasPrefix(s, "../") && !strings.Contains(s, "\\")
}

func validSHA256(s string) bool {
	if len(s) != 64 {
		return false
	}
	for _, c := range s {
		if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}
