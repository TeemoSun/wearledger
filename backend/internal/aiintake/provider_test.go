package aiintake

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"sync"
	"testing"
)

func TestProviderRetriesLengthAndMalformedJSON(t *testing.T) {
	type request struct {
		Effort string
		Temp   float64
	}
	var mu sync.Mutex
	var got []request
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input providerRequest
		if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer mock-key" ||
			input.MaxTokens != 16384 || input.Format == nil || len(input.Messages) != 1 || len(input.Messages[0].Content) != 2 {
			t.Errorf("unexpected request path or request settings: %s", r.URL.Path)
		}
		mu.Lock()
		got = append(got, request{input.Effort, input.Temperature})
		step := len(got)
		mu.Unlock()
		w.Header().Set("Content-Type", "text/event-stream")
		switch step {
		case 1:
			fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"private thinking\"},\"finish_reason\":\"length\"}]}\n\ndata: [DONE]\n\n")
		case 2:
			fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"content\":\"{\\\"ok\\\":\\\"yes\\\"}\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
		case 3:
			if input.Messages[0].Content[1].Text == "recognize" {
				t.Error("format guidance was not added to the retry")
			}
			fmt.Fprint(w, "data: {\"choices\":[{\"delta\":{\"content\":\"{\\\"ok\\\":true}\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
		default:
			t.Error("more attempts than expected")
		}
	}))
	defer server.Close()
	c := &Client{http: server.Client()}
	p := Provider{BaseURL: server.URL + "/v1", Model: "glm-5.3-flash", Effort: "high", Key: "mock-key"}
	err := c.JSON(context.Background(), p, []byte{1}, "recognize", func(raw string) error {
		var result struct {
			OK bool `json:"ok"`
		}
		if err := DecodeObject(raw, &result); err != nil {
			return err
		}
		if !result.OK {
			return ErrJSON
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	defer mu.Unlock()
	if want := []request{{"high", .2}, {"low", .2}, {"low", 0}}; !reflect.DeepEqual(got, want) {
		t.Fatalf("requests = %#v, want %#v", got, want)
	}
}

func TestProviderDoesNotRetryAuthErrorsOrExhaustedLowBudget(t *testing.T) {
	for _, tc := range []struct {
		name string
		code int
		body string
		err  error
	}{
		{"auth", 401, `{"error":"fake-secret-should-not-be-returned"}`, nil},
		{"length", 200, `{"choices":[{"finish_reason":"length","message":{"content":"{}"}}]}`, ErrOutputLimit},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := make(chan struct{}, 8)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls <- struct{}{}
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.code)
				fmt.Fprint(w, tc.body)
			}))
			defer server.Close()
			c := &Client{http: server.Client()}
			err := c.JSON(context.Background(), Provider{BaseURL: server.URL, Effort: "low"}, nil, "test", func(string) error { return nil })
			if err == nil || (tc.err != nil && !errors.Is(err, tc.err)) || len(calls) != 1 {
				t.Fatalf("error=%v calls=%d", err, len(calls))
			}
			if tc.name == "auth" && err.Error() != "视觉服务拒绝访问，请检查 API Key 和模型权限" {
				t.Fatalf("unexpected auth error: %v", err)
			}
		})
	}
}
