#!/usr/bin/env node
/*
 * Пересобирает страницы коротких ссылок: для каждой записи data/mapping.json
 * пишет <slug>.html в корень репозитория. GitHub Pages отдает /<slug> из <slug>.html
 * с кодом 200, поэтому предпросмотр в мессенджерах видит заголовок и картинку.
 *
 *   node tools/shortlink/build.js                      заголовки страниц dulatedu.com берутся из сети
 *   node tools/shortlink/build.js --site-root ../site  или из локальной копии репозитория сайта
 *   node tools/shortlink/build.js --check              только проверить, что все страницы на месте
 *
 * Внешние адреса (Instagram, LinkedIn и т. д.) не скачиваются: для них общий заголовок.
 * Свой заголовок или описание можно задать в записи полями title, description, image, lang.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const R = require("./render.js");

const REPO = path.resolve(__dirname, "..", "..");
const RESERVED = new Set(["index", "404", "tools", "data", "robots", "sitemap", "CNAME", "README"]);
const MARK = '<meta name="generator" content="go-shortlink">';

const args = process.argv.slice(2);
const siteRootArg = args.indexOf("--site-root") >= 0 ? args[args.indexOf("--site-root") + 1] : null;
const checkOnly = args.includes("--check");

function localFileFor(url, siteRoot) {
  const u = new URL(url);
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith("/")) p += "index.html";
  else if (!path.extname(p)) p += "/index.html";
  const f = path.join(siteRoot, p);
  if (!f.startsWith(path.resolve(siteRoot))) return null;
  return fs.existsSync(f) ? f : null;
}

async function metaFor(url, depth) {
  if (!R.isSiteUrl(url)) return {};
  const meta = await readSiteMeta(url);
  // Страница-заглушка (переехала): берем заголовок страницы, куда она ведет.
  if (meta.isRedirectStub && meta.redirectTo && (depth || 0) < 2 && R.isHttpUrl(meta.redirectTo)) {
    return metaFor(meta.redirectTo, (depth || 0) + 1);
  }
  return meta;
}

async function readSiteMeta(url) {
  try {
    if (siteRootArg) {
      const f = localFileFor(url, path.resolve(siteRootArg));
      return f ? R.readMeta(fs.readFileSync(f, "utf8")) : {};
    }
    const res = await fetch(url, { redirect: "follow" });
    return res.ok ? R.readMeta(await res.text()) : {};
  } catch (e) {
    return {};
  }
}

(async function main() {
  const mapping = JSON.parse(fs.readFileSync(path.join(REPO, "data", "mapping.json"), "utf8"));
  const template = fs.readFileSync(path.join(__dirname, "template.html"), "utf8");
  const problems = [];
  const wanted = new Set();

  for (const [slug, entry] of Object.entries(mapping)) {
    if (!R.SLUG_RE.test(slug) || RESERVED.has(slug)) { problems.push(slug + ": недопустимое имя"); continue; }
    if (!entry || !R.isHttpUrl(entry.final_url)) { problems.push(slug + ": нет адреса final_url"); continue; }
    const file = path.join(REPO, slug + ".html");
    wanted.add(slug + ".html");
    if (checkOnly) {
      if (!fs.existsSync(file)) problems.push(slug + ": нет страницы " + slug + ".html");
      continue;
    }
    const dest = R.isHttpUrl(entry.destination_url) ? entry.destination_url : entry.final_url;
    const html = R.buildPage(template, slug, entry, await metaFor(dest));
    fs.writeFileSync(file, html);
  }

  // Удаляем страницы ссылок, которых больше нет в mapping.json (только свои, по метке).
  for (const f of fs.readdirSync(REPO)) {
    if (!f.endsWith(".html") || wanted.has(f)) continue;
    const full = path.join(REPO, f);
    if (fs.readFileSync(full, "utf8").includes(MARK)) {
      if (checkOnly) problems.push(f + ": лишняя страница");
      else fs.unlinkSync(full);
    }
  }

  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
  console.log((checkOnly ? "checked " : "built ") + wanted.size + " short link pages" + (problems.length ? ", problems: " + problems.length : ""));
})();
