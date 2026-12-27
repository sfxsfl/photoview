package log

import (
	"bytes"
	"io"
	stdlog "log"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Entry is a line of the server log.
type Entry struct {
	Time    time.Time
	Message string
}

// Buffer keeps the latest lines of the server log in memory, for admins to
// read in the settings. It is lost on a restart.
type Buffer struct {
	mutex   sync.Mutex
	entries []Entry
	next    int
	full    bool
	partial []byte
}

// stdPrefix is the date and time the standard log starts its lines with.
var stdPrefix = regexp.MustCompile(`^\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}(\.\d+)? `)

// bufferSize is how many lines the server log keeps.
const bufferSize = 3000

// Recent is the server log of this process.
var Recent = NewBuffer(bufferSize)

// NewBuffer returns a buffer of the latest size lines.
func NewBuffer(size int) *Buffer {
	return &Buffer{entries: make([]Entry, size)}
}

// Write stores every complete line written.
func (b *Buffer) Write(p []byte) (int, error) {
	b.mutex.Lock()
	defer b.mutex.Unlock()

	data := append(b.partial, p...)
	for {
		i := bytes.IndexByte(data, '\n')
		if i < 0 {
			break
		}
		// the time is kept apart; the standard log's own date goes
		line := stdPrefix.ReplaceAllString(strings.TrimRight(string(data[:i]), "\r"), "")
		if line != "" {
			b.entries[b.next] = Entry{Time: time.Now(), Message: line}
			b.next = (b.next + 1) % len(b.entries)
			if b.next == 0 {
				b.full = true
			}
		}
		data = data[i+1:]
	}
	b.partial = append([]byte(nil), data...)
	return len(p), nil
}

// Lines returns up to limit of the latest lines that contain filter, case
// ignored, the newest first.
func (b *Buffer) Lines(limit int, filter string) []Entry {
	b.mutex.Lock()
	defer b.mutex.Unlock()

	filter = strings.ToLower(filter)
	count := b.next
	if b.full {
		count = len(b.entries)
	}
	result := make([]Entry, 0, min(limit, count))
	for i := 0; i < count && len(result) < limit; i++ {
		e := b.entries[(b.next-1-i+len(b.entries))%len(b.entries)]
		if filter != "" && !strings.Contains(strings.ToLower(e.Message), filter) {
			continue
		}
		result = append(result, e)
	}
	return result
}

// CaptureStandardLog sends what the standard log and slog's default logger
// write to Recent as well.
func CaptureStandardLog() {
	stdlog.SetOutput(io.MultiWriter(os.Stderr, Recent))
}
