"use client";

import { useEffect, useState } from "react";
import { loadSettings } from "./clientSettings";

/**
 * Язык интерфейса (ru | en): хранится в настройках, переведены ключевые
 * экраны (библиотека, создание проекта, программа, настройки). Тренировки
 * пока русскоязычные — переводятся по мере надобности.
 */

export type UiLang = "ru" | "en";

const DICT = {
  // библиотека
  "library.title": { ru: "Библиотека", en: "Library" },
  "library.subtitle": {
    ru: "Каждый проект — своя книга, программа и словарь.",
    en: "Each project has its own book, curriculum and vocabulary.",
  },
  "library.new": { ru: "Новый проект", en: "New project" },
  "library.newHint": {
    ru: "загрузи книгу — соберу программу",
    en: "upload a book — I'll build a curriculum",
  },
  "library.opening": { ru: "Открываю…", en: "Opening…" },
  "library.progress": { ru: "пройдено {done} из {total}", en: "{done} of {total} done" },
  "library.loading": { ru: "Открываю библиотеку…", en: "Opening the library…" },
  "library.error": { ru: "Не удалось загрузить библиотеку.", en: "Failed to load the library." },
  "common.retry": { ru: "Попробовать ещё раз", en: "Try again" },
  "common.settings": { ru: "Настройки", en: "Settings" },
  "common.toLibrary": { ru: "← Библиотека", en: "← Library" },

  // создание проекта
  "new.title": { ru: "Новый проект", en: "New project" },
  "new.whichLang": { ru: "Какой язык учим", en: "Language to learn" },
  "new.teaching": { ru: "Уроки и объяснения", en: "Lessons and explanations" },
  "new.teachingRu": { ru: "на русском", en: "in Russian" },
  "new.teachingEn": { ru: "in English", en: "in English" },
  "new.projectTitle": {
    ru: "Название проекта (можно оставить пустым — возьму из файла)",
    en: "Project title (leave empty to use the file name)",
  },
  "new.titlePlaceholder": { ru: "Испанский с нуля…", en: "Spanish from scratch…" },
  "new.uploadHint": {
    ru: "Загрузи PDF учебников (язык изложения любой — разберусь) — я построю программу занятий по всем сразу.",
    en: "Upload textbook PDFs (any language of instruction) — I'll build one curriculum from all of them.",
  },
  "new.close": { ru: "Закрыть", en: "Close" },
  "new.resume": { ru: "Продолжить", en: "Resume" },

  // программа
  "program.daily": { ru: "⚡ Тренировка дня", en: "⚡ Daily training" },
  "program.dailyHint": {
    ru: "микс повторов, ошибок и упражнений →",
    en: "mix of reviews, mistakes and drills →",
  },
  "program.marathon": { ru: "🔥 Марафон", en: "🔥 Marathon" },
  "program.marathonHint": {
    ru: "бесконечная линия по пройденным темам →",
    en: "endless line over completed topics →",
  },
  "program.cards": { ru: "🃏 Карточки", en: "🃏 Flashcards" },
  "program.cardsHint": {
    ru: "колоды по темам, импорт из PDF →",
    en: "decks by topic, PDF import →",
  },
  "program.grammar": { ru: "🔢 Числа и грамматика", en: "🔢 Numbers & grammar" },
  "program.grammarHint": {
    ru: "числа, вопросы, окончания →",
    en: "numbers, questions, endings →",
  },
  "program.trainings": { ru: "Тренировки", en: "Trainings" },
  "program.modes": { ru: "13 режимов", en: "13 modes" },
  "program.mistakes": { ru: "Ошибки", en: "Mistakes" },
  "program.words": { ru: "Слова", en: "Words" },
  "program.addBook": { ru: "+ Добавить книгу", en: "+ Add a book" },

  // настройки
  "settings.uiLang": { ru: "Язык интерфейса", en: "Interface language" },
  "settings.uiLangHint": {
    ru: "переведены главные экраны; тренировки пока по-русски",
    en: "main screens are translated; trainers are still in Russian",
  },
} as const;

export type UiKey = keyof typeof DICT;

export function translate(key: UiKey, lang: UiLang, vars?: Record<string, string | number>): string {
  let text: string = DICT[key][lang];
  for (const [name, value] of Object.entries(vars ?? {})) {
    text = text.replace(`{${name}}`, String(value));
  }
  return text;
}

/** Хук перевода: язык подтягивается из настроек после гидрации. */
export function useT(): { lang: UiLang; t: (key: UiKey, vars?: Record<string, string | number>) => string } {
  const [lang, setLang] = useState<UiLang>("ru");
  useEffect(() => {
    // localStorage — только на клиенте
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLang(loadSettings().uiLang);
  }, []);
  return { lang, t: (key, vars) => translate(key, lang, vars) };
}
