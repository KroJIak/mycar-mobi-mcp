# 10. Служебные эндпоинты

## 1. Цены тарифов

### `POST https://mycar.mobi/db/price.php`

**Запрос**: пустое тело (form-urlencoded).

```http
POST /db/price.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded
Content-Length: 0
```

**Ответ** `200 OK`:

```json
[399, 499, 599, 99, 199, 99, 1]
```

| Индекс | Смысл (по использованию в `plus.js` / `plus.html`) |
|---|---|
| 0–2 | Цены тарифов (Lite / Plus / Pro), ₽ |
| 3–5 | Доп. цены/периоды |
| 6 | Флаг доступности платного функционала (`1` — включён) |

Клиент кэширует ответ в `localStorage.Price` и `sessionStorage.Price` на 120 с.

```mermaid
sequenceDiagram
  participant SPA as SPA (plusApp)
  participant P as mycar.mobi/db/price.php
  SPA->>P: POST (пусто)
  P-->>SPA: [399,499,599,99,199,99,1]
  SPA->>SPA: LS.Price / sessionStorage.Price
```

---

## 2. Статус тарифа

### `POST https://mycar.mobi/db/plus.php`

**Запрос**:

```http
POST /db/plus.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4
```

**Ответ** `200 OK` для бесплатного аккаунта:

```text
null
```

**Ответ** для платного (пример):

```json
{
  "lite": 0,
  "plus": 0,
  "pro": 0,
  "trial": "2026-12-31"
}
```

> [!NOTE] Семантика
> В `plusStatus()` значения `lite/plus/pro` используются как флаги/даты; `0` означает «активно» (проверка `d.lite === 0`), ненулевое — дата окончания. `trial` — дата окончания пробного периода (`YYYY-MM-DD`).
> Дублирующий источник — Firebase RTDB `/users/{uid}/plus` (клиент подписывается на изменения при оплате).

```mermaid
sequenceDiagram
  participant SPA as SPA (plusStatus)
  participant P as mycar.mobi/db/plus.php
  participant RTDB as Firebase RTDB /users/{uid}/plus
  SPA->>P: POST {uid}
  P-->>SPA: null | {lite, plus, pro, trial}
  SPA->>SPA: plus = d, LS.Plus
  SPA->>RTDB: on('value') при ожидании оплаты
```

Оплата открывается в браузере: `https://mycar.mobi/pay.html?...` (см. `plus.js`/`pages/plus.html`).

---

## 3. Курсы валют

### `GET https://mycar.mobi/db/currency.php`

**Ответ** `200 OK` — массив дневных курсов (валюты: `1` USD, `46` EUR?, `156` CNY, `1612` RUB, `1620` BYN, `1656` KZT, `1691` UAH, `1709` PLN):

```json
[
  {
    "d": "2026-12-18",
    "1": "92.4500",
    "46": "99.1200",
    "156": "12.8000",
    "1612": "1.0000",
    "1620": "28.5000",
    "1656": "0.1850",
    "1691": "2.2100",
    "1709": "23.0500"
  }
]
```

### `POST https://mycar.mobi/db/currency.php`

**Запрос** (JSON-строка в теле) — массив новых курсов, которые клиент догружает с внешних источников:

```json
[
  { "d": "2026-12-19", "1": "92.5100", "156": "12.8100" }
]
```

**Ответ**: `200` (тело не используется).

### Fallback: `GET https://currency.mycar-mobi.workers.dev/`

**Ответ**: тот же массив курсов.

### Внешние источники (клиентские)

- `GET https://api.investing.com/api/financialdata/{id}/historical/chart/?interval=P1D&pointscount=60`
- `GET https://www.nbrb.by/API/ExRates/Rates/Dynamics/451?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

```mermaid
flowchart LR
  A["getCurrency()"] --> B{"Есть LS.Currency<br/>и не старше 2 дней?"}
  B -->|"да"| C["updateData()"]
  B -->|"нет"| D["GET mycar.mobi/db/currency.php"]
  D -->|"ошибка"| E["GET currency.mycar-mobi.workers.dev"]
  D --> F["LS.Currency"]
  C --> G{"Старше 3 часов?"}
  G -->|"да"| H["investing.com + nbrb.by"]
  H --> I["POST db/currency.php (JSON массив)"]
```

---

## 4. Legacy `db/user.php`

В `data.js` закомментирован вызов:

```http
POST /db/user.php
uid=...&data=...&date=...
```

В текущей версии не используется; оставлен для совместимости.

---

## 5. Google Drive (бэкап и фото)

Используется OAuth-токен `settings.disk.g.access_token` (заголовок `Authorization: Bearer ...`).

| Метод | URL | Назначение |
|---|---|---|
| GET | `https://www.googleapis.com/drive/v3/files?q=...` | Поиск папок/файлов (`MyCar`, `CarsData.json`, `Pictures`, `Documents`, `Backup`) |
| POST | `https://www.googleapis.com/drive/v3/files` | Создать папку/файл |
| POST | `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart` | Загрузка содержимого (multipart) |
| GET | `https://www.googleapis.com/drive/v3/files/{id}?alt=media` | Скачать файл |
| GET | `https://www.googleapis.com/drive/v3/files/{id}/permissions` | Проверка прав |
| POST | `https://www.googleapis.com/drive/v3/files/{id}/permissions` | Выдать доступ (`{role:"writer", type:"anyone"}`) |
| PATCH | `https://www.googleapis.com/drive/v3/files/{id}` | В корзину (`{"trashed": true}`) |

**Пример: создание/обновление `CarsData.json`**

```http
POST /upload/drive/v3/files?uploadType=multipart HTTP/1.1
Host: www.googleapis.com
Authorization: Bearer ya29.a0AfEXAMPLE
Content-Type: multipart/related; boundary=foo_bar

--foo_bar
Content-Type: application/json

{"name":"CarsData.json","parents":["1EXAMPLEfolderID0000000000000000"],"mimeType":"application/json"}
--foo_bar
Content-Type: application/json

{"CarsData":[...],"Stock":[],"Notes":[],"Settings":{"app":{...},"user":{"uid":"..."}}}
--foo_bar--
```

**Ответ** `200 OK`:

```json
{ "kind": "drive#file", "id": "1AbCdEfGhIjKlMnOpQrStUvWxYz", "name": "CarsData.json" }
```

> [!NOTE] В наблюдаемом сеансе Google Drive вернул `403 The user's Drive storage quota has been exceeded` при попытке загрузки — приложение при этом продолжило работу через `mycar.mobi/db/set.php`.

---

## 6. Yandex Disk (бэкап и фото)

Заголовок `Authorization: OAuth <settings.disk.y.access_token>`.

| Метод | URL | Назначение |
|---|---|---|
| GET | `https://cloud-api.yandex.net/v1/disk/resources?path=app:/` | Информация о папке `app:/` |
| GET | `https://cloud-api.yandex.net/v1/disk/resources?path=app:/CarsData.json` | Метаданные файла (`modified`, `file`, `path`) |
| GET | `https://cloud-api.yandex.net/v1/disk/resources/upload?overwrite=true&path=app%3A%2F...` | Получить ссылку для загрузки |
| PUT | ссылка из `upload` | Загрузить файл |
| GET | `https://cloud-api.yandex.net/v1/disk/resources?path=app:/Pictures&fields=_embedded.items&limit=10000` | Список фото |
| GET | `https://cloud-api.yandex.net/v1/disk/resources?path=app:/Documents&fields=_embedded.items&limit=10000` | Список документов |
| GET | `https://cloud-api.yandex.net/v1/disk/resources/download?path=app:/Documents/<name>` | Ссылка на скачивание |
| GET | `https://cloud-api.yandex.net/v1/disk/resources?path=app:/&fields=public_url` | Публичная ссылка |
| POST | `https://cloud-api.yandex.net/v1/disk/resources/publish?path=app:/&fields=public_url,_embedded.items.name` | Опубликовать |

**Прокси-ручки MyCar:**

### `POST https://mycar.mobi/oauth/y_pic.php`
Запрос: `code=<Yandex access_token>&url=<preview URL>` → ответ: base64 JPEG (превью).
### `POST https://mycar.mobi/oauth/y_doc.php`
Запрос: `code=<Yandex access_token>&url=<download URL>` → ответ: base64 PDF.
### `POST https://mycar.mobi/oauth/y_data.php`
Запрос: `code=<Yandex access_token>&url=<file URL>` → ответ: JSON `CarsData.json`.

```mermaid
sequenceDiagram
  participant SPA as SPA (disk.js)
  participant YD as cloud-api.yandex.net
  participant M as mycar.mobi/oauth
  SPA->>YD: GET resources?path=app:/CarsData.json (OAuth)
  YD-->>SPA: {modified, file, ...}
  SPA->>M: POST y_data.php {code: token, url: file}
  M->>YD: скачивание
  YD-->>M: JSON
  M-->>SPA: JSON CarsData
  SPA->>SPA: syncDataDisk(...)
```

---

## 7. Прочие внешние вызовы

| Сервис | URL | Назначение |
|---|---|---|
| Google Maps | `https://maps.googleapis.com/maps/api/js?key=...&loading=async` | Карты/геокодер |
| Yandex Maps | `https://api-maps.yandex.ru/2.1/?apikey=...&lang=ru_RU` | Карты |
| Yandex Static Maps | `https://static-maps.yandex.ru/1.x/?ll=...` | Превью геометки в диалоге |
| Google Static Maps | `https://maps.googleapis.com/maps/api/staticmap?...` | Превью геометки (не-RU) |
| Google Analytics | `https://analytics.google.com/g/collect`, `https://www.google.com/g/collect` | GA4 (`G-WRJJT5JPEC`) |
| Firebase | `https://firebase.googleapis.com/v1alpha/projects/-/apps/{appId}/webConfig` | Конфиг веб-приложения |
| Firebase Auth | `https://identitytoolkit.googleapis.com/v1/accounts:*` | Вход/профиль |
| Firebase RTDB | `wss://...firebaseio.com/.ws`, `wss://...firebasedatabase.app/.ws` | Realtime-соединение SDK |

## 8. Воркеры-прокси

| URL | Замена | Формат запроса |
|---|---|---|
| `https://get.mycar-mobi.workers.dev/` | `db/get.php` | JSON-строка `{uid, date?}` |
| `https://set.mycar-mobi.workers.dev/` | `db/set.php` | JSON-строка `{uid, CarsData, Stock, Notes, Settings, date}` |
| `https://currency.mycar-mobi.workers.dev/` | `db/currency.php` (GET) | GET без параметров |
| `https://google.mycar-mobi.workers.dev/` | `oauth/g.php`, `g_refresh.php` | JSON-строка `{code, refresh_token, grant_type}` |
| `https://mail.mycar-mobi.workers.dev/` | `oauth/m_sing.php` | JSON-строка `{event, email, pass}` |
| `https://yandex.mycar-mobi.workers.dev` | `oauth/y_data.php` | GET `?token=...&path=...` |

## Связанные документы

- [01. Архитектура](01-architecture.md)
- [02. Аутентификация](02-authentication.md)
- [03. Данные и синхронизация](03-data-and-sync.md)
- [09. Настройки и аккаунт](09-settings-and-account.md)
