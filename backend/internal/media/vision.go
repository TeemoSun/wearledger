package media

import (
	"bytes"
	"image"
	"image/color"
	stddraw "image/draw"
	"io"

	"golang.org/x/image/draw"
)

// VisionImage returns a bounded, oriented copy without EXIF or other image metadata.
func (s *Storage) VisionImage(name string, longEdge int) (*image.RGBA, error) {
	file, _, err := s.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, MaxBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > MaxBytes {
		return nil, ErrTooLarge
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || exceedsImageBudget(cfg.Width, cfg.Height) {
		return nil, ErrFormat
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrFormat
	}
	if format == "jpeg" {
		if src, ok := img.(image.RGBA64Image); ok {
			img = orientedJPEG{src, jpegOrientation(data)}
		}
	}
	bounds := img.Bounds()
	if format == "gif" {
		bounds = image.Rect(0, 0, cfg.Width, cfg.Height)
	}
	w, h := bounds.Dx(), bounds.Dy()
	if longest := max(w, h); longest > longEdge {
		w, h = max(1, w*longEdge/longest), max(1, h*longEdge/longest)
	}
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	stddraw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, stddraw.Src)
	if format == "gif" && bounds != img.Bounds() {
		frame := img.Bounds()
		dest := image.Rect(frame.Min.X*w/bounds.Dx(), frame.Min.Y*h/bounds.Dy(), frame.Max.X*w/bounds.Dx(), frame.Max.Y*h/bounds.Dy())
		draw.CatmullRom.Scale(dst, dest, img, frame, draw.Over, nil)
	} else {
		draw.CatmullRom.Scale(dst, dst.Bounds(), img, bounds, draw.Over, nil)
	}
	return dst, nil
}
