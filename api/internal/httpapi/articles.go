package httpapi

import (
	"net/http"
	"strconv"

	"levelvan/api/internal/article"
)

func (a api) articleRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/articles/{series}/{part}", a.article)

	mux.HandleFunc("GET /api/v1/admin/articles", a.admin(a.articleList))
	mux.HandleFunc("POST /api/v1/admin/articles", a.admin(a.createArticle))
	mux.HandleFunc("GET /api/v1/admin/articles/{series}/{part}", a.admin(a.editArticle))
	mux.HandleFunc("PUT /api/v1/admin/articles/{series}/{part}", a.admin(a.saveArticle))
	mux.HandleFunc("GET /api/v1/admin/article-authors", a.admin(a.articleAuthors))
}

func articlePath(r *http.Request) string { return r.PathValue("series") + "/" + r.PathValue("part") }

func (a api) article(w http.ResponseWriter, r *http.Request) {
	page, err := a.Articles.Page(r.Context(), articlePath(r))
	respond(w, page, err)
}

func (a api) articleList(w http.ResponseWriter, r *http.Request) {
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	list, err := a.Articles.List(r.Context(), r.URL.Query().Get("q"), page)
	respond(w, list, err)
}

func (a api) createArticle(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path  string `json:"path"`
		Title string `json:"title"`
	}
	if !decodeAdmin(w, r, &body) {
		return
	}
	created, err := a.Articles.Create(r.Context(), body.Path, body.Title)
	respondStatus(w, http.StatusCreated, created, err)
}

func (a api) editArticle(w http.ResponseWriter, r *http.Request) {
	page, err := a.Articles.Edit(r.Context(), articlePath(r))
	respond(w, page, err)
}

func (a api) saveArticle(w http.ResponseWriter, r *http.Request) {
	var body article.Article
	if !decodeAdmin(w, r, &body) {
		return
	}
	saved, err := a.Articles.Save(r.Context(), articlePath(r), body)
	respond(w, saved, err)
}

func (a api) articleAuthors(w http.ResponseWriter, r *http.Request) {
	authors, err := a.Articles.Authors(r.Context())
	respond(w, map[string]any{"items": authors}, err)
}
