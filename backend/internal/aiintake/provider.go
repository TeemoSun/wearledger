package aiintake

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode"
)

const (
	MaxTokens       = 16384
	maxAttempts     = 4
	maxProviderBody = 8 << 20
	maxAnswerBytes  = 64 << 10
)

var (
	ErrOutputLimit    = errors.New("视觉模型达到输出上限")
	ErrJSON           = errors.New("视觉模型返回的资料格式不正确")
	errTransient      = errors.New("视觉服务暂时不可用")
	errBlockedAddress = errors.New("provider address is blocked")
)

type Provider struct {
	BaseURL string
	Model   string
	Effort  string
	Key     string
}

func (p *Provider) Validate() error {
	p.BaseURL = strings.TrimRight(strings.TrimSpace(p.BaseURL), "/")
	p.Model = strings.TrimSpace(p.Model)
	p.Key = strings.TrimSpace(p.Key)
	u, err := url.Parse(p.BaseURL)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || len(p.BaseURL) > 1024 ||
		strings.HasSuffix(u.Path, "/chat/completions") {
		return errors.New("请输入 HTTPS API 基础地址，例如 https://example.com/v1")
	}
	if len(p.Model) == 0 || len(p.Model) > 200 {
		return errors.New("请填写模型名称")
	}
	if p.Effort == "" {
		p.Effort = "high"
	}
	if p.Effort != "low" && p.Effort != "high" && p.Effort != "max" {
		return errors.New("请选择有效的推理强度")
	}
	if len(p.Key) < 1 || len(p.Key) > 2048 || strings.ContainsAny(p.Key, "\r\n\x00") {
		return errors.New("请填写有效的 API Key")
	}
	return nil
}

type Client struct {
	http *http.Client
}

func NewClient() *Client {
	dialer := &net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}
	return &Client{http: &http.Client{
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
				host, port, err := net.SplitHostPort(address)
				if err != nil {
					return nil, err
				}
				addrs, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
				if err != nil {
					return nil, err
				}
				var lastErr error
				for _, ip := range addrs {
					ip = ip.Unmap()
					// Private LAN providers are supported. Block local process and link-local addresses.
					if !ip.IsGlobalUnicast() || ip.IsLoopback() {
						continue
					}
					conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
					if dialErr == nil {
						return conn, nil
					}
					lastErr = dialErr
				}
				if lastErr != nil {
					return nil, lastErr
				}
				return nil, errBlockedAddress
			},
			ForceAttemptHTTP2:     true,
			TLSHandshakeTimeout:   7 * time.Second,
			ResponseHeaderTimeout: 40 * time.Second,
			IdleConnTimeout:       90 * time.Second,
			MaxIdleConns:          8,
			MaxIdleConnsPerHost:   2,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

type providerRequest struct {
	Model       string            `json:"model"`
	Messages    []providerMessage `json:"messages"`
	MaxTokens   int               `json:"max_tokens"`
	Effort      string            `json:"reasoning_effort,omitempty"`
	Temperature float64           `json:"temperature"`
	Format      *providerFormat   `json:"response_format,omitempty"`
	Stream      bool              `json:"stream"`
}

type providerFormat struct {
	Type string `json:"type"`
}
type providerMessage struct {
	Role    string         `json:"role"`
	Content []providerPart `json:"content"`
}
type providerPart struct {
	Type  string       `json:"type"`
	Text  string       `json:"text,omitempty"`
	Image *providerURL `json:"image_url,omitempty"`
}
type providerURL struct {
	URL string `json:"url"`
}

type providerResponse struct {
	Choices []struct {
		Finish  string `json:"finish_reason"`
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
		Delta struct {
			Content string `json:"content"`
		} `json:"delta"`
	} `json:"choices"`
	Error json.RawMessage `json:"error"`
}

type providerFailure struct {
	status int
	detail string
	delay  time.Duration
}

func (e *providerFailure) Error() string {
	switch e.status {
	case http.StatusUnauthorized, http.StatusForbidden:
		return "视觉服务拒绝访问，请检查 API Key 和模型权限"
	case http.StatusNotFound:
		return "视觉接口或模型不存在，请检查 API 地址和模型名"
	case 0:
		return "视觉服务返回错误，请检查模型配置"
	case http.StatusTooManyRequests:
		return "视觉服务限流，请稍后重试"
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		return "视觉服务不接受当前请求，请检查模型是否支持图片输入"
	default:
		return "视觉服务暂时不可用，请稍后重试"
	}
}

// Some compatible gateways return an error envelope with HTTP 200, including in SSE.
func envelopeFailure(raw json.RawMessage) *providerFailure {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	failure := &providerFailure{detail: string(raw)}
	var fields struct {
		Status json.RawMessage `json:"status"`
		Code   json.RawMessage `json:"code"`
		Type   string          `json:"type"`
		Param  string          `json:"param"`
	}
	if json.Unmarshal(raw, &fields) != nil {
		return failure
	}
	for _, rawCode := range []json.RawMessage{fields.Status, fields.Code} {
		code, err := strconv.Atoi(strings.Trim(string(rawCode), "\""))
		if err == nil && code >= 400 && code <= 599 {
			failure.status = code
			return failure
		}
	}
	for _, code := range []string{strings.Trim(string(fields.Code), "\""), fields.Type} {
		switch code {
		case "invalid_api_key", "authentication_error":
			failure.status = http.StatusUnauthorized
		case "permission_denied", "permission_error":
			failure.status = http.StatusForbidden
		case "model_not_found", "not_found_error":
			failure.status = http.StatusNotFound
		case "rate_limit_exceeded", "rate_limit_error":
			failure.status = http.StatusTooManyRequests
		case "server_error", "internal_server_error", "api_error":
			failure.status = http.StatusInternalServerError
		case "invalid_request_error", "invalid_parameter", "unsupported_parameter", "invalid_value":
			failure.status = http.StatusBadRequest
		}
		if failure.status != 0 {
			return failure
		}
	}
	switch fields.Param {
	case "response_format", "reasoning_effort", "stream":
		failure.status = http.StatusBadRequest
	}
	return failure
}

type connectionFailure struct {
	message string
	cause   error
}

func (e *connectionFailure) Error() string { return e.message }
func (e *connectionFailure) Unwrap() error { return e.cause }

func classifyConnection(err error) error {
	var dns *net.DNSError
	var cert *tls.CertificateVerificationError
	var tlsHeader tls.RecordHeaderError
	message := ""
	switch {
	case errors.As(err, &dns) && dns.IsNotFound:
		message = "无法解析视觉 API 域名，请检查 API 地址"
	case errors.Is(err, syscall.ECONNREFUSED):
		message = "视觉 API 拒绝连接，请检查地址、端口和服务状态"
	case errors.As(err, &cert):
		message = "视觉 API 的 TLS 证书校验失败，请检查证书和域名"
	case errors.As(err, &tlsHeader):
		message = "视觉 API 无法建立 TLS 连接，请检查 HTTPS 地址和端口"
	case errors.Is(err, errBlockedAddress):
		message = "视觉 API 地址不可访问，请检查 API 地址"
	default:
		return &connectionFailure{message: errTransient.Error(), cause: errors.Join(errTransient, err)}
	}
	return &connectionFailure{message: message, cause: err}
}

func DecodeObject(raw string, target any) error {
	raw = strings.TrimSpace(raw)
	if strings.HasPrefix(raw, "```") {
		if _, rest, ok := strings.Cut(raw, "\n"); ok {
			raw = strings.TrimSpace(rest)
		}
	}
	start := strings.IndexByte(raw, '{')
	if start < 0 || strings.HasPrefix(raw, "[") || strings.HasPrefix(raw, "\"") {
		return ErrJSON
	}
	decoder := json.NewDecoder(strings.NewReader(raw[start:]))
	var object json.RawMessage
	if err := decoder.Decode(&object); err != nil {
		return ErrJSON
	}
	// Accept surrounding prose or a Markdown fence only around a single object.
	tail := strings.TrimSpace(raw[start+int(decoder.InputOffset()):])
	if strings.ContainsAny(tail, "{}") || strings.HasPrefix(tail, "[") || strings.HasPrefix(tail, "\"") || json.Valid([]byte(tail)) {
		return ErrJSON
	}
	if err := json.Unmarshal(object, target); err != nil {
		return ErrJSON
	}
	return nil
}

// JSON retries per stage, distinguishing truncated output, schema errors and transport failures.
func (c *Client) JSON(ctx context.Context, provider Provider, picture []byte, prompt string, validate func(string) error) error {
	parts := []providerPart{
		{Type: "image_url", Image: &providerURL{URL: "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(picture)}},
		{Type: "text", Text: prompt},
	}
	request := providerRequest{Model: provider.Model, MaxTokens: MaxTokens, Effort: provider.Effort,
		Temperature: .2, Format: &providerFormat{Type: "json_object"}, Stream: true,
		Messages: []providerMessage{{Role: "user", Content: parts}}}
	var failure error
	badAnswers := 0
	for attempt := 0; attempt < maxAttempts; attempt++ {
		var raw string
		raw, failure = c.completion(ctx, provider, request)
		if failure == nil {
			failure = validate(raw)
			if failure == nil {
				return nil
			}
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if attempt == maxAttempts-1 {
			break
		}
		var httpFailure *providerFailure
		switch {
		case errors.Is(failure, ErrOutputLimit):
			switch request.Effort {
			case "max":
				request.Effort = "high"
			case "high":
				request.Effort = "low"
			default:
				return failure
			}
			parts[1].Text = prompt + "\n请直接返回精简 JSON，只给所需字段。"
		case errors.Is(failure, ErrJSON):
			badAnswers++
			request.Temperature = 0
			if badAnswers > 1 {
				request.Temperature = .35
			}
			parts[1].Text = prompt + "\n上次格式校验未通过。逐项检查枚举、字段类型和坐标，输出符合结构的单个 JSON 对象。"
		case errors.As(failure, &httpFailure) && (httpFailure.status == 400 || httpFailure.status == 422):
			fields := strings.FieldsFunc(strings.ToLower(httpFailure.detail), func(r rune) bool {
				return r != '_' && !unicode.IsLetter(r) && !unicode.IsDigit(r)
			})
			switch {
			case request.Format != nil && slices.Contains(fields, "response_format"):
				request.Format = nil
			case request.Effort != "" && slices.Contains(fields, "reasoning_effort"):
				if request.Effort == "max" {
					request.Effort = "high"
				} else {
					request.Effort = ""
				}
			case request.Stream && slices.Contains(fields, "stream"):
				request.Stream = false
			default:
				return failure
			}
		default:
			delay := time.Duration(1<<attempt) * time.Second
			switch {
			case errors.As(failure, &httpFailure) && (httpFailure.status == 429 || httpFailure.status == 408 || httpFailure.status >= 500):
				delay = max(delay, httpFailure.delay)
				if httpFailure.status == 429 {
					delay = max(delay, 6*time.Second)
				}
			case errors.Is(failure, errTransient):
			default:
				return failure
			}
			timer := time.NewTimer(delay)
			select {
			case <-timer.C:
			case <-ctx.Done():
				timer.Stop()
				return ctx.Err()
			}
		}
	}
	return failure
}

func (c *Client) completion(ctx context.Context, provider Provider, payload providerRequest) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	data, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, provider.BaseURL+"/chat/completions", bytes.NewReader(data))
	if err != nil {
		return "", errors.New("视觉 API 地址无效")
	}
	req.Header.Set("Authorization", "Bearer "+provider.Key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream, application/json")
	res, err := c.http.Do(req)
	if err != nil {
		return "", classifyConnection(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(res.Body, 8192))
		return "", &providerFailure{status: res.StatusCode, detail: string(body), delay: retryDelay(res.Header.Get("Retry-After"))}
	}
	body := io.LimitReader(res.Body, maxProviderBody+1)
	if strings.HasPrefix(strings.ToLower(res.Header.Get("Content-Type")), "text/event-stream") {
		return readStream(body, retryDelay(res.Header.Get("Retry-After")))
	}
	var response providerResponse
	if err := json.NewDecoder(body).Decode(&response); err != nil {
		var syntax *json.SyntaxError
		var valueType *json.UnmarshalTypeError
		if errors.As(err, &syntax) || errors.As(err, &valueType) || errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
			return "", ErrJSON
		}
		return "", classifyConnection(err)
	}
	if failure := envelopeFailure(response.Error); failure != nil {
		failure.delay = retryDelay(res.Header.Get("Retry-After"))
		return "", failure
	}
	if len(response.Choices) == 0 {
		return "", ErrJSON
	}
	ch := response.Choices[0]
	return checkAnswer(ch.Message.Content, ch.Finish)
}

func readStream(body io.Reader, delay time.Duration) (string, error) {
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 4096), 1024*1024)
	var answer strings.Builder
	finish := ""
	terminated := false
	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			terminated = true
			break
		}
		var response providerResponse
		if err := json.Unmarshal([]byte(data), &response); err != nil {
			return "", ErrJSON
		}
		if failure := envelopeFailure(response.Error); failure != nil {
			failure.delay = delay
			return "", failure
		}
		if len(response.Choices) == 0 {
			continue
		}
		ch := response.Choices[0]
		answer.WriteString(ch.Delta.Content)
		if answer.Len() > maxAnswerBytes {
			return "", ErrOutputLimit
		}
		if ch.Finish != "" {
			finish = ch.Finish
		}
	}
	if err := scanner.Err(); err != nil {
		return "", classifyConnection(err)
	}
	if finish == "" && !terminated {
		return "", errTransient
	}
	return checkAnswer(answer.String(), finish)
}

func checkAnswer(content, finish string) (string, error) {
	if finish == "length" || finish == "max_tokens" || len(content) > maxAnswerBytes {
		return "", ErrOutputLimit
	}
	if finish != "" && finish != "stop" {
		return "", errors.New("视觉模型无法完成此图片的输出")
	}
	if strings.TrimSpace(content) == "" {
		return "", ErrJSON
	}
	return content, nil
}

func retryDelay(raw string) time.Duration {
	if seconds, err := strconv.ParseInt(raw, 10, 64); err == nil && seconds > 0 {
		return time.Duration(min(seconds, 60)) * time.Second
	}
	if date, err := http.ParseTime(raw); err == nil {
		return max(0, min(time.Until(date), time.Minute))
	}
	return 0
}
