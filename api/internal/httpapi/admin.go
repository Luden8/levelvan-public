package httpapi

import (
	"encoding/json"
	"net/http"

	"levelvan/api/internal/account"
	"levelvan/api/internal/catalog"
)

// Подборка из полутора сотен курсов не помещается в обычный лимит.
const maxAdminBody = 256 << 10

func (a api) adminRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/admin/courses/{slug}", a.admin(a.courseForm))
	mux.HandleFunc("PUT /api/v1/admin/courses/{slug}", a.admin(a.saveCourse))
	mux.HandleFunc("PUT /api/v1/admin/promo", a.admin(a.savePromo))
	mux.HandleFunc("GET /api/v1/admin/belts/{page}", a.admin(a.beltForms))
	mux.HandleFunc("PUT /api/v1/admin/belts/{page}", a.admin(a.saveBelts))
}

func (a api) admin(next http.HandlerFunc) http.HandlerFunc {
	return a.adminUser(func(w http.ResponseWriter, r *http.Request, _ account.User) { next(w, r) })
}

// adminUser — для правок, где нужно знать, кто их сделал.
func (a api) adminUser(next userHandler) http.HandlerFunc {
	return a.authed(func(w http.ResponseWriter, r *http.Request, user account.User) {
		if !user.Admin {
			writeError(w, http.StatusForbidden, "forbidden", "administrators only")
			return
		}
		next(w, r, user)
	})
}

func decodeAdmin(w http.ResponseWriter, r *http.Request, out any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxAdminBody)).Decode(out); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "expected a JSON object")
		return false
	}
	return true
}

func (a api) courseForm(w http.ResponseWriter, r *http.Request) {
	form, err := a.Catalog.CourseForm(r.Context(), r.PathValue("slug"))
	respond(w, form, err)
}

func (a api) saveCourse(w http.ResponseWriter, r *http.Request) {
	var body catalog.CourseEdit
	if !decodeAdmin(w, r, &body) {
		return
	}
	form, err := a.Catalog.SaveCourse(r.Context(), r.PathValue("slug"), body)
	respond(w, form, err)
}

func (a api) savePromo(w http.ResponseWriter, r *http.Request) {
	var body catalog.Promo
	if !decodeAdmin(w, r, &body) {
		return
	}
	promo, err := a.Catalog.SavePromo(r.Context(), body)
	respond(w, promo, err)
}

func (a api) beltForms(w http.ResponseWriter, r *http.Request) {
	belts, err := a.Catalog.BeltForms(r.Context(), r.PathValue("page"))
	respond(w, map[string]any{"belts": belts}, err)
}

func (a api) saveBelts(w http.ResponseWriter, r *http.Request) {
	var body struct {
		// nil отличает забытое поле от намеренно пустой страницы.
		Belts *[]catalog.BeltForm `json:"belts"`
	}
	if !decodeAdmin(w, r, &body) {
		return
	}
	if body.Belts == nil {
		writeError(w, http.StatusBadRequest, "invalid_body", "belts is required")
		return
	}
	if err := a.Catalog.SaveBelts(r.Context(), r.PathValue("page"), *body.Belts); err != nil {
		respond(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
