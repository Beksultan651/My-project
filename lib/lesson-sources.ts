type LessonSource = { sourceUrl: string; publisher: string; lastReviewed: string };

const entry = (sourceUrl: string, publisher = "Fingramota.kz"): LessonSource => ({
  sourceUrl,
  publisher,
  lastReviewed: "2026-11-28",
});

const budget = entry("https://www.fingramota.kz/kk/post/otbasyly-byudzhet");
const plan = entry("https://www.fingramota.kz/kk/post/1-saba-shyystar-men-kiristerdi-zhosparlau-bl-arzhyly-tabysty-negizi");
const fraud = entry("https://www.gov.kz/org/ardfm/press/news/details/1254714", "gov.kz");

export const lessonSources: Readonly<Partial<Record<string, LessonSource>>> = {
  "lesson-1": budget,
  "lesson-2": entry("https://fingramota.kz/kk/post/otbasyly-arzhyny-zhosparlau-fingramotakz-ti-keesteri"),
  "lesson-3": plan,
  "lesson-4": budget,
  "lesson-5": budget,
  "lesson-6": fraud,
  "lesson-7": plan,
  "lesson-8": plan,
  "lesson-9": entry("https://stat.gov.kz/industries/economy/prices/publications/520094/", "stat.gov.kz"),
  "lesson-10": fraud,
};
