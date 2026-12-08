import type { Prisma, PrismaClient, StudySampleKind } from "./generated/prisma/client.ts";

type Text = { kk: string; ru: string; en: string };
const text = (kk: string, ru: string, en: string): Text => ({ kk, ru, en });
const tasks = [
  text("Апталық шығынды санатқа бөліңіз.", "Распределите расходы недели по категориям.", "Group a week of spending by category."),
  text("Кітапқа 12 000 ₸ жинауды төрт аптаға жоспарлаңыз.", "Распланируйте накопление 12 000 ₸ на книгу за четыре недели.", "Plan to save ₸12,000 for a book in four weeks."),
  text("Жоспарланған және нақты шығынды салыстырыңыз.", "Сравните плановые и фактические расходы.", "Compare planned and actual spending."),
  text("Тұрақты және өзгермелі төлемдерді ажыратыңыз.", "Разделите постоянные и переменные платежи.", "Separate fixed and variable payments."),
  text("Апталық жолақыдан айлық шығынды есептеңіз.", "Оцените месячные расходы на проезд по недельным.", "Estimate monthly transport costs from a week's spending."),
  text("Күтпеген шығын қорының мақсатын белгілеңіз.", "Определите цель для резерва на неожиданные расходы.", "Set a target for unexpected expenses."),
  text("Екі дүкендегі бірлік бағасын салыстырыңыз.", "Сравните цену единицы товара в двух магазинах.", "Compare the unit price at two stores."),
  text("Тұрақты жазылымның жылдық құнын есептеңіз.", "Рассчитайте годовую стоимость подписки.", "Calculate a subscription's annual cost."),
  text("Қажетті және кейінге қалатын шығындарды бөліңіз.", "Разделите необходимое и то, что можно отложить.", "Separate essentials from purchases that can wait."),
  text("Апта соңында бюджет жоспарын жаңартыңыз.", "Обновите план бюджета в конце недели.", "Update the budget plan at the end of the week."),
];
const messages = [
  text("Тәлімгер · Көлік шығынына жаңа шек есептеңіз.", "Наставник · Пересчитайте лимит на транспорт.", "Mentor · Recalculate the transport limit."),
  text("Оқушы · Тамақ пен жолақыны бөлек жазамын.", "Ученик · Запишу питание и проезд отдельно.", "Student · I'll record meals and transport separately."),
  text("Тәлімгер · Кітапқа жинау мақсатын аптаға бөліңіз.", "Наставник · Разбейте цель накопления на книгу по неделям.", "Mentor · Divide the savings goal for the book into weeks."),
  text("Оқушы · Аптасына 3 000 ₸ жоспарладым.", "Ученик · Запланировал по 3 000 ₸ в неделю.", "Student · I planned ₸3,000 per week."),
  text("Тәлімгер · Қай санат жоспардан асты?", "Наставник · Какая категория вышла за план?", "Mentor · Which category went over budget?"),
  text("Оқушы · Тамаққа 500 ₸ артық жұмсалды.", "Ученик · На еду ушло на 500 ₸ больше.", "Student · Food cost ₸500 more than planned."),
  text("Тәлімгер · Күтпеген шығындарға бөлек жол қосыңыз.", "Наставник · Добавьте строку для непредвиденных расходов.", "Mentor · Add a line for unexpected expenses."),
  text("Оқушы · Резервке 1 500 ₸ қойдым.", "Ученик · Отложил 1 500 ₸ в резерв.", "Student · I set aside ₸1,500 in reserve."),
  text("Тәлімгер · Жазылымның жылдық құнын қараңыз.", "Наставник · Проверьте годовую стоимость подписки.", "Mentor · Check the subscription's yearly cost."),
  text("Оқушы · Жылдық соманы бюджетке қостым.", "Ученик · Добавил годовую сумму в бюджет.", "Student · I added the annual amount to the budget."),
];
const announcements = [
  text("Апта тақырыбы · Теңгерімді бюджет", "Тема недели · Сбалансированный бюджет", "Weekly topic · A balanced budget"),
  text("Қайталау · Кіріс пен шығыс", "Повторение · Доходы и расходы", "Review · Income and expenses"),
  text("Тәжірибе · Бірлік бағасы", "Практика · Цена за единицу", "Practice · Unit prices"),
  text("Талқылау · Күтпеген шығын", "Обсуждение · Непредвиденный расход", "Discussion · An unexpected expense"),
  text("Сабақ · Қаржы мақсаттары", "Урок · Финансовые цели", "Lesson · Financial goals"),
  text("Өзіндік жұмыс · Апталық жоспар", "Самостоятельная работа · План на неделю", "Independent work · Weekly plan"),
  text("Талқылау · Жазылымдардың құны", "Обсуждение · Стоимость подписок", "Discussion · Subscription costs"),
  text("Қайталау · Инфляция", "Повторение · Инфляция", "Review · Inflation"),
  text("Тәжірибе · Виртуалды портфель", "Практика · Виртуальный портфель", "Practice · Virtual portfolio"),
  text("Қорытынды · Келесі айдың жоспары", "Итоги · План на следующий месяц", "Wrap-up · Next month's plan"),
];
const transport = text("Көлік", "Транспорт", "Transport");
const food = text("Тамақ", "Питание", "Food");
const education = text("Оқу", "Учёба", "Study");
const expenses: [Text, Text, number][] = [
  [text("Автобус", "Автобус", "Bus"), transport, 1200],
  [text("Метро", "Метро", "Metro"), transport, 800],
  [text("Жол картасы", "Проездной", "Transit card"), transport, 2000],
  [text("Азық-түлік", "Продукты", "Groceries"), food, 2500],
  [text("Түскі ас", "Обед", "Lunch"), food, 2000],
  [text("Жеміс", "Фрукты", "Fruit"), food, 1200],
  [text("Сусын", "Напиток", "Drink"), food, 800],
  [text("Дәптер", "Тетрадь", "Notebook"), education, 900],
  [text("Кітап", "Книга", "Book"), education, 2000],
  [text("Қалам", "Ручка", "Pen"), education, 600],
];

function rows(kind: StudySampleKind, items: Text[]): Prisma.StudySampleCreateManyInput[] {
  return items.map((item, position) => ({ id: `${kind.toLowerCase()}-${position + 1}`, kind, position, text: item, isSample: true }));
}

export function seedStudySamples(db: PrismaClient, reset = false) {
  const expenseRows = rows("EXPENSE", expenses.map(([label]) => label)).map((row, index) => ({
    ...row, category: expenses[index][1], amount: BigInt(expenses[index][2]) * 100n,
  }));
  const taskRows = rows("TASK", tasks).map((row, index) => index === 1 ? { ...row, amount: 300_000n } : row);
  const data = [...taskRows, ...rows("MESSAGE", messages), ...rows("ANNOUNCEMENT", announcements), ...expenseRows,
    { ...rows("BUDGET", [text("Апталық жоспар", "Недельный план", "Weekly budget")])[0], amount: 2_000_000n }];
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(17736, 1)`;
    if (reset) {
      await tx.studySample.deleteMany({ where: { isSample: true } });
      await tx.adminEvent.deleteMany({ where: { isSample: true } });
    }
    await tx.studySample.createMany({ data, skipDuplicates: !reset });
    await tx.adminEvent.createMany({ data: tasks.map((_, index) => ({
      id: `sample-audit-${index + 1}`, isSample: true, actor: "sample", student: "",
      action: ["learning.task.create", "learning.task.complete", "content.edit", "content.archive", "content.restore"][index % 5],
      reference: `sample-${index + 1}`, createdAt: new Date(Date.UTC(2026, 10, 1 + index)),
    })), skipDuplicates: true });
    const categoryNames = ["Кітап", "Оқу құралы", "Көлік", "Тамақ", "Тұрғын үй", "Мәдениет", "Спорт", "Денсаулық", "Байланыс", "Күтпеген шығын"];
    const simulationNames = ["Тұрақты баға", "Баға өсуі", "Нарық төмендеуі", "Комиссия", "Купон", "Өтеу", "Шағын портфель", "Әртараптандыру", "Айлық жоспар", "Күтпеген шығын"];
    const adminContent = [
      ...categoryNames.map((title, index) => ({ id: `sample-category-${index + 1}`, kind: "category", title, body: tasks[index].kk, isSample: true })),
      ...simulationNames.map((title, index) => ({ id: `sample-scenario-note-${index + 1}`, kind: "simulation", title, body: announcements[index].kk, isSample: true })),
    ];
    for (const item of adminContent) {
      const { id, ...fields } = item;
      await tx.adminContent.upsert({ where: { id, isSample: true }, create: item, update: reset ? { ...fields, archived: false } : {} });
    }
  }, { timeout: 30000 });
}
