# MyCar.Mobi — реверс-инжиниринг API и потоков

Документация по фактическому поведению веб-приложения **«Моя машина — Авто расходы»** (`https://app.mycar.mobi/`), версия интерфейса 2.2.5(20), JS `versionCode 22520` / `version 2.2.301`.

> [!NOTE] Что это
> Неофициальное описание бэкенда, схем данных и пользовательских сценариев, собранное по публичному фронтенду (`js/*.js`, `pages/*.html`) и живым запросам из браузера под тестовым аккаунтом. Официального публичного API у сервиса нет.
>
> Все примеры в документах — синтетические. Реальные `uid`, e-mail, токены, номера и VIN в документацию не переносились. Тестовые данные после исследования удалены, аккаунт восстановлен в исходное состояние.

## Карта документов

| Файл | Содержание |
|---|---|
| [01. Архитектура](01-architecture.md) | Компоненты системы, схема связей, базовые URL, принцип хранения |
| [02. Аутентификация](02-authentication.md) | Вход по e-mail/паролю, Google, Yandex, Apple, QR, сброс пароля, выход, удаление аккаунта |
| [03. Данные и синхронизация](03-data-and-sync.md) | `get.php`, `set.php`, touch-запрос, fallback-воркеры, Firebase RTDB, конфликты синхронизации |
| [04. Модель данных](04-data-model.md) | Полная схема `CarsData`, автомобиля, событий, напоминаний, деталей, склада, заметок, `Settings` |
| [05. События: топливо и пробег](05-events-fuel-and-odometer.md) | Заправки (`fuel`), масло (`oil`), пробег (`probeg`), бак (`tank`), расчёт расхода |
| [06. События: сервис и прочее](06-events-service-and-other.md) | Сервис (`service`), прочие расходы/доходы (`other`), детали (`detail`), переводы сервис↔прочее |
| [07. Напоминания и детали](07-reminders-and-details.md) | Напоминания (`tasks`): создание, выполнение, повтор; ресурс деталей, установка/снятие |
| [08. Склад и заметки](08-stock-and-notes.md) | Склад (`Stock`), заметки (`Notes`) |
| [09. Настройки и аккаунт](09-settings-and-account.md) | Все поля `Settings`, экран настроек, аккаунт, бэкап/восстановление |
| [10. Служебные эндпоинты](10-auxiliary-endpoints.md) | `price.php`, `plus.php`, `currency.php`, воркеры, Google/Yandex Disk, фото, карты |
| [11. Флоу и сценарии](11-flows.md) | Сквозные сценарии: первый запуск, добавление машины/заправки/сервиса/напоминания, удаление, синхронизация |
| [12. Экспорт и импорт](12-export-and-import.md) | CSV/XLSX/PDF-экспорт и импорт из aCar, Drivvo, Fuelio, MyAuto и др. |
| [13. Особенности и безопасность](13-quirks-and-security.md) | Найденные баги/квирки, риски, ограничения, что проверено живьём |

## Базовые адреса

| Назначение | URL |
|---|---|
| Веб-приложение (SPA) | `https://app.mycar.mobi/` |
| Основной API данных | `https://mycar.mobi/db/` |
| OAuth-прокси | `https://mycar.mobi/oauth/` |
| Fallback-воркеры | `https://get.mycar-mobi.workers.dev/`, `https://set.mycar-mobi.workers.dev/`, `https://currency.mycar-mobi.workers.dev/`, `https://google.mycar-mobi.workers.dev/`, `https://mail.mycar-mobi.workers.dev/`, `https://yandex.mycar-mobi.workers.dev` |
| Firebase Auth (Google) | `https://identitytoolkit.googleapis.com/v1/accounts:*` |
| Firebase RTDB (старая) | `https://mycar-tkachuk-ru.firebaseio.com` |
| Firebase RTDB (новая) | `https://mycar-mobi-app-default-rtdb.europe-west1.firebasedatabase.app` |

## Ключевые факты

- Данные аккаунта — **один JSON-блоб**: `{CarsData, Settings, Notes, Stock, date}`. Сервер отдаёт и принимает его целиком через `db/get.php` и `db/set.php`.
- Авторизация data-эндпоинтов — **по `uid`** (Firebase `localId`), без отдельного Bearer-токена в запросах `get.php`/`set.php`.
- Клиент — Cordova/Framework7 SPA; почти вся бизнес-логика (расчёты, валидации, сортировки) находится на клиенте.
- Основное хранилище для РФ-пользователей — `mycar.mobi/db/*.php`; Firebase RTDB используется как резервное/устаревшее и для служебных веток (`/users/{uid}/plus`, `/Settings`, QR-вход).
- Google Drive / Yandex Disk — опциональные резервные копии и хранилище фото/документов.

## Соглашения в документах

- Формат дат в событиях: `YYYY-MM-DDTHH:mm` (локальное время, без секунд и зоны), у деталей — `YYYY-MM-DD`.
- Числа в JSON часто хранятся **строками** (`"wallet": "2100"`, `"probeg": "120450"`). Пустые значения могут быть `""` или отсутствовать; пустые массивы-флаги — `[]`, включённые — `["on"]`.
- В примерах запросов `Content-Type: application/x-www-form-urlencoded`, если не указано иное.
- Mermaid-схемы встроены в каждый контракт и сценарий.

## Связанные заметки

- [13. Особенности и безопасность](13-quirks-and-security.md)
