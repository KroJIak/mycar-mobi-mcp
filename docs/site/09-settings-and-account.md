# 09. Настройки и аккаунт

## Объект `Settings`

```json
{
  "app": {
    "lang": "ru",
    "symbol": "₽",
    "units": "Europe",
    "wallet_fract": "2",
    "wallet_form": "ru",
    "date_form": "DD.MM.YYYY",
    "price": ["on"],
    "full": [],
    "expense": [],
    "adress_fuel": [],
    "fab": [],
    "mcy": [],
    "scan": [],
    "fuelMarks": "",
    "fuelMarkTrue": [],
    "date_year": [],
    "hideData": false
  },
  "size": "small",
  "theme": "theme-dark",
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
  "GDisk": "1EXAMPLEfolderID0000000000000000",
  "disk": {
    "g": { "access_token": "ya29...", "refresh_token": "1//...", "expires_in": 3599, "scope": "...", "token_type": "Bearer", "id_token": "..." },
    "y": { "access_token": "y0_...", "refresh_token": "1:...", "expires_in": 31536000, "token_type": "bearer" }
  },
  "token": "FCM_TOKEN_EXAMPLE",
  "version": "2.2.301",
  "versionCode": "22301",
  "date": 1797673709745,
  "online": "2026-12-19T13:10"
}
```

### Поля `Settings.app`

| Поле | Тип | Допустимые значения | Смысл |
|---|---|---|---|
| `lang` | string | `ru`, `uk`, `en`, `de`, `bg`, `by`, `ro` | Язык интерфейса |
| `symbol` | string | `₽`, `$`, `€`, `£`, `¥`, `BYN`, `Br`, `₴`, `грн.`, `₸`, `KZT`, `Теңге`, `сўм`, `CZK`, `Kč`, `₪`, `₼`, `֏`, `PLN`, `zł`, `лев`, `₾`, `GEL`, `лари` | Валюта |
| `units` | enum | `Europe` (л/100км), `Asia` (км/л), `UK` (литры/мили), `US` (галлоны/мили) | Единицы |
| `wallet_fract` | string | `"0"`…`"4"` | Знаков после запятой |
| `wallet_form` | enum | `"ru"`, `"en"` | Формат разделителей чисел |
| `date_form` | enum | `DD.MM.YYYY`, `MM-DD-YYYY`, `DD-MM-YYYY`, `DD/MM/YYYY`, `YYYY-MM-DD` | Формат даты |
| `price` | `[]` \| `["on"]` | | Показывать цену за литр |
| `full` | `[]` \| `["on"]` | | Всегда считать бак полным |
| `expense` | `[]` \| `["on"]` | | Учитывать заправки в расходах |
| `adress_fuel` | `[]` \| `["on"]` | | Показывать поле адреса АЗС |
| `fab` | `[]` \| `["on"]` | | Плавающая кнопка вместо нижней панели |
| `mcy` | `[]` \| `["on"]` | | Мультивалютный пересчёт |
| `scan` | `[]` \| `["on"]` | | QR-сканер чеков |
| `fuelMarks` | string | `"АИ-100, АИ-98"` | Пользовательские марки топлива (через запятую) |
| `fuelMarkTrue` | `[]` \| `["on"]` | | Заменить стандартные марки пользовательскими |
| `date_year` | `[]` \| `["on"]` | | Показывать год в датах |
| `hideData` | boolean | | Скрывать данные на фото/экране |
| `listComplete` | bool/array | | Служебный флаг |

### Прочие поля

| Поле | Описание |
|---|---|
| `size` | Размер интерфейса: `normal`, `big`, `small`, `system` |
| `theme` | `theme-dark`, `theme-light`, `theme-auto` |
| `user` | Профиль: `uid`, `displayName`, `email`, `photoURL`, `providerId`, `provider` |
| `device` | До 10 записей `{d: timestamp, m: модель/браузер, u: uuid, v: версия}` |
| `disk.g`, `disk.y` | Токены Google/Yandex для бэкапа и фото |
| `GDisk` | ID папки `MyCar` в Google Drive |
| `token` | Push/FCM токен |
| `version`, `versionCode` | Версия клиента |
| `date`, `online` | Метка последней синхронизации / время онлайна |

---

## Экран настроек (`/settings/`)

### Поля формы

| Элемент | name/id | Примечание |
|---|---|---|
| Язык | `#lang` | select из `translation` |
| Валюта | `#symbol` | autocomplete `text.symbol_val` |
| Единицы | `#units` | `Europe`, `Asia`, `UK`, `US` |
| Мультивалютность | `#mcy` | checkbox; при включении `getCurrency()` |
| FAB | `#fab` | checkbox |
| Скрывать данные | `#hideData` | checkbox |
| Цена топлива | `#price` | checkbox |
| Полный бак всегда | `#full` | checkbox |
| Учитывать в расходах | `#expense` | checkbox |
| Адрес АЗС | `#adress_fuel` | checkbox |
| QR-скан | `#scan` | checkbox |
| Марки топлива | `#fuelMarks` | text |
| Заменять марки | `#fuelMarkTrue` | checkbox |
| Формат даты | `#date_form` | select |
| Год в дате | `#date_year` | checkbox |
| Формат чисел | `#wallet_form` | select `ru`/`en` |
| Дробей | `#wallet_fract` | number 0–4 |
| Тема | `.theme` | циклическое переключение |
| Размер | `.size` | циклическое переключение |
| Бэкап | `backup_get()`, `restoreBackup()` | локальный `backup.json` / IndexedDB |

### Поток сохранения настроек

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/settings/)
  participant LS as localStorage
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Меняет настройки
  SPA->>SPA: pageBeforeRemove: convertToData('#form')
  SPA->>SPA: settings.app = f, LS.Settings = JSON.stringify(settings)
  alt изменились lang/symbol/units/форматы/чекбоксы/тема
    SPA->>SPA: location.reload()
  end
  Note over SPA: На сервер уйдёт при следующем saveData()<br/>(любое событие/машина/настройки)
  SPA->>DB: POST set.php {..., Settings: JSON.stringify(settings), ...}
  DB-->>SPA: 200
```

> [!WARNING] Особенность синхронизации настроек
> В `loadData()` из серверного `Settings.app` восстанавливаются `lang`, `symbol`, `price`, `full`, `expense`, `adress_fuel`, `fuelMarks`, `date_form`, `wallet_fract`, `wallet_form`, `listComplete`, но **не восстанавливается `units`**. Если в браузере уже был `localStorage.Settings` с другими единицами (например, `US` из-за локали `en-US`), после входа они останутся локальными и при следующем сохранении перезапишут серверное значение.

---

## Экран аккаунта (`/account/`)

| Элемент | Действие |
|---|---|
| Аватар/имя | `photoLogo('user')`, `#userName` — редактирование профиля |
| Тариф | ссылка на `/plus/` |
| QR | `singQR()` — показать QR для входа на другом устройстве |
| Google / Yandex | `googleSignIn(true)` / `yandexSignIn(true)` — привязка второго способа входа (`second=true` → `move.php`) |
| Apple / e-mail | ссылки `/login/#apple`, `/login/#other` |
| Сменить пароль | `singResetPas()` → `sendPasswordResetEmail(user.email)` |
| Выйти | `signOut()` |
| Удалить аккаунт | `singDelAcc()` — двойное подтверждение, очистка блоба, выход |

### Привязка второго провайдера

```mermaid
sequenceDiagram
  participant U as Пользователь
  participant SPA as SPA (/account/)
  participant P as mycar.mobi/oauth
  participant F as Firebase Auth
  participant DB as mycar.mobi/db/move.php
  U->>SPA: «Привязать Google/Yandex»
  SPA->>P: OAuth-обмен (g.php / y.php + y_user.php)
  P-->>SPA: данные второго аккаунта (uid2)
  SPA->>F: вход вторым провайдером
  SPA->>DB: POST move.php {uid, uid2, l:true}
  DB-->>SPA: 200
  SPA->>SPA: signIn(data, second=true) → uid = uid2
```

---

## Локальный бэкап и восстановление

- `backupDB('Data', 'CarsData', 'save', context)` — IndexedDB, база `Data`, store `CarsData`.
- `backupDB('Backup', 'backups', 'save', [...])` — история резервных копий (до 10).
- На Cordova: `backup.json` в `externalDataDirectory`/`syncedDataDirectory`; `backup_get()` / `restoreBackup()`.
- В веб-версии кнопки бэкапа работают с IndexedDB (`backupChack`, `backupData`).

```mermaid
flowchart LR
  A["saveData()"] --> B["backupDB('Data','CarsData','save', context)"]
  A --> C["backupData() → backupDB('Backup','backups',...)"]
  D["restoreBackup()"] --> E["IndexedDB Backup/backups"]
  E --> F["loadData(backup) → context/stock/notes"]
```

## Связанные документы

- [02. Аутентификация](02-authentication.md)
- [03. Данные и синхронизация](03-data-and-sync.md)
- [10. Служебные эндпоинты](10-auxiliary-endpoints.md)
