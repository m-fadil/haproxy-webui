package httpapi

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func (s *server) handleStatic(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	cleanPath := path.Clean("/" + r.URL.Path)
	relative := strings.TrimPrefix(cleanPath, "/")
	if relative == "" || relative == "." {
		relative = "index.html"
	}

	filePath := filepath.Join(s.webDir, filepath.FromSlash(relative))
	if !withinDir(s.webDir, filePath) {
		http.NotFound(w, r)
		return
	}

	info, err := os.Stat(filePath)
	if err != nil || info.IsDir() {
		filePath = filepath.Join(s.webDir, "index.html")
		if _, err := os.Stat(filePath); err != nil {
			writeError(w, http.StatusServiceUnavailable, "The UI has not been built. Run `npm run build` or `npm run dev`.")
			return
		}
	}

	if strings.EqualFold(filepath.Ext(filePath), ".html") {
		w.Header().Set("Cache-Control", "no-store")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}

	http.ServeFile(w, r, filePath)
}

func withinDir(dir, file string) bool {
	relative, err := filepath.Rel(dir, file)
	if err != nil {
		return false
	}
	return relative != ".." && !strings.HasPrefix(relative, ".."+string(os.PathSeparator))
}
