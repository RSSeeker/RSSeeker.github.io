"use strict";
/*
 * 个人主页静态结构检查（仓库根 index.html）：
 * 内联脚本语法 / 标签配平 / id 契约 / projectData 与项目入口存在性 /
 * 行尾风格 / 头像资源。点击交互由浏览器手动或 CDP 验证，这里只守静态契约。
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { createReporter } = require("./report.js");

const ROOT = path.join(__dirname, "..");
const INDEX_PATH = path.join(ROOT, "index.html");

const REQUIRED_IDS = [
  "stage", "profileCard", "cardHint", "hintText", "projectPanel",
  "projectGrid", "projectCount", "backBtn", "themeToggle", "liveRegion",
  "avatarImg", "projectData",
];

/* 逐个切出开始标签（跳过注释 / script / style / doctype），供配平与 id 检查用 */
function tagTokens(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    if (src.startsWith("<!--", lt)) {
      const e = src.indexOf("-->", lt + 4);
      i = e < 0 ? src.length : e + 3;
      continue;
    }
    if (/^<script\b/i.test(src.slice(lt, lt + 8))) {
      const e = src.toLowerCase().indexOf("</script", lt);
      i = e < 0 ? src.length : src.indexOf(">", e) + 1;
      continue;
    }
    if (/^<style\b/i.test(src.slice(lt, lt + 8))) {
      const e = src.toLowerCase().indexOf("</style", lt);
      i = e < 0 ? src.length : src.indexOf(">", e) + 1;
      continue;
    }
    if (src[lt + 1] === "!" || src[lt + 1] === "?") { i = src.indexOf(">", lt) + 1; continue; }
    let j = lt + 1, quote = null;
    while (j < src.length) {
      const c = src[j];
      if (quote) { if (c === quote) quote = null; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
      j++;
    }
    out.push({ raw: src.slice(lt, j + 1), at: lt });
    i = j + 1;
  }
  return out;
}

async function run() {
  const r = createReporter();
  const html = fs.readFileSync(INDEX_PATH, "utf8");

  r.section("1. 文件基本属性");
  r.ok("index.html 非空", html.length > 5000, html.length + " 字符");
  const crlfCount = (html.match(/\r\n/g) || []).length;
  const lfOnlyCount = (html.match(/\n/g) || []).length - crlfCount;
  r.ok("行尾风格一致（无 LF/CRLF 混用）", crlfCount === 0 || lfOnlyCount === 0,
    crlfCount + " 个 CRLF / " + lfOnlyCount + " 个单 LF");

  r.section("2. 内联脚本语法");
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const scripts = [];
  let m;
  while ((m = scriptRe.exec(html))) {
    const attrs = m[1];
    const code = m[2];
    const line = html.slice(0, m.index).split("\n").length;
    scripts.push({ attrs, code, line, json: /type\s*=\s*["']application\/json["']/i.test(attrs) });
  }
  r.ok("找到内联脚本", scripts.length >= 3, scripts.length + " 个");
  const jsScripts = scripts.filter(s => !s.json);
  r.ok("主题初始化脚本和主脚本都存在", jsScripts.length >= 2, jsScripts.length + " 个 JS");
  jsScripts.forEach((s, i) => {
    let err = null;
    try {
      new vm.Script(s.code, { filename: "home_inline_" + i + ".js" });
    } catch (e) { err = e; }
    r.ok("JS 内联脚本 #" + i + "（起始行 " + s.line + "）语法通过", !err,
      err ? String(err.message).split("\n")[0] : "");
  });

  r.section("3. 标签配平");
  const tokens = tagTokens(html);
  const WATCH = ["div", "span", "button", "section", "header", "main", "p", "h1", "h2", "ul", "li", "a"];
  const stack = [];
  let balanceError = null;
  for (const t of tokens) {
    const mm = /^<\s*(\/?)\s*([a-zA-Z][\w:-]*)/.exec(t.raw);
    if (!mm) continue;
    const closing = mm[1] === "/";
    const tag = mm[2].toLowerCase();
    if (WATCH.indexOf(tag) < 0) continue;
    if (!closing) {
      if (/\/\s*>$/.test(t.raw)) continue;
      stack.push(tag);
    } else {
      const top = stack.pop();
      if (top !== tag) {
        const line = html.slice(0, t.at).split("\n").length;
        balanceError = "第 " + line + " 行 </" + tag + "> 与 <" + (top || "无") + "> 不匹配";
        break;
      }
    }
  }
  if (!balanceError && stack.length) balanceError = "未闭合标签: " + stack.slice(-5).join(", ");
  r.ok("关注标签全部配平", !balanceError, balanceError || "");

  r.section("4. id 契约");
  const idRe = /\bid\s*=\s*"([^"]+)"/g;
  const allIds = [...html.matchAll(idRe)].map(x => x[1]);
  const ids = new Set(allIds);
  const countIds = {};
  allIds.forEach(x => { countIds[x] = (countIds[x] || 0) + 1; });
  const duplicateIds = Object.keys(countIds).filter(x => countIds[x] > 1);
  r.ok("所有 id 唯一", duplicateIds.length === 0, duplicateIds.join(", "));
  REQUIRED_IDS.forEach(id => r.ok("存在 #" + id, ids.has(id)));
  const mainJs = jsScripts.map(s => s.code).join("\n");
  const referenced = new Set([...mainJs.matchAll(/getElementById\(["']([^"']+)["']\)/g)].map(x => x[1]));
  const missingRefs = [...referenced].filter(id => !ids.has(id));
  r.ok("getElementById 引用的元素都存在", missingRefs.length === 0, missingRefs.join(", "));

  r.section("5. 交互与文案契约");
  r.ok("卡片提示按钮带 aria-expanded / aria-controls",
    /id="cardHint"[^>]*aria-expanded="false"[^>]*aria-controls="projectPanel"/.test(html));
  r.ok("项目面板默认 inert + aria-hidden", /id="projectPanel"[^>]*aria-hidden="true"[^>]*inert/.test(html));
  r.ok("存在 #projects 历史记录逻辑", mainJs.includes('"#projects"') || mainJs.includes("'#projects'"));
  r.ok("支持 Escape 收起", /key\s*===\s*["']Escape["']/.test(mainJs));
  r.ok("支持深浅主题持久化", mainJs.includes("rs-theme") && html.includes("rs-theme"));
  ["点击卡片查看我的网页项目", "收起列表", "返回卡片", "我的网页项目"].forEach(text =>
    r.ok("包含文案「" + text + "」", html.includes(text)));

  r.section("6. projectData 与项目入口");
  const dataScript = scripts.find(s => s.json && /id\s*=\s*["']projectData["']/.test(s.attrs));
  r.ok("存在 application/json 的 projectData", !!dataScript);
  let projects = null;
  if (dataScript) {
    try { projects = JSON.parse(dataScript.code); } catch (e) { projects = null; }
  }
  r.ok("projectData 是合法 JSON 数组且含 4 个项目", Array.isArray(projects) && projects.length === 4,
    Array.isArray(projects) ? projects.length + " 项" : "解析失败");
  if (Array.isArray(projects)) {
    projects.forEach((p, i) => {
      r.ok("项目 #" + (i + 1) + " 字段齐全",
        p && typeof p.title === "string" && p.title &&
        typeof p.desc === "string" && p.desc &&
        typeof p.href === "string" && p.href &&
        typeof p.icon === "string" && p.icon &&
        typeof p.accent === "string" && p.accent &&
        typeof p.accentSoft === "string" && p.accentSoft &&
        Array.isArray(p.tags) && p.tags.length > 0,
        p && p.title);
    });
    const badHrefs = projects.filter(p => !p || !/^projects\/[a-z0-9-]+\/index\.html$/.test(p.href));
    r.ok("所有 href 都是 projects/<dir>/index.html", badHrefs.length === 0,
      badHrefs.map(p => p && p.href).join(", "));
    const missingEntries = projects.filter(p => !p || !fs.existsSync(path.join(ROOT, p.href)));
    r.ok("所有项目入口文件存在", missingEntries.length === 0,
      missingEntries.map(p => p && p.href).join(", "));
    projects.forEach(p => {
      if (!p || typeof p.href !== "string") return;
      const file = path.join(ROOT, p.href);
      const ok = fs.existsSync(file) && fs.statSync(file).size > 300;
      r.ok("项目「" + p.title + "」入口非空", ok, file.replace(ROOT + path.sep, ""));
    });
  }

  r.section("7. 静态资源");
  const avatar = path.join(ROOT, "assets", "avatar.png");
  r.ok("assets/avatar.png 存在", fs.existsSync(avatar));
  let pngOk = false, pngSize = "";
  if (fs.existsSync(avatar)) {
    const buf = fs.readFileSync(avatar);
    pngSize = buf.length + " 字节";
    pngOk = buf.length > 1000 && buf.slice(0, 8).toString("hex") === "89504e470d0a1a0a";
  }
  r.ok("头像为有效 PNG", pngOk, pngSize);
  ["projects/neural-network/index.html", "projects/fourier-drawing/index.html",
    "projects/vitreous/index.html", "projects/sky-film/index.html",
    "projects/sky-film/film.js", "projects/sky-film/fonts/archivo-condensed-black.ttf"].forEach(rel =>
    r.ok("存在 " + rel, fs.existsSync(path.join(ROOT, rel))));

  return r;
}

module.exports = { run, REQUIRED_IDS };
