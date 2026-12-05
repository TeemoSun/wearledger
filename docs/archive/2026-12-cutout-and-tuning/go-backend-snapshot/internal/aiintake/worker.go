package aiintake

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"log/slog"
	"strings"
	"time"

	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
)

const (
	leaseDuration = 90 * time.Second
	jobDuration   = 16 * time.Minute
)

type Worker struct {
	store   *database.Store
	storage *media.Storage
	cutout  *cutout.Client
	client  *Client
	secrets *Secrets
}

func NewWorker(store *database.Store, storage *media.Storage, cutoutClient *cutout.Client, seed string) (*Worker, error) {
	secrets, err := NewSecrets(seed)
	if err != nil {
		return nil, err
	}
	return &Worker{store: store, storage: storage, cutout: cutoutClient, client: NewClient(), secrets: secrets}, nil
}

func (w *Worker) Run(ctx context.Context) {
	if !w.cutout.Enabled() {
		return
	}
	timer := time.NewTimer(0)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		now := time.Now()
		job, err := w.store.ClaimAIJob(ctx, now.Unix(), now.Add(leaseDuration).Unix())
		switch {
		case err == nil:
			w.runJob(ctx, job)
			timer.Reset(0)
		case errors.Is(err, database.ErrNotFound):
			timer.Reset(2 * time.Second)
		default:
			if ctx.Err() != nil {
				return
			}
			slog.Warn("claim AI intake job", "error", database.SafeError(err))
			timer.Reset(5 * time.Second)
		}
	}
}

func (w *Worker) runJob(parent context.Context, job database.AIJob) {
	ctx, cancel := context.WithTimeout(parent, jobDuration)
	defer cancel()
	pulse := time.NewTicker(20 * time.Second)
	defer pulse.Stop()
	pulseDone := make(chan struct{})
	go func() {
		defer close(pulseDone)
		for {
			select {
			case <-ctx.Done():
				return
			case <-pulse.C:
				now := time.Now()
				if err := w.store.RenewAIJob(ctx, job, now.Unix(), now.Add(leaseDuration).Unix()); err != nil {
					cancel()
					return
				}
			}
		}
	}()
	err := w.process(ctx, job)
	interrupted := ctx.Err()
	cancel()
	<-pulseDone
	if err == nil {
		return
	}
	message := err.Error()
	if errors.Is(interrupted, context.DeadlineExceeded) {
		message = "处理时间过长，请重试"
	}
	if parent.Err() != nil || errors.Is(interrupted, context.Canceled) {
		message = ""
	}
	finish, cancelFinish := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancelFinish()
	if err := w.store.EndAIJob(finish, job, message, time.Now().Unix()); err != nil && !errors.Is(err, database.ErrNotFound) {
		slog.Warn("end AI intake job", "job_id", job.ID, "error", database.SafeError(err))
	}
}

func (w *Worker) process(ctx context.Context, job database.AIJob) error {
	stage := func(name string) error {
		if err := w.store.MarkAIJobStage(ctx, job, name, time.Now().Unix()); err != nil {
			slog.Warn("update AI intake stage", "job_id", job.ID, "error", database.SafeError(err))
			return errors.New("暂时无法更新任务，请重试")
		}
		return nil
	}
	settings, err := w.store.AISettings(ctx)
	if err != nil {
		// A transient database error must not send the user to re-enter a key that is already saved.
		return errors.New("暂时无法读取模型设置，请重试")
	}
	if settings.EncryptedKey == "" {
		return errors.New("请先在设置中配置视觉模型")
	}
	key, err := w.secrets.Open(settings.EncryptedKey, settings.BaseURL)
	if err != nil {
		return err
	}
	provider := Provider{BaseURL: settings.BaseURL, Model: settings.Model, Effort: settings.Effort, Key: key}
	if err := provider.Validate(); err != nil {
		return err
	}
	categories, err := w.store.Categories(ctx)
	if err != nil || len(categories) == 0 {
		return errors.New("无法读取衣物品类，请检查设置后重试")
	}
	original, err := w.storage.VisionImage(job.OriginalPath, 896)
	if err != nil {
		return errors.New("无法读取上传的原图")
	}
	picture, err := jpegBytes(original)
	if err != nil {
		return errors.New("无法生成识别图片")
	}
	target, guide, err := w.client.recognize(ctx, provider, picture, categories)
	if err != nil {
		return err
	}
	switch target.Status {
	case "no_garment":
		return errors.New("图片中没有识别到衣物")
	case "ambiguous":
		return errors.New("无法确定唯一的主要衣物")
	case "unknown_category":
		return errors.New("找不到合适的衣物品类，请检查品类后重试")
	}

	if err := stage("segmenting"); err != nil {
		return err
	}
	data, mask, err := cutImage(ctx, w.cutout, job.OriginalPath, guide)
	if err != nil {
		return err
	}
	if err := stage("reviewing"); err != nil {
		return err
	}
	board, err := reviewBoard(original, mask)
	if err != nil {
		return errors.New("无法生成抠图验收图片")
	}
	review, err := w.client.review(ctx, provider, board, target.Name)
	if err != nil {
		return err
	}
	if *review.WrongTarget {
		return errors.New("无法确认抠图主体，请更换主体清晰的图片")
	}
	if !review.passes() {
		if *review.Uncertain && !*review.Missing && !*review.Extra {
			return errors.New("无法确认抠图质量")
		}
		if err := stage("repairing"); err != nil {
			return err
		}
		// The repair step reads coordinates from a single overlay image in the original frame;
		// the three-panel review board would make the model infer a horizontal panel offset.
		repairView, err := repairBoard(original, mask)
		if err != nil {
			return errors.New("无法生成抠图修正图片")
		}
		fix, err := w.client.correct(ctx, provider, repairView, target.Name, review)
		if err != nil {
			return err
		}
		var region [4]float64
		var valid bool
		switch fix.Action {
		case "local":
			guide, region, valid = localGuide(guide, mask, fix)
		case "relocalize":
			guide, valid = readGuide(fix.Box, fix.Keep, fix.Remove)
		}
		if !valid {
			return errors.New("无法可靠地修复抠图边界")
		}
		revised, next, err := cutImage(ctx, w.cutout, job.OriginalPath, guide)
		if err != nil {
			return err
		}
		if fix.Action == "local" && !localChange(mask, next, region) {
			return errors.New("修正影响了衣物的其他部位，抠图未通过验收")
		}
		if err := stage("reviewing"); err != nil {
			return err
		}
		board, err = reviewBoard(original, next)
		if err != nil {
			return errors.New("无法生成修正后的验收图片")
		}
		check, err := w.client.review(ctx, provider, board, target.Name)
		if err != nil {
			return err
		}
		if !check.passes() {
			return errors.New("修正后的抠图未通过验收")
		}
		data, mask = revised, next
	}
	if err := stage("saving"); err != nil {
		return err
	}
	full, thumb, err := w.storage.SaveCutout(bytes.NewReader(data))
	if err != nil {
		return errors.New("无法保存透明抠图，请重试")
	}
	fields := database.GarmentInput{GarmentFields: database.GarmentFields{
		Name: strings.TrimSpace(target.Name), CategoryID: target.CategoryID, Color: strings.TrimSpace(target.Color),
		ColorHex: representativeColor(mask), Seasons: target.Seasons, PriceUnknown: true, Status: "active",
	}}
	// Use a short, independent context to complete the transaction even if the service has started shutting down.
	save, cancelSave := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelSave()
	if err := w.store.FinishAIJob(save, job, fields, full, thumb, time.Now().Unix()); err != nil {
		if errors.Is(err, database.ErrNotFound) || errors.Is(err, database.ErrConflict) {
			_ = w.storage.Remove(full)
			_ = w.storage.Remove(thumb)
		}
		slog.Warn("finish AI intake job", "job_id", job.ID, "error", database.SafeError(err))
		return errors.New("无法创建衣物记录，请重试")
	}
	return nil
}

func (c *Client) Probe(ctx context.Context, provider Provider) error {
	img := image.NewRGBA(image.Rect(0, 0, 160, 128))
	draw.Draw(img, img.Bounds(), image.White, image.Point{}, draw.Src)
	draw.Draw(img, image.Rect(36, 22, 124, 106), image.NewUniform(color.RGBA{30, 153, 77, 255}), image.Point{}, draw.Src)
	data, err := jpegBytes(img)
	if err != nil {
		return err
	}
	provider.Effort = "low"
	return c.JSON(ctx, provider, data, `请识别图片正中央色块的颜色，输出一个 JSON 对象，格式为 {"color":"英文基本颜色名称"}。`, func(raw string) error {
		var response struct {
			Color string `json:"color"`
		}
		if err := DecodeObject(raw, &response); err != nil {
			return err
		}
		if !strings.EqualFold(strings.TrimSpace(response.Color), "green") {
			return errors.New("模型未正确识别测试图片，请检查模型是否支持视觉输入")
		}
		return nil
	})
}
