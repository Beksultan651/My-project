import { lessons } from "./finance.ts";
import { localizeLessons } from "./lesson-translations.ts";
import { lessonSources } from "./lesson-sources.ts";

type Text = [string, string, string];
type Entry = [string, Text, Text, Text, Text, Text];
const text = ([kk, ru, en]: Text) => ({ kk, ru, en });
const financial: Entry[] = [
 ["credit-cost",["Қарыздың толық құны","Полная стоимость долга","The full cost of debt"],["Салыстырғанда жалпы төлемді, мерзімді және комиссияларды қараңыз.","Сравнивайте полную сумму выплат, срок и комиссии.","Compare the total paid, term and fees."],["Екі ұсынысты қалай салыстырамыз?","Как сравнить предложения?","How do you compare offers?"],["Жалпы төлеммен","По полной сумме выплат","By the total paid"],["Тек жарнамамен","Только по рекламе","By advertising alone"]],
 ["deposits",["Депозит шарттары","Условия вклада","Deposit terms"],["Салым мөлшерлемесін, алу шартын және мерзімін салыстырыңыз. Кепілдік мәліметін қор сайтынан тексеріңіз.","Сравните ставку, условия снятия и срок. Гарантию проверьте на сайте фонда.","Compare rates, withdrawal terms and duration. Verify protection with the deposit fund."],["Мерзімінен бұрын алу неге байланысты?","От чего зависит досрочное снятие?","What governs early withdrawal?"],["Шарт талаптарына","От условий договора","The contract"],["Тек жарнамаға","От рекламы","Only advertising"]],
 ["tax-basics",["Салық ұғымы","Что такое налог","Tax basics"],["Салық заңмен белгіленеді. Жалпы кіріс пен қолда қалатын соманы ажыратыңыз. Өзекті ережені ресми дереккөзден тексеріңіз.","Налог устанавливается законом. Различайте валовой доход и сумму на руки. Проверяйте правила в официальном источнике.","A tax is established by law. Distinguish gross income from take-home income and check official rules."],["Ережені қайдан тексереміз?","Где проверить правила?","Where should rules be checked?"],["Ресми дереккөзден","В официальном источнике","An official source"],["Кездейсоқ чаттан","В случайном чате","A random chat"]],
];
const investing: Entry[] = [
 ["risk-return",["Тәуекел және табыс","Риск и доходность","Risk and return"],["Шартты портфель нәтижесі өзгеруі мүмкін. Әр сценарийді бірдей жарнамен салыстырыңыз.","Результат условного портфеля может меняться. Сравнивайте сценарии при равных взносах.","A hypothetical portfolio outcome can change. Compare scenarios using equal contributions."],["Болжам нәтижеге кепіл бола ма?","Гарантирует ли прогноз результат?","Does a forecast guarantee an outcome?"],["Жоқ","Нет","No"],["Иә","Да","Yes"]],
 ["stocks",["Акциялар","Акции","Stocks"],["Акция компаниядағы үлесті білдіреді. Баға жоғары немесе төмен қозғала алады.","Акция представляет долю компании. Цена может расти или снижаться.","A stock represents ownership in a company. Its price can rise or fall."],["Акция нені білдіреді?","Что представляет акция?","What does a stock represent?"],["Компаниядағы үлес","Доля компании","A company share"],["Тіркелген салым","Фиксированный вклад","A fixed deposit"]],
 ["bonds",["Облигациялар","Облигации","Bonds"],["Облигация эмитенттің қарызын білдіреді. Купон мен өтеу шарттары көрсетіледі.","Облигация представляет долг эмитента. Условия купонов и погашения указываются заранее.","A bond represents issuer debt. Coupon and maturity terms are stated in advance."],["Купон деген не?","Что такое купон?","What is a coupon?"],["Кезеңдік төлем","Периодический платёж","A periodic payment"],["Компания үлесі","Доля компании","Company ownership"]],
 ["funds",["Қорлар мен ETF","Фонды и ETF","Funds and ETFs"],["Қор бірнеше активті қамти алады. Құрамы мен шығындарын оқыңыз.","Фонд может содержать несколько активов. Изучите состав и расходы.","A fund may hold multiple assets. Review its holdings and costs."],["Қордан нені қараймыз?","Что изучают у фонда?","What do you review about a fund?"],["Құрамы мен шығындарын","Состав и расходы","Holdings and costs"],["Тек атауын","Только название","Only its name"]],
 ["diversification",["Әртараптандыру","Диверсификация","Diversification"],["Әртүрлі активке бөлу бір активке тәуелділікті азайтады. Барлық актив қатар төмендеуі мүмкін.","Распределение между активами снижает зависимость от одного. Все активы могут падать одновременно.","Spreading holdings reduces dependence on one asset. All holdings can still fall together."],["Тарату неге көмектеседі?","Зачем распределять активы?","Why spread holdings?"],["Бір активке тәуелділікті азайтуға","Снизить зависимость от одного актива","Reduce dependence on one asset"],["Тәуекелді жоюға","Убрать весь риск","Remove all risk"]],
 ["compounding",["Күрделі пайыз","Сложный процент","Compounding"],["Келесі кезеңде пайыз ағымдағы сомаға және жинақталған пайызға есептеледі.","В следующем периоде процент рассчитывается на сумму с накопленным процентом.","In the next period interest is calculated on the balance including accumulated interest."],["Пайыз неге есептеледі?","На что начисляется процент?","What earns the next interest?"],["Ағымдағы сомаға","На текущий остаток","The current balance"],["Кезең санына","На число периодов","The number of periods"]],
 ["markets",["Нарық және тапсырыс","Рынок и заявки","Markets and orders"],["Симулятор тапсырысты модель бағасымен есептейді. Көлем мен комиссияны тексеріңіз.","Симулятор исполняет заявку по модельной цене. Проверьте количество и комиссию.","The simulator fills an order at its model price. Check quantity and fee."],["Тапсырыс құны неге тәуелді?","От чего зависит стоимость заявки?","What determines order cost?"],["Баға, көлем және комиссия","Цена, количество и комиссия","Price, quantity and fee"],["Тек тикер","Только тикер","Only the ticker"]],
 ["mistakes",["Жиі қателер","Частые ошибки","Common mistakes"],["Жарнаны баға өзгерісінен бөлек есептеңіз. Бұрынғы нәтиже болашақты анықтамайды.","Отделяйте взносы от изменения цены. Прошлый результат не определяет будущее.","Separate contributions from price changes. Past outcomes do not determine the future."],["Жарна пайда ма?","Взнос — это прибыль?","Is a contribution profit?"],["Жоқ","Нет","No"],["Иә","Да","Yes"]],
 ["safe-start",["Қауіпсіз үйрену","Безопасное обучение","Starting safely"],["Оқу симуляторында сценарийлерді байқап, нәтижені салыстырыңыз.","Попробуйте сценарии учебного симулятора и сравните результаты.","Try the educational simulator scenarios and compare outcomes."],["Алғашқы қадам?","Какой первый шаг?","What is a first step?"],["Сценарийді түсіну","Понять сценарий","Understand a scenario"],["Асығу","Спешить","Rush"]],
];
const english: Entry[] = [
 ["english-income",["Income және expense","Income и expense","Income and expense"],["Income — кіріс, expense — шығыс.","Income — доход, expense — расход.","Income means money received; expense means money spent."],["Кіріс қалай аталады?","Как по-английски доход?","What is money received?"],["Income","Income","Income"],["Expense","Expense","Expense"]],
 ["english-budget",["Budget және balance","Budget и balance","Budget and balance"],["Budget — жоспар, balance — қалдық.","Budget — план, balance — остаток.","A budget is a plan; a balance is the amount remaining."],["Қалдық қалай аталады?","Как называется остаток?","What is the amount remaining?"],["Balance","Balance","Balance"],["Budget","Budget","Budget"]],
 ["english-interest",["Interest және principal","Interest и principal","Interest and principal"],["Principal — негізгі сома, interest — пайыз.","Principal — основная сумма, interest — процент.","Principal is the base amount; interest is earned or charged on it."],["Негізгі сома?","Основная сумма?","The base amount?"],["Principal","Principal","Principal"],["Interest","Interest","Interest"]],
];
const frontend: Entry[] = [
 ["frontend-label",["Форма атауы","Название поля","Form labels"],["Әр өріске көрінетін label қосыңыз.","Добавьте видимый label каждому полю.","Associate each field with a visible label."],["Өріс атауын қай элемент береді?","Какой элемент подписывает поле?","Which element labels a field?"],["label","label","label"],["div","div","div"]],
 ["frontend-loading",["Жүктелу күйі","Состояние загрузки","Loading state"],["Сұрау кезінде жүктелуді, қате кезінде түсінікті хабар көрсетіңіз.","Показывайте загрузку и понятную ошибку при сбое.","Show loading while a request runs and a clear error if it fails."],["Күту кезінде не көрсету керек?","Что показывать при ожидании?","What should be shown while waiting?"],["Жүктелу","Загрузку","Loading"],["Жалған нәтиже","Выдуманный результат","A fictional result"]],
 ["frontend-keyboard",["Пернетақта","Клавиатура","Keyboard"],["Батырма фокус қабылдап, пернетақтамен жұмыс істеуі керек.","Кнопка должна получать фокус и работать с клавиатуры.","Buttons should take focus and work with a keyboard."],["Қай элемент батырмаға сәйкес?","Какой элемент подходит кнопке?","Which element is suited for a button?"],["button","button","button"],["div","div","div"]],
];
const backend: Entry[] = [
 ["backend-http",["HTTP сұраулары","Запросы HTTP","HTTP requests"],["GET деректі оқиды. POST жаңа әрекетті жиі жібереді.","GET читает данные. POST часто отправляет новое действие.","GET reads data. POST commonly submits an operation."],["Қай әдіс оқиды?","Какой метод читает?","Which method reads?"],["GET","GET","GET"],["POST","POST","POST"]],
 ["backend-ownership",["Дерек иесі","Владелец данных","Ownership"],["Сервер сессия иесін тексеріп, сұрауды оның дерегімен шектейді.","Сервер проверяет владельца сеанса и ограничивает запрос его данными.","The server identifies the session owner and scopes queries to their data."],["Иені кім тексереді?","Кто проверяет владельца?","Who checks ownership?"],["Сервер","Сервер","The server"],["Батырма","Кнопка","The button"]],
 ["backend-transaction",["Дерекқор транзакциясы","Транзакция базы","Database transaction"],["Бір операция жазбалары бірге сақталады немесе қайтарылады.","Записи одной операции фиксируются или откатываются вместе.","The writes of one operation commit or roll back together."],["Қате шықса?","Что при ошибке?","On failure?"],["Қайтарылады","Откатывается","Roll back"],["Жартысы сақталады","Сохраняется половина","Half remains"]],
];
const makeLesson = ([slug, title, body, prompt, correct, distractor]: Entry) => ({
  slug, title: text(title), text: text(body), prompt: text(prompt),
  choices: { kk: [correct[0], distractor[0]], ru: [correct[1], distractor[1]], en: [correct[2], distractor[2]] },
  correct: 0, explanation: text(body),
  sourceUrl: slug === "deposits" ? "https://kdif.kz/kz/faq" : slug === "tax-basics" ? "https://www.gov.kz/memleket/entities/kgd?lang=kk" : null,
  lastReviewed: slug === "deposits" || slug === "tax-basics" ? "2026-11-28" : null,
});
const [kk, ru, en] = (["kk", "ru", "en"] as const).map(locale => localizeLessons(lessons, locale));
const previous = kk.map((lesson, i) => ({
  slug: lesson.id,
  title: { kk: lesson.title, ru: ru[i].title, en: en[i].title },
  text: { kk: lesson.paragraphs.join("\n\n"), ru: ru[i].paragraphs.join("\n\n"), en: en[i].paragraphs.join("\n\n") },
  prompt: { kk: lesson.question, ru: ru[i].question, en: en[i].question },
  choices: { kk: lesson.answers, ru: ru[i].answers, en: en[i].answers },
  correct: lesson.correct,
  explanation: text([lesson.answers[lesson.correct], ru[i].answers[lesson.correct], en[i].answers[lesson.correct]]),
  sourceUrl: lessonSources[lesson.id]?.sourceUrl ?? null, lastReviewed: lessonSources[lesson.id]?.lastReviewed ?? null,
}));
export const catalog = [
  { slug: "financial-literacy", title: text(["Қаржылық сауаттылық","Финансовая грамотность","Financial literacy"]), isBonus: false, lessons: [...previous, ...financial.map(makeLesson)] },
  { slug: "investing", title: text(["Инвестиция негіздері","Основы инвестирования","Investing basics"]), isBonus: false, lessons: investing.map(makeLesson) },
  { slug: "english", title: text(["Қаржылық ағылшын","Финансовый английский","Financial English"]), isBonus: true, lessons: english.map(makeLesson) },
  { slug: "frontend", title: text(["Frontend негіздері","Основы frontend","Frontend basics"]), isBonus: true, lessons: frontend.map(makeLesson) },
  { slug: "backend", title: text(["Backend негіздері","Основы backend","Backend basics"]), isBonus: true, lessons: backend.map(makeLesson) },
];
