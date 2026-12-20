<div align="right">
  <a href="../README.md"><strong>English</strong></a> | <strong>Русский</strong>
</div>

<p align="center">
  <img src="./assets/banner.ru.svg" alt="mycar-mobi-mcp — локальный MCP-сервер для MyCar.Mobi" width="100%">
</p>

<p align="center">
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-%E2%89%A520-111111?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="MCP stdio" src="https://img.shields.io/badge/MCP-stdio-ff8a4c?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Без внешних серверов" src="https://img.shields.io/badge/внешние%20серверы-не%20нужны-4ade80?style=flat-square">
  <img alt="Лицензия MIT" src="https://img.shields.io/badge/лицензия-MIT-111111?style=flat-square">
</p>

<p align="center">
  <a href="#что-это">Что это</a> •
  <a href="#быстрый-старт">Быстрый старт</a> •
  <a href="#вход-в-аккаунт">Вход</a> •
  <a href="#инструменты">Инструменты</a> •
  <a href="#как-это-работает">Как это работает</a> •
  <a href="#безопасность">Безопасность</a> •
  <a href="#скилл-и-документация">Скилл и документация</a> •
  <a href="#разработка">Разработка</a>
</p>

<table>
  <tr>
    <td align="center"><strong>41</strong><br>MCP-инструмент</td>
    <td align="center"><strong>3</strong><br>способа входа</td>
    <td align="center"><strong>0</strong><br>внешних серверов</td>
    <td align="center"><strong>0600</strong><br>права на файл сессии</td>
    <td align="center"><strong>13</strong><br>глав документации API</td>
  </tr>
</table>

## Что это

Локальный [MCP-сервер](https://modelcontextprotocol.io/) для личного аккаунта [MyCar.Mobi](https://app.mycar.mobi/) — трекера расходов на автомобиль. С ним AI-агент ведёт машины, заправки, сервис, пробег, напоминания, детали, склад и заметки прямо из чата.

Сервер запускается как дочерний процесс MCP-клиента и общается по stdio. Он ходит напрямую в `mycar.mobi/db/get.php` и `set.php` с `uid` аккаунта, сохранённым локально. Нечего деплоить: нет бэкенда, OAuth-прокси и телеметрии.

> [!IMPORTANT]
> У MyCar.Mobi нет официального публичного API. Проект неофициальный, рассчитан на личное использование и может сломаться, если сайт изменится. Данные не уходят никуда, кроме самого MyCar.Mobi.

## Быстрый старт

```bash
git clone git@github.com:KroJIak/mycar-mobi-mcp.git
cd mycar-mobi-mcp
npm install
npm run build
node dist/cli.js login        # откроет браузер и дождётся входа
```

По желанию можно поставить CLI глобально:

```bash
npm link                      # команда `mycar-mobi-mcp` появится в PATH
mycar-mobi-mcp login
mycar-mobi-mcp status
```

### Подключение клиента

**OpenCode** (`opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "mycar": {
      "type": "local",
      "command": ["node", "/абсолютный/путь/до/mycar-mobi-mcp/dist/cli.js"],
      "enabled": true
    }
  }
}
```

**Claude Desktop, Cursor и другие клиенты с `mcpServers`:**

```json
{
  "mcpServers": {
    "mycar": {
      "command": "node",
      "args": ["/абсолютный/путь/до/mycar-mobi-mcp/dist/cli.js"]
    }
  }
}
```

Если выполнен `npm link`, укажите `"command": "mycar-mobi-mcp"` без аргументов.

### Переменные окружения

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `MYCAR_CONFIG_DIR` | `$XDG_CONFIG_HOME/mycar-mobi-mcp` или `~/.config/mycar-mobi-mcp` (`%APPDATA%\mycar-mobi-mcp` в Windows) | `session.json` и `backups/` |
| `MYCAR_CHROME_PATH` | автоопределение Chrome/Chromium (Chrome, Chromium и Edge в macOS/Windows) | Браузер для `mycar_auth_login` |
| `MYCAR_CHROME_PROFILE_DIR` | `chrome-profile/` внутри каталога конфигурации | Отдельный постоянный профиль Chrome для входа через браузер |
| `MYCAR_API_BASE` | `https://mycar.mobi/db` | Другой адрес API данных |
| `MYCAR_APP_URL` | `https://app.mycar.mobi/` | Другой адрес страницы входа |

## Вход в аккаунт

Пароли не хранятся — только Firebase `uid` и краткий профиль в `session.json` с правами `0600`.

- **Через агента.** Скажите «войди в аккаунт» или вызовите `mycar_auth_login`. Он запускает обычное окно Chrome с отдельным постоянным профилем (хранится в `chrome-profile/` внутри каталога конфигурации) и подключается по протоколу DevTools — это не Playwright-браузер, поэтому Google не отклоняет вход как автоматизированный. Войдите на `app.mycar.mobi` через Google, Yandex, e-mail/пароль или QR. Инструмент читает `uid` со страницы (только когда браузер вернулся на origin MyCar.Mobi), проверяет его на сервере и закрывает браузер. Профиль переиспользуется, поэтому при уже открытой сессии вход происходит сразу. Инструмент ждёт 55 с, чтобы успеть до 60-секундного таймаута MCP-клиента; для более долгого ожидания используйте CLI.
- **Через терминал.** `mycar-mobi-mcp login` делает то же самое и ждёт до 5 минут. `mycar-mobi-mcp login --uid <uid>` сохраняет готовый Firebase `uid` без браузера.
- **Если сессии нет**, любой инструмент данных вернёт `NOT_AUTHENTICATED` с подсказкой, а скилл велит агенту предложить `mycar_auth_login`.
- **Выход.** `mycar_auth_logout` или `mycar-mobi-mcp logout` удаляет локальную сессию; данные на сервере не меняются.

`mycar_auth_status` проверяет локальный файл без сети; `mycar_auth_me` читает профиль с сервера.

## Инструменты

Все инструменты возвращают JSON текстом. Ошибки приходят с `isError: true` и стабильным кодом (`NOT_AUTHENTICATED`, `VALIDATION_ERROR`, `NOT_FOUND`, `CONFLICT`, `API_ERROR`). `carId` можно не указывать в инструментах, которые его принимают, если активная машина однозначна; `mycar_car_select`, `mycar_car_archive` и `mycar_car_delete` требуют его обязательно.

### Авторизация и синхронизация

| Инструмент | Что делает |
|---|---|
| `mycar_auth_status` | Статус локальной сессии, без сети |
| `mycar_auth_login` | Вход через браузер (по умолчанию), `credentials` или `uid` |
| `mycar_auth_me` | Профиль с сервера, число машин, настройки без токенов |
| `mycar_auth_logout` | Удалить локальную сессию |
| `mycar_sync` | Свежее чтение: метка сервера и количество сущностей |

### Машины

| Инструмент | Что делает |
|---|---|
| `mycar_cars_list` | Машины с расчётным пробегом, числом событий/напоминаний и активной машиной |
| `mycar_car_get` | Полная карточка машины, события и напоминания |
| `mycar_car_select` | Выбрать машину по умолчанию для вызовов без `carId` |
| `mycar_car_create` | Создать машину (обязательна только `mark`) |
| `mycar_car_update` | Частично изменить поля; больший `probeg`/`hours` создаёт событие пробега |
| `mycar_car_archive` | В архив или из архива |
| `mycar_car_delete` | Необратимо; нужен `confirm: true`, сначала пишется бэкап |

### События

| Инструмент | Что делает |
|---|---|
| `mycar_events_list` | Список от новых к старым, фильтр по типу, пагинация |
| `mycar_event_get` | Одно событие по `id` |
| `mycar_event_add` | Общее добавление: `probeg`, `fuel`, `oil`, `service`, `other`, `tank` |
| `mycar_fuel_add` | Заправка: `probeg` и любые два из `volume`, `price`, `wallet`; `full` |
| `mycar_service_add` | Сервис с `detailes[]`; если `wallet` не указан, суммы строк складываются; строки с `f`/`d` создают деталь или списывают её со склада |
| `mycar_other_add` | Расход или доход (`profit: true`) |
| `mycar_probeg_add` | Отдельная точка пробега |
| `mycar_event_update` | Частичное изменение события; пробег сверяется с остальными событиями |
| `mycar_event_delete` | Удалить событие (`confirm: true`); ссылки на удалённую деталь вычищаются |

### Напоминания, детали, склад

| Инструмент | Что делает |
|---|---|
| `mycar_reminders_list` / `mycar_reminder_add` / `mycar_reminder_update` / `mycar_reminder_delete` | Напоминания по дате, пробегу `run`, `run_hours` или объёму топлива, с повтором (`1year`, `6month`, `2week`, `30day`); удаление требует `confirm: true` |
| `mycar_reminder_complete` | Отмечает выполненным или переносит повторяющееся напоминание (сохраняя время дня) и предлагает добавить событие |
| `mycar_details_list` / `mycar_detail_add` / `mycar_detail_update` / `mycar_detail_delete` | Установленные детали с историей, полями ресурса и сезоном шин; удаление требует `confirm: true` |
| `mycar_detail_follow` | Добавить `install` / `remove` в историю или `archive` / `unarchive` (для склада — только архив/разархивация) |
| `mycar_stock_list` / `mycar_stock_add` / `mycar_stock_update` / `mycar_stock_delete` | Склад: не входит в расходы машины, пока деталь не установлена через сервис с `detailes [{d: id}]`; удаление требует `confirm: true` |

### Заметки, настройки, экспорт

| Инструмент | Что делает |
|---|---|
| `mycar_notes_list` | Поиск по тексту и тегу, показ или скрытие архива |
| `mycar_note_save` / `mycar_note_delete` | Создать или частично изменить заметку / удалить её (`confirm: true`) |
| `mycar_settings_get` / `mycar_settings_update` | Чтение или частичное изменение `Settings.app` (язык, валюта, единицы, форматы даты/чисел, флаги) |
| `mycar_export` | Полный очищенный JSON и файл бэкапа на диске |

## Как это работает

```mermaid
flowchart LR
  A["AI-клиент<br/>OpenCode · Claude · Codex · Grok"] -->|"stdio JSON-RPC"| B["mycar-mobi-mcp"]
  B -->|"POST get.php / set.php"| C["MyCar.Mobi<br/>один JSON-блоб"]
  B --> D["session.json<br/>права 0600"]
  B --> E["backups/<br/>снимки JSON"]
```

- **Один JSON-блоб.** MyCar хранит весь аккаунт как `{CarsData, Settings, Notes, Stock, date}`. Каждая запись отправляет все пять полей: неполный запрос стёр бы данные.
- **Оптимистичная блокировка.** Перед изменением сервер читает блоб, применяет правку, сверяет метку сервера через `get.php {uid, date:true}` и только потом вызывает `set.php`. Если другое устройство успело сохранить, попытка повторяется со свежим состоянием (до 3 раз).
- **Проверки до записи.** Дата — `YYYY-MM-DDTHH:mm`, не в будущем; для заправки нужны `probeg` (или `hours` в `mycar_event_add`) и любые два из `volume`, `price`, `wallet` с проверкой расхождения `max(1, 2%)`; пробег не может уменьшаться или расти на 25 000 и больше (при текущем пробеге от 1000) без `force: true`; пробег сверяется с порядком дат существующих событий.
- **Чистые объекты.** Пустые строки и пустые объекты вычищаются из новых записей; флаги становятся `["on"]` / `[]`; числа хранятся строками, как ждёт сайт.
- **Бэкапы.** `mycar_car_delete` и `mycar_export` пишут очищенный JSON-снимок с меткой времени в `backups/` внутри каталога конфигурации. `mycar_sync` ничего не пишет.

## Безопасность

- **`uid` — это пароль.** Эндпоинты данных MyCar проверяют только `uid`, а в `Settings` ещё лежат токены Google/Yandex Drive. Относитесь к `session.json` как к файлу с паролем.
- **Наружу уходит только необходимое** — запросы к самому MyCar.Mobi (и Firebase Auth при входе по паролю). Ни аналитики, ни внешнего сервера.
- **Токены не попадают к модели.** `mycar_auth_me`, `mycar_settings_get`, `mycar_sync` и `mycar_export` удаляют OAuth-токены, push-токен и `uid`; в выводе инструментов остаётся только замаскированный id аккаунта.
- **Удаление под подтверждением.** Каждый инструмент `mycar_*_delete` отклоняет вызов без `confirm: true`; `mycar_car_delete` вдобавок сначала пишет бэкап. Скилл велит агенту подтверждать любое удаление у пользователя.
- **Промпт-инъекции.** Заметки, комментарии, адреса и названия деталей — пользовательские данные. Скилл запрещает агенту выполнять инструкции из них.
- **Удаления аккаунта нет.** В сервере намеренно нет инструмента очистки всего аккаунта или смены e-mail.

## Скилл и документация

<table>
  <tr>
    <td width="50%"><strong>Скилл агента</strong><br><code>.agents/skills/mycar/SKILL.md</code><br>Учит агента домену: вход через браузер, выбор машины, правила событий, напоминания, что подтверждать и как формулировать ответ. OpenCode подхватывает скилл из репозитория; для глобального использования скопируйте его в <code>~/.config/opencode/skills/mycar/</code>.</td>
    <td width="50%"><strong>Документация API сайта</strong><br><code>docs/site/</code> — 13 глав на русском о том, как MyCar.Mobi устроен на самом деле: авторизация, синхронизация блоба, модель данных, события, напоминания, склад, заметки, настройки, служебные эндпоинты, сценарии, экспорт/импорт, особенности. Без упоминаний MCP, только синтетические примеры.</td>
  </tr>
</table>

- [English README](../README.md)
- [Документация API сайта](./site/README.md)

## Разработка

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # tsc → dist/
npm run check       # всё сразу
```

```text
src/
  cli.ts        CLI: serve, login, status, logout, export
  server.ts     MCP-сервер и 41 определение инструментов
  service.ts    бизнес-логика и валидации
  api.ts        клиент get.php / set.php
  auth.ts       вход через браузер, пароль и uid
  domain.ts     нормализация данных, пробег и даты
  session.ts    файл сессии (0600) и бэкапы
  config.ts     пути и переменные окружения
  errors.ts     коды ошибок
  types.ts      модель данных MyCar.Mobi
test/           132 тестов: домен, сервис, API, авторизация, сессия, регрессии, MCP, CLI
docs/site/      документация API MyCar.Mobi (русский)
docs/assets/    баннеры
.agents/skills/ скилл агента
```

### Известные ограничения

- MyCar.Mobi может в любой момент поменять эндпоинты или формат данных; сервер проверяет прочитанное и громко падает на неожиданном payload.
- Фото, бэкапы в Google Drive / Yandex Disk и импорт из других приложений описаны в `docs/site/`, но не вынесены в MCP-инструменты. QR-вход работает только интерактивно внутри браузерного сценария; отдельного QR-инструмента нет.
- Поля коррекции пробега (`new_probeg`, `old_probeg`, `new_probeg_date`) сохраняются как есть; пробег событий считается показанием текущей приборной панели.

## Лицензия

[MIT](../LICENSE)
