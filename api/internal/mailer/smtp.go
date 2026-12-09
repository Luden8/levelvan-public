package mailer

import (
	"context"
	"encoding/base64"
	"fmt"
	"mime"
	"net"
	"net/smtp"
	"strings"
)

// SMTP отправляет письма обычным текстом. TLS включается сам, если сервер его предлагает.
type SMTP struct {
	// Addr — «сервер:порт».
	Addr, From, User, Password string
}

func (c SMTP) Send(_ context.Context, m Mail) error {
	host, _, err := net.SplitHostPort(c.Addr)
	if err != nil {
		return err
	}
	var auth smtp.Auth
	if c.User != "" {
		auth = smtp.PlainAuth("", c.User, c.Password, host)
	}
	return smtp.SendMail(c.Addr, auth, c.From, []string{m.To}, message(c.From, m))
}

func message(from string, m Mail) []byte {
	// Адрес проверен при регистрации; переводы строк всё равно вырезаются из заголовков.
	header := strings.NewReplacer("\r", "", "\n", "")
	body := base64.StdEncoding.EncodeToString([]byte(m.Body))
	var wrapped strings.Builder
	for len(body) > 76 {
		wrapped.WriteString(body[:76] + "\r\n")
		body = body[76:]
	}
	wrapped.WriteString(body + "\r\n")
	return fmt.Appendf(nil, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n%s",
		header.Replace(from), header.Replace(m.To), mime.BEncoding.Encode("utf-8", header.Replace(m.Subject)),
		m.CreatedAt.Format("Mon, 02 Jan 2006 15:04:05 -0700"), wrapped.String())
}
