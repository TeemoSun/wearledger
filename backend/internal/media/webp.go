package media

import (
	"bytes"
	"image"

	"golang.org/x/image/riff"
	"golang.org/x/image/vp8"
	"golang.org/x/image/vp8l"
)

func checkWebPFrame(data []byte, canvas image.Config) error {
	// DecodeConfig can report the extended canvas without reading the frame header.
	// Check the frame before Decode can allocate memory for its declared dimensions.
	kind, chunks, err := riff.NewReader(bytes.NewReader(data))
	if err != nil || kind != (riff.FourCC{'W', 'E', 'B', 'P'}) {
		return ErrFormat
	}
	for {
		id, length, reader, err := chunks.Next()
		if err != nil {
			return ErrFormat
		}
		var width, height int
		switch id {
		case riff.FourCC{'V', 'P', '8', ' '}:
			decoder := vp8.NewDecoder()
			decoder.Init(reader, int(length))
			header, err := decoder.DecodeFrameHeader()
			if err != nil {
				return ErrFormat
			}
			width, height = header.Width, header.Height
		case riff.FourCC{'V', 'P', '8', 'L'}:
			header, err := vp8l.DecodeConfig(reader)
			if err != nil {
				return ErrFormat
			}
			width, height = header.Width, header.Height
		default:
			continue
		}
		if width > maxDimension || height > maxDimension {
			return ErrDimensions
		}
		if width != canvas.Width || height != canvas.Height {
			return ErrFormat
		}
		return nil
	}
}
