import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, ChartNoAxesColumn, CheckCircle2, ChevronRight, Headphones, Layers3, LibraryBig, ListChecks, LogOut, Search, WifiOff } from "lucide-react";
import { api, ApiError, type Catalog, type Domain, type NextLesson, type PackSummary, type Progress, type ReviewItem } from "./api";
import { Lesson } from "./Lesson";
import { localDayKey, planForDate } from "./schedule";

type Route = { page: "today" | "library" | "review" | "progress" } | { page: "lesson"; domain: Domain; collection: string };
const NAV = [
  { page: "today", label: "Hôm nay", icon: CalendarDays },
  { page: "library", label: "Học", icon: LibraryBig },
  { page: "review", label: "Ôn tập", icon: ListChecks },
  { page: "progress", label: "Tiến độ", icon: ChartNoAxesColumn },
] as const;

function parseRoute(): Route {
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  if (parts[0] === "learn" && isDomain(parts[1]) && /^(list|topic|lesson|unit)-\d{2,3}$/.test(parts[2] ?? "")) return { page: "lesson", domain: parts[1], collection: parts[2] };
  if (parts[0] === "library" || parts[0] === "review" || parts[0] === "progress") return { page: parts[0] };
  return { page: "today" };
}

function isDomain(value?: string): value is Domain { return ["vocabulary", "grammar", "dictation", "toeic_parts"].includes(value ?? ""); }

export function App() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const [session, setSession] = useState<"loading" | "signed-out" | "signed-in" | "unavailable">("loading");
  const [email, setEmail] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [review, setReview] = useState<ReviewItem[]>([]);
  const [next, setNext] = useState<Partial<Record<Domain, NextLesson["next"]>>>({});
  const [dataState, setDataState] = useState<"loading" | "ready" | "unpublished" | "error">("loading");
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute());
    const onNetwork = () => setOnline(navigator.onLine);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);
    api.session().then((value) => { setSession(value.authenticated ? "signed-in" : "signed-out"); setEmail(value.email ?? ""); }).catch(() => setSession("unavailable"));
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("online", onNetwork); window.removeEventListener("offline", onNetwork); };
  }, []);

  const reload = () => {
    setDataState("loading");
    api.catalog().then((value) => { setCatalog(value); setDataState("ready"); }).catch((error) => setDataState(error instanceof ApiError && error.code === "content_not_published" ? "unpublished" : "error"));
    api.progress().then(setProgress).catch(() => undefined);
    api.review().then((value) => setReview(value.rows)).catch(() => undefined);
    for (const domain of ["vocabulary", "grammar", "dictation", "toeic_parts"] as Domain[]) api.next(domain).then((value) => setNext((previous) => ({ ...previous, [domain]: value.next }))).catch(() => undefined);
  };
  useEffect(() => { if (session === "signed-in") reload(); }, [session]);

  const navigate = (target: string) => { location.hash = target; setRoute(parseRoute()); window.scrollTo(0, 0); };
  const openPack = (pack: PackSummary) => navigate(`/learn/${pack.domain}/${pack.collection_key}`);
  const selectedPack = route.page === "lesson" ? catalog?.packs.find((pack) => pack.domain === route.domain && pack.collection_key === route.collection) : null;

  if (session === "loading") return <div className="app-loading"><img src="/icons/neon-icon.png" alt="" /><span>Neon English</span></div>;
  if (session === "signed-out") return <Login onSuccess={(value) => { setEmail(value); setSession("signed-in"); }} />;
  if (session === "unavailable") return <ConnectionState onRetry={() => { setSession("loading"); api.session().then((value) => { setSession(value.authenticated ? "signed-in" : "signed-out"); setEmail(value.email ?? ""); }).catch(() => setSession("unavailable")); }} />;

  return <div className="app-layout">
    <aside className="sidebar"><button className="brand" onClick={() => navigate("/")}><img src="/icons/neon-icon.png" alt="" /><span>Neon English</span></button><nav aria-label="Điều hướng chính">{NAV.map(({ page, label, icon: Icon }) => <button key={page} className={route.page === page ? "active" : ""} onClick={() => navigate(page === "today" ? "/" : `/${page}`)}><Icon size={19} /><span>{label}</span></button>)}</nav><div className="sidebar-footer"><span>{email}</span><button onClick={() => api.logout().then(() => { setCatalog(null); setSession("signed-out"); }).catch(() => undefined)} aria-label="Đăng xuất"><LogOut size={18} /></button></div></aside>
    <main className="main-panel">
      <header className="mobile-header"><img src="/icons/neon-icon.png" alt="" /><span>Neon English</span><button onClick={() => api.logout().then(() => setSession("signed-out")).catch(() => undefined)} aria-label="Đăng xuất"><LogOut size={19} /></button></header>
      {!online && <div className="offline-banner"><WifiOff size={17} /> Đang mất kết nối. Nội dung và tiến độ chỉ cập nhật khi có mạng.</div>}
      {dataState === "loading" && <div className="loading-state">Đang tải học liệu...</div>}
      {dataState === "unpublished" && <div className="setup-state"><Layers3 size={30} /><h1>Học liệu đang được chuẩn bị</h1><p>Release đầy đủ chưa được xác minh và công bố. Dữ liệu hiện có vẫn an toàn trong kho riêng tư.</p><button className="primary-button" onClick={reload}>Kiểm tra lại <ArrowRight size={17} /></button></div>}
      {dataState === "error" && <ConnectionState onRetry={reload} />}
      {dataState === "ready" && catalog && route.page === "today" && <Today catalog={catalog} progress={progress} review={review} next={next} onOpen={openPack} onNavigate={navigate} />}
      {dataState === "ready" && catalog && route.page === "library" && <Library catalog={catalog} progress={progress} onOpen={openPack} />}
      {dataState === "ready" && catalog && route.page === "review" && <Review rows={review} catalog={catalog} onOpen={openPack} onRefresh={reload} />}
      {dataState === "ready" && catalog && route.page === "progress" && <ProgressPage catalog={catalog} progress={progress} review={review} />}
      {dataState === "ready" && route.page === "lesson" && selectedPack && <Lesson pack={selectedPack} onBack={() => { navigate("/library"); reload(); }} />}
      {dataState === "ready" && route.page === "lesson" && !selectedPack && <div className="empty-state">Không tìm thấy bài học trong release hiện tại.</div>}
    </main>
    <nav className="bottom-nav" aria-label="Điều hướng chính">{NAV.map(({ page, label, icon: Icon }) => <button key={page} className={route.page === page ? "active" : ""} onClick={() => navigate(page === "today" ? "/" : `/${page}`)}><Icon size={21} /><span>{label}</span></button>)}</nav>
  </div>;
}

function Login({ onSuccess }: { onSuccess: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    api.login(email, password).then((value) => onSuccess(value.email)).catch((reason) => setError(reason instanceof ApiError && reason.status === 429 ? "Thử lại sau ít phút." : "Email hoặc mật khẩu chưa đúng.")).finally(() => setBusy(false));
  };
  return <main className="login-shell"><div className="login-brand"><img src="/icons/neon-icon.png" alt="" /><span>Neon English</span></div><form className="login-form" onSubmit={submit}><div className="eyebrow">KHÔNG GIAN HỌC TẬP</div><h1>Chào bạn trở lại</h1><p>Tiếp tục hành trình TOEIC của bạn.</p><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /><label htmlFor="password">Mật khẩu</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />{error && <div className="error-text" role="alert">{error}</div>}<button className="primary-button" disabled={busy}>{busy ? "Đang đăng nhập..." : "Đăng nhập"} <ArrowRight size={17} /></button></form></main>;
}

function ConnectionState({ onRetry }: { onRetry: () => void }) { return <div className="setup-state"><WifiOff size={30} /><h1>Chưa kết nối được</h1><p>Kiểm tra mạng rồi thử lại.</p><button className="primary-button" onClick={onRetry}>Thử lại <ArrowRight size={17} /></button></div>; }

function Today({ catalog, progress, review, next, onOpen, onNavigate }: { catalog: Catalog; progress: Progress | null; review: ReviewItem[]; next: Partial<Record<Domain, NextLesson["next"]>>; onOpen: (pack: PackSummary) => void; onNavigate: (path: string) => void }) {
  const date = new Date();
  const plan = planForDate(date);
  const done = new Set(progress?.packs.filter((row) => row.status === "completed").map((row) => row.pack_id) ?? []);
  const recent = progress?.packs.find((row) => row.status !== "completed");
  const continuePack = catalog.packs.find((pack) => pack.pack_id === recent?.pack_id) ?? catalog.packs.find((pack) => pack.pack_id === next.vocabulary?.pack_id) ?? catalog.packs[0];
  const vocabulary = catalog.packs.find((pack) => pack.pack_id === next.vocabulary?.pack_id);
  const listeningPacks = findPartPacks(catalog, plan.listening);
  const readingPacks = findPartPacks(catalog, plan.reading);
  const dayItems = plan.rest ? [{ title: "Nghỉ ngơi", detail: plan.review, icon: BookOpen, packs: vocabulary ? [vocabulary] : [] }] : [
    { title: plan.miniTest ? "Mini test Listening" : `Luyện nghe Part ${plan.listening.join(" + ")}`, detail: plan.miniTest ? "Chọn câu hỏi đã lưu trong Part 1–4" : "35–45 phút · Nghe lại và đối chiếu transcript", icon: Headphones, packs: listeningPacks },
    { title: plan.miniTest ? "Mini test Reading" : `Luyện đọc Part ${plan.reading.join(" + ")}`, detail: plan.miniTest ? "Chọn câu hỏi đã lưu trong Part 5–7" : "40–50 phút · Chữa câu sai", icon: BookOpen, packs: readingPacks },
    { title: plan.review, detail: review.length ? `${review.length} câu cần ôn lại` : "20–30 phút · Ghi nhớ theo ngữ cảnh", icon: ListChecks, packs: vocabulary ? [vocabulary] : [] },
  ];
  return <div className="page-content today-page"><div className="page-kicker">{plan.day.toUpperCase()} · {new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "long", year: "numeric" }).format(date)}</div><div className="page-title-row"><div><h1>Hôm nay</h1><p>{plan.rest ? "Một nhịp nghỉ để học bền hơn." : "Tập trung vào ba việc quan trọng."}</p></div><span className="date-chip">{localDayKey(date)}</span></div>
    {continuePack && <section className="continue-band"><div><span className="eyebrow">BƯỚC TIẾP THEO</span><h2>{continuePack.title}</h2><p>{domainLabel(continuePack.domain)} · {continuePack.collection_key}</p></div><button className="primary-button" onClick={() => onOpen(continuePack)}>Tiếp tục học <ArrowRight size={17} /></button></section>}
    <section className="today-plan"><div className="section-heading"><h2>Kế hoạch {plan.day}</h2><span>{plan.rest ? "Ôn nhẹ hoặc nghỉ" : "~1,5–2 giờ"}</span></div><div className="task-list">{dayItems.map((item, index) => <div className="task-row" key={item.title}><div className={`task-index task-index-${index}`}>{String(index + 1).padStart(2, "0")}</div><item.icon size={20} /><div className="task-copy"><strong>{item.title}</strong><span>{item.detail}</span>{item.packs.length > 1 && <div className="part-links">{item.packs.map((pack) => <button key={pack.pack_id} onClick={() => onOpen(pack)}>{pack.title} <ChevronRight size={14} /></button>)}</div>}</div>{item.packs.length === 1 ? <button className="row-action" onClick={() => onOpen(item.packs[0])} aria-label={`Mở ${item.title}`}><ChevronRight size={20} /></button> : item.packs.length === 0 ? null : <CheckCircle2 size={18} className="muted" />}</div>)}</div></section>
    <div className="today-lower"><section><div className="section-heading"><h2>Nhịp học trong tuần</h2><span>6 ngày học · Chủ nhật nghỉ</span></div><div className="week-strip">{[1, 2, 3, 4, 5, 6, 0].map((day) => { const offset = (day - date.getDay() + 7) % 7; const actual = new Date(date); actual.setDate(date.getDate() + offset); return <div key={day} className={day === date.getDay() ? "active" : ""}><b>{day === 0 ? "CN" : `T${day + 1}`}</b><span>{day === date.getDay() ? "Hôm nay" : day === 0 ? "Nghỉ" : "Học"}</span></div>; })}</div></section><section><div className="section-heading"><h2>Ưu tiên ôn tiếp</h2><button className="text-link" onClick={() => onNavigate("/review")}>Xem tất cả <ArrowRight size={15} /></button></div>{review.length ? review.slice(0, 3).map((item) => <div className="review-inline" key={item.node_id}><span>{item.title ?? item.node_id}</span><b>{item.mistakes} lần sai</b></div>) : <p className="muted">Chưa có câu sai cần ôn.</p>}</section></div>
    <div className="sr-only">Đã hoàn thành {done.size} danh sách hoặc chủ điểm.</div>
  </div>;
}

function findPartPacks(catalog: Catalog, parts: number[]) { return parts.map((number) => catalog.packs.find((pack) => pack.domain === "toeic_parts" && new RegExp(`^Part ${number}(?:\\b|:)`, "i").test(pack.title))).filter((pack): pack is PackSummary => Boolean(pack)); }

function Library({ catalog, progress, onOpen }: { catalog: Catalog; progress: Progress | null; onOpen: (pack: PackSummary) => void }) {
  const [domain, setDomain] = useState<Domain>("vocabulary");
  const [query, setQuery] = useState("");
  const completed = new Set(progress?.packs.filter((row) => row.status === "completed").map((row) => row.pack_id) ?? []);
  const filtered = useMemo(() => catalog.packs.filter((pack) => pack.domain === domain && `${pack.title} ${pack.collection_key}`.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi"))), [catalog, domain, query]);
  return <div className="page-content"><div className="page-kicker">THƯ VIỆN HỌC LIỆU</div><div className="page-title-row"><div><h1>Học</h1><p>{catalog.packs.length} danh sách và bài học từ release hiện tại.</p></div></div><div className="library-controls"><div className="scroll-tabs" role="tablist">{(["vocabulary", "grammar", "dictation", "toeic_parts"] as Domain[]).map((item) => <button key={item} role="tab" aria-selected={domain === item} className={domain === item ? "active" : ""} onClick={() => setDomain(item)}>{domainLabel(item)}</button>)}</div><label className="search-field"><Search size={18} /><input placeholder="Tìm bài học" value={query} onChange={(event) => setQuery(event.target.value)} /></label></div><div className="lesson-list">{filtered.map((pack, index) => <button className="lesson-row" key={pack.pack_id} onClick={() => onOpen(pack)}><span className="list-number">{String(index + 1).padStart(2, "0")}</span><span className="lesson-row-copy"><strong>{pack.title}</strong><small>{domainLabel(pack.domain)} · {pack.node_count} mục nội dung</small></span>{completed.has(pack.pack_id) && <span className="complete-label"><CheckCircle2 size={16} /> Hoàn thành</span>}<ChevronRight size={19} /></button>)}</div>{filtered.length === 0 && <div className="empty-state">Không tìm thấy bài học phù hợp.</div>}</div>;
}

function Review({ rows, catalog, onOpen, onRefresh }: { rows: ReviewItem[]; catalog: Catalog; onOpen: (pack: PackSummary) => void; onRefresh: () => void }) {
  return <div className="page-content"><div className="page-kicker">CHỮA LỖI</div><div className="page-title-row"><div><h1>Ôn tập</h1><p>{rows.length} mục cần xem lại.</p></div><button className="quiet-button" onClick={onRefresh}>Làm mới</button></div>{rows.length ? <div className="lesson-list">{rows.map((item) => { const pack = catalog.packs.find((entry) => entry.pack_id === item.pack_id); return <button className="lesson-row" key={item.node_id} disabled={!pack} onClick={() => pack && onOpen(pack)}><span className="review-dot" /><span className="lesson-row-copy"><strong>{item.title ?? pack?.title ?? "Câu hỏi"}</strong><small>{pack?.title ?? ""} · sai {item.mistakes} lần</small></span><ChevronRight size={19} /></button>; })}</div> : <div className="empty-state"><CheckCircle2 size={32} /><h2>Chưa có câu sai</h2><p>Câu trả lời chưa đúng sẽ xuất hiện ở đây để bạn ôn lại.</p></div>}</div>;
}

function ProgressPage({ catalog, progress, review }: { catalog: Catalog; progress: Progress | null; review: ReviewItem[] }) {
  const complete = new Set(progress?.packs.filter((row) => row.status === "completed").map((row) => row.pack_id) ?? []);
  const domains = (["vocabulary", "grammar", "dictation", "toeic_parts"] as Domain[]).map((domain) => ({ domain, total: catalog.packs.filter((pack) => pack.domain === domain).length, done: catalog.packs.filter((pack) => pack.domain === domain && complete.has(pack.pack_id)).length }));
  return <div className="page-content"><div className="page-kicker">HÀNH TRÌNH CỦA BẠN</div><div className="page-title-row"><div><h1>Tiến độ</h1><p>Tiến trình riêng của Neon English.</p></div></div><div className="progress-head"><strong>{complete.size}<span> / {catalog.packs.length}</span></strong><span>danh sách và bài học hoàn thành</span></div><div className="progress-domains">{domains.map((item) => <div className="progress-row" key={item.domain}><div><strong>{domainLabel(item.domain)}</strong><span>{item.done}/{item.total}</span></div><div className="progress-track"><div style={{ width: `${item.total ? (item.done / item.total) * 100 : 0}%` }} /></div></div>)}</div><div className="today-lower"><section><div className="section-heading"><h2>Hoạt động học</h2></div><p>{progress?.totals.find((row) => row.status === "completed")?.count ?? 0} mục hoàn thành</p><p>{progress?.totals.find((row) => row.status === "started")?.count ?? 0} mục đã bắt đầu</p></section><section><div className="section-heading"><h2>Hàng đợi ôn</h2></div><p>{review.length} mục đang chờ chữa lỗi</p></section></div></div>;
}

function domainLabel(domain: Domain) { return ({ vocabulary: "Từ vựng", grammar: "Ngữ pháp", dictation: "Nghe chép chính tả", toeic_parts: "TOEIC Part 1–7" })[domain]; }
