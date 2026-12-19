# 03. Данные и синхронизация

## Конверт состояния

Сервер хранит и возвращает один объект:

```json
{
  "CarsData": [
    {
      "car": { "id": 1734567890123, "mark": "LADA (ВАЗ)", "model": "Largus", "year": "2015", "fuel": "gasoline", "way": "km" },
      "events": [],
      "tasks": []
    }
  ],
  "Settings": {
    "app": { "lang": "ru", "symbol": "₽", "units": "Europe", "wallet_fract": "2" },
    "user": { "uid": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4", "displayName": "Андрей Тестовый", "email": "driver@example.com" }
  },
  "Notes": [],
  "Stock": [],
  "date": "1797677324825"
}
```

| Поле | Тип | Описание |
|---|---|---|
| `CarsData` | array | Машины; каждая `{car, events, tasks}` (см. [04. Модель данных](04-data-model.md)) |
| `Settings` | object | Настройки, пользователь, устройства, токены дисков (см. [09. Настройки и аккаунт](09-settings-and-account.md)) |
| `Notes` | array | Заметки |
| `Stock` | array | Запчасти на складе |
| `date` | string (timestamp ms) | Метка последнего изменения на сервере |

---

## 1. Получение данных

### `POST https://mycar.mobi/db/get.php`

**Запрос** (`application/x-www-form-urlencoded`)

| Параметр | Тип | Обязателен | Описание |
|---|---|---|---|
| `uid` | string | да | Firebase `localId` (28 символов) |
| `date` | `"true"` | нет | Если передан — вернуть только метку времени последнего изменения |

**Вариант A. Полное состояние**

```http
POST /db/get.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4
```

**Ответ** `200 OK`, JSON:

```json
{
  "CarsData": [
    {
      "car": {
        "id": 1734567890123,
        "ts": "auto",
        "mark": "LADA (ВАЗ)",
        "model": "Largus",
        "year": "2015",
        "fuel": "gasoline",
        "engine": "gasoline",
        "transmission": "mechanic",
        "volume": "1.6",
        "power": "106",
        "way": "km",
        "probeg": "120900",
        "volume_tank": "50",
        "number": "А123ВС77",
        "vin": "XTA21099012345678",
        "tank": ["on"],
        "oil": [],
        "gas": [],
        "hour": [],
        "photos": []
      },
      "events": [
        {
          "id": 1734567900001,
          "date": "2026-12-15T18:30",
          "event": "fuel",
          "type": "gasoline",
          "mark": "АИ-95",
          "volume": "35.5",
          "wallet": "2100",
          "price": "59.15",
          "probeg": "120450",
          "full": ["on"],
          "adress": "АЗС Лукойл, Ленинградское ш., 12",
          "information": "Полный бак, АИ-95"
        }
      ],
      "tasks": []
    }
  ],
  "Settings": {
    "app": {
      "lang": "ru",
      "symbol": "₽",
      "units": "Europe",
      "price": ["on"],
      "date_form": "DD.MM.YYYY",
      "wallet_form": "ru",
      "wallet_fract": "2"
    },
    "user": {
      "uid": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4",
      "displayName": "Андрей Тестовый",
      "email": "driver@example.com",
      "photoURL": "https://lh3.googleusercontent.com/a/EXAMPLE=s96-c",
      "providerId": "google.com",
      "provider": ""
    },
    "device": [
      { "d": 1797672894620, "m": "Chrome", "u": "browser-uuid-example", "v": "158" }
    ],
    "date": 1797673709745
  },
  "Notes": [],
  "Stock": [],
  "date": "1797677324825"
}
```

**Вариант B. Проверка метки времени**

```http
POST /db/get.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&date=true
```

**Ответ** `200 OK`, `text/plain`-подобное число:

```text
1797677324825
```

**Вариант C. Неизвестный/пустой uid**

```http
POST /db/get.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=invalid_uid_123
```

**Ответ** `200 OK`:

```text
0
```

```mermaid
sequenceDiagram
  autonumber
  participant SPA as SPA
  participant PHP as mycar.mobi/db/get.php
  participant W as get.mycar-mobi.workers.dev
  SPA->>PHP: POST {uid} или {uid, date:true}
  alt успех
    PHP-->>SPA: JSON состояния / timestamp / 0
  else ошибка сети и язык не ru
    SPA->>W: POST JSON {uid, date?}
    W-->>SPA: JSON состояния / timestamp
  else ошибка сети и язык ru
    SPA-->>SPA: callback(false)
  end
```

---

## 2. Сохранение данных

### `POST https://mycar.mobi/db/set.php`

**Запрос** (`application/x-www-form-urlencoded`)

| Параметр | Тип | Описание |
|---|---|---|
| `uid` | string | uid пользователя |
| `CarsData` | string (JSON) | Сериализованный массив машин |
| `Stock` | string (JSON) | Сериализованный массив склада |
| `Notes` | string (JSON) | Сериализованный массив заметок |
| `Settings` | string (JSON) | Сериализованный объект настроек |
| `date` | string (ms) | `Date.now()` на клиенте |

**Полное сохранение**

```http
POST /db/set.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&CarsData=%5B%7B%22car%22%3A%7B...%7D%7D%5D&Stock=%5B%5D&Notes=%5B%5D&Settings=%7B%22app%22%3A%7B...%7D%7D&date=1797677999000
```

**Ответ** `200 OK`:

```text
200
```

**Touch-запрос** (после успешного сохранения; обновляет только метку времени)

```http
POST /db/set.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&date=1797677999000
```

**Ответ** `200 OK`:

```text
200
```

> [!WARNING] Особенность
> `set.php` перезаписывает блоб целиком. Если отправить неполный объект, можно потерять данные: всегда нужно передавать все пять полей.

```mermaid
sequenceDiagram
  autonumber
  participant SPA as SPA (saveData)
  participant LS as localStorage/IndexedDB
  participant PHP as mycar.mobi/db/set.php
  participant W as set.mycar-mobi.workers.dev
  participant RTDB as Firebase RTDB

  SPA->>SPA: filterDatas(), изменить context/stock/notes
  SPA->>LS: backupDB('Data'), LS.Settings/Stock/Notes
  SPA->>SPA: pushNew.unshift([...]), LS.PushNew
  Note over SPA: debounce 2000 мс
  SPA->>PHP: POST {uid, CarsData, Stock, Notes, Settings, date}
  alt 200
    PHP-->>SPA: 200
    SPA->>PHP: POST {uid, date} (touch)
    SPA->>RTDB: удалить дубли /users/{uid}/CarsData|Notes|Stock
    SPA->>RTDB: PATCH /users/{uid}/Settings.json
  else ошибка и язык не ru
    SPA->>W: POST JSON {uid, CarsData, ...}
  else ошибка и язык ru
    SPA->>RTDB: saveFirebase() / pushFirebaseNew()
  end
```

### Fallback: `POST https://set.mycar-mobi.workers.dev/`

Вызывается только при ошибке `set.php` и не-русском языке (или Украина).

**Запрос**: JSON-строка:

```json
{
  "uid": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4",
  "CarsData": "[{\"car\":{...},\"events\":[],\"tasks\":[]}]",
  "Stock": "[]",
  "Notes": "[]",
  "Settings": "{\"app\":{...}}",
  "date": "1797677999000"
}
```

**Ответ**: `200` / число (клиент считает успехом `d > 0`).

### Fallback: `POST https://get.mycar-mobi.workers.dev/`

**Запрос**: JSON-строка `{"uid": "...", "date": true}` или `{"uid": "..."}`.
**Ответ**: JSON состояния / timestamp / `0`.

---

## 3. Firebase RTDB (резервный и служебный слой)

### Пути

| Путь | Назначение |
|---|---|
| `/users/{uid}/CarsData` | Копия массива машин |
| `/users/{uid}/Notes` | Копия заметок |
| `/users/{uid}/Stock` | Копия склада |
| `/users/{uid}/Settings` | Настройки; `Settings/date` — метка синхронизации |
| `/users/{uid}/plus` | Статус платного тарифа (`lite`, `plus`, `pro`, `trial`) |
| `/users/{uid}/uid` | Привязка устройства (Cordova) |
| `/users/{device.uuid}/uid` | Связь UUID устройства с uid |

### REST-пример

```http
PATCH https://mycar-tkachuk-ru.firebaseio.com/users/u1d2e3f4g5h6i7j8k9l0m1n2o3p4.json HTTP/1.1
Content-Type: application/json

{
  "CarsData": [{"car": {"id": 1734567890123}, "events": [], "tasks": []}],
  "Stock": []
}
```

```http
PATCH https://mycar-tkachuk-ru.firebaseio.com/users/u1d2e3f4g5h6i7j8k9l0m1n2o3p4/Settings.json HTTP/1.1
Content-Type: application/x-www-form-urlencoded

{"date": 1797677999000, "user": {"uid": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4"}}
```

Новая RTDB: `https://mycar-mobi-app-default-rtdb.europe-west1.firebasedatabase.app` (используется при `localStorage.DatabaseNew === "true"`).

```mermaid
flowchart LR
  A["saveData()"] --> B{"PHP set.php OK?"}
  B -->|"да"| C["touch set.php {uid,date}"]
  C --> D["Удалить дубли в RTDB<br/>(database1 и database2)"]
  D --> E["PATCH Settings.json"]
  B -->|"нет, не ru"| F["set.mycar-mobi.workers.dev"]
  B -->|"нет, ru"| G["saveFirebase() в RTDB"]
  G --> H["pushNew остаётся в LS.PushNew<br/>повтор при следующей синхронизации"]
```

---

## 4. Клиентская синхронизация и конфликты

- `saveDataNew()` запускается через 2 с после последнего `saveData()`.
- Если `pushNew.length` и `lastSync < now - 60000`, вызывается `syncStart()`, затем повтор.
- `getBD(uid, date=true)` сравнивает серверную метку с локальной `settings.date`.
- При входе в аккаунт (`syncDataDisk`) возможны ветки:
  - локальных данных нет → загрузить серверные;
  - на сервере нет машин, а локально есть → предложить загрузить локальные;
  - на сервере меньше данных, чем локально → диалог:

```text
Синхронизация
В новых данных меньше событий: 1 против текущих 13.

Загрузить новые данные?
Будет создана резервная копия текущих данных.
[НЕТ] [ДА]
```

- Перед перезаписью/загрузкой создаётся резервная копия в `IndexedDB` (`Backup/backups`) и (на Cordova) файл `MyCar-OldData(YYYY-MM-DD).json`.
- `filterDatas()` перед сохранением удаляет пустые строки `""` и пустые объекты внутри массивов у **уже существующих** записей; новая запись, добавленная после `filterDatas()`, попадает в первый `set.php` «как есть» (с пустыми строками), а очищается уже при следующем сохранении.

```mermaid
stateDiagram-v2
  [*] --> Guest: нет uid
  Guest --> LoggedIn: вход (Google/Yandex/email)
  LoggedIn --> Loading: syncStart()
  Loading --> Same: серверная date == локальная
  Loading --> Pull: серверная date > локальная
  Loading --> Push: локальная date > серверная
  Loading --> Conflict: локально больше данных
  Conflict --> Pull: пользователь нажал ДА
  Conflict --> Push: пользователь нажал НЕТ
  Pull --> Ready
  Push --> Ready
  Same --> Ready
  Ready --> Saving: saveData()
  Saving --> Ready: set.php 200
  Saving --> Retry: ошибка сети
  Retry --> Saving: следующая попытка
```

## Связанные документы

- [02. Аутентификация](02-authentication.md)
- [04. Модель данных](04-data-model.md)
- [11. Флоу и сценарии](11-flows.md)
