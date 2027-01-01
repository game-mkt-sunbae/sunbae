// content 폴더의 글 파일을 읽어서 화면을 그린다. 글을 고칠 때 이 파일은 건드리지 않는다.
const page = document.body.dataset.page, base = "../";
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const svg = (d) => { const s = el("span"); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`; return s.firstChild; };
const split = (v) => { const i = v.lastIndexOf("|"); return { name: v.slice(0, i).trim(), url: v.slice(i + 1).trim() }; };
const ok = (u) => /^https:\/\//.test(u);
// 스팀 링크는 언제나 한국 상점, 한국어로 연다.
const ko = (u) => { const x = new URL(u); if (x.hostname === "store.steampowered.com") { x.searchParams.set("l", "koreana"); x.searchParams.set("cc", "kr"); } return x.href; };

function link(v, cls) {
  const { name, url } = split(v);
  if (!ok(url)) return null;
  const a = el("a", cls, name); a.href = ko(url); a.target = "_blank"; a.rel = "noopener"; return a;
}

function parse(text) {
  const doc = { title: "", sub: "", parts: [] }; let part, item, code = null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const s = raw.trim();
    if (code) { if (s === "```") { item.blocks.push({ code: code.join("\n") }); code = null; } else code.push(raw); continue; }
    if (!s || s.startsWith("//")) continue;
    if (s.startsWith("### ")) { item = { title: s.slice(4), blocks: [], links: [] }; part && part.items.push(item); continue; }
    if (s.startsWith("## ")) { part = { title: s.slice(3), items: [] }; doc.parts.push(part); item = null; continue; }
    if (s.startsWith("# ")) { doc.title = s.slice(2); continue; }
    if (s.startsWith("> ")) { doc.sub = s.slice(2); continue; }
    if (!item) { if (part && /^자동\s*:/.test(s)) part.auto = s.includes("에픽") ? "epic" : s.includes("할인") ? "sale" : "free"; continue; }
    if (s === "```") { code = []; continue; }
    const m = s.match(/^(그림|표시|마감|공개|링크|이유|스팀|장르|함께)\s*:\s*(.+)$/);
    if (m) { const [, k, v] = m; k === "링크" ? item.links.push(v) : k === "이유" ? item.blocks.push({ why: v }) : (item[k] = v); continue; }
    const li = s.match(/^(-|\d+\.)\s+(.+)$/), last = item.blocks[item.blocks.length - 1];
    if (li) { const type = li[1] === "-" ? "ul" : "ol"; last && last.type === type ? last.list.push(li[2]) : item.blocks.push({ type, list: [li[2]] }); continue; }
    item.blocks.push({ p: s });
  }
  return doc;
}

// 마감: 2027-01-08 01:00 (한국 시간). 지나면 화면에서 저절로 빠진다.
const endOf = (v) => { const m = v && v.match(/^(\d{4})-(\d\d)-(\d\d)(?:\s+(\d\d):(\d\d))?$/); return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4] || "23"}:${m[5] || "59"}:00+09:00`) : null; };
// 공개: 2027-01-09 07:00 (한국 시간) 전에는 안 나온다. 날짜가 아닌 말(공개: 나중에)이면 계속 안 나온다.
const live = (i) => { const now = new Date(), e = endOf(i["마감"]), o = endOf(i["공개"]); return (!e || e > now) && (!i["공개"] || (!!o && o <= now)); };
function tag(i) {
  const e = endOf(i["마감"]);
  const time = (i["마감"] || "").slice(11), h = +time.slice(0, 2);
  const at = time ? ` ${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시${time.slice(3) === "00" ? "" : ` ${+time.slice(3)}분`}` : "";
  const t = e ? `${+i["마감"].slice(5, 7)}월 ${+i["마감"].slice(8, 10)}일${at}까지` : i["표시"];
  return t ? el("span", "tag", t) : null;
}

async function copy(btn, text) {
  let done = true;
  try { await navigator.clipboard.writeText(text); }
  catch { const t = el("textarea"); t.value = text; document.body.append(t); t.select(); done = document.execCommand("copy"); t.remove(); }
  btn.textContent = done ? "복사했어" : "글을 길게 눌러서 복사해 줘";
  setTimeout(() => (btn.textContent = "프롬프트 복사하기"), 2000);
}

function blocks(item) {
  return item.blocks.map((b) => {
    if (b.p) return el("p", "", b.p);
    if (b.list) { const l = el(b.type); b.list.forEach((t) => l.append(el("li", "", t))); return l; }
    if (b.why) { const w = el("div", "why"); w.append(el("b", "", "이렇게 쓰는 이유"), b.why); return w; }
    const box = el("div", "pr"), btn = el("button", "", "프롬프트 복사하기");
    btn.type = "button"; btn.onclick = () => copy(btn, b.code); box.append(el("pre", "", b.code), btn); return box;
  });
}
function links(item) {
  const a = item.links.map((v) => link(v, "btn")).filter(Boolean);
  if (!a.length) return [];
  const d = el("div", "btns"); d.append(...a); return [d];
}

function card(item) {
  const a = el("article", "game"), inn = el("div", "in"), t = el("div", "ttl");
  const pic = item["그림"] || "", own = /^[\w.-]+$/.test(pic);
  if (own || ok(pic)) { const im = el("img"); im.src = own ? `${base}img/${pic}` : pic; im.onerror = () => im.remove(); im.alt = ""; im.loading = "lazy"; im.width = 460; im.height = 215; a.append(im); }
  t.append(el("h3", "", item.title), ...[tag(item)].filter(Boolean));
  inn.append(t, ...blocks(item), ...links(item)); a.append(inn); return a;
}
// 스팀: 게임 번호 → content/steam.json에서 평점과 그림을 가져온다. 무료가 아니게 되면 화면에서 빠진다.
let steam = {};
const free4 = (i) => !i["스팀"] || !steam[i["스팀"]] || steam[i["스팀"]].free;
function pick(item) {
  const d = steam[item["스팀"]] || {}, a = el("a", "pick"), t = el("div", "tx"), m = el("div", "meta");
  a.href = item.url && ok(item.url) ? item.url : ko(`https://store.steampowered.com/app/${encodeURIComponent(item["스팀"])}/`); a.target = "_blank"; a.rel = "noopener";
  const im = el("img"); im.alt = ""; im.loading = "lazy"; im.width = 460; im.height = 215; if (ok(d.image || "")) im.src = d.image; im.onerror = () => im.removeAttribute("src");
  m.append(...[item.sale && el("b", "sale", item.sale), d.score && el("b", "", `스팀 평점 ${d.score}%`), item["장르"] && el("span", "", item["장르"]), item["마감"] && el("span", "", tag(item).textContent)].filter(Boolean));
  t.append(el("h3", "", item.title), m); a.append(im, t, ...blocks(item)); return a;
}
function picks(items) {
  const box = el("div"), g = el("div", "picks"), kinds = [...new Set(items.map((i) => i["함께"]).filter(Boolean))], cards = items.map(pick);
  if (kinds.length > 1) {
    const f = el("div", "chips"); f.setAttribute("role", "group"); f.setAttribute("aria-label", "누구랑 할지 고르기");
    ["전체", ...kinds].forEach((k, n) => { const b = el("button", "", k); b.type = "button"; b.setAttribute("aria-pressed", n === 0); b.onclick = () => { [...f.children].forEach((x) => x.setAttribute("aria-pressed", x === b)); cards.forEach((c, i) => (c.hidden = n > 0 && items[i]["함께"] !== k)); }; f.append(b); });
    box.append(f);
  }
  g.append(...cards); box.append(g); return box;
}
function fold(item) {
  const d = el("details"), s = el("summary"), b = el("div", "body");
  s.append(el("h3", "", item.title), ...[tag(item)].filter(Boolean), svg("M6 9l6 6 6-6"));
  b.append(...blocks(item), ...links(item)); d.append(s, b); return d;
}

function banners(text) {
  const c = {}; text.replace(/\r/g, "").split("\n").forEach((l) => { const i = l.indexOf(":"); if (i > 0) c[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  const book = () => { const im = el("img"); im.src = `${base}img/book.webp`; im.alt = "맨땅에 헤딩 게임 마케터 취업 공략집 표지"; return im; };
  const top = link(c["무료 버튼"], "ad-s");
  if (top) { top.textContent = ""; const t = el("span"); t.append(el("b", "", c["위 제목"]), el("small", "", c["위 설명"])); top.append(book(), t, svg("M9 6l6 6-6 6")); document.getElementById("ad-top").append(top); }
  const low = el("aside", "ad-l"), d = el("div"), b = el("div", "btns");
  b.append(...[link(c["무료 버튼"], "btn main"), link(c["전체 버튼"], "btn")].filter(Boolean));
  d.append(el("h2", "", c["아래 제목"]), el("p", "", c["아래 설명"]), b); low.append(book(), d); document.getElementById("ad-bottom").append(low);
}

// content/free.json: 깃허브가 스팀과 에픽게임즈에서 저절로 가져온 목록
function autoItem(g) {
  const p = `기간 안에 받아 두면 나중에도 계속 할 수 있어.${g.korean ? " 한국어도 지원해." : ""}${g.store === "에픽게임즈" ? " 한국에서 못 받는 게임도 있으니까 상점에서 확인해 봐." : ""}`;
  return { title: g.title, "그림": g.image, "마감": g.end.slice(0, 16).replace("T", " "), blocks: [{ p }], links: [`${g.store}에서 받기 | ${g.url}`] };
}
// content/sale.json: 깃허브가 스팀에서 저절로 가져온 할인 게임
function saleItem(g) {
  steam[g.id] = { score: g.score, free: true, image: g.image };
  return { title: g.title, "스팀": g.id, "마감": g.end.slice(0, 16).replace("T", " "), sale: `${g.percent}% 할인 ${g.price.toLocaleString("ko-KR")}원`, url: g.url, blocks: [], links: [] };
}
const load = (n) => fetch(`${base}content/${n}.md`, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(n); return r.text(); });
// 보여 줄 글이 있는 페이지만 위쪽 메뉴에 나온다.
const tabs = [...document.querySelectorAll(".tabs a")];
Promise.all(tabs.map((a) => { const n = a.dataset.page; return n === "news" || n === page ? true : load(n).then((t) => parse(t).parts.some((p) => p.items.some(live)), () => false); })).then((v) => { tabs.forEach((a, i) => (a.hidden = !v[i])); document.querySelector(".tabs").hidden = v.filter(Boolean).length < 2; });
load("banner").then(banners).catch(console.error);
const free = page === "news" ? fetch(`${base}content/free.json`, { cache: "no-cache" }).then((r) => r.json()).then((d) => d.items.map(autoItem)).catch((e) => { console.error(e); return []; }) : [];
const marks = page === "news" ? fetch(`${base}content/steam.json`, { cache: "no-cache" }).then((r) => r.json()).catch((e) => { console.error(e); return {}; }) : {};
// content/epic.json: 에픽게임즈 상점에서 직접 보고 적은 할인 게임
const [sale, epic] = ["sale", "epic"].map((n) => page === "news" ? fetch(`${base}content/${n}.json`, { cache: "no-cache" }).then((r) => r.json()).then((d) => d.items).catch((e) => { console.error(e); return []; }) : []);
Promise.all([load(page), free, marks, sale, epic]).then(([text, auto, s, off, ep]) => {
  steam = s; const lists = { free: auto, sale: off.map(saleItem), epic: ep.map(saleItem) };
  const doc = parse(text), main = document.getElementById("list");
  document.getElementById("title").textContent = doc.title; document.getElementById("sub").textContent = doc.sub;
  for (const p of doc.parts) {
    const items = (p.auto ? lists[p.auto] : p.items).filter((i) => live(i) && free4(i));
    if (p.auto === "free" && !items.length) { const s = el("section"); s.append(el("h2", "", p.title), el("p", "err", "지금은 기간 한정으로 주는 게임이 없어.")); main.append(s); continue; }
    if (!items.length) continue;
    const s = el("section"); s.append(el("h2", "", p.title));
    if (items.every((i) => i["스팀"])) s.append(picks(items));
    else if (page === "news") { const g = el("div", "grid" + (items.length === 1 ? " one" : items.length > 2 ? " many" : "")); g.append(...items.map(card)); s.append(g); }
    else { const l = el("div", "list"); l.append(...items.map(fold)); s.append(l); }
    main.append(s);
  }
  if (!main.children.length) { const s = el("section"); s.append(el("p", "err", "아직 올린 글이 없어. 인스타에 새로운 글을 올리면 여기에도 넣을게.")); main.append(s); }
}).catch((e) => { console.error(e); document.getElementById("list").append(el("p", "err", "내용을 불러오지 못했어. 새로 고침해 줘.")); });
