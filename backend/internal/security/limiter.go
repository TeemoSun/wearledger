package security

import (
	"sync"
	"time"
)

const (
	LoginWindow = 5 * time.Minute
	loginLimit  = 5
	maxClients  = 10_000
)

type attempts struct {
	failures []time.Time
	inFlight int
}

type LoginLimiter struct {
	mu        sync.Mutex
	clients   map[string]*attempts
	nextSweep time.Time
}

func NewLoginLimiter() *LoginLimiter {
	return &LoginLimiter{clients: make(map[string]*attempts)}
}

func (l *LoginLimiter) Begin(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	cutoff := now.Add(-LoginWindow)
	if !l.nextSweep.IsZero() && !now.Before(l.nextSweep) {
		l.nextSweep = time.Time{}
		for key, client := range l.clients {
			client.prune(cutoff)
			if len(client.failures) == 0 && client.inFlight == 0 {
				delete(l.clients, key)
			}
			for _, failure := range client.failures {
				l.scheduleSweep(failure)
			}
		}
	}

	client := l.clients[ip]
	if client == nil {
		if len(l.clients) >= maxClients {
			return false
		}
		client = &attempts{}
		l.clients[ip] = client
	}
	client.prune(cutoff)
	if len(client.failures)+client.inFlight >= loginLimit {
		return false
	}
	client.inFlight++
	return true
}

func (l *LoginLimiter) Finish(ip string, failed bool, now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	client := l.clients[ip]
	client.inFlight--
	if failed {
		client.failures = append(client.failures, now)
		l.scheduleSweep(now)
	}
	if client.inFlight == 0 && len(client.failures) == 0 {
		delete(l.clients, ip)
	}
}

func (l *LoginLimiter) scheduleSweep(failure time.Time) {
	expiry := failure.Add(LoginWindow)
	if l.nextSweep.IsZero() || expiry.Before(l.nextSweep) {
		l.nextSweep = expiry
	}
}

func (a *attempts) prune(cutoff time.Time) {
	keep := a.failures[:0]
	for _, when := range a.failures {
		if when.After(cutoff) {
			keep = append(keep, when)
		}
	}
	a.failures = keep
}
