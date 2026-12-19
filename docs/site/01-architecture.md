# 01. Архитектура

## Компоненты

```mermaid
flowchart LR
  subgraph Client["Браузер / PWA / Cordova"]
    SPA["app.mycar.mobi<br/>Framework7 SPA<br/>js/*.js, pages/*.html"]
    LS["localStorage<br/>Settings, Notes, Stock,<br/>Car, Currency, PushNew"]
    IDB["IndexedDB<br/>Data/CarsData, Backup/backups"]
  end

  subgraph Backend["Бэкенд MyCar"]
    PHP["mycar.mobi/db/*.php<br/>get.php, set.php, user.php,<br/>move.php, price.php, plus.php, currency.php"]
    OAuth["mycar.mobi/oauth/*.php<br/>g.php, y.php, m_sing.php,<br/>get_users.php, y_user.php ..."]
    Workers["*.mycar-mobi.workers.dev<br/>fallback-прокси"]
    RTDB1["Firebase RTDB<br/>mycar-tkachuk-ru.firebaseio.com"]
    RTDB2["Firebase RTDB<br/>mycar-mobi-app-default-rtdb..."]
  end

  subgraph External["Внешние сервисы"]
    FB["Firebase Auth / Identity Toolkit"]
    Google["Google OAuth + Drive API"]
    Yandex["Yandex OAuth + Disk API"]
    Maps["Google Maps / Yandex Maps"]
    Currency["investing.com / nbrb.by"]
  end

  SPA --> LS
  SPA --> IDB
  SPA -->|"get.php / set.php<br/>uid + JSON-блоб"| PHP
  SPA -->|"login / токены"| OAuth
  SPA -.->|"при ошибке"| Workers
  Workers -.-> PHP
  Workers -.-> OAuth
  SPA -->|"signInWithIdp / lookup"| FB
  SPA -->|"id_token, Drive"| Google
  SPA -->|"OAuth, Disk"| Yandex
  SPA -->|"OAuth"| OAuth
  SPA -->|"REST"| RTDB1
  SPA -->|"REST/WS"| RTDB2
  SPA --> Maps
  SPA --> Currency
```

## Поток данных (упрощённо)

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA app.mycar.mobi
  participant Auth as Firebase Auth + OAuth-прокси
  participant DB as mycar.mobi/db/*.php
  participant LS as localStorage / IndexedDB

  U->>SPA: Открыл приложение
  SPA->>LS: Читает Settings, Notes, Stock, Car
  alt Есть uid в Settings.user
    SPA->>DB: POST get.php {uid}
    DB-->>SPA: {CarsData, Settings, Notes, Stock, date}
    SPA->>LS: Кэширует данные, строит UI
  else Нет uid
    SPA->>SPA: /welcome/ (гостевой режим)
  end

  U->>SPA: Добавил заправку / сервис / пробег
  SPA->>SPA: Меняет context[car].events, sort(), filterDatas()
  SPA->>LS: Пишет Notes/Stock/Settings, backupDB('Data')
  SPA->>DB: POST set.php {uid, CarsData, Stock, Notes, Settings, date} (дебаунс 2 c)
  DB-->>SPA: 200
  SPA->>DB: POST set.php {uid, date} (touch, обновляет метку времени)
```

## Где что лежит во фронтенде

| Файл | Ответственность |
|---|---|
| `js/app.js` | Инициализация Framework7, Firebase, глобальные переменные, `Settings()` |
| `js/auth.js` | Вход/выход, OAuth, `getBD()`, синхронизация с диском |
| `js/data.js` | `saveData()`, `setBD()`, `saveDataNew()`, `loadData()`, Firebase/диск-синк |
| `js/add.js` | Формы событий: `form()`, `addEvent()`, `editEvent()`, `delEvent()`, `addProbeg()`, `addFuel()`, `doneTask()` |
| `js/car.js` | Главный экран машины, список событий, диалоги, расчёты топлива, `loadProbegs()` |
| `js/det.js` | Детали/запчасти: `addDetail()`, `dialogDetail()`, `addEventDetail()`, `follows()`, `detailResources()` |
| `js/new.js` | Все события, графики, заметки (`page_notes`, `noteOk`) |
| `js/import_export.js` | Экспорт CSV/XLSX/PDF, импорт из других приложений |
| `js/disk.js`, `js/photo.js` | Google/Yandex Disk, фото и PDF |
| `js/plus.js`, `js/mcy.js`, `js/qr.js`, `js/theme.js`, `js/text.js` | Платные тарифы, мультивалютность, QR-вход, темы, локализация |
| `js/functions.js` | Утилиты: `sort()`, `oldProbeg()`, `newProbeg()`, даты, кошелёк |

## Режимы хранения

1. **Гость** — всё в `localStorage` + `IndexedDB`; регистрация не требуется.
2. **Авторизован (РФ/русский)** — основной путь `db/get.php` + `db/set.php`; Firebase RTDB очищается после успешной записи в PHP.
3. **Авторизован (не-русский/Украина)** — при недоступности PHP используется Firebase RTDB или fallback-воркеры.
4. **С подключённым диском** — дополнительно синхронизирует `CarsData.json` в Google Drive / Yandex Disk.

## Важные следствия

- Для работы с данными не нужен UI: достаточно читать и писать блоб через `get.php`/`set.php`.
- Все изменения атомарны на уровне всего блоба: перед записью нужно получить актуальный `date`/состояние, изменить нужную ветку и отправить целиком.
- Конкурентная запись из другого устройства перезапишет блоб, поэтому перед сохранением имеет смысл сверять `date` (оптимистичная блокировка).

См. также: [03. Данные и синхронизация](03-data-and-sync.md), [04. Модель данных](04-data-model.md).
