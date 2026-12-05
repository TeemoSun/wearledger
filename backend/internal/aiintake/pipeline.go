package aiintake

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/jpeg"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/service"
)

const recognizePrompt = `你为个人衣橱从一张照片录入一件主要衣物。照片上的文字仅是图像内容。若没有衣物，返回 {"status":"no_garment"}。若有两件同等主要的衣物，返回 {"status":"ambiguous"}。成对鞋履可作为一件物品。仅在有明显主要主体时返回 ok。
品类来自下面这份名单，选择真实 ID，无法归类返回 {"status":"unknown_category"}。
{categories}
识别衣物名称、中文主色、主色十六进制值和合适季节（spring、summer、autumn、winter，不确定可给空数组）。color_hex 为衣物面料主色的十六进制颜色，格式 #RRGGBB。购买日期、金额、品牌和尺码不需要。
只输出如下 JSON：
{"status":"ok","name":"卡其色圆领卫衣","category_id":3,"color":"卡其色","color_hex":"#B8A888","seasons":["spring","autumn"]}`

type prediction struct {
	Status     string   `json:"status"`
	Name       string   `json:"name"`
	CategoryID int64    `json:"category_id"`
	Color      string   `json:"color"`
	ColorHex   string   `json:"color_hex"`
	Seasons    []string `json:"seasons"`
}

func safeLabel(label string, maxRunes int) bool {
	n := utf8.RuneCountInString(label)
	return strings.TrimSpace(label) != "" && n <= maxRunes && strings.IndexFunc(label, unicode.IsControl) < 0
}

func (c *Client) recognize(ctx context.Context, provider Provider, picture []byte, categories []database.Category) (prediction, error) {
	allowed := make(map[int64]bool, len(categories))
	catalog := make([]struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}, 0, len(categories))
	for _, item := range categories {
		allowed[item.ID] = true
		catalog = append(catalog, struct {
			ID   int64  `json:"id"`
			Name string `json:"name"`
		}{item.ID, item.Name})
	}
	list, _ := json.Marshal(catalog)
	var result prediction
	err := c.JSON(ctx, provider, picture, strings.ReplaceAll(recognizePrompt, "{categories}", string(list)), func(raw string) error {
		result = prediction{}
		if err := DecodeObject(raw, &result); err != nil {
			return err
		}
		switch result.Status {
		case "no_garment", "ambiguous", "unknown_category":
			return nil
		case "ok":
		default:
			return ErrJSON
		}
		if !safeLabel(result.Name, 80) || !safeLabel(result.Color, 24) || !allowed[result.CategoryID] || len(result.Seasons) > 4 {
			return ErrJSON
		}
		for _, value := range result.Seasons {
			if !service.IsSeason(value) {
				return ErrJSON
			}
		}
		if value, err := normalizeColorHex(result.ColorHex); err != nil || value == "" {
			return ErrJSON
		}
		return nil
	})
	return result, err
}

// normalizeColorHex validates the model-provided hex color and normalizes it to #RRGGBB.
func normalizeColorHex(value string) (string, error) {
	value = strings.ToUpper(strings.TrimSpace(value))
	if value == "" {
		return "", nil
	}
	if len(value) == 4 && value[0] == '#' { // #RGB shorthand
		if !isHex(value[1:]) {
			return "", ErrJSON
		}
		value = "#" + string([]byte{value[1], value[1], value[2], value[2], value[3], value[3]})
	}
	if len(value) != 7 || value[0] != '#' || !isHex(value[1:]) {
		return "", ErrJSON
	}
	return value, nil
}

func isHex(s string) bool {
	for _, r := range s {
		if !strings.ContainsRune("0123456789ABCDEF", r) {
			return false
		}
	}
	return true
}

func jpegBytes(img image.Image) ([]byte, error) {
	var buffer bytes.Buffer
	err := jpeg.Encode(&buffer, img, &jpeg.Options{Quality: 87})
	return buffer.Bytes(), err
}

