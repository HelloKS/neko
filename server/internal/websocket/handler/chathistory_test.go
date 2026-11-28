package handler

import (
	"strings"
	"testing"
	"time"

	"m1k1o/neko/internal/types/message"
)

func newTestHistory(now *time.Time) *chatHistory {
	h := newChatHistory()
	h.now = func() time.Time { return *now }
	return h
}

func seqs(msgs []message.ChatSend) []uint64 {
	out := make([]uint64, len(msgs))
	for i, m := range msgs {
		out[i] = m.Seq
	}
	return out
}

func equal(a, b []uint64) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestChatHistoryAssignsIncreasingSeqAndTimestamp(t *testing.T) {
	now := time.UnixMilli(1_000_000)
	h := newTestHistory(&now)

	a := h.Add(message.ChatSend{Content: "a"})
	b := h.Add(message.ChatSend{Content: "b"})

	if a.Seq != 1 || b.Seq != 2 {
		t.Fatalf("seq = %d, %d; want 1, 2", a.Seq, b.Seq)
	}
	if a.Created != now.UnixMilli() {
		t.Fatalf("created = %d; want %d", a.Created, now.UnixMilli())
	}
}

func TestChatHistorySinceReturnsOnlyNewerMessages(t *testing.T) {
	now := time.UnixMilli(1_000_000)
	h := newTestHistory(&now)
	for _, c := range []string{"a", "b", "c", "d"} {
		h.Add(message.ChatSend{Content: c})
	}

	if got := seqs(h.Since(2)); !equal(got, []uint64{3, 4}) {
		t.Fatalf("Since(2) = %v; want [3 4]", got)
	}
	if got := h.Since(4); len(got) != 0 {
		t.Fatalf("Since(4) = %v; want empty", seqs(got))
	}
}

func TestChatHistorySinceZeroReturnsNothing(t *testing.T) {
	// a client that has never seen a message is not reconnecting: newcomers
	// must not receive earlier conversation
	now := time.UnixMilli(1_000_000)
	h := newTestHistory(&now)
	h.Add(message.ChatSend{Content: "a"})

	if got := h.Since(0); len(got) != 0 {
		t.Fatalf("Since(0) = %v; want empty", seqs(got))
	}
}

func TestChatHistoryDropsOldMessages(t *testing.T) {
	now := time.UnixMilli(1_000_000)
	h := newTestHistory(&now)
	h.Add(message.ChatSend{Content: "old"})
	now = now.Add(chatHistoryMaxAge + time.Second)
	h.Add(message.ChatSend{Content: "new"})

	// seq 1 is older than maxAge now, so only seq 2 may be recovered
	if got := seqs(h.Since(1)); !equal(got, []uint64{2}) {
		t.Fatalf("Since(1) = %v; want [2]", got)
	}

	now = now.Add(chatHistoryMaxAge + time.Second)
	if got := seqs(h.Since(1)); len(got) != 0 {
		t.Fatalf("Since(1) after expiry = %v; want empty", got)
	}
}

func TestChatHistoryEnforcesCountAndByteLimits(t *testing.T) {
	now := time.UnixMilli(1_000_000)
	h := newTestHistory(&now)
	h.maxCount = 3
	for i := 0; i < 5; i++ {
		h.Add(message.ChatSend{Content: "x"})
	}
	if got := seqs(h.entries); !equal(got, []uint64{3, 4, 5}) {
		t.Fatalf("entries after count limit = %v; want [3 4 5]", got)
	}

	h = newTestHistory(&now)
	h.maxBytes = 10
	h.Add(message.ChatSend{Content: strings.Repeat("a", 6)})
	h.Add(message.ChatSend{Content: strings.Repeat("b", 6)})
	if got := seqs(h.entries); !equal(got, []uint64{2}) {
		t.Fatalf("entries after byte limit = %v; want [2]", got)
	}
	if h.size != 6 {
		t.Fatalf("size = %d; want 6", h.size)
	}
}
