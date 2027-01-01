"""스팀과 에픽게임즈에서 기간 한정으로 공짜인 게임 목록을 가져와 content/free.json에 저장한다.
추천 무료 게임(content/news.md의 "스팀: 번호")의 평점과 그림은 content/steam.json에 저장한다.
스팀에서 할인하는 게임은 content/sale.json에 저장한다. 에픽게임즈는 할인 목록을 읽을 수 없어서 상점 링크만 둔다.
깃허브가 자동으로 실행한다. 직접 실행: python tools/free_games.py
본편이 있어야 하는 추가 콘텐츠(DLC)는 넣지 않는다.
한쪽 상점을 못 읽으면 그 상점은 지난 목록을 그대로 둔다."""
import html, json, pathlib, re, sys, urllib.request
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
OUT = pathlib.Path(__file__).resolve().parents[1] / "content" / "free.json"
NEWS, MARKS, SALE = OUT.with_name("news.md"), OUT.with_name("steam.json"), OUT.with_name("sale.json")
NOW = datetime.now(KST)


def get(url, cookie=""):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "ko", "Cookie": cookie})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def https(url):
    return url if url and url.startswith("https://") else ""


def epic():
    data = json.loads(get("https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=ko&country=KR&allowCountries=KR"))
    out = []
    for g in data["data"]["Catalog"]["searchStore"]["elements"]:
        paths = [c.get("path") or "" for c in g.get("categories") or []]
        if g.get("offerType") in ("ADD_ON", "DLC") or any(p.startswith("addons") for p in paths):
            continue
        for group in (g.get("promotions") or {}).get("promotionalOffers") or []:
            for o in group["promotionalOffers"]:
                start = datetime.fromisoformat(o["startDate"].replace("Z", "+00:00"))
                end = datetime.fromisoformat(o["endDate"].replace("Z", "+00:00")).astimezone(KST)
                if o["discountSetting"]["discountPercentage"] != 0 or not start <= NOW < end:
                    continue
                maps = (g.get("offerMappings") or []) + ((g.get("catalogNs") or {}).get("mappings") or [])
                slug = (g.get("productSlug") or (maps[0]["pageSlug"] if maps else "")).removesuffix("/home")
                pics = {i["type"]: i["url"] for i in g.get("keyImages") or []}
                out.append({
                    "store": "에픽게임즈", "title": g["title"], "end": end.isoformat(),
                    "url": f"https://store.epicgames.com/ko/p/{slug}" if slug else "https://store.epicgames.com/ko/free-games",
                    "image": https(pics.get("OfferImageWide") or pics.get("DieselStoreFrontWide") or pics.get("Thumbnail")),
                })
    return out


def steam():
    page = json.loads(get("https://store.steampowered.com/search/results/?query&start=0&count=50&specials=1&maxprice=free&category1=998&cc=kr&l=koreana&infinite=1"))
    out = []
    for appid in dict.fromkeys(re.findall(r'data-ds-appid="(\d+)"', page["results_html"])):
        d = json.loads(get(f"https://store.steampowered.com/api/appdetails?appids={appid}&cc=kr&l=koreana")).get(appid, {}).get("data") or {}
        # 100% 할인 중인 게임만. 성인 전용(3, 4)은 뺀다.
        if d.get("type") != "game" or (d.get("price_overview") or {}).get("discount_percent") != 100:
            continue
        if {3, 4} & set((d.get("content_descriptors") or {}).get("ids") or []):
            continue
        # timezoneOffset을 안 넣으면 미국 서부 시간으로 나온다.
        shop = get(f"https://store.steampowered.com/app/{appid}/?cc=kr&l=koreana", "birthtime=0; lastagecheckage=1-0-1990; wants_mature_content=1; timezoneOffset=32400,0")
        m = re.search(r"(?:(\d{4})년\s*)?(\d+)월\s*(\d+)일\s*(오전|오후)\s*(\d+)시\s*(\d+)분\s*전에", shop)
        if not m:
            print("마감 시각을 못 읽어서 뺌:", d.get("name"))
            continue
        hour = int(m[5]) % 12 + (12 if m[4] == "오후" else 0)
        end = datetime(int(m[1] or NOW.year), int(m[2]), int(m[3]), hour, int(m[6]), tzinfo=KST)
        if not m[1] and end < NOW - timedelta(days=180):
            end = end.replace(year=end.year + 1)
        if end <= NOW:
            continue
        out.append({
            "store": "스팀", "title": re.sub("[®™]", "", html.unescape(d["name"])).strip(), "end": end.isoformat(),
            "url": f"https://store.steampowered.com/app/{appid}/", "image": https(d.get("header_image")),
            "korean": "한국어" in (d.get("supported_languages") or ""),
        })
    return out


def score(appid):
    """스팀 전체 평가 중 긍정적인 비율(%)"""
    r = json.loads(get(f"https://store.steampowered.com/appreviewhistogram/{appid}?l=koreana"))["results"]["rollups"]
    up = sum(x["recommendations_up"] for x in r)
    return 100 * up // (up + sum(x["recommendations_down"] for x in r))


def sale():
    """스팀 특집 할인에서 한국어가 되고 평점 80% 이상, 20% 넘게 할인하는 본편을 6개까지. 못 읽으면 지난 목록을 그대로 둔다."""
    items = []
    for g in json.loads(get("https://store.steampowered.com/api/featuredcategories?cc=kr&l=koreana"))["specials"]["items"]:
        end = datetime.fromtimestamp(g.get("discount_expiration") or 0, KST)
        if len(items) == 6:
            break
        if g["type"] != 0 or g["currency"] != "KRW" or g["discount_percent"] <= 20 or end <= NOW or g["id"] in [i["id"] for i in items]:
            continue
        d = json.loads(get(f"https://store.steampowered.com/api/appdetails?appids={g['id']}&cc=kr&l=koreana"))[str(g["id"])].get("data") or {}
        if d.get("type") != "game" or "한국어" not in (d.get("supported_languages") or "") or {3, 4} & set((d.get("content_descriptors") or {}).get("ids") or []):
            continue
        rate = score(g["id"])
        if rate < 80:
            continue
        items.append({"id": g["id"], "title": re.sub("[®™]", "", html.unescape(d["name"])).strip(), "percent": g["discount_percent"],
                      "price": g["final_price"] // 100, "end": end.isoformat(), "score": rate, "image": https(d.get("header_image"))})
    print("스팀 할인", len(items), "개")
    text = json.dumps({"items": items}, ensure_ascii=False, indent=1) + "\n"
    if not SALE.exists() or SALE.read_text(encoding="utf-8") != text:
        SALE.write_text(text, encoding="utf-8", newline="\n")


def marks():
    """추천 게임의 스팀 평점(긍정적 평가 비율), 그림, 지금도 무료인지. 못 읽은 게임은 지난 내용을 그대로 둔다."""
    try:
        old = json.loads(MARKS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    new = {}
    for appid in dict.fromkeys(re.findall(r"^스팀\s*:\s*(\d+)", NEWS.read_text(encoding="utf-8"), re.M)):
        try:
            d = json.loads(get(f"https://store.steampowered.com/api/appdetails?appids={appid}&cc=kr&l=koreana"))[appid]["data"]
            new[appid] = {"name": d["name"], "score": score(appid), "free": bool(d["is_free"]) and d["type"] == "game", "image": https(d.get("header_image"))}
        except Exception as e:
            print(f"::warning::스팀 {appid} 평점을 못 읽음: {e!r}")
            if appid in old:
                new[appid] = old[appid]
    print("추천 게임 평점", len(new), "개")
    if new != old:
        MARKS.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def main():
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))["items"]
    except (OSError, ValueError, KeyError):
        old = []
    items, failed = [], 0
    for name, read in (("에픽게임즈", epic), ("스팀", steam)):
        try:
            got = read()
            print(name, len(got), "개")
        except Exception as e:
            failed += 1
            print(f"::warning::{name} 목록을 못 읽어서 지난 목록을 그대로 둠: {e!r}")
            got = [i for i in old if i["store"] == name and i.get("kind") != "dlc"]
        items += got
    items.sort(key=lambda i: (i["end"], i["title"]))
    if items != old or not OUT.exists():
        OUT.write_text(json.dumps({"items": items}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        print("목록이 바뀜")
    marks()
    try:
        sale()
    except Exception as e:
        print(f"::warning::스팀 할인 목록을 못 읽어서 지난 목록을 그대로 둠: {e!r}")
    return failed == 2


if __name__ == "__main__":
    sys.exit(main())
