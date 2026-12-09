package mailer

import (
	"bufio"
	"context"
	"encoding/base64"
	"net"
	"strings"
	"testing"
	"time"
)

// fakeSMTP принимает одно письмо и отдаёт всё, что прислал клиент после DATA.
func fakeSMTP(t *testing.T) (addr string, received <-chan string) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	out := make(chan string, 1)
	go func() {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		r := bufio.NewReader(conn)
		say := func(s string) { conn.Write([]byte(s + "\r\n")) }
		say("220 test")
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			switch {
			case strings.HasPrefix(line, "DATA"):
				say("354 go")
				var data strings.Builder
				for {
					l, err := r.ReadString('\n')
					if err != nil || l == ".\r\n" {
						break
					}
					data.WriteString(l)
				}
				out <- data.String()
				say("250 ok")
			case strings.HasPrefix(line, "QUIT"):
				say("221 bye")
				return
			default:
				say("250 ok")
			}
		}
	}()
	return l.Addr().String(), out
}

func TestSMTPSendsUTF8AndKeepsHeadersClean(t *testing.T) {
	addr, received := fakeSMTP(t)
	err := SMTP{Addr: addr, From: "hello@example.com"}.Send(context.Background(), Mail{
		To: "a@example.com", Subject: "Чек\r\nBcc: evil@example.com", Body: "Здравствуйте!", CreatedAt: time.Now(),
	})
	if err != nil {
		t.Fatal(err)
	}
	message := <-received
	head, body, _ := strings.Cut(message, "\r\n\r\n")
	if strings.Contains(head, "\nBcc:") {
		t.Errorf("header injection: %s", head)
	}
	decoded, err := base64.StdEncoding.DecodeString(strings.ReplaceAll(strings.TrimSpace(body), "\r\n", ""))
	if err != nil || string(decoded) != "Здравствуйте!" {
		t.Errorf("body = %q, %v", decoded, err)
	}
}
