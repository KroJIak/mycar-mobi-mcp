# 12. Экспорт и импорт

> Всё выполняется на клиенте (`js/import_export.js`), серверных эндпоинтов нет. После импорта изменения сохраняются обычным `saveData()` → `POST db/set.php`.

## Экспорт

### Точка входа

`dialogExport()` → выбор категорий и периода → `exportXLSX(fuel, service, other, detail, profit, date, toCSV)` или `exportPDF(...)`.

| Формат | Функция | Примечание |
|---|---|---|
| CSV | `exportXLSX(..., true)` | Один файл, разделитель `;`/`,` в зависимости от локали |
| XLSX | `exportXLSX(..., false)` | Листы по категориям (заправки, сервис, прочее, детали, доходы) |
| PDF | `exportPDF(...)` | `jsPDF` + `jspdf-autotable`, шрифт PT Sans |

### Что попадает в экспорт

| Категория | События |
|---|---|
| Заправки | `fuel` (объём, цена, сумма, пробег, полный бак, АЗС, расход) |
| Сервис | `service` (тип, название, сумма, пробег, дата, детали, ресурс) |
| Прочее | `other` (расходы; доходы — отдельно при `profit=true`) |
| Детали | `detail` (категория, название, цена, кол-во, ресурс, история) |
| Доходы | `other` с `profit:"true"` |

```mermaid
flowchart LR
  A["Все события / меню"] --> B["dialogExport()"]
  B --> C{"Формат"}
  C -->|"CSV"| D["exportXLSX(..., toCSV=true)"]
  C -->|"XLSX"| E["exportXLSX(..., toCSV=false)"]
  C -->|"PDF"| F["exportPDF()"]
  D --> G["Скачивание файла (FileSaver / Blob)"]
  E --> G
  F --> G
```

---

## Импорт

### Точка входа

`/import_export/` → `#file-inputImport` → `importFile(files)`.

Поддерживаемые источники (по `import_export.js` и подписям в `pages/import_export.html`):

| Источник | Функция | Формат |
|---|---|---|
| События MyCar | `importEvents` | CSV/JSON экспорта MyCar |
| DriverNotes | `importDriverNotes` / `importDriverNotesBD` | CSV/бэкап DriverNotes |
| Car Expenses | `importCarExpenses` / `importCarExpensesGo` | JSON/CSV |
| Drivvo | `importDrivvo` | `.xlsx` / CSV с секциями `##Refuelling` и др. |
| aCar | `importaCar` | `.csv` с `Fill-Up Records`, `Event Records` |
| Beepster | `importBeepster` | CSV |
| Fuelio | `importFuelio` | CSV с `## Log` |
| FuelLogger | `importFuelLogger` | CSV |
| Invectcar | `importInvectcar` | CSV |
| MyAuto | `importMyAuto` | CSV (русские колонки: Дата, Статья, Тип, Комментарий...) |

### Алгоритм импорта

1. `FileReader` читает файл.
2. Определяется формат по маркерам/заголовкам.
3. Строки преобразуются в события `fuel`/`service`/`other`/`probeg` с `id = new Date(date).valueOf() + i`.
4. `delRepetitions()` удаляет дубли, `sort()` сортирует.
5. `saveData("events", ...)` / `backupData()` → `POST db/set.php`.

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/import_export/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Выбрал файл (aCar / Drivvo / Fuelio / ...)
  SPA->>SPA: importFile(files) → определить формат
  SPA->>SPA: распарсить строки → события
  SPA->>SPA: delRepetitions(), sort(), backupData()
  SPA->>DB: saveData('events', ...) → set.php (полный блоб)
  DB-->>SPA: 200
  SPA->>U: toast об импорте / ошибке
```

> [!WARNING] Ограничения
> Импорт не создаёт машину автоматически — события добавляются в текущую выбранную машину (`context[car]`). Перед импортом нужно выбрать/создать нужную машину и сделать резервную копию.

## Связанные документы

- [04. Модель данных](04-data-model.md)
- [11. Флоу и сценарии](11-flows.md)
