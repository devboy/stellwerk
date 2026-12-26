package main

import (
	"net"
	"net/http"
	"net/url"
	"strings"
)

// guard stands in front of every route. A request has to name this computer as its host, so that no other name
// pointed at it can read anything (DNS rebinding). Everything but reading also has to come from the app itself.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reads := r.Method == http.MethodGet || r.Method == http.MethodHead
		if !requestHostIsLoopback(r.Host) || !reads && (r.Header.Get("X-Stellwerk-Write") != "1" || !sameOriginLoopback(r)) {
			http.Error(w, "same-origin loopback request required", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func loopbackListenAddress(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return (ip != nil && ip.IsLoopback()) || strings.EqualFold(host, "localhost")
}

func requestHostIsLoopback(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = strings.Trim(hostport, "[]") // browsers leave out port 80
	}
	ip := net.ParseIP(host)
	return (ip != nil && ip.IsLoopback()) || strings.EqualFold(host, "localhost")
}

func sameOriginLoopback(r *http.Request) bool {
	if !requestHostIsLoopback(r.Host) {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || !requestHostIsLoopback(u.Host) {
		return false
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	return u.Scheme == scheme && strings.EqualFold(u.Host, r.Host)
}
