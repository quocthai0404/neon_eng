export type AssetRef = { asset_id?: string; source_url?: string; asset_type?: string };
export type Flashcard = {
  index: number; word: string; pos?: string; ipa?: string; definition_vi?: string; definition_en?: string;
  examples?: { sentence: string; translation_vi?: string }[]; image_refs?: AssetRef[]; audio_refs?: AssetRef[];
};
export type ChoiceProblem = {
  index: number; sentence?: string; hint?: string | string[]; options?: { label: string; term?: string; text?: string; description_vi?: string; correct?: boolean }[];
  answer_key?: { label?: string; term?: string; answer?: string; explanation_vi?: string };
};
export type MatchingProblem = { index: number; pairs: { index: number; left: { label: string; value: string }; right: { label: string; value: string } }[] };
export type WrittenProblem = { index: number; sentence?: string; hint?: string; answer_key?: { answer: string; explanation_vi?: string } };
export type WordEntry = { index: number; word?: string; term?: string; meaning_vi?: string; definition_vi?: string; definition_en?: string; pronunciation?: string; audio_refs?: AssetRef[]; image_refs?: AssetRef[] };
export type VocabularyPack = {
  list_number: number; title: string; theory: { flashcards: Flashcard[] };
  practice: {
    choice_blank: { problems: ChoiceProblem[] };
    matching_pairs: { problems: MatchingProblem[] };
    listening_words: { problems: { entries: WordEntry[] }[] };
    written_blank: { problems: WrittenProblem[] };
    dictation_words: { problems: { entries: WordEntry[] }[] };
  };
};
export type GrammarProblem = { index?: number; problem_id?: string; question_text?: string; qnum?: string; options?: { label: string; text: string }[]; answer_key?: { label?: string; answer?: string }; explanation_vi?: string };
export type GrammarPack = { topic_index: number; title: string; theory: { title: string; theory_html?: string; image_refs?: AssetRef[] }[]; practice: { title: string; problems: GrammarProblem[] }[] };
export type DictationProblem = { problem_id: string; title?: string; transcript?: { english: string; vietnamese?: string; time_ms?: number }[]; answer_text?: string; audio_refs?: AssetRef[]; image_refs?: AssetRef[] };
export type DictationPack = { lesson_index: number; title: string; activities: { activity_id: string; title: string; problems: DictationProblem[] }[] };
export type PartQuestion = { index?: number; qnum?: string; correct?: string; question_text?: string; options?: { label: string; text: string }[] };
export type PartProblem = { problem_id: string; questions?: PartQuestion[]; audio_urls?: string[]; image_urls?: string[]; media_refs?: AssetRef[]; source_html?: string; visible_text?: string; data?: unknown };
export type PartActivity = { activity_id: string; title: string; type: string; content?: { content_html?: string; image_refs?: AssetRef[] }; problems?: PartProblem[] };
export type PartPack = { unit_id: string; title: string; lessons: { lesson_index: number; title: string; activities: PartActivity[] }[] };
