package api

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func (s *server) static(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.NotFound(w, r)
		return
	}
	if s.cfg.StaticDir == "" {
		http.NotFound(w, r)
		return
	}
	clean := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if clean != "" && s.serveStatic(w, r, clean) {
		return
	}
	if strings.HasPrefix(clean, "assets/") || path.Ext(clean) != "" {
		http.NotFound(w, r)
		return
	}
	if !s.serveStatic(w, r, "index.html") {
		http.NotFound(w, r)
	}
}

func (s *server) serveStatic(w http.ResponseWriter, r *http.Request, name string) bool {
	filename, err := filepath.Localize(name)
	if err != nil {
		return false
	}
	file, err := os.Open(filepath.Join(s.cfg.StaticDir, filename))
	if err != nil {
		return false
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	if name == "index.html" {
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeContent(w, r, name, info.ModTime(), file)
	return true
}
