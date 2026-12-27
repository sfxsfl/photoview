package log

import "testing"

func TestBuffer(t *testing.T) {
	b := NewBuffer(3)
	b.Write([]byte("one\ntwo\nthr"))
	b.Write([]byte("ee\n2026/12/27 16:14:21 four face\n"))

	lines := b.Lines(10, "")
	if len(lines) != 3 || lines[0].Message != "four face" || lines[2].Message != "two" {
		t.Fatalf("expected the latest 3 lines, newest first, got %+v", lines)
	}
	if lines := b.Lines(10, "FACE"); len(lines) != 1 || lines[0].Message != "four face" {
		t.Errorf("expected the line with face, got %+v", lines)
	}
	if lines := b.Lines(1, ""); len(lines) != 1 {
		t.Errorf("expected 1 line, got %d", len(lines))
	}
}
