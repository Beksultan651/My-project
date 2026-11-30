# Дерекқор

```mermaid
erDiagram
  User ||--o{ Session : owns
  User ||--o| Ledger : owns
  Ledger ||--o{ Account : contains
  Ledger ||--o{ Category : contains
  Ledger ||--o{ Transaction : contains
  Ledger ||--o{ Goal : contains
  Ledger ||--o| Budget : contains
  User ||--o{ LessonProgress : earns
  Track ||--o{ CourseModule : contains
  CourseModule ||--o{ Lesson : contains
  Lesson ||--o| Quiz : has
  Quiz ||--o{ QuizQuestion : contains
```

**User** рөлді және құпиясөз хэшін сақтайды. **Session** токен хэшін және мерзімін ұстайды. **Ledger** қаржы нұсқасын байланыстырады. **Account**, **Category**, **Transaction**, **Goal**, **Budget** есеп жазбаларын құрайды.

Транзакцияның шот және санат байланыстары пайдаланушы идентификаторымен бірге шектеледі. Қаржы сомалары PostgreSQL-де бүтін тиын ретінде сақталады. Бұл ондық сома сақтауындағы екілік жуықтауды болдырмайды. Оқу кестелерінің нақты құрылымы — `prisma/schema.prisma`. Ағымдағы миграция күйі мен Prisma diff нәтижесін қорғау алдында тексеріңіз.

Модуль мен тесттің жариялану күйі `published` өрісінде сақталады. Тест сұрақтары мен жауаптары үш тілде беріледі. Виртуалды портфель, операциялар мен купондар пайдаланушыға байланыстырылған және ақша бүтін тиынмен сақталады.
