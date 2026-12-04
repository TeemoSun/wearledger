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
	"strconv"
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
	binary.BigEndian.PutUint32(oversized[16:20], maxDimension+1)
	binary.BigEndian.PutUint32(oversized[29:33], crc32.ChecksumIEEE(oversized[12:29]))
	tooManyPixels := bytes.Clone(valid.Bytes())
	binary.BigEndian.PutUint32(tooManyPixels[16:20], 5001)
	binary.BigEndian.PutUint32(tooManyPixels[20:24], 5000)
	binary.BigEndian.PutUint32(tooManyPixels[29:33], crc32.ChecksumIEEE(tooManyPixels[12:29]))
	for _, tc := range []struct {
		data []byte
		want error
	}{
		{[]byte("<svg xmlns='http://www.w3.org/2000/svg'/>"), ErrFormat},
		{valid.Bytes()[:33], ErrFormat},
		{oversized, ErrDimensions},
		{tooManyPixels, ErrDimensions},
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

func TestJPEGEXIFThumbnailOrientation(t *testing.T) {
	const width, height = 800, 400
	img := image.NewGray(image.Rect(0, 0, width, height))
	shades := [4]uint8{30, 80, 150, 230}
	for y := range height {
		for x := range width {
			img.SetGray(x, y, color.Gray{Y: shades[(y/(height/2))*2+x/(width/2)]})
		}
	}
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, img, nil); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		orientation uint16
		quadrants   [4]int
	}{
		{1, [4]int{0, 1, 2, 3}},
		{2, [4]int{1, 0, 3, 2}},
		{3, [4]int{3, 2, 1, 0}},
		{4, [4]int{2, 3, 0, 1}},
		{5, [4]int{0, 2, 1, 3}},
		{6, [4]int{2, 0, 3, 1}},
		{7, [4]int{3, 1, 2, 0}},
		{8, [4]int{1, 3, 0, 2}},
	} {
		t.Run(strconv.Itoa(int(tc.orientation)), func(t *testing.T) {
			var order binary.ByteOrder = binary.LittleEndian
			if tc.orientation%2 == 0 {
				order = binary.BigEndian
			}
			data := jpegWithOrientation(encoded.Bytes(), tc.orientation, order)
			store, err := New(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			original, thumb, err := store.Save(bytes.NewReader(data))
			if err != nil {
				t.Fatal(err)
			}
			raw, err := os.ReadFile(filepath.Join(store.dir, original))
			if err != nil || !bytes.Equal(raw, data) {
				t.Fatalf("original JPEG changed: %v", err)
			}
			file, _, err := store.Open(thumb)
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			thumbnail, err := jpeg.Decode(file)
			if err != nil {
				t.Fatal(err)
			}
			w, h := 640, 320
			if tc.orientation >= 5 {
				w, h = h, w
			}
			if thumbnail.Bounds() != image.Rect(0, 0, w, h) {
				t.Fatalf("thumbnail bounds = %v, want %dx%d", thumbnail.Bounds(), w, h)
			}
			for i, quadrant := range tc.quadrants {
				x, y := w*(1+2*(i%2))/4, h*(1+2*(i/2))/4
				got := int(color.GrayModel.Convert(thumbnail.At(x, y)).(color.Gray).Y)
				want := int(shades[quadrant])
				if got < want-4 || got > want+4 {
					t.Errorf("quadrant %d brightness = %d, want %d", i, got, want)
				}
			}
		})
	}
}

func jpegWithOrientation(data []byte, orientation uint16, order binary.ByteOrder) []byte {
	exif := make([]byte, 6+8+2+12+4)
	copy(exif, "Exif\x00\x00")
	tiff := exif[6:]
	order.PutUint16(tiff[0:2], 0x4949)
	if order == binary.BigEndian {
		order.PutUint16(tiff[0:2], 0x4d4d)
	}
	order.PutUint16(tiff[2:4], 42)
	order.PutUint32(tiff[4:8], 8)
	order.PutUint16(tiff[8:10], 1)
	order.PutUint16(tiff[10:12], 0x0112)
	order.PutUint16(tiff[12:14], 3)
	order.PutUint32(tiff[14:18], 1)
	order.PutUint16(tiff[18:20], orientation)
	out := append(bytes.Clone(data[:2]), 0xff, 0xe1)
	out = binary.BigEndian.AppendUint16(out, uint16(len(exif)+2))
	out = append(out, exif...)
	return append(out, data[2:]...)
}

// AI intake derives the segmentation box from VisionImage, while the cutout sidecar
// re-reads the stored original and applies PIL's exif_transpose. Both must agree on the
// orientation or every box for a rotated phone photo lands 90° off the garment.
func TestVisionImageAppliesEXIFOrientationLikeTheCutoutSidecar(t *testing.T) {
	const width, height = 800, 400
	img := image.NewGray(image.Rect(0, 0, width, height))
	shades := [4]uint8{30, 80, 150, 230}
	for y := range height {
		for x := range width {
			img.SetGray(x, y, color.Gray{Y: shades[(y/(height/2))*2+x/(width/2)]})
		}
	}
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, img, nil); err != nil {
		t.Fatal(err)
	}
	store, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	// Orientation 6 rotates 90° CW, so the upright image is taller than it is wide.
	original, _, err := store.Save(bytes.NewReader(jpegWithOrientation(encoded.Bytes(), 6, binary.BigEndian)))
	if err != nil {
		t.Fatal(err)
	}
	vision, err := store.VisionImage(original, 896)
	if err != nil {
		t.Fatal(err)
	}
	w, h := height, width
	if vision.Bounds() != image.Rect(0, 0, w, h) {
		t.Fatalf("vision bounds = %v, want %dx%d", vision.Bounds(), w, h)
	}
	// Same quadrant mapping the thumbnail test expects for orientation 6.
	for i, quadrant := range [4]int{2, 0, 3, 1} {
		x, y := w*(1+2*(i%2))/4, h*(1+2*(i/2))/4
		got := int(color.GrayModel.Convert(vision.At(x, y)).(color.Gray).Y)
		want := int(shades[quadrant])
		if got < want-4 || got > want+4 {
			t.Errorf("quadrant %d brightness = %d, want %d", i, got, want)
		}
	}
}

func TestStorageWriteIsAtomic(t *testing.T) {
	store, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	const name = "image.jpg"
	path := filepath.Join(store.dir, name)
	writeFailure := errors.New("write failed")
	err = store.write(name, func(w io.Writer) error {
		if _, err := io.WriteString(w, "partial"); err != nil {
			return err
		}
		if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("final image visible before commit: %v", err)
		}
		return writeFailure
	})
	if !errors.Is(err, writeFailure) {
		t.Fatalf("write returned %v, want write failure", err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	if err := store.write(name, func(w io.Writer) error {
		_, err := io.WriteString(w, "complete")
		return err
	}); err == nil {
		t.Fatal("renamed image over a directory")
	}
	if entries, err := os.ReadDir(store.dir); err != nil || len(entries) != 1 || entries[0].Name() != name {
		t.Fatalf("failed writes left temporary files: %v, %v", entries, err)
	}
	fileName := "saved.jpg"
	if err := store.write(fileName, func(w io.Writer) error {
		_, err := io.WriteString(w, "complete")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	file, info, err := store.Open(fileName)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	data, err := io.ReadAll(file)
	if err != nil || string(data) != "complete" || info.Mode().Perm() != 0600 {
		t.Fatalf("saved file contents or permissions incorrect: %q, %v, %v", data, info.Mode(), err)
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

func TestPNGAndWebPExifOrientation(t *testing.T) {
	// Both fixtures are 16x8 with a dark left half and a light right half.
	const webpFixture = "UklGRigAAABXRUJQVlA4TBwAAAAvD8ABAA9wHPPjmB/HfP7jAWLBZP7SnSlE9D9y"
	webp, err := base64.StdEncoding.DecodeString(webpFixture)
	if err != nil {
		t.Fatal(err)
	}
	img := image.NewGray(image.Rect(0, 0, 16, 8))
	for y := range 8 {
		for x := range 16 {
			shade := uint8(30)
			if x >= 8 {
				shade = 230
			}
			img.SetGray(x, y, color.Gray{Y: shade})
		}
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, img); err != nil {
		t.Fatal(err)
	}
	exif := jpegWithOrientation([]byte{0xff, 0xd8}, 6, binary.LittleEndian)[6:]
	tiff := exif[6:]
	// A PNG eXIf chunk contains raw TIFF data, with a CRC over the type and data.
	pngChunk := binary.BigEndian.AppendUint32(nil, uint32(len(tiff)))
	pngChunk = append(pngChunk, []byte("eXIf")...)
	pngChunk = append(pngChunk, tiff...)
	pngChunk = binary.BigEndian.AppendUint32(pngChunk, crc32.ChecksumIEEE(pngChunk[4:]))
	pngData := append(bytes.Clone(encoded.Bytes()[:33]), pngChunk...)
	pngData = append(pngData, encoded.Bytes()[33:]...)

	// Write VP8X with the EXIF bit and dimensions, followed by the VP8L and EXIF chunks.
	webpData := append(bytes.Clone(webp[:12]), []byte("VP8X\x0a\x00\x00\x00\x08\x00\x00\x00\x0f\x00\x00\x07\x00\x00")...)
	webpData = append(webpData, webp[12:]...)
	webpData = append(webpData, []byte("EXIF")...)
	webpData = binary.LittleEndian.AppendUint32(webpData, uint32(len(exif)))
	webpData = append(webpData, exif...)
	binary.LittleEndian.PutUint32(webpData[4:8], uint32(len(webpData)-8))

	for _, tc := range []struct {
		name string
		data []byte
	}{{"PNG", pngData}, {"WebP", webpData}} {
		t.Run(tc.name, func(t *testing.T) {
			store, err := New(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			original, thumbnail, err := store.Save(bytes.NewReader(tc.data))
			if err != nil {
				t.Fatal(err)
			}
			src, err := store.VisionImage(original, 896)
			if err != nil {
				t.Fatal(err)
			}
			file, _, err := store.Open(thumbnail)
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			thumb, err := jpeg.Decode(file)
			if err != nil {
				t.Fatal(err)
			}
			for _, img := range []image.Image{src, thumb} {
				top := color.GrayModel.Convert(img.At(4, 2)).(color.Gray).Y
				bottom := color.GrayModel.Convert(img.At(4, 13)).(color.Gray).Y
				if img.Bounds().Size() != image.Pt(8, 16) || top > 45 || bottom < 215 {
					t.Errorf("oriented image = %v, top=%d bottom=%d", img.Bounds(), top, bottom)
				}
			}
		})
	}
}
