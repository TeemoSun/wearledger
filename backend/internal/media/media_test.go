package media

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const losslessWebP = "UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQ1Va3pf+BiOh/AAA="

func TestAcceptedFormatsAndThumbnails(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 800, 400))
	img.Set(0, 0, color.NRGBA{R: 255, A: 255})
	var jpg, pngData, gifData bytes.Buffer
	if err := jpeg.Encode(&jpg, img, nil); err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(&pngData, img); err != nil {
		t.Fatal(err)
	}
	frame := image.NewPaletted(image.Rect(5, 5, 10, 10), color.Palette{color.Black, color.White})
	if err := gif.EncodeAll(&gifData, &gif.GIF{
		Image: []*image.Paletted{frame}, Delay: []int{0}, Config: image.Config{ColorModel: frame.Palette, Width: 15, Height: 15},
	}); err != nil {
		t.Fatal(err)
	}
	webp, err := base64.StdEncoding.DecodeString(losslessWebP)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		ext           string
		data          []byte
		width, height int
	}{
		{".jpg", jpg.Bytes(), 640, 320}, {".png", pngData.Bytes(), 640, 320},
		{".gif", gifData.Bytes(), 5, 5}, {".webp", webp, 1, 1},
	} {
		t.Run(tc.ext, func(t *testing.T) {
			store, err := New(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			original, thumb, err := store.Save(bytes.NewReader(tc.data))
			if err != nil || !strings.HasSuffix(original, tc.ext) || !strings.HasSuffix(thumb, "_thumb.jpg") {
				t.Fatalf("save: %q %q: %v", original, thumb, err)
			}
			file, _, err := store.Open(original)
			if err != nil {
				t.Fatal(err)
			}
			raw, err := io.ReadAll(file)
			file.Close()
			if err != nil || !bytes.Equal(raw, tc.data) {
				t.Fatal("original bytes changed")
			}
			file, _, err = store.Open(thumb)
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			cfg, err := jpeg.DecodeConfig(file)
			if err != nil || cfg.Width != tc.width || cfg.Height != tc.height {
				t.Fatalf("thumbnail = %dx%d, %v", cfg.Width, cfg.Height, err)
			}
		})
	}
}

func TestRejectsInvalidImagesAndPaths(t *testing.T) {
	dir := t.TempDir()
	store, err := New(filepath.Join(dir, "uploads"))
	if err != nil {
		t.Fatal(err)
	}
	var valid bytes.Buffer
	if err := png.Encode(&valid, image.NewRGBA(image.Rect(0, 0, 4, 4))); err != nil {
		t.Fatal(err)
	}
	oversized := bytes.Clone(valid.Bytes())
	binary.BigEndian.PutUint32(oversized[16:20], 12001)
	binary.BigEndian.PutUint32(oversized[29:33], crc32.ChecksumIEEE(oversized[12:29]))
	for _, tc := range []struct {
		data []byte
		want error
	}{
		{[]byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), ErrFormat},
		{valid.Bytes()[:33], ErrFormat},
		{oversized, ErrDimensions},
		{make([]byte, MaxBytes+1), ErrTooLarge},
	} {
		if _, _, err := store.Save(bytes.NewReader(tc.data)); !errors.Is(err, tc.want) {
			t.Errorf("expected %v, got %v", tc.want, err)
		}
	}
	entries, err := os.ReadDir(store.dir)
	if err != nil || len(entries) != 0 {
		t.Fatalf("invalid uploads left files: %v, %v", entries, err)
	}
	outside := filepath.Join(dir, "outside.jpg")
	if err := os.WriteFile(outside, []byte("outside"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := store.Remove("../outside.jpg"); !errors.Is(err, ErrFilename) {
		t.Fatalf("path traversal removal returned %v", err)
	}
	if err := os.Symlink(outside, filepath.Join(store.dir, "linked.jpg")); err != nil {
		t.Fatal(err)
	}
	if file, _, err := store.Open("linked.jpg"); !errors.Is(err, ErrFilename) {
		if file != nil {
			file.Close()
		}
		t.Fatalf("served a symlink, err=%v", err)
	}
	if _, err := os.Stat(outside); err != nil {
		t.Fatal(err)
	}
}

func TestWebPChecksFrameDimensionsBeforeDecode(t *testing.T) {
	original, err := base64.StdEncoding.DecodeString(losslessWebP)
	if err != nil {
		t.Fatal(err)
	}
	// An extended canvas declaring a 1x1 image followed by a wider VP8L frame.
	extended := append(bytes.Clone(original[:12]), []byte("VP8X\x0a\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00")...)
	extended = append(extended, original[12:]...)
	binary.LittleEndian.PutUint32(extended[4:8], uint32(len(extended)-8))
	binary.LittleEndian.PutUint16(extended[39:41], 12000)
	store, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.Save(bytes.NewReader(extended)); !errors.Is(err, ErrDimensions) {
		t.Fatalf("expected WebP dimension rejection, got %v", err)
	}
}
