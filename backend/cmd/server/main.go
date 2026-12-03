package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/TeemoSun/wearledger/internal/aiintake"
	"github.com/TeemoSun/wearledger/internal/api"
	"github.com/TeemoSun/wearledger/internal/config"
	"github.com/TeemoSun/wearledger/internal/cutout"
	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/media"
)

func main() {
	healthcheck := flag.Bool("healthcheck", false, "check the local HTTP health endpoint")
	flag.Parse()
	run := serve
	if *healthcheck {
		run = probe
	}
	if err := run(); err != nil {
		slog.Error("wearledger", "error", err)
		os.Exit(1)
	}
}

func probe() error {
	port, err := config.Port()
	if err != nil {
		return err
	}
	client := &http.Client{
		Timeout:       3 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	response, err := client.Get("http://127.0.0.1:" + port + "/api/health")
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("health endpoint returned %s", response.Status)
	}
	return nil
}

func serve() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	loc, err := time.LoadLocation(cfg.TZ)
	if err != nil {
		return fmt.Errorf("load TZ: %w", err)
	}
	time.Local = loc

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	store, err := openDatabase(ctx, cfg.DatabaseURL)
	if err != nil {
		if ctx.Err() != nil {
			return nil
		}
		return err
	}
	defer store.Close()
	if err := store.SyncAdmin(ctx, cfg.AuthUsername, cfg.AuthPassword, cfg.JWTSecret, time.Now().Unix()); err != nil {
		if ctx.Err() != nil {
			return nil
		}
		return fmt.Errorf("sync administrator: %s", database.SafeError(err))
	}
	storage, err := media.New(cfg.UploadsDir)
	if err != nil {
		return err
	}
	cutoutClient := cutout.NewClient(storage, cfg.CutoutURL)
	handler, err := api.New(cfg, store, storage, loc, cutoutClient)
	if err != nil {
		return err
	}
	worker, err := aiintake.NewWorker(store, storage, cutoutClient, cfg.AIKeySeed())
	if err != nil {
		return err
	}
	workCtx, stopWork := context.WithCancel(ctx)
	workDone := make(chan struct{})
	go func() {
		defer close(workDone)
		worker.Run(workCtx)
	}()
	defer func() {
		stopWork()
		<-workDone
	}()
	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	done := make(chan error, 1)
	go func() {
		slog.Info("WearLedger HTTP server starting", "addr", server.Addr, "timezone", cfg.TZ)
		done <- server.ListenAndServe()
	}()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		// Restore the default signal behavior while requests drain.
		stop()
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdown); err != nil {
		return errors.Join(err, server.Close())
	}
	if err := <-done; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func openDatabase(ctx context.Context, dsn string) (*database.Store, error) {
	startup, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	retry := time.NewTicker(time.Second)
	defer retry.Stop()
	for startup.Err() == nil {
		store, err := database.Open(startup, dsn)
		if err == nil {
			return store, nil
		}
		if startup.Err() != nil {
			break
		}
		if !errors.Is(err, database.ErrUnavailable) {
			return nil, err
		}
		select {
		case <-startup.Done():
		case <-retry.C:
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return nil, fmt.Errorf("PostgreSQL startup timed out after 15 seconds: %w", startup.Err())
}
