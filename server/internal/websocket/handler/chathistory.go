package handler

import (
	"strconv"
	"sync"
	"time"

	"m1k1o/neko/internal/types/message"
)

// chatHistory keeps the most recent chat messages so a client that reconnects
// (for example after its mobile network changed IP) can fetch what it missed
// while it was away. It is not a chat log for newcomers: messages are only
// returned after a sequence number the client has already seen, and only if
// they are recent.
type chatHistory struct {
	epoch    string // changes on every server start; sequence numbers restart with it
	mu       sync.Mutex
	entries  []message.ChatSend
	size     int // total content bytes held
	nextSeq  uint64
	maxCount int
	maxBytes int
	maxAge   time.Duration
	now      func() time.Time
}

const (
	chatHistoryMaxCount = 200
	chatHistoryMaxBytes = 4 << 20 // images are inline base64, cap memory use
	chatHistoryMaxAge   = 10 * time.Minute
)

func newChatHistory() *chatHistory {
	return &chatHistory{
		epoch:    strconv.FormatInt(time.Now().UnixNano(), 36),
		nextSeq:  1,
		maxCount: chatHistoryMaxCount,
		maxBytes: chatHistoryMaxBytes,
		maxAge:   chatHistoryMaxAge,
		now:      time.Now,
	}
}

// Add assigns the next sequence number and timestamp to msg, stores it and
// returns the completed message for broadcasting.
func (c *chatHistory) Add(msg message.ChatSend) message.ChatSend {
	c.mu.Lock()
	defer c.mu.Unlock()

	msg.Seq = c.nextSeq
	msg.Created = c.now().UnixMilli()
	c.nextSeq++

	c.entries = append(c.entries, msg)
	c.size += len(msg.Content)

	for len(c.entries) > 0 && (len(c.entries) > c.maxCount || c.size > c.maxBytes) {
		c.size -= len(c.entries[0].Content)
		c.entries = c.entries[1:]
	}

	return msg
}

// Since returns the stored messages with a sequence number greater than since
// that are not older than maxAge. since == 0 means the client has never seen a
// message, so there is nothing to recover and nothing is returned.
func (c *chatHistory) Since(since uint64) []message.ChatSend {
	if since == 0 {
		return nil
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	cutoff := c.now().Add(-c.maxAge).UnixMilli()
	out := []message.ChatSend{}
	for _, msg := range c.entries {
		if msg.Seq > since && msg.Created >= cutoff {
			out = append(out, msg)
		}
	}
	return out
}
