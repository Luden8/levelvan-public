package httpapi_test

import (
	"encoding/json"
	"testing"
)

func TestPagePublication(t *testing.T) {
	h, _, admin := newAdmin(t)
	user := register(t, h, "user@example.com")
	const public, private = "/api/v1/pages/great-artists", "/api/v1/admin/pages/great-artists"
	// порядок ключей должен вернуться тем же: по нему фронт сравнивает с черновиком
	const doc = `{"sections":[{"type":"text","id":"n1","text":"*Привет* <b>"}]}`

	call(t, h, "GET", public, "", "", 404, nil)
	for _, method := range []string{"PUT", "DELETE"} {
		call(t, h, method, private, "", `{"doc":`+doc+`}`, 401, nil)
		call(t, h, method, private, user, `{"doc":`+doc+`}`, 403, nil)
	}
	for _, bad := range []string{`{}`, `{"doc":null}`, `{"doc":[]}`, `{"doc":{"sections":[]}}`} {
		call(t, h, "PUT", private, admin, bad, 422, nil)
	}
	call(t, h, "PUT", "/api/v1/admin/pages/no-such-course", admin, `{"doc":`+doc+`}`, 404, nil)

	call(t, h, "PUT", private, admin, `{"doc":`+doc+`}`, 200, nil)
	var out struct {
		Doc struct {
			Sections []struct{ Text string }
		}
		PublishedAt string
	}
	call(t, h, "GET", public, "", "", 200, &out)
	if len(out.Doc.Sections) != 1 || out.Doc.Sections[0].Text != "*Привет* <b>" || out.PublishedAt == "" {
		t.Fatalf("published %+v", out)
	}
	var raw struct{ Doc json.RawMessage }
	call(t, h, "GET", public, "", "", 200, &raw)
	if got := string(raw.Doc[:30]); got != doc[:30] {
		t.Fatalf("key order changed: %s", got)
	}

	call(t, h, "DELETE", private, admin, "", 204, nil)
	call(t, h, "GET", public, "", "", 404, nil)
	call(t, h, "PUT", private, admin, `{"doc":`+doc+`}`, 200, nil)
	call(t, h, "GET", public, "", "", 200, nil)
}
