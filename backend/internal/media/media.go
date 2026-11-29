package media

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"image"
	"image/color"
	stddraw "image/draw"
	_ "image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	MaxBytes     = 10 * 1024 * 1024
	maxDimension = 8000
	maxPixels    = 25_000_000
	thumbnailMax = 640
)

var (
	ErrTooLarge   = errors.New("image exceeds size limit")
	ErrDimensions = errors.New("image exceeds dimension limit")
	ErrFormat     = errors.New("invalid or unsupported image")
	ErrFilename   = errors.New("invalid image filename")
	validFilename = regexp.MustCompile(`^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$`)
)

var formats = map[string]struct{ name, ext string }{
	"image/jpeg": {"jpeg", ".jpg"},
	"image/png":  {"png", ".png"},
	"image/webp": {"webp", ".webp"},
	"image/gif":  {"gif", ".gif"},
}

type Storage struct {
	dir string
}

func New(dir string) (*Storage, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	return &Storage{dir: dir}, nil
}

func (s *Storage) Check() error {
	file, err := os.CreateTemp(s.dir, ".health-*")
	if err != nil {
		return err
	}
	_, writeErr := file.Write([]byte{1})
	return errors.Join(writeErr, file.Close(), os.Remove(file.Name()))
}

func (s *Storage) Save(reader io.Reader) (original, thumb string, err error) {
	data, err := io.ReadAll(io.LimitReader(reader, MaxBytes+1))
	if err != nil {
		return "", "", err
	}
	if len(data) > MaxBytes {
		return "", "", ErrTooLarge
	}
	format, ok := formats[http.DetectContentType(data)]
	if !ok {
		return "", "", ErrFormat
	}
	cfg, name, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || name != format.name || cfg.Width < 1 || cfg.Height < 1 {
		return "", "", ErrFormat
	}
	if exceedsImageBudget(cfg.Width, cfg.Height) {
		return "", "", ErrDimensions
	}
	if name == "webp" {
		if err := checkWebPFrame(data, cfg); err != nil {
			return "", "", err
		}
	}
	img, name, err := image.Decode(bytes.NewReader(data))
	if err != nil || name != format.name {
		return "", "", ErrFormat
	}

	bounds := img.Bounds()
	// A GIF frame may occupy only part of the logical screen.
	if name == "gif" {
		if bounds.Empty() || !bounds.In(image.Rect(0, 0, cfg.Width, cfg.Height)) {
			return "", "", ErrFormat
		}
	} else if bounds.Dx() != cfg.Width || bounds.Dy() != cfg.Height {
		return "", "", ErrFormat
	}
	if name == "jpeg" {
		if orientation := jpegOrientation(data); orientation != 1 {
			if source, ok := img.(image.RGBA64Image); ok {
				img = orientedJPEG{source, orientation}
			}
		}
	}

	key, err := imageKey()
	if err != nil {
		return "", "", err
	}
	original, thumb = key+format.ext, key+"_thumb.jpg"
	err = s.write(original, func(w io.Writer) error {
		_, err := w.Write(data)
		return err
	})
	if err != nil {
		return "", "", err
	}
	err = s.write(thumb, func(w io.Writer) error {
		return jpeg.Encode(w, thumbnail(img), &jpeg.Options{Quality: 85})
	})
	if err != nil {
		return "", "", errors.Join(err, s.Remove(original))
	}
	return original, thumb, nil
}

func imageKey() (string, error) {
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(random[:]), nil
}

func (s *Storage) SaveCutout(reader io.Reader) (string, string, error) {
	data, err := io.ReadAll(io.LimitReader(reader, MaxBytes+1))
	if err != nil {
		return "", "", err
	}
	if len(data) > MaxBytes {
		return "", "", ErrTooLarge
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || max(cfg.Width, cfg.Height) > 1600 {
		return "", "", ErrFormat
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return "", "", err
	}
	if alpha, ok := img.(interface{ Opaque() bool }); !ok || alpha.Opaque() {
		return "", "", ErrFormat
	}
	key, err := imageKey()
	if err != nil {
		return "", "", err
	}
	full, thumb := key+".png", key+"_thumb.png"
	if err := s.write(full, func(w io.Writer) error {
		_, err := w.Write(data)
		return err
	}); err != nil {
		return "", "", err
	}
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := s.write(thumb, func(w io.Writer) error {
		return encoder.Encode(w, makeThumbnail(img, true))
	}); err != nil {
		return "", "", errors.Join(err, s.Remove(full))
	}
	return full, thumb, nil
}

func exceedsImageBudget(width, height int) bool {
	return width > maxDimension || height > maxDimension || int64(width)*int64(height) > maxPixels
}

func thumbnail(img image.Image) image.Image {
	return makeThumbnail(img, false)
}

func makeThumbnail(img image.Image, transparent bool) image.Image {
	width, height := img.Bounds().Dx(), img.Bounds().Dy()
	if longest := max(width, height); longest > thumbnailMax {
		width = max(1, width*thumbnailMax/longest)
		height = max(1, height*thumbnailMax/longest)
	}
	dst := image.NewRGBA(image.Rect(0, 0, width, height))
	if !transparent {
		stddraw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, stddraw.Src)
	}
	draw.CatmullRom.Scale(dst, dst.Bounds(), img, img.Bounds(), draw.Over, nil)
	return dst
}

func (s *Storage) write(name string, write func(io.Writer) error) (err error) {
	file, err := os.CreateTemp(s.dir, ".upload-*")
	if err != nil {
		return err
	}
	temp := file.Name()
	closed, renamed := false, false
	defer func() {
		if !closed {
			err = errors.Join(err, file.Close())
		}
		if !renamed {
			err = errors.Join(err, os.Remove(temp))
		}
	}()
	if err := write(file); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	err = file.Close()
	closed = true
	if err != nil {
		return err
	}
	if err := os.Chmod(temp, 0600); err != nil {
		return err
	}
	if err := os.Rename(temp, filepath.Join(s.dir, name)); err != nil {
		return err
	}
	renamed = true
	return nil
}

func (s *Storage) path(name string) (string, error) {
	if filepath.Clean(name) != name || !validFilename.MatchString(name) {
		return "", ErrFilename
	}
	return filepath.Join(s.dir, name), nil
}

func (s *Storage) Remove(name string) error {
	if name == "" {
		return nil
	}
	path, err := s.path(name)
	if err != nil {
		return err
	}
	if err := os.Remove(path); !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func (s *Storage) Open(name string) (*os.File, os.FileInfo, error) {
	path, err := s.path(name)
	if err != nil {
		return nil, nil, err
	}
	before, err := os.Lstat(path)
	if err != nil {
		return nil, nil, err
	}
	if !before.Mode().IsRegular() {
		return nil, nil, ErrFilename
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, nil, err
	}
	if !os.SameFile(before, info) {
		file.Close()
		return nil, nil, ErrFilename
	}
	return file, info, nil
}
