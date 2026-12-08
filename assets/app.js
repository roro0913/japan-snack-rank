/* =========================================================
   일본 편의점·마트 신상 랭킹 — 동작
   · 채널/검색/신상·필수템/¥300 이하/찜/먹어봄 필터
   · 엔화 + 원화 환산, 먹킷리스트 투두(진행률·예상 총액)
   · 찜/먹어봄 localStorage 저장
   ========================================================= */

/* ANALYTICS_CONFIG
   방문 분석을 붙일 자리입니다. 지금은 비어 있어 아무 스크립트도 로드하지 않습니다.
   예: { provider: "ga4", id: "G-XXXXXXXXXX", enabled: true } */
const ANALYTICS_CONFIG = {
  provider: "",
  id: "",
  enabled: false
};

const STORE = {
  wish: "japan-snack-rank:wish:v1",
  tried: "japan-snack-rank:tried:v1"
};
const SITE_URL = "https://roro0913.github.io/japan-snack-rank/";
const $ = (sel) => document.querySelector(sel);

const state = {
  theme: "all",
  query: "",
  onlyNew: false,
  onlyStaple: false,
  under300: false,
  onlyWish: false,
  onlyTried: false
};

let wish = loadSet(STORE.wish);
let tried = loadSet(STORE.tried);

/* ---------- storage ---------- */
function loadSet(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveSet(key, obj) {
  try {
    localStorage.setItem(key, JSON.stringify(obj));
  } catch (e) {
    /* 저장이 막힌 브라우저에서는 이번 세션 동안만 유지 */
  }
}

/* ---------- helpers ---------- */
function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function norm(str) {
  return String(str).toLowerCase().replace(/\s+/g, " ").trim();
}

function countOf(obj) {
  return Object.keys(obj).filter((k) => obj[k]).length;
}

function won(yen) {
  const raw = (yen * FX.jpy100) / 100;
  const rounded = raw < 1000 ? Math.round(raw / 10) * 10 : Math.round(raw / 100) * 100;
  return rounded.toLocaleString("ko-KR");
}

function yenFmt(yen) {
  return `¥${Number(yen).toLocaleString("ja-JP")}`;
}

function priceHTML(item, small) {
  return `
    <span class="price-val">${yenFmt(item.yen)}</span>
    <span class="price-krw">약 ${won(item.yen)}원</span>
    ${!small && item.priceNote ? `<span class="price-note">${esc(item.priceNote)}</span>` : ""}
  `;
}

const BADGES = {
  new: { icon: "", label: "겨울 신상", tag: "NEW", cls: "new" },
  staple: { icon: "🏆", label: "필수템", cls: "staple" },
  hot: { icon: "🔥", label: "품절주의", cls: "hot" }
};

function badgesHTML(item) {
  const b = BADGES[item.status];
  let html = `<span class="badge ${b.cls}">${b.tag ? `<b class="badge-tag">${b.tag}</b>` : `<span aria-hidden="true">${b.icon}</span>`}${b.label}</span>`;
  if (item.hot) {
    html += `<span class="badge hot"><span aria-hidden="true">${BADGES.hot.icon}</span>${BADGES.hot.label}</span>`;
  }
  return html;
}

/* ---------- filtering ---------- */
function itemSearchText(item, theme) {
  return norm([
    item.brand, item.name, item.jp, item.taste, item.verdict,
    String(item.yen), item.priceNote,
    item.good.join(" "), item.caution.join(" "), item.forWho,
    theme.name, theme.chip
  ].join(" "));
}

function passesFilters(item, theme, q) {
  if (state.onlyNew && item.status !== "new") return false;
  if (state.onlyStaple && item.status !== "staple") return false;
  if (state.under300 && item.yen > 300) return false;
  if (state.onlyWish && !wish[item.id]) return false;
  if (state.onlyTried && !tried[item.id]) return false;
  if (!q) return true;
  const hay = itemSearchText(item, theme);
  return q.split(" ").every((token) => hay.includes(token));
}

function allItems() {
  return THEMES.flatMap((theme) => theme.items.map((item) => ({ theme, item })));
}

/* ---------- quick filters ---------- */
function renderQuickFilters() {
  const wrap = $("#quickFilters");
  if (!wrap) return;
  const total = allItems().length;
  const newN = allItems().filter(({ item }) => item.status === "new").length;
  const stapleN = total - newN;
  wrap.innerHTML = `
    <button class="quick" type="button" data-quick="new" aria-pressed="${state.onlyNew}"><b class="quick-tag">NEW</b> 신상만 <span class="quick-n">${newN}</span></button>
    <button class="quick" type="button" data-quick="staple" aria-pressed="${state.onlyStaple}">🏆 필수템만 <span class="quick-n">${stapleN}</span></button>
    <button class="quick" type="button" data-quick="under300" aria-pressed="${state.under300}">💸 ¥300 이하</button>
    <button class="quick" type="button" data-quick="wish" aria-pressed="${state.onlyWish}">♡ 찜 <span class="quick-n">${countOf(wish)}</span></button>
    <button class="quick" type="button" data-quick="tried" aria-pressed="${state.onlyTried}">✅ 먹어봄 <span class="quick-n">${countOf(tried)}</span></button>
  `;
  wrap.querySelectorAll("[data-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.quick;
      if (key === "new") state.onlyNew = !state.onlyNew;
      if (key === "staple") state.onlyStaple = !state.onlyStaple;
      if (key === "under300") state.under300 = !state.under300;
      if (key === "wish") state.onlyWish = !state.onlyWish;
      if (key === "tried") state.onlyTried = !state.onlyTried;
      renderQuickFilters();
      renderList();
    });
  });
}

/* ---------- chips ---------- */
function renderChips() {
  const wrap = $("#chips");
  const total = allItems().length;
  const chips = [{ id: "all", label: "전체", emoji: "🍱", count: total }]
    .concat(THEMES.map((t) => ({ id: t.id, label: t.chip, emoji: t.emoji, count: t.items.length })));

  wrap.innerHTML = chips.map((c) => `
    <button class="chip" type="button" role="tab" data-theme="${esc(c.id)}" aria-selected="${state.theme === c.id}">
      <span aria-hidden="true">${c.emoji}</span>${esc(c.label)}<span class="n">${c.count}</span>
    </button>
  `).join("");

  wrap.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.theme;
      renderChips();
      renderList();
      if (state.theme !== "all") {
        const el = document.querySelector(`#theme-${state.theme}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      history.replaceState(null, "", state.theme === "all" ? location.pathname : `#${state.theme}`);
    });
  });
}

/* ---------- list ---------- */
function renderList() {
  const q = norm(state.query);
  const list = $("#list");
  const resultLine = $("#resultLine");
  let shown = 0;
  const sections = [];

  THEMES.forEach((theme) => {
    if (state.theme !== "all" && state.theme !== theme.id) return;

    const items = theme.items
      .slice()
      .sort((a, b) => a.rank - b.rank)
      .filter((item) => passesFilters(item, theme, q));

    if (!items.length) return;
    shown += items.length;

    sections.push(`
      <section class="theme" id="theme-${esc(theme.id)}" aria-labelledby="h-${esc(theme.id)}">
        <div class="theme-head">
          <div class="theme-emoji" aria-hidden="true">${theme.emoji}</div>
          <div>
            <h2 id="h-${esc(theme.id)}">${esc(theme.name)}<span class="count">${items.length}개</span></h2>
            <p class="theme-desc">${esc(theme.desc)}</p>
          </div>
        </div>
        ${theme.note ? `<p class="theme-note">${esc(theme.note)}</p>` : ""}
        <p class="basis">랭킹 기준 · ${esc(theme.basis)}</p>
        <div class="cards">
          ${items.map((item) => cardHTML(item, theme)).join("")}
        </div>
      </section>
    `);
  });

  if (!sections.length) {
    let title = "검색 결과가 없어요";
    let desc = "한국어·일본어 메뉴명이나 브랜드로 다시 검색해 보세요. 예: 푸딩, プリン, 고디바, 치즈";
    if (state.onlyWish && !countOf(wish)) {
      title = "아직 찜한 메뉴가 없어요";
      desc = "카드의 ‘♡ 찜’을 눌러 먹킷리스트에 담아보세요.";
    } else if (state.onlyTried && !countOf(tried)) {
      title = "아직 ‘먹어봄’ 표시한 메뉴가 없어요";
      desc = "여행 중 먹은 메뉴에 ✅ 먹어봄을 눌러 기록해 두세요.";
    } else if (state.under300) {
      title = "¥300 이하 상품이 없어요";
      desc = "환율이 아니라 엔화 표시가 기준입니다. 필터를 끄고 다시 보세요.";
    } else if (state.onlyNew) {
      title = "조건에 맞는 신상이 없어요";
      desc = "다른 채널을 골라보거나 ‘신상만’ 필터를 꺼보세요.";
    }
    list.innerHTML = `<div class="empty"><span class="big">🍱</span><h3>${title}</h3><p>${desc}</p></div>`;
  } else {
    list.innerHTML = sections.join("");
  }

  if (resultLine) {
    const bits = [];
    if (q) bits.push(`‘${esc(state.query.trim())}’ 검색`);
    if (state.onlyNew) bits.push("신상만");
    if (state.onlyStaple) bits.push("필수템만");
    if (state.under300) bits.push("¥300 이하");
    if (state.onlyWish) bits.push("찜한 메뉴만");
    if (state.onlyTried) bits.push("먹어봄만");
    if (bits.length) {
      resultLine.hidden = false;
      resultLine.innerHTML = `조건에 맞는 메뉴 <b>${shown}개</b> · ${bits.join(" · ")}`;
    } else {
      resultLine.hidden = true;
    }
  }

  bindMarks();
  observeReveals();
}

function cardHTML(item, theme) {
  const medal = item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : item.rank === 3 ? "🥉" : "";
  const rankHTML = medal
    ? `<span class="rank medal" aria-label="${item.rank}위">${medal}</span>`
    : `<span class="rank" aria-label="${item.rank}위">${item.rank}</span>`;
  const isWish = !!wish[item.id];
  const isTried = !!tried[item.id];
  const pct = Math.round((item.rating / 5) * 100);
  const mapQuery = item.mapQuery || theme.mapQuery;
  const mapLabel = item.mapLabel || theme.mapLabel;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  return `
    <article class="card reveal" id="${esc(item.id)}" data-emoji="${theme.emoji}" data-id="${esc(item.id)}">
      <div class="card-head">
        ${rankHTML}
        <div class="card-title">
          <div class="badges">${badgesHTML(item)}</div>
          <span class="brand">${esc(item.brand)}</span>
          <h3>${esc(item.name)}</h3>
          <p class="jp" lang="ja">${esc(item.jp)}</p>
        </div>
        <div class="price">${priceHTML(item)}</div>
      </div>

      <div class="card-meta">
        <div class="score" aria-label="편집 추천 별점 ${item.rating}점, 5점 만점">
          <span class="stars" aria-hidden="true">
            <span class="stars-base">★★★★★</span>
            <span class="stars-fill" style="width:${pct}%">★★★★★</span>
          </span>
          <b>${item.rating.toFixed(1)}</b><span class="score-max">/ 5.0</span>
          <em class="score-tag">편집 추천</em>
        </div>
        <p class="taste"><span class="taste-label">맛·식감</span>${esc(item.taste)}</p>
      </div>

      <p class="verdict">${esc(item.verdict)}</p>
      <div class="notes">
        <div class="note good">
          <h4>✓ 호평 포인트</h4>
          <ul>${item.good.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
        </div>
        <div class="note caution">
          <h4>! 주의 포인트</h4>
          <ul>${item.caution.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
        </div>
      </div>

      <div class="store-row">
        <span class="store"><span aria-hidden="true">📍</span><b>매장 찾기</b>${esc(mapQuery)}</span>
        <a class="map-btn" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer">${esc(mapLabel)} ↗</a>
      </div>

      <div class="card-foot">
        <span class="forwho">이런 사람에게 · ${esc(item.forWho)}</span>
        <div class="card-actions">
          <button class="mark wish" type="button" aria-pressed="${isWish}" data-wish="${esc(item.id)}" aria-label="${esc(item.name)} 찜하기">${isWish ? "✓ 찜" : "♡ 찜"}</button>
          <button class="mark tried" type="button" aria-pressed="${isTried}" data-tried="${esc(item.id)}" aria-label="${esc(item.name)} 먹어봄 표시">${isTried ? "✓ 먹어봄" : "✅ 먹어봄"}</button>
          <a class="source" href="${esc(item.source.url)}" target="_blank" rel="noopener noreferrer">출처</a>
        </div>
      </div>
    </article>
  `;
}

/* ---------- marks ---------- */
function bindMarks() {
  document.querySelectorAll("[data-wish]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.wish;
      if (wish[id]) delete wish[id];
      else wish[id] = true;
      saveSet(STORE.wish, wish);
      syncMarkButton(btn, !!wish[id], "♡ 찜");
      afterMarkChange();
    });
  });

  document.querySelectorAll("[data-tried]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.tried;
      if (tried[id]) delete tried[id];
      else tried[id] = true;
      saveSet(STORE.tried, tried);
      syncMarkButton(btn, !!tried[id], "✅ 먹어봄");
      afterMarkChange();
    });
  });
}

function syncMarkButton(btn, on, label) {
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.innerHTML = on ? `✓ ${label.replace(/^[^\s]+\s/, "")}` : label;
  btn.classList.remove("pop");
  void btn.offsetWidth;
  btn.classList.add("pop");
}

function afterMarkChange() {
  updateFab();
  renderQuickFilters();
  if (drawerOpen) renderDrawer();
  if (state.onlyWish || state.onlyTried) renderList();
}

/* ---------- drawer (todo list) ---------- */
let drawerOpen = false;

function itemById(id) {
  for (const theme of THEMES) {
    const found = theme.items.find((it) => it.id === id);
    if (found) return { theme, item: found };
  }
  return null;
}

function kits() {
  const wishList = Object.keys(wish).map(itemById).filter(Boolean);
  const triedOnly = Object.keys(tried).filter((id) => !wish[id]).map(itemById).filter(Boolean);
  const order = new Map(THEMES.map((t, i) => [t.id, i]));
  const sortFn = (a, b) => (order.get(a.theme.id) - order.get(b.theme.id)) || (a.item.rank - b.item.rank);
  return { wishList: wishList.sort(sortFn), triedOnly: triedOnly.sort(sortFn) };
}

function totalsHTML(list) {
  const totalYen = list.reduce((s, { item }) => s + item.yen, 0);
  const leftYen = list.filter(({ item }) => !tried[item.id]).reduce((s, { item }) => s + item.yen, 0);
  return `
    <div class="kit-total">
      <div><span>예상 총액</span><b>${yenFmt(totalYen)}</b><em>약 ${won(totalYen)}원</em></div>
      <div><span>아직 안 먹은 것</span><b>${yenFmt(leftYen)}</b><em>약 ${won(leftYen)}원</em></div>
    </div>
  `;
}

function renderDrawer() {
  const body = $("#drawerBody");
  if (!body) return;

  const { wishList, triedOnly } = kits();
  const eaten = wishList.filter(({ item }) => tried[item.id]).length;
  const total = wishList.length;
  const pct = total ? Math.round((eaten / total) * 100) : 0;

  const row = ({ theme, item }) => {
    const done = !!tried[item.id];
    return `
      <li class="todo-row ${done ? "done" : ""}">
        <button class="todo-check" type="button" data-tried="${esc(item.id)}" aria-pressed="${done}" aria-label="${esc(item.name)} 먹었음 체크">
          <span aria-hidden="true">${done ? "✓" : ""}</span>
        </button>
        <div class="todo-text">
          <span class="todo-name">${esc(item.name)}</span>
          <span class="todo-sub">${theme.emoji} ${esc(theme.chip)} · ${yenFmt(item.yen)} · 약 ${won(item.yen)}원</span>
        </div>
        <button class="todo-del" type="button" data-wish="${esc(item.id)}" aria-label="${esc(item.name)} 찜에서 빼기">✕</button>
      </li>`;
  };

  body.innerHTML = `
    <section class="kit-progress">
      <div class="kit-progress-head">
        <b>${eaten}/${total} 먹음</b>
        <span>${total ? `${pct}% 완료` : "찜한 메뉴를 담아보세요"}</span>
      </div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${eaten}" aria-label="먹킷리스트 진행률">
        <span style="width:${pct}%"></span>
      </div>
      ${totalsHTML(wishList)}
    </section>

    <section class="kit-section">
      <h3>📝 먹을 것 <span>${total}</span></h3>
      ${total
        ? `<ul class="todo-list">${wishList.map(row).join("")}</ul>`
        : `<p class="kit-empty">여행 중 먹고 싶은 메뉴를 카드에서 ♡ 찜으로 담으면, 여기서 하나씩 체크하며 지울 수 있어요.</p>`}
    </section>

    ${triedOnly.length ? `
    <section class="kit-section">
      <h3>✅ 기록만 남긴 것 <span>${triedOnly.length}</span></h3>
      <ul class="todo-list">
        ${triedOnly.map(({ theme, item }) => `
          <li class="todo-row done">
            <button class="todo-check" type="button" data-tried="${esc(item.id)}" aria-pressed="true" aria-label="${esc(item.name)} 먹었음 취소"><span aria-hidden="true">✓</span></button>
            <div class="todo-text">
              <span class="todo-name">${esc(item.name)}</span>
              <span class="todo-sub">${esc(theme.chip)} · ${yenFmt(item.yen)}</span>
            </div>
            <button class="todo-del" type="button" data-wish="${esc(item.id)}" aria-label="${esc(item.name)} 찜에 담기">＋</button>
          </li>`).join("")}
      </ul>
    </section>` : ""}
  `;

  body.querySelectorAll("[data-tried]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.tried;
      if (tried[id]) delete tried[id];
      else tried[id] = true;
      saveSet(STORE.tried, tried);
      renderDrawer();
      renderQuickFilters();
      updateFab();
      renderList();
    });
  });

  body.querySelectorAll("[data-wish]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.wish;
      if (wish[id]) delete wish[id];
      else wish[id] = true;
      saveSet(STORE.wish, wish);
      renderDrawer();
      renderQuickFilters();
      updateFab();
      renderList();
    });
  });
}

function openDrawer() {
  drawerOpen = true;
  const panel = $("#drawer");
  const scrim = $("#scrim");
  renderDrawer();
  panel.hidden = false;
  scrim.hidden = false;
  requestAnimationFrame(() => {
    panel.classList.add("open");
    scrim.classList.add("open");
  });
  document.body.classList.add("drawer-open");
  $("#drawerClose").focus({ preventScroll: true });
}

function closeDrawer() {
  drawerOpen = false;
  const panel = $("#drawer");
  const scrim = $("#scrim");
  panel.classList.remove("open");
  scrim.classList.remove("open");
  document.body.classList.remove("drawer-open");
  setTimeout(() => {
    if (!drawerOpen) {
      panel.hidden = true;
      scrim.hidden = true;
    }
  }, 220);
}

function updateFab() {
  const fab = $("#fab");
  if (!fab) return;
  const n = countOf(wish);
  $("#fabCount").textContent = String(n);
  fab.classList.toggle("has-items", n > 0);
}

/* ---------- share ---------- */
function kitText() {
  const { wishList } = kits();
  const eaten = wishList.filter(({ item }) => tried[item.id]).length;
  const totalYen = wishList.reduce((s, { item }) => s + item.yen, 0);
  const lines = ["🧺 내 일본 먹킷리스트 · 일본 편의점·마트 신상 랭킹", `진행 ${eaten}/${wishList.length} · 예상 총액 ${yenFmt(totalYen)} (약 ${won(totalYen)}원)`, ""];
  wishList.forEach(({ theme, item }) => {
    const mark = tried[item.id] ? "✅" : "☐";
    lines.push(`${mark} ${theme.chip} · ${item.name} (${item.jp}) — ${yenFmt(item.yen)} (약 ${won(item.yen)}원)`);
  });
  if (!wishList.length) lines.push("아직 담은 메뉴가 없어요.");
  lines.push("", `환율 ${FX.label} 기준`, SITE_URL);
  return lines.join("\n");
}

async function copyKit() {
  const text = kitText();
  try {
    await navigator.clipboard.writeText(text);
    toast("먹킷리스트를 복사했어요. 카톡에 붙여넣기!");
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? "먹킷리스트를 복사했어요. 카톡에 붙여넣기!" : "복사가 막혔어요. 드로어의 목록을 직접 선택해 주세요.");
  }
}

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => { el.hidden = true; }, 220);
  }, 2600);
}

/* ---------- search ---------- */
function bindSearch() {
  const input = $("#search");
  const clear = $("#clearSearch");
  let timer = null;

  const apply = () => {
    state.query = input.value;
    clear.hidden = !input.value;
    renderList();
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = "";
      apply();
    }
  });
  clear.addEventListener("click", () => {
    input.value = "";
    apply();
    input.focus();
  });
}

/* ---------- reveal ---------- */
let observer = null;
function observeReveals() {
  const cards = document.querySelectorAll(".card.reveal");
  if (!("IntersectionObserver" in window)) {
    cards.forEach((c) => c.classList.add("in"));
    return;
  }
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.04 });
  }
  cards.forEach((card) => {
    if (!card.classList.contains("in")) observer.observe(card);
  });
}

/* ---------- stats ---------- */
function renderStats() {
  const items = allItems();
  const newN = items.filter(({ item }) => item.status === "new").length;
  const under = items.filter(({ item }) => item.yen <= 300).length;
  const html = `
    <div class="stat"><b>${THEMES.length}</b><span>채널</span></div>
    <div class="stat"><b>${items.length}</b><span>디저트</span></div>
    <div class="stat"><b>${newN}</b><span>겨울 신상</span></div>
    <div class="stat"><b>${under}</b><span>¥300 이하</span></div>
    <div class="stat"><b>${FX.jpy100.toFixed(2)}</b><span>원/100엔</span></div>
  `;
  const el = $("#heroStats");
  if (el) el.innerHTML = html;
  const f = $("#footerDate");
  if (f) f.textContent = UPDATED_AT.replace(/-/g, ".");
  const u = $("#updatedAt");
  if (u) u.textContent = UPDATED_AT.replace(/-/g, ".");
  document.querySelectorAll("[data-fx]").forEach((node) => { node.textContent = FX.label; });
  document.querySelectorAll("[data-fx-date]").forEach((node) => { node.textContent = FX.date.replace(/-/g, "."); });
}

/* ---------- analytics slot ---------- */
function initAnalytics() {
  if (!ANALYTICS_CONFIG.enabled || !ANALYTICS_CONFIG.id) return;
  if (ANALYTICS_CONFIG.provider === "ga4") {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ANALYTICS_CONFIG.id)}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", ANALYTICS_CONFIG.id);
  }
  if (ANALYTICS_CONFIG.provider === "plausible") {
    const s = document.createElement("script");
    s.defer = true;
    s.dataset.domain = ANALYTICS_CONFIG.id;
    s.src = "https://plausible.io/js/script.js";
    document.head.appendChild(s);
  }
}

/* ---------- boot ---------- */
function boot() {
  const hash = location.hash.replace("#", "");
  if (hash && THEMES.some((t) => t.id === hash)) state.theme = hash;

  renderStats();
  renderChips();
  renderQuickFilters();
  bindSearch();
  renderList();
  updateFab();
  initAnalytics();

  $("#fab").addEventListener("click", openDrawer);
  $("#drawerClose").addEventListener("click", closeDrawer);
  $("#scrim").addEventListener("click", closeDrawer);
  $("#copyKit").addEventListener("click", copyKit);

  $("#clearKit").addEventListener("click", () => {
    if (!countOf(wish) && !countOf(tried)) return;
    if (!confirm("찜과 먹어봄 기록을 모두 지울까요? 이 브라우저에만 저장된 기록입니다.")) return;
    wish = {};
    tried = {};
    saveSet(STORE.wish, wish);
    saveSet(STORE.tried, tried);
    renderDrawer();
    renderQuickFilters();
    updateFab();
    renderList();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawerOpen) closeDrawer();
  });
}

document.addEventListener("DOMContentLoaded", boot);
