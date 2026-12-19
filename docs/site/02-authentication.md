# 02. Аутентификация и аккаунт

## Общая схема

```mermaid
flowchart TD
  A["Экран входа /login/"] --> B{"Способ"}
  B -->|"E-mail + пароль"| C["Firebase Auth<br/>signInWithEmailAndPassword / createUserWithEmailAndPassword"]
  B -->|"Google"| D["Google Identity Services<br/>popup → code"]
  D --> E["POST mycar.mobi/oauth/g.php<br/>{code} → access_token, id_token, refresh_token"]
  E --> F["Firebase Auth<br/>signInWithIdp (id_token + access_token)"]
  B -->|"Yandex"| G["Yandex OAuth → code"]
  G --> H["POST mycar.mobi/oauth/y.php<br/>{code} → access_token, refresh_token"]
  H --> I["POST mycar.mobi/oauth/y_user.php<br/>{code: access_token} → default_email, psuid"]
  I --> J["Firebase Auth<br/>email=default_email, pass=psuid"]
  B -->|"Apple"| K["Firebase OAuthProvider('apple.com') / Cordova SignInWithApple"]
  B -->|"QR"| L["QR-код со stamp → Firebase RTDB /users/{uid}"]
  C --> M["Единый объект user:<br/>{uid, displayName, email, photoURL, providerId, provider}"]
  F --> M
  J --> M
  K --> M
  L --> M
  M --> N["signIn(user)<br/>settings.user = user, uid = user.uid"]
  N --> O["syncStart() → get.php / диск"]
```

## Эндпоинты

| Метод | URL | Назначение |
|---|---|---|
| POST | `https://mycar.mobi/oauth/g.php` | Обмен Google `code` на токены (access/id/refresh) |
| POST | `https://mycar.mobi/oauth/g_refresh.php` | Обновление Google access_token по refresh_token |
| POST | `https://google.mycar-mobi.workers.dev/` | Fallback для двух ручек выше |
| POST | `https://mycar.mobi/oauth/y.php` | Обмен Yandex `code` на токены |
| POST | `https://mycar.mobi/oauth/y_refresh.php` | Обновление Yandex access_token |
| POST | `https://mycar.mobi/oauth/y_user.php` | Данные пользователя Yandex по access_token |
| POST | `https://mycar.mobi/oauth/y_data.php` | Чтение файла с Yandex Disk через прокси |
| POST | `https://mycar.mobi/oauth/get_users.php` | Поиск связанных аккаунтов по e-mail / uid |
| POST | `https://mycar.mobi/oauth/m_sing.php` | Вход/регистрация по e-mail через прокси (fallback) |
| POST | `https://mail.mycar-mobi.workers.dev/` | Fallback для `m_sing.php` |
| POST | `https://mycar.mobi/db/move.php` | Перенос/объединение данных между uid |
| POST | `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=...` | Firebase: вход через Google id_token |
| POST | `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=...` | Firebase: профиль по idToken |
| GET | `https://oauth.yandex.ru/authorize?...` | Yandex OAuth (внешний) |
| — | Firebase SDK | Email/password, Apple, сброс пароля, выход |

---

## 1. Google OAuth: обмен кода

### `POST https://mycar.mobi/oauth/g.php`

**Запрос** (`application/x-www-form-urlencoded`)

| Параметр | Тип | Описание |
|---|---|---|
| `code` | string | Код авторизации из Google Identity Services (`initCodeClient`) |

```http
POST /oauth/g.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

code=4%2F0Abco6Uk8EXAMPLE_CODE
```

**Ответ** `200 OK`, JSON:

```json
{
  "access_token": "ya29.a0AfEXAMPLE_ACCESS",
  "expires_in": 3599,
  "refresh_token": "1//0cEXAMPLE_REFRESH",
  "scope": "openid https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file",
  "token_type": "Bearer",
  "id_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6IkVYQU1QTEUifQ.eyJzdWIiOiIxMTExMTExMTExMTExMTExMTExMSJ9.EXAMPLE"
}
```

**Ошибки/нюансы**
- При ошибке сети/HTTP клиент уходит на `https://google.mycar-mobi.workers.dev/` с JSON `{code, refresh_token, grant_type}`.
- `refresh_token` сохраняется в `settings.disk.g` и используется для обновления и доступа к Google Drive.
- `id_token` + `access_token` передаются в Firebase `signInWithIdp`.

```mermaid
sequenceDiagram
  autonumber
  participant B as Браузер
  participant G as Google Identity Services
  participant M as mycar.mobi/oauth/g.php
  participant F as Firebase Auth
  B->>G: initCodeClient().requestCode()
  G-->>B: authorization code
  B->>M: POST {code}
  M->>G: обмен code → tokens
  G-->>M: access_token, id_token, refresh_token
  M-->>B: JSON токенов
  B->>F: signInWithIdp {id_token, access_token, providerId: google.com}
  F-->>B: user {localId, email, displayName, photoURL, idToken, refreshToken}
```

### `POST https://mycar.mobi/oauth/g_refresh.php`

**Запрос**: `code=<refresh_token>` (параметр исторически называется `code`).

```http
POST /oauth/g_refresh.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

code=1%2F%2F0cEXAMPLE_REFRESH
```

**Ответ** `200 OK`:

```json
{
  "access_token": "ya29.a0AfEXAMPLE_ACCESS_2",
  "expires_in": 3599,
  "scope": "openid https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file",
  "token_type": "Bearer",
  "id_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6IkVYQU1QTEUifQ.eyJzdWIiOiIxMTExIn0.EXAMPLE"
}
```

### `POST https://google.mycar-mobi.workers.dev/`

Fallback при недоступности `g.php` / `g_refresh.php`.

**Запрос** (JSON-строка в теле):

```json
{
  "code": "4/0AbcoEXAMPLE_CODE",
  "refresh_token": "",
  "grant_type": ""
}
```

**Ответ**: JSON тех же токенов, что у `g.php` / `g_refresh.php`.

---

## 2. Firebase: вход по Google id_token

### `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=<FIREBASE_WEB_API_KEY>`

> `<FIREBASE_WEB_API_KEY>` — публичный веб-ключ Firebase из `js/app.js` (не секрет, но в документации заменён плейсхолдером).

**Запрос** `application/json`:

```json
{
  "requestUri": "http://localhost",
  "returnSecureToken": true,
  "postBody": "&id_token=eyJhbGciOiJSUzI1NiIsEXAMPLE&access_token=ya29.a0AfEXAMPLE&providerId=google.com"
}
```

**Ответ** `200 OK` (поля сокращены):

```json
{
  "federatedId": "https://accounts.google.com/111111111111111111111",
  "providerId": "google.com",
  "email": "driver@example.com",
  "emailVerified": true,
  "firstName": "Андрей",
  "fullName": "Андрей Тестовый",
  "lastName": "Тестовый",
  "photoUrl": "https://lh3.googleusercontent.com/a/EXAMPLE=s96-c",
  "localId": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4",
  "displayName": "Андрей Тестовый",
  "idToken": "eyJhbGciOiJSUzI1NiIsEXAMPLE",
  "oauthAccessToken": "ya29.a0AfEXAMPLE",
  "refreshToken": "AMf-vBxEXAMPLE",
  "expiresIn": "3600",
  "oauthIdToken": "eyJhbGciOiJSUzI1NiIsEXAMPLE",
  "rawUserInfo": "{\"email\":\"driver@example.com\"}",
  "kind": "identitytoolkit#VerifyAssertionResponse"
}
```

`localId` становится `uid` и используется во всех запросах данных.

```mermaid
sequenceDiagram
  autonumber
  participant B as Браузер
  participant F as identitytoolkit
  participant DB as mycar.mobi/oauth/get_users.php
  B->>F: POST accounts:signInWithIdp
  F-->>B: localId (uid), idToken, профиль
  B->>DB: POST {mail, uid}
  DB-->>B: [{uid, provider, email}]
  Note over B,DB: Если найдено >1 связанного uid —<br/>предлагается объединить/перенести данные
```

---

## 3. Yandex OAuth

### `POST https://mycar.mobi/oauth/y.php`

**Запрос** (`application/x-www-form-urlencoded`):

```http
POST /oauth/y.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

code=1234567
```

**Ответ** `200 OK`, JSON (пример):

```json
{
  "access_token": "y0_AgEXAMPLE_ACCESS",
  "refresh_token": "1:EXAMPLE_REFRESH",
  "expires_in": 31536000,
  "token_type": "bearer"
}
```

При ошибке: `{"error": "invalid_grant", "error_description": "Code has expired"}`.

### `POST https://mycar.mobi/oauth/y_refresh.php`

**Запрос**: `code=<refresh_token>` → **Ответ**: `{"access_token": "y0_AgEXAMPLE_NEW", ...}`.

### `POST https://mycar.mobi/oauth/y_user.php`

**Запрос**: `code=<Yandex access_token>`

**Ответ** `200 OK`:

```json
{
  "login": "driver",
  "real_name": "Андрей Тестовый",
  "default_email": "driver@yandex.ru",
  "psuid": "1.2345678901234567890EXAMPLE",
  "default_avatar_id": "1234567/EXAMPLE",
  "emails": ["driver@yandex.ru"]
}
```

Клиент использует `default_email` как e-mail и `psuid` как пароль для Firebase Auth (вход или создание пользователя), затем ставит `provider = "yandex"`.

### `POST https://mycar.mobi/oauth/y_data.php`

**Запрос**: `code=<Yandex access_token>&url=<ссылка на файл с Disk>`

**Ответ**: содержимое JSON-файла (`CarsData.json`) как текст.

Fallback: `GET https://yandex.mycar-mobi.workers.dev?token=<access_token>&path=<url>`.

```mermaid
sequenceDiagram
  autonumber
  participant B as Браузер
  participant Y as oauth.yandex.ru
  participant M as mycar.mobi/oauth
  participant F as Firebase Auth
  B->>Y: authorize (client_id, redirect_uri)
  Y-->>B: code
  B->>M: POST y.php {code}
  M-->>B: access_token, refresh_token
  B->>M: POST y_user.php {code: access_token}
  M-->>B: default_email, psuid, real_name
  B->>F: signInWithEmailAndPassword(default_email, psuid)
  alt нет пользователя
    B->>F: createUserWithEmailAndPassword(...)
  end
  F-->>B: user (uid) → provider = yandex
```

---

## 4. Вход по e-mail / паролю

Основной путь — Firebase SDK:
- вход: `firebase.auth().signInWithEmailAndPassword(email, pass)`;
- регистрация: `createUserWithEmailAndPassword(email, pass)`;
- сброс пароля: `firebase.auth().sendPasswordResetEmail(email)`.

При сетевой ошибке (`auth/network-request-failed`) используется прокси.

### `POST https://mycar.mobi/oauth/m_sing.php`

**Запрос** (JSON-строка в теле):

```json
{
  "event": "",
  "email": "driver@example.com",
  "pass": "P@ssw0rd-example"
}
```

`event = "signUp"` — регистрация, пустой `event` — вход.

**Ответ** `200 OK` — JSON-строка ответа Firebase:

```json
{
  "localId": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4",
  "email": "driver@example.com",
  "displayName": "",
  "idToken": "eyJhbGciOiJSUzI1NiIsEXAMPLE",
  "registered": true,
  "refreshToken": "AMf-vBxEXAMPLE",
  "expiresIn": "3600",
  "kind": "identitytoolkit#SignupNewUserResponse"
}
```

**Ошибка**:

```json
{
  "error": {
    "code": 400,
    "message": "INVALID_PASSWORD",
    "errors": [{"message": "INVALID_PASSWORD", "domain": "global", "reason": "invalid"}]
  }
}
```

Клиент обрабатывает `EMAIL_NOT_FOUND` (ищет пользователя через `get_users.php`), `INVALID_PASSWORD`, `TOO_MANY_ATTEMPTS_TRY_LATER`.

### `POST https://mail.mycar-mobi.workers.dev/`

Fallback: то же тело и ответ, что у `m_sing.php`.

### `POST https://mycar.mobi/oauth/get_users.php`

**Запрос**:

```http
POST /oauth/get_users.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

mail=driver%40example.com&uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4
```

**Ответ** `200 OK`:

```json
[
  {
    "uid": "u1d2e3f4g5h6i7j8k9l0m1n2o3p4",
    "provider": "google.com",
    "email": "driver@example.com"
  }
]
```

Если пользователей нет — `[]`.

```mermaid
sequenceDiagram
  autonumber
  participant B as Браузер
  participant F as Firebase Auth
  participant M as mycar.mobi/oauth/m_sing.php
  participant W as mail.mycar-mobi.workers.dev
  participant U as get_users.php
  B->>F: signInWithEmailAndPassword
  alt сеть недоступна
    B->>M: POST JSON {event, email, pass}
    alt M недоступен
      B->>W: POST JSON {event, email, pass}
    end
  end
  alt EMAIL_NOT_FOUND
    B->>U: POST {mail}
    U-->>B: [{uid, provider, email}] или []
  end
```

---

## 5. Apple Sign In

- Web: `firebase.auth().signInWithPopup(new firebase.auth.OAuthProvider('apple.com'))`.
- Cordova: плагин `SignInWithApple` → `cordova.plugins.firebase.auth.signInWithApple(identityToken)`.
- После входа `provider = "apple.com"`.

---

## 6. QR-вход

- На устройстве A: `singQR()` создаёт `uidStamp = addStamp(user.uid)` (uid + временная метка) и показывает QR + текст; таймер 5 минут.
- На устройстве B: `singScanQR()` / `scanQR()` сканирует QR (камера, файл, PDF) → `scanQRData()` → `checkStamp()` → вход по uid из Firebase RTDB.
- Используются ветки Firebase RTDB `/users/{uid}/...` (см. `js/qr.js`).

---

## 7. Сброс пароля

```mermaid
sequenceDiagram
  participant B as Браузер
  participant F as Firebase Auth
  B->>F: sendPasswordResetEmail(email)
  F-->>B: успех / ошибка (auth/user-not-found и т.п.)
  Note over B: Показывает toast «письмо отправлено»
```

---

## 8. Выход (`signOut`)

- `firebase.auth().signOut()`, затем `localStorage.clear()`, очистка IndexedDB `Data`, `LS.SignOut = true`, `LS.lastLogin`, перезагрузка страницы.
- Данные на сервере не меняются.

## 9. Удаление аккаунта (`singDelAcc`)

Двухшаговое подтверждение, затем:

```js
context = stock = notes = [];
settings = {};
saveData();          // → POST set.php с пустыми CarsData/Stock/Notes/Settings
setTimeout(() => signOut(true), 5000);
```

**Запрос** `POST https://mycar.mobi/db/set.php` (после очистки):

```http
uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&CarsData=%5B%5D&Stock=%5B%5D&Notes=%5B%5D&Settings=%7B%7D&date=1797677999000
```

**Ответ**: `200`.

> [!CAUTION] Необратимо
> Удаление аккаунта очищает серверный блоб без возможности восстановления.

## 10. Привязка/перенос аккаунта (`move.php`)

### `POST https://mycar.mobi/db/move.php`

Вызывается при входе «вторым» способом (`signIn(data, second=true)`), когда нужно перенести данные со старого uid на новый.

**Запрос**:

```http
POST /db/move.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&uid2=u9z8y7x6w5v4u3t2s1r0q9p8o7n6&l=true
```

| Параметр | Описание |
|---|---|
| `uid` | Текущий uid |
| `uid2` | uid, с которого переносятся данные |
| `l` | Флаг `true` (передаётся всегда) |

**Ответ**: не используется клиентом (предположительно `200`).

```mermaid
sequenceDiagram
  participant B as Браузер
  participant M as mycar.mobi/db/move.php
  B->>M: POST {uid, uid2, l: true}
  M-->>B: 200
  Note over B: Клиент переключает settings.user.uid на uid2<br/>и запускает syncStart(true)
```

## Связанные документы

- [03. Данные и синхронизация](03-data-and-sync.md)
- [09. Настройки и аккаунт](09-settings-and-account.md)
- [13. Особенности и безопасность](13-quirks-and-security.md)
