package media

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"io"

	"golang.org/x/image/riff"
)

func orientImage(img image.Image, data []byte, format string) image.Image {
	orientation := uint16(1)
	switch format {
	case "jpeg":
		orientation = jpegOrientation(data)
	case "png":
		orientation = pngOrientation(data)
	case "webp":
		orientation = webpOrientation(data)
	}
	if source, ok := img.(image.RGBA64Image); ok && orientation > 1 {
		return orientedImage{source, orientation}
	}
	return img
}

func pngOrientation(data []byte) uint16 {
	// The image decoder has already checked the PNG signature and image data.
	if len(data) < 8 {
		return 1
	}
	data = data[8:]
	for len(data) >= 12 {
		size := uint64(binary.BigEndian.Uint32(data[:4]))
		if size > uint64(len(data)-12) {
			break
		}
		end := 8 + int(size)
		switch string(data[4:8]) {
		case "eXIf":
			if orientation := tiffOrientation(data[8:end]); orientation != 0 {
				return orientation
			}
		case "IEND":
			return 1
		}
		data = data[end+4:]
	}
	return 1
}

func webpOrientation(data []byte) uint16 {
	kind, chunks, err := riff.NewReader(bytes.NewReader(data))
	if err != nil || kind != (riff.FourCC{'W', 'E', 'B', 'P'}) {
		return 1
	}
	for {
		id, size, reader, err := chunks.Next()
		if err != nil || size > uint32(len(data)) {
			return 1
		}
		if id == (riff.FourCC{'E', 'X', 'I', 'F'}) {
			exif, err := io.ReadAll(reader)
			if err != nil {
				return 1
			}
			exif, _ = bytes.CutPrefix(exif, []byte("Exif\x00\x00"))
			if orientation := tiffOrientation(exif); orientation != 0 {
				return orientation
			}
		}
	}
}

func jpegOrientation(data []byte) uint16 {
	if len(data) < 2 || data[0] != 0xff || data[1] != 0xd8 {
		return 1
	}
	data = data[2:]
	for len(data) >= 2 && data[0] == 0xff {
		data = data[1:]
		marker := data[0]
		if marker == 0xff { // JPEG permits fill bytes between markers.
			continue
		}
		if marker == 0xda || marker == 0xd9 || len(data) < 3 {
			break
		}
		size := int(binary.BigEndian.Uint16(data[1:3]))
		if size < 2 || size >= len(data) {
			break
		}
		if marker == 0xe1 {
			if tiff, ok := bytes.CutPrefix(data[3:1+size], []byte("Exif\x00\x00")); ok {
				if orientation := tiffOrientation(tiff); orientation != 0 {
					return orientation
				}
			}
		}
		data = data[1+size:]
	}
	return 1
}

func tiffOrientation(data []byte) uint16 {
	if len(data) < 8 {
		return 0
	}
	var order binary.ByteOrder
	switch string(data[:2]) {
	case "II":
		order = binary.LittleEndian
	case "MM":
		order = binary.BigEndian
	default:
		return 0
	}
	offset := order.Uint32(data[4:8])
	if order.Uint16(data[2:4]) != 42 || offset < 8 || uint64(offset) > uint64(len(data)-2) {
		return 0
	}
	ifd := data[offset:]
	count := int(order.Uint16(ifd[:2]))
	entries := ifd[2:]
	if count > len(entries)/12 {
		return 0
	}
	for i := range count {
		entry := entries[i*12 : (i+1)*12]
		if order.Uint16(entry[:2]) != 0x0112 || order.Uint16(entry[2:4]) != 3 || order.Uint32(entry[4:8]) != 1 {
			continue
		}
		if orientation := order.Uint16(entry[8:10]); orientation >= 1 && orientation <= 8 {
			return orientation
		}
	}
	return 0
}

// Present the orientation to the scaler without allocating another full-size image.
type orientedImage struct {
	image.RGBA64Image
	orientation uint16
}

func (img orientedImage) Bounds() image.Rectangle {
	bounds := img.RGBA64Image.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	if img.orientation >= 5 {
		w, h = h, w
	}
	return image.Rect(0, 0, w, h)
}

func (img orientedImage) At(x, y int) color.Color {
	return img.RGBA64At(x, y)
}

func (img orientedImage) RGBA64At(x, y int) color.RGBA64 {
	bounds := img.RGBA64Image.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	switch img.orientation {
	case 2:
		x = w - 1 - x
	case 3:
		x, y = w-1-x, h-1-y
	case 4:
		y = h - 1 - y
	case 5:
		x, y = y, x
	case 6:
		x, y = y, h-1-x
	case 7:
		x, y = w-1-y, h-1-x
	case 8:
		x, y = w-1-y, x
	}
	return img.RGBA64Image.RGBA64At(bounds.Min.X+x, bounds.Min.Y+y)
}
