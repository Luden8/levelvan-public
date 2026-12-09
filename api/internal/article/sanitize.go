package article

import (
	"net/url"
	"regexp"

	"github.com/microcosm-cc/bluemonday"
)

// Разметка внутри блоков попадает на страницу как есть, поэтому и из админки, и при
// переносе проходит через белый список: это то, что встречается в самих уроках.
var policy = newPolicy()

var (
	// Скрипт страницы подставляет эти адреса в iframe и video.
	videoEmbed = regexp.MustCompile(`^https://kinescope\.io/[\w/?=&.-]+$`)
	videoFile  = regexp.MustCompile(`^https://levelvan\.ru/upload/[^"'<>]+$`)
)

func newPolicy() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowStandardURLs()
	p.RequireNoFollowOnLinks(false)
	p.AllowElements("p", "br", "b", "strong", "i", "em", "u", "s", "sub", "sup", "ul", "ol", "li", "blockquote",
		"div", "span", "figure", "figcaption", "button", "svg", "path", "video")
	p.AllowAttrs("class").Matching(regexp.MustCompile(`^[\w -]+$`)).Globally()
	p.AllowAttrs("href").OnElements("a")
	p.AllowAttrs("target").Matching(regexp.MustCompile(`^_blank$`)).OnElements("a")
	p.AllowAttrs("data-term").Matching(regexp.MustCompile(`^mx-term-\d+$`)).OnElements("a")
	p.AllowAttrs("color").OnElements("font")
	p.AllowAttrs("style").Matching(regexp.MustCompile(`^(--mx-ratio:\s*[\d.]+|position:\s*relative;\s*width:\s*[\d.]+%;?|color:\s*#[0-9a-fA-F]{3,6};?)$`)).OnElements("span", "div")
	p.AllowAttrs("type").Matching(regexp.MustCompile(`^button$`)).OnElements("button")
	p.AllowAttrs("aria-label", "aria-hidden", "hidden", "data-mx-reveal").Globally()
	p.AllowAttrs("data-video-src").Matching(videoEmbed).OnElements("button")
	p.AllowAttrs("data-video-file").Matching(videoFile).OnElements("button")
	p.AllowAttrs("src", "alt", "loading", "decoding", "width", "height").OnElements("img")
	p.AllowAttrs("width", "height", "viewbox").OnElements("svg")
	p.AllowAttrs("d", "fill").OnElements("path")
	p.AllowAttrs("controls", "preload").OnElements("video")
	p.AllowAttrs("src", "type").OnElements("source")
	return p
}

func clean(html string) string { return policy.Sanitize(html) }

// safeURL пропускает свои пути и http(s): никаких javascript: и data:.
func safeURL(s string) bool {
	u, err := url.Parse(s)
	if err != nil {
		return false
	}
	if u.Scheme == "" {
		return len(s) > 1 && s[0] == '/' && s[1] != '/'
	}
	return (u.Scheme == "https" || u.Scheme == "http") && u.Host != ""
}
