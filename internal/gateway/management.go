package gateway

import (
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// asset is one file of the embedded frontend. The build stores scripts and
// styles compressed only, as name.br and name.gz.
type asset struct {
	cache string
	etag  string
	// Whether the file is stored compressed.
	packed bool
}

// loadAssets lists the embedded files. Those under assets/ carry a hash of
// their content in the name, so a browser may keep them for good. The others
// keep their name between builds, and an ETag spares sending them again.
func loadAssets(files fs.FS) (map[string]asset, error) {
	list := map[string]asset{}
	err := fs.WalkDir(files, ".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || strings.HasSuffix(path, ".br") {
			return err
		}
		if strings.HasPrefix(path, "assets/") {
			name, packed := strings.CutSuffix(path, ".gz")
			list[name] = asset{cache: "public, max-age=31536000, immutable", packed: packed}
			return nil
		}
		body, err := fs.ReadFile(files, path)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(body)
		file := asset{cache: "public, max-age=86400", etag: `"` + hex.EncodeToString(sum[:8]) + `"`}
		if path == "index.html" {
			file.cache = "no-cache"
		}
		list[path] = file
		return nil
	})
	return list, err
}

// staticHandler serves the embedded frontend: its files, and index.html for
// the dashboard's page addresses. index.html is revalidated on every load so
// a new build is picked up.
func staticHandler(files fs.FS) (http.HandlerFunc, error) {
	list, err := loadAssets(files)
	if err != nil {
		return nil, err
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, "/")
		if path == "index.html" {
			http.Redirect(w, r, "/", http.StatusMovedPermanently)
			return
		}
		file, ok := list[path]
		if !ok {
			// A page address such as /usage belongs to the dashboard, which
			// reads it once loaded. A missing file stays missing.
			if strings.ContainsAny(path, "./") {
				http.NotFound(w, r)
				return
			}
			path = "index.html"
			file = list[path]
		}
		serveAsset(w, r, files, path, file)
	}, nil
}

func serveAsset(w http.ResponseWriter, r *http.Request, files fs.FS, path string, file asset) {
	header := w.Header()
	stored := path
	encoding := ""
	if file.packed {
		header.Set("Vary", "Accept-Encoding")
		switch accepted := r.Header.Get("Accept-Encoding"); {
		case acceptsEncoding(accepted, "br"):
			stored, encoding = path+".br", "br"
		case acceptsEncoding(accepted, "gzip"):
			stored, encoding = path+".gz", "gzip"
		default:
			stored = path + ".gz"
		}
	}
	source, err := files.Open(stored)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = source.Close() }()
	content, ok := source.(io.ReadSeeker)
	if !ok {
		http.Error(w, "Asset is not readable", http.StatusInternalServerError)
		return
	}
	header.Set("Cache-Control", file.cache)
	if file.etag != "" {
		header.Set("ETag", file.etag)
	}
	if file.packed && encoding == "" {
		serveUnpacked(w, r, path, content)
		return
	}
	if encoding != "" {
		header.Set("Content-Encoding", encoding)
		// ServeContent leaves the length out for an encoded body.
		if info, err := source.Stat(); err == nil {
			header.Set("Content-Length", strconv.FormatInt(info.Size(), 10))
		}
	}
	http.ServeContent(w, r, path, time.Time{}, content)
}

// serveUnpacked decompresses an asset for a client that accepts no encoding
// it is stored in. Browsers all do, so this is for command line tools.
func serveUnpacked(w http.ResponseWriter, r *http.Request, path string, content io.Reader) {
	w.Header().Set("Content-Type", mime.TypeByExtension(filepath.Ext(path)))
	reader, err := gzip.NewReader(content)
	if err != nil {
		http.Error(w, "Asset is not readable", http.StatusInternalServerError)
		return
	}
	if r.Method != http.MethodHead {
		_, _ = io.Copy(w, reader) //nolint:gosec // our own build's file, not a client's
	}
}
