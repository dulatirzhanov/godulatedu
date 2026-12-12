/*
 * Сборка страницы короткой ссылки go.dulatedu.com/<slug>/.
 * Один и тот же код работает в браузере (tools/urlgen) и в Node (tools/shortlink/build.js).
 * Шаблон страницы: tools/shortlink/template.html, метки вида {{NAME}}.
 */
(function (root) {
  "use strict";

  var SITE = "https://dulatedu.com";
  var GA_ID = "G-P430YKCERB";
  var SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

  // Тексты экрана перехода. Тексты по правилам сайта: без буквы е с точками и без длинных тире.
  var TEXT = {
    ru: { opening: "Открываю страницу", fallback: "Если страница не открылась, нажмите сюда", noscript: "Открыть страницу" },
    kk: { opening: "Бет ашылып жатыр", fallback: "Бет ашылмаса, осы жерді басыңыз", noscript: "Бетті ашу" },
    en: { opening: "Opening the page", fallback: "If the page did not open, tap here", noscript: "Open the page" }
  };

  var DEFAULTS = {
    ru: { title: "Дулат Иржанов | dulatedu.com", description: "Управленческие решения в образовании." },
    kk: { title: "Дулат Иржанов | dulatedu.com", description: "Білім берудегі басқарушылық шешімдер." },
    en: { title: "Dulat Irzhanov | dulatedu.com", description: "Leadership decisions in education." }
  };
  var DEFAULT_IMAGE = SITE + "/og-image.jpg?v=2";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // JSON внутри <script>: закрываем возможность выйти из тега.
  function jsonForScript(v) {
    return JSON.stringify(v).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  }

  function isHttpUrl(u) {
    try { var p = new URL(u); return p.protocol === "https:" || p.protocol === "http:"; } catch (e) { return false; }
  }

  function isSiteUrl(u) {
    try { var h = new URL(u).hostname.replace(/^www\./, ""); return h === "dulatedu.com"; } catch (e) { return false; }
  }

  // Язык страницы назначения по адресу, если сама страница его не сказала.
  function langFromUrl(u) {
    var p = "";
    try { p = new URL(u).pathname; } catch (e) { return "ru"; }
    if (/(^|\/)kz(\/|$)/.test(p)) return "kk";
    if (/(^|\/)en(\/|$)/.test(p)) return "en";
    if (/(^|\/)ru(\/|$)/.test(p) || /^\/(sim|sources)(\/|$)/.test(p)) return "ru";
    if (isSiteUrl(u) && (p === "/" || p === "" || /^\/blog(\/|$)/.test(p))) return "en";
    return "ru";
  }

  function normLang(l) {
    l = String(l || "").toLowerCase();
    if (l.indexOf("kk") === 0 || l.indexOf("kz") === 0) return "kk";
    if (l.indexOf("en") === 0) return "en";
    if (l.indexOf("ru") === 0) return "ru";
    return "";
  }

  // Заголовок, описание, картинка и язык из HTML страницы назначения.
  function readMeta(html) {
    var out = {};
    if (!html) return out;
    function attr(tag, name) {
      var m = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')", "i"));
      return m ? (m[2] != null ? m[2] : m[3]) : null;
    }
    function unesc(s) {
      return s == null ? s : s.replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    }
    var metas = html.match(/<meta\b[^>]*>/gi) || [];
    var map = {};
    metas.forEach(function (t) {
      var key = (attr(t, "property") || attr(t, "name") || "").toLowerCase();
      var val = attr(t, "content");
      if (key && val != null && !(key in map)) map[key] = unesc(val);
    });
    var title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    var htmlTag = html.match(/<html\b[^>]*>/i);
    out.title = map["og:title"] || (title ? unesc(title[1].trim()) : "");
    out.description = map["og:description"] || map["description"] || "";
    out.image = map["og:image"] || "";
    out.lang = htmlTag ? normLang(attr(htmlTag[0], "lang")) : "";
    // Страница-заглушка с мгновенной переадресацией: ее заголовок не берем.
    var refresh = metas.filter(function (t) { return /http-equiv\s*=\s*["']?refresh/i.test(t); })[0];
    if (refresh) {
      out.isRedirectStub = true;
      var m = String(attr(refresh, "content") || "").match(/url\s*=\s*(.+)$/i);
      if (m) out.redirectTo = unesc(m[1].trim());
    }
    return out;
  }

  // entry: запись из data/mapping.json; meta: результат readMeta для страницы назначения (может быть пустым).
  function buildPage(template, slug, entry, meta) {
    if (!SLUG_RE.test(slug)) throw new Error("Bad slug: " + slug);
    if (!entry || !isHttpUrl(entry.final_url)) throw new Error("Bad final_url for " + slug);
    meta = meta && !meta.isRedirectStub ? meta : {};
    var dest = isHttpUrl(entry.destination_url) ? entry.destination_url : entry.final_url;
    var lang = normLang(entry.lang) || meta.lang || langFromUrl(dest);
    var def = DEFAULTS[lang];
    var host = "";
    try { host = new URL(dest).hostname.replace(/^www\./, ""); } catch (e) { host = ""; }
    var external = !isSiteUrl(dest);

    var title = entry.title || meta.title || def.title;
    var description = entry.description || meta.description ||
      (external && host ? (lang === "en" ? "Link to " + host : (lang === "kk" ? host + " сілтемесі" : "Ссылка на " + host)) : def.description);
    var image = entry.image || meta.image || DEFAULT_IMAGE;
    if (image && image.indexOf("/") === 0) image = SITE + image;

    var shortUrl = "https://go.dulatedu.com/" + slug;
    var utm = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach(function (k) {
      if (entry[k]) utm[k] = String(entry[k]);
    });

    var t = TEXT[lang];
    var values = {
      LANG: lang,
      TITLE: esc(title),
      DESCRIPTION: esc(description),
      IMAGE: esc(image),
      SHORT_URL: esc(shortUrl),
      FINAL_URL: esc(entry.final_url),
      DEST_HOST: esc(host),
      TEXT_OPENING: esc(t.opening),
      TEXT_FALLBACK: esc(t.fallback),
      TEXT_NOSCRIPT: esc(t.noscript),
      CONFIG_JSON: jsonForScript({ id: GA_ID, slug: slug, to: entry.final_url, dest: dest, utm: utm })
    };
    return template.replace(/\{\{([A-Z_]+)\}\}/g, function (m, k) {
      if (!(k in values)) throw new Error("Unknown placeholder " + m);
      return values[k];
    });
  }

  var api = {
    SLUG_RE: SLUG_RE,
    GA_ID: GA_ID,
    isHttpUrl: isHttpUrl,
    isSiteUrl: isSiteUrl,
    langFromUrl: langFromUrl,
    readMeta: readMeta,
    buildPage: buildPage
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ShortlinkRender = api;
})(typeof self !== "undefined" ? self : this);
