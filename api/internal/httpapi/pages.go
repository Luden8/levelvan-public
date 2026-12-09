package httpapi

import (
	"encoding/json"
	"net/http"

	"levelvan/api/internal/account"
	"levelvan/api/internal/page"
)

func (a api) pageRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/pages/{slug}", a.publishedPage)
	mux.HandleFunc("PUT /api/v1/admin/pages/{slug}", a.adminUser(a.publishPage))
	mux.HandleFunc("DELETE /api/v1/admin/pages/{slug}", a.adminUser(a.unpublishPage))
}

func (a api) publishedPage(w http.ResponseWriter, r *http.Request) {
	p, err := a.Pages.Published(r.Context(), r.PathValue("slug"))
	respond(w, p, err)
}

func (a api) publishPage(w http.ResponseWriter, r *http.Request, user account.User) {
	var body struct {
		Doc json.RawMessage `json:"doc"`
	}
	// Своя граница: страница с рисунками больше прочих правок админки.
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, page.MaxDoc+1024)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "expected a JSON object")
		return
	}
	p, err := a.Pages.Publish(r.Context(), r.PathValue("slug"), body.Doc, user.ID)
	respond(w, p, err)
}

func (a api) unpublishPage(w http.ResponseWriter, r *http.Request, user account.User) {
	if err := a.Pages.Unpublish(r.Context(), r.PathValue("slug"), user.ID); err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
