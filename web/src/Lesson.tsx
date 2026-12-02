import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Headphones, RotateCcw, Volume2 } from "lucide-react";
import { api, mediaUrl, type PackSummary } from "./api";
import { hintText, maskedTranscript, normalizedAnswer, partContextHtml, promptOnly, safeRichHtml, shuffled } from "./content";
import type { AssetRef, ChoiceProblem, DictationPack, Flashcard, GrammarPack, GrammarProblem, MatchingProblem, PartActivity, PartPack, PartProblem, PartQuestion, VocabularyPack, WordEntry, WrittenProblem } from "./models";

type Emit = (pointer: string, type: "started" | "answer" | "completed" | "reviewed", payload?: Record<string, unknown>) => void;
const VOCAB_MODES = [
  ["flashcards", "Flashcards"], ["choice_blank", "Trắc nghiệm"], ["matching_pairs", "Ghép cặp"],
  ["listening_words", "Nghe từ"], ["written_blank", "Điền từ"], ["dictation_words", "Nghe chép từ"],
] as const;

export function Lesson({ pack, onBack }: { pack: PackSummary; onBack: () => void }) {
  const [data, setData] = useState<unknown>(null);
  const [nodeMap, setNodeMap] = useState<Map<string, string>>(new Map());
  const [progress, setProgress] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.pack(pack.domain, pack.collection_key), api.nodes(pack.domain, pack.collection_key), api.packProgress(pack.domain, pack.collection_key)])
      .then(([payload, nodes, saved]) => {
        if (!active) return;
        setData(payload);
        setNodeMap(nodes);
        setProgress(new Map(saved.rows.map((row) => [row.payload_locator, row.status])));
        setLoading(false);
      })
      .catch((error) => { if (active) { setMessage(error.message); setLoading(false); } });
    return () => { active = false; };
  }, [pack.domain, pack.collection_key]);

  const emit: Emit = (pointer, type, payload = {}) => {
    let current = pointer;
    while (!nodeMap.has(current) && current.includes("/")) current = current.slice(0, current.lastIndexOf("/")) || "/";
    const nodeId = nodeMap.get(current) ?? nodeMap.get("/");
    if (!nodeId) { setMessage("Chưa tìm thấy mã nội dung để lưu tiến độ."); return; }
    api.event(nodeId, type, payload).then(() => {
      setProgress((previous) => new Map(previous).set(current, type === "completed" ? "completed" : "started"));
    }).catch((error) => setMessage(error.message === "network_unavailable" ? "Mất kết nối. Bài làm chưa được lưu." : "Không lưu được tiến độ, hãy thử lại."));
  };

  return <section className="lesson-shell">
    <div className="lesson-topline"><button className="icon-text" onClick={onBack}><ArrowLeft size={18} /> Thư viện</button><span className="eyebrow">{domainName(pack.domain)} · {pack.collection_key}</span></div>
    <div className="lesson-heading"><div><h1>{pack.title}</h1><p>{domainDescription(pack.domain)}</p></div><button className="quiet-button" onClick={() => emit("/", "completed")}><CheckCircle2 size={17} /> Đánh dấu hoàn thành</button></div>
    {message && <div className="inline-alert" role="status">{message}<button onClick={() => setMessage("")} aria-label="Đóng">×</button></div>}
    {loading && <div className="loading-state">Đang tải bài học...</div>}
    {!loading && Boolean(data) && pack.domain === "vocabulary" && <VocabularyLesson data={data as VocabularyPack} emit={emit} progress={progress} />}
    {!loading && Boolean(data) && pack.domain === "grammar" && <GrammarLesson data={data as GrammarPack} emit={emit} />}
    {!loading && Boolean(data) && pack.domain === "dictation" && <DictationLesson data={data as DictationPack} emit={emit} />}
    {!loading && Boolean(data) && pack.domain === "toeic_parts" && <PartLesson data={data as PartPack} emit={emit} />}
  </section>;
}

function VocabularyLesson({ data, emit, progress }: { data: VocabularyPack; emit: Emit; progress: Map<string, string> }) {
  const [mode, setMode] = useState<(typeof VOCAB_MODES)[number][0]>("flashcards");
  const [index, setIndex] = useState(0);
  const items = useMemo(() => {
    if (mode === "flashcards") return data.theory.flashcards;
    if (mode === "listening_words" || mode === "dictation_words") return data.practice[mode]?.problems.flatMap((problem) => problem.entries) ?? [];
    return data.practice[mode]?.problems ?? [];
  }, [data, mode]);
  const item = items[index];
  const pointer = mode === "flashcards" ? `/theory/flashcards/${index}` : mode === "listening_words" || mode === "dictation_words" ? `/practice/${mode}/problems/0/entries/${index}` : `/practice/${mode}/problems/${index}`;
  const changeMode = (next: typeof mode) => { setMode(next); setIndex(0); };
  const next = () => { if (index < items.length - 1) setIndex(index + 1); else emit("/", "completed", { mode }); };
  return <>
    <div className="scroll-tabs" role="tablist" aria-label="Dạng học từ vựng">{VOCAB_MODES.map(([key, label]) => <button key={key} role="tab" aria-selected={mode === key} className={mode === key ? "active" : ""} onClick={() => changeMode(key)}>{label}</button>)}</div>
    <div className="exercise-counter"><span>{mode === "flashcards" ? "Lý thuyết" : "Luyện tập"}</span><span>{Math.min(index + 1, items.length)} / {items.length}</span></div>
    {item ? <div key={`${mode}-${index}`} className="exercise-surface">
      {mode === "flashcards" && <FlashcardView card={item as Flashcard} completed={progress.get(pointer) === "completed"} onLearned={() => { emit(pointer, "completed"); next(); }} />}
      {mode === "choice_blank" && <ChoiceView problem={item as ChoiceProblem} onAnswer={(correct, answer) => emit(pointer, "answer", { correct, answer, mode })} />}
      {mode === "matching_pairs" && <MatchingView problem={item as MatchingProblem} onAnswer={(correct) => emit(pointer, "answer", { correct, mode })} />}
      {mode === "written_blank" && <WrittenView problem={item as WrittenProblem} onAnswer={(correct, answer) => emit(pointer, "answer", { correct, answer, mode })} />}
      {(mode === "listening_words" || mode === "dictation_words") && <WordAudioView entry={item as WordEntry} mode={mode} onAnswer={(correct, answer) => emit(pointer, "answer", { correct, answer, mode })} />}
    </div> : <div className="empty-state">Dạng bài này chưa có nội dung trong danh sách.</div>}
    {items.length > 0 && <div className="exercise-nav"><button className="quiet-button" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft size={17} /> Trước</button><button className="primary-button" onClick={next}>{index === items.length - 1 ? "Hoàn tất danh sách" : "Tiếp theo"} <ArrowRight size={17} /></button></div>}
  </>;
}

function FlashcardView({ card, completed, onLearned }: { card: Flashcard; completed: boolean; onLearned: () => void }) {
  const [flipped, setFlipped] = useState(false);
  return <div className="flashcard-layout">
    {card.image_refs?.[0]?.asset_id && <img className="flashcard-image" src={mediaUrl(card.image_refs[0])} alt={card.word} />}
    <div className="flashcard-body">
      <div className="eyebrow">TỪ VỰNG · {card.pos ?? ""}</div>
      <div className="word-line"><h2>{card.word}</h2><AudioButton refData={card.audio_refs?.[0]} /></div>
      <p className="ipa">{card.ipa}</p>
      {flipped ? <div className="definition-block"><strong>{card.definition_vi}</strong><p>{card.definition_en}</p>{card.examples?.map((example, index) => <div className="example" key={index}><em>{example.sentence.replaceAll("[", "").replaceAll("]", "")}</em><span>{example.translation_vi}</span></div>)}</div> : <button className="reveal-button" onClick={() => setFlipped(true)}>Lật thẻ xem nghĩa <ArrowRight size={17} /></button>}
      {flipped && <button className="quiet-button" onClick={onLearned}><Check size={17} /> {completed ? "Đã học" : "Đánh dấu đã học"}</button>}
    </div>
  </div>;
}

function ChoiceView({ problem, onAnswer }: { problem: ChoiceProblem; onAnswer: (correct: boolean, answer: string) => void }) {
  const [selected, setSelected] = useState("");
  const [checked, setChecked] = useState(false);
  const answer = problem.answer_key?.label ?? problem.options?.find((option) => option.correct)?.label ?? "";
  return <div className="question-body"><span className="eyebrow">CHỌN ĐÁP ÁN</span><h2>{problem.sentence?.trim() || "Từ nào phù hợp với định nghĩa này?"}</h2><p className="question-hint">{hintText(problem.hint)}</p>
    <div className="options">{problem.options?.map((option) => <button key={option.label} className={`option ${selected === option.label ? "selected" : ""} ${checked && option.label === answer ? "correct" : ""} ${checked && selected === option.label && selected !== answer ? "incorrect" : ""}`} onClick={() => { if (!checked) setSelected(option.label); }}><span className="option-letter">{option.label}</span><span>{option.term ?? option.text}{option.description_vi ? <small>{option.description_vi}</small> : null}</span></button>)}</div>
    {!checked ? <button className="primary-button" disabled={!selected} onClick={() => { setChecked(true); onAnswer(selected === answer, selected); }}>Kiểm tra</button> : <div className="feedback" role="status"><strong>{selected === answer ? "Chính xác" : `Đáp án đúng: ${answer}`}</strong>{problem.answer_key?.explanation_vi && <span>{problem.answer_key.explanation_vi}</span>}</div>}
  </div>;
}

function MatchingView({ problem, onAnswer }: { problem: MatchingProblem; onAnswer: (correct: boolean) => void }) {
  const [left, setLeft] = useState<number | null>(null);
  const [matches, setMatches] = useState<Record<number, number>>({});
  const [wrong, setWrong] = useState(false);
  const right = useMemo(() => shuffled(problem.pairs, problem.index * 7919), [problem]);
  const chooseRight = (index: number) => {
    if (left === null || Object.values(matches).includes(index)) return;
    if (left === index) {
      const updated = { ...matches, [left]: index };
      setMatches(updated); setWrong(false); setLeft(null);
      if (Object.keys(updated).length === problem.pairs.length) onAnswer(true);
    } else { setWrong(true); onAnswer(false); }
  };
  return <div className="matching-body"><span className="eyebrow">GHÉP CẶP</span><h2>Nối nghĩa với từ tương ứng</h2><p className="muted">{Object.keys(matches).length}/{problem.pairs.length} cặp đúng</p><div className="matching-columns"><div>{problem.pairs.map((pair) => <button key={pair.index} disabled={matches[pair.index] !== undefined} onClick={() => { setLeft(pair.index); setWrong(false); }} className={`match-tile ${left === pair.index ? "selected" : ""} ${matches[pair.index] !== undefined ? "matched" : ""}`}><b>{pair.left.label}</b><span>{pair.left.value}</span></button>)}</div><div>{right.map((pair) => <button key={pair.index} disabled={Object.values(matches).includes(pair.index)} onClick={() => chooseRight(pair.index)} className={`match-tile ${Object.values(matches).includes(pair.index) ? "matched" : ""}`}><b>{pair.right.label}</b><span>{pair.right.value}</span></button>)}</div></div>{wrong && <p className="error-text">Chưa đúng, thử cặp khác nhé.</p>}{Object.keys(matches).length === problem.pairs.length && <div className="feedback"><CheckCircle2 size={18} /> Hoàn thành bộ ghép cặp</div>}</div>;
}

function WrittenView({ problem, onAnswer }: { problem: WrittenProblem; onAnswer: (correct: boolean, answer: string) => void }) {
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(false);
  const correct = normalizedAnswer(value) === normalizedAnswer(problem.answer_key?.answer ?? "");
  return <div className="question-body"><span className="eyebrow">ĐIỀN TỪ</span><h2>{problem.sentence?.trim() || "Điền từ phù hợp"}</h2><p className="question-hint">{hintText(problem.hint)}</p><label className="field-label" htmlFor="written-answer">Đáp án của bạn</label><input id="written-answer" className="answer-input" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" onKeyDown={(event) => { if (event.key === "Enter" && value && !checked) { setChecked(true); onAnswer(correct, value); } }} />
    {!checked ? <button className="primary-button" disabled={!value.trim()} onClick={() => { setChecked(true); onAnswer(correct, value); }}>Kiểm tra</button> : <div className="feedback"><strong>{correct ? "Chính xác" : `Đáp án: ${problem.answer_key?.answer ?? ""}`}</strong><span>{problem.answer_key?.explanation_vi}</span></div>}
  </div>;
}

function WordAudioView({ entry, mode, onAnswer }: { entry: WordEntry; mode: string; onAnswer: (correct: boolean, answer: string) => void }) {
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(false);
  const word = entry.word ?? entry.term ?? "";
  const correct = normalizedAnswer(value) === normalizedAnswer(word);
  return <div className="question-body"><span className="eyebrow">{mode === "dictation_words" ? "NGHE CHÉP TỪ" : "NGHE TỪ"}</span><h2>Nghe và viết lại từ</h2><AudioButton refData={entry.audio_refs?.[0]} large /><p className="question-hint">{entry.meaning_vi ?? entry.definition_vi ?? entry.definition_en}</p><input className="answer-input" aria-label="Từ bạn nghe được" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />
    {!checked ? <button className="primary-button" disabled={!value.trim()} onClick={() => { setChecked(true); onAnswer(correct, value); }}>Kiểm tra</button> : <div className="feedback"><strong>{correct ? "Chính xác" : `Từ đúng: ${word}`}</strong><span>{entry.pronunciation}</span></div>}
  </div>;
}

function GrammarLesson({ data, emit }: { data: GrammarPack; emit: Emit }) {
  const [tab, setTab] = useState("theory");
  const [activity, setActivity] = useState(0);
  const [problem, setProblem] = useState(0);
  const current = data.practice[activity]?.problems[problem];
  return <><div className="scroll-tabs" role="tablist"><button className={tab === "theory" ? "active" : ""} onClick={() => setTab("theory")}>Lý thuyết</button><button className={tab === "practice" ? "active" : ""} onClick={() => setTab("practice")}>Luyện tập ({data.practice.reduce((total, item) => total + item.problems.length, 0)})</button></div>
    {tab === "theory" ? data.theory.map((item, index) => <article className="rich-content" key={index}><h2>{item.title}</h2><div dangerouslySetInnerHTML={{ __html: safeRichHtml(item.theory_html ?? "", item.image_refs) }} /></article>) : <div className="practice-area"><div className="activity-select"><label htmlFor="grammar-activity">Bài tập</label><select id="grammar-activity" value={activity} onChange={(event) => { setActivity(Number(event.target.value)); setProblem(0); }}>{data.practice.map((item, index) => <option key={index} value={index}>{item.title}</option>)}</select></div>{current ? <div key={`${activity}-${problem}`} className="exercise-surface"><GenericQuestion problem={current} onAnswer={(correct, answer) => emit(`/practice/${activity}/problems/${problem}`, "answer", { correct, answer })} /></div> : <div className="empty-state">Chủ điểm này chưa có bài tập trắc nghiệm.</div>}<ExercisePager index={problem} total={data.practice[activity]?.problems.length ?? 0} setIndex={setProblem} /></div>}
  </>;
}

function DictationLesson({ data, emit }: { data: DictationPack; emit: Emit }) {
  const [activityIndex, setActivityIndex] = useState(0);
  const [problemIndex, setProblemIndex] = useState(0);
  const [mode, setMode] = useState<"normal" | "hard" | "sentence">("normal");
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState(false);
  const activity = data.activities[activityIndex];
  const problem = activity?.problems[problemIndex];
  const transcript = problem?.transcript?.map((line) => line.english).join(" ") || problem?.answer_text || "";
  const mask = useMemo(() => maskedTranscript(transcript, mode === "normal" ? 0.82 : 0.94, problemIndex + 1), [transcript, mode, problemIndex]);
  const expected = mode === "sentence" ? transcript : mask.answers.join(" ");
  const correct = normalizedAnswer(value) === normalizedAnswer(expected);
  const reset = () => { setValue(""); setChecked(false); };
  return <><div className="activity-select"><label htmlFor="dictation-activity">Phần học</label><select id="dictation-activity" value={activityIndex} onChange={(event) => { setActivityIndex(Number(event.target.value)); setProblemIndex(0); reset(); }}>{data.activities.map((item, index) => <option key={item.activity_id} value={index}>{item.title.replaceAll("\n", " ")}</option>)}</select></div><div className="scroll-tabs" role="tablist"><button className={mode === "normal" ? "active" : ""} onClick={() => { setMode("normal"); reset(); }}>NORMAL</button><button className={mode === "hard" ? "active" : ""} onClick={() => { setMode("hard"); reset(); }}>HARD</button><button className={mode === "sentence" ? "active" : ""} onClick={() => { setMode("sentence"); reset(); }}>Chép cả câu</button></div>
    {problem ? <div className="exercise-surface question-body"><span className="eyebrow">NGHE CHÉP · {problemIndex + 1}/{activity.problems.length}</span><h2>{problem.title}</h2><AudioButton refData={problem.audio_refs?.[0]} large />{problem.image_refs?.[0]?.asset_id && <img className="problem-image" src={mediaUrl(problem.image_refs[0])} alt="Minh họa bài nghe" />}{mode !== "sentence" && <p className="dictation-text">{mask.display}</p>}<label className="field-label" htmlFor="dictation-input">{mode === "sentence" ? "Chép lại nội dung nghe được" : "Viết các từ còn thiếu theo thứ tự"}</label><textarea id="dictation-input" className="answer-input" rows={4} value={value} onChange={(event) => setValue(event.target.value)} spellCheck={false} />{!checked ? <button className="primary-button" disabled={!value.trim()} onClick={() => { setChecked(true); emit(`/activities/${activityIndex}/problems/${problemIndex}`, "answer", { correct, answer: value, mode }); }}>Kiểm tra</button> : <div className="feedback"><strong>{correct ? "Chính xác" : "Đối chiếu transcript"}</strong><span>{transcript}</span>{problem.transcript?.some((line) => line.vietnamese) && <span>{problem.transcript?.map((line) => line.vietnamese).join(" ")}</span>}</div>}</div> : <div className="empty-state">Không có câu nghe chép trong phần này.</div>}
    <ExercisePager index={problemIndex} total={activity?.problems.length ?? 0} setIndex={(next) => { setProblemIndex(next); reset(); }} />
  </>;
}

function PartLesson({ data, emit }: { data: PartPack; emit: Emit }) {
  const [lessonIndex, setLessonIndex] = useState(0);
  const [activityIndex, setActivityIndex] = useState(0);
  const [problemIndex, setProblemIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const lesson = data.lessons[lessonIndex];
  const activity = lesson?.activities[activityIndex];
  const problem = activity?.problems?.[problemIndex];
  const question = problem?.questions?.[questionIndex];
  const changeLesson = (next: number) => { setLessonIndex(next); setActivityIndex(0); setProblemIndex(0); setQuestionIndex(0); };
  const changeActivity = (next: number) => { setActivityIndex(next); setProblemIndex(0); setQuestionIndex(0); };
  return <><div className="activity-select"><label htmlFor="part-lesson">Bài học</label><select id="part-lesson" value={lessonIndex} onChange={(event) => changeLesson(Number(event.target.value))}>{data.lessons.map((item, index) => <option key={index} value={index}>{item.lesson_index}. {item.title}</option>)}</select></div><div className="scroll-tabs" role="tablist">{lesson?.activities.map((item, index) => <button key={item.activity_id} className={index === activityIndex ? "active" : ""} onClick={() => changeActivity(index)}>{item.title.replaceAll("\n", " ")}</button>)}</div>
    {activity?.type === "theory" ? <article className="rich-content"><h2>{activity.title}</h2><div dangerouslySetInnerHTML={{ __html: safeRichHtml(activity.content?.content_html ?? "", activity.content?.image_refs) }} /></article> : problem ? <div className="exercise-surface"><PartProblemView key={`${lessonIndex}-${activityIndex}-${problemIndex}-${questionIndex}`} problem={problem} question={question} onAnswer={(correct, answer) => emit(`/lessons/${lessonIndex}/activities/${activityIndex}/problems/${problemIndex}/questions/${questionIndex}`, "answer", { correct, answer })} /><div className="question-subnav">{(problem.questions?.length ?? 0) > 1 && <ExercisePager index={questionIndex} total={problem.questions?.length ?? 0} setIndex={setQuestionIndex} />}</div></div> : <div className="empty-state">Nội dung bài tập chưa có câu hỏi hiển thị.</div>}
    {activity?.type !== "theory" && <ExercisePager index={problemIndex} total={activity?.problems?.length ?? 0} setIndex={(next) => { setProblemIndex(next); setQuestionIndex(0); }} />}
  </>;
}

function PartProblemView({ problem, question, onAnswer }: { problem: PartProblem; question?: PartQuestion; onAnswer: (correct: boolean, answer: string) => void }) {
  const images = problem.media_refs?.filter((ref) => ref.asset_type === "image") ?? [];
  const audios = problem.media_refs?.filter((ref) => ref.asset_type === "audio") ?? [];
  const context = useMemo(() => partContextHtml(problem.source_html, problem.media_refs), [problem]);
  const hasMedia = Boolean(context || images.length || audios.length);
  return <div className={`part-question ${hasMedia ? "has-media" : ""}`}>{hasMedia && <div className="part-media">{context ? <div className="part-context" dangerouslySetInnerHTML={{ __html: context }} /> : images.map((image, index) => <img className="problem-image" src={mediaUrl(image)} alt={`Hình câu hỏi ${index + 1}`} key={image.asset_id ?? index} />)}{audios.map((audio, index) => <AudioButton refData={audio} large key={audio.asset_id ?? index} />)}</div>}{question ? <GenericQuestion problem={{ question_text: question.question_text, options: question.options, answer_key: { label: question.correct }, qnum: question.qnum }} onAnswer={onAnswer} /> : <div className="question-body"><h2>Câu hỏi</h2><p>{promptOnly(problem.visible_text)}</p>{Boolean(problem.data) && <details><summary>Thông tin câu hỏi</summary><pre>{JSON.stringify(problem.data, null, 2)}</pre></details>}</div>}</div>;
}

function GenericQuestion({ problem, onAnswer }: { problem: GrammarProblem; onAnswer: (correct: boolean, answer: string) => void }) {
  const [selected, setSelected] = useState("");
  const [checked, setChecked] = useState(false);
  const answer = problem.answer_key?.label ?? "";
  const source = problem.question_text ?? "";
  return <div className="question-body"><span className="eyebrow">CÂU {problem.qnum ?? problem.index ?? ""}</span><h2>{promptOnly(source) || "Chọn đáp án đúng"}</h2><div className="options">{problem.options?.map((option) => <button key={option.label} className={`option ${selected === option.label ? "selected" : ""} ${checked && option.label === answer ? "correct" : ""} ${checked && selected === option.label && selected !== answer ? "incorrect" : ""}`} onClick={() => { if (!checked) setSelected(option.label); }}><span className="option-letter">{option.label}</span><span>{option.text}</span></button>)}</div>{!checked ? <button className="primary-button" disabled={!selected} onClick={() => { setChecked(true); onAnswer(selected === answer, selected); }}>Kiểm tra</button> : <div className="feedback"><strong>{selected === answer ? "Chính xác" : `Đáp án đúng: ${answer}`}</strong>{source.includes("Giải thích đáp án") && <span>{source.slice(source.indexOf("Giải thích đáp án") + "Giải thích đáp án".length).trim()}</span>}</div>}</div>;
}

function AudioButton({ refData, large = false }: { refData?: AssetRef; large?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const url = mediaUrl(refData);
  if (!url) return <span className="muted">Không có audio</span>;
  return <div className={`audio-control ${large ? "large" : ""}`}><button type="button" aria-label="Phát âm thanh" onClick={(event) => { const audio = event.currentTarget.parentElement?.querySelector("audio"); if (!audio) return; if (audio.paused) audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false)); else { audio.pause(); setPlaying(false); } }}><Headphones size={large ? 21 : 18} /> {large ? (playing ? "Tạm dừng" : "Nghe audio") : null}</button><audio src={url} preload="none" controls={large} onEnded={() => setPlaying(false)} /></div>;
}

function ExercisePager({ index, total, setIndex }: { index: number; total: number; setIndex: (next: number) => void }) {
  if (total <= 1) return null;
  return <div className="exercise-nav"><button className="quiet-button" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft size={17} /> Trước</button><span>{index + 1} / {total}</span><button className="quiet-button" disabled={index >= total - 1} onClick={() => setIndex(index + 1)}>Tiếp <ArrowRight size={17} /></button></div>;
}

function domainName(domain: PackSummary["domain"]) { return ({ vocabulary: "Từ vựng", grammar: "Ngữ pháp", dictation: "Nghe chép", toeic_parts: "TOEIC Part 1–7" })[domain]; }
function domainDescription(domain: PackSummary["domain"]) { return ({ vocabulary: "Học từ trong ngữ cảnh, rồi luyện đủ sáu dạng bài.", grammar: "Lý thuyết và bài tập theo chủ điểm.", dictation: "Nghe, điền từ và chép cả câu.", toeic_parts: "Lý thuyết và câu hỏi thực hành theo từng Part." })[domain]; }
