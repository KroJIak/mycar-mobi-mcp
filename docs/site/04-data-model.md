# 04. Модель данных

## ER-диаграмма

```mermaid
erDiagram
  STATE ||--|| SETTINGS : "Settings"
  STATE ||--o{ CAR : "CarsData[]"
  STATE ||--o{ NOTE : "Notes[]"
  STATE ||--o{ STOCK_ITEM : "Stock[]"
  CAR ||--|| CAR_INFO : "car"
  CAR ||--o{ EVENT : "events[]"
  CAR ||--o{ TASK : "tasks[]"
  EVENT ||--o{ DETAIL_ENTRY : "detailes[] (service)"
  EVENT ||--o{ HISTORY_ENTRY : "history[] (detail)"
  TASK ||--o{ DETAIL_ENTRY : "detailes[]"
  DETAIL_ENTRY }o--o| STOCK_ITEM : "d / f / id"
  DETAIL_ENTRY }o--o| EVENT : "f / f2 → detail"
```

## Корневые коллекции

| Поле | Тип | Описание |
|---|---|---|
| `CarsData` | `Car[]` | Машины пользователя; активная хранится в `localStorage.Car` (индекс) |
| `Settings` | object | Настройки приложения/аккаунта (см. [09. Настройки и аккаунт](09-settings-and-account.md)) |
| `Notes` | `Note[]` | Заметки |
| `Stock` | `StockItem[]` | Запчасти на складе |
| `date` | string | Метка последнего сохранения (ms) |

---

## Car

```json
{
  "car": {
    "id": 1734567890123,
    "ts": "auto",
    "mark": "LADA (ВАЗ)",
    "model": "Largus",
    "name": "Семейная",
    "year": "2015",
    "fuel": "gasoline",
    "engine": "gasoline",
    "transmission": "mechanic",
    "volume": "1.6",
    "power": "106",
    "way": "km",
    "hour": [],
    "probeg": "120900",
    "volume_tank": "50",
    "volume_tank_gas": "",
    "oil": [],
    "tank": ["on"],
    "gas": [],
    "other": "",
    "number": "А123ВС77",
    "sts": "99 12 345678",
    "vin": "XTA21099012345678",
    "other_number": "",
    "osago": "ХХХ 0123456789",
    "kasko": "",
    "start_probeg": "85000",
    "start_price": "520000",
    "start_date": "2021-04-10",
    "finish_price": "",
    "new_probeg": "",
    "old_probeg": "",
    "new_probeg_date": "",
    "archive": false,
    "photos": []
  },
  "events": [],
  "tasks": []
}
```

| Поле | Тип | Допустимые значения / смысл |
|---|---|---|
| `id` | number | `Date.now()` на момент создания машины |
| `ts` | string | `"auto"` (авто) или `"moto"` (мотоцикл) |
| `mark` | string | Марка (обязательна при создании) |
| `model` | string | Модель |
| `name` | string | Пользовательское название (необязательно) |
| `year` | string | Год выпуска, например `"2015"` |
| `fuel` | enum | `gasoline`, `diesel`, `gas`, `gas_gasoline`, `electric`, `hybrid` |
| `engine` | enum | `""`, `gasoline`, `diesel`, `gas`, `hybrid`, `electric` |
| `transmission` | enum | `""`, `mechanic`, `automatic`, `robot`, `variator` |
| `volume` | string | Объём двигателя, л |
| `power` | string | Мощность, л.с. |
| `way` | enum | `"km"` или `"mi"` — единицы одометра машины |
| `hour` | `[]` \| `["on"]` | Учёт моточасов включён |
| `probeg` | string/number | Значение из формы редактирования; **не** является актуальным одометром (он считается по событиям) |
| `volume_tank` | string | Объём бака, л (для электро — кВт·ч) |
| `volume_tank_gas` | string | Объём газового бака / ёмкость масла (для ГБО/гибрида/масла) |
| `oil` | `[]` \| `["on"]` | Включён учёт масла (появляется тип события `oil`) |
| `tank` | `[]` \| `["on"]` | Включён учёт уровня бака (события `tank`) |
| `gas` | `[]` \| `["on"]` | ГБО/газовое оборудование |
| `other`, `other_number` | string | Произвольные заметки |
| `number` | string | Госномер |
| `sts`, `vin` | string | Документы |
| `osago`, `kasko` | string | Полисы |
| `start_probeg`, `start_price`, `start_date` | string | Начальные данные при покупке |
| `finish_price` | string | Цена продажи |
| `new_probeg`, `old_probeg`, `new_probeg_date` | string | Коррекция одометра (замена приборной панели); см. `oldProbeg()`/`newProbeg()` |
| `archive` | boolean | Машина в архиве |
| `photos` | string[] | Имена фото |

---

## Event (общие поля)

```json
{
  "id": 1734567900001,
  "event": "fuel",
  "date": "2026-12-15T18:30",
  "probeg": "120450",
  "hours": "",
  "wallet": "2100",
  "adress": "АЗС Лукойл, Ленинградское ш., 12",
  "information": "Полный бак, АИ-95",
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Поле | Тип | Описание |
|---|---|---|
| `id` | number | `Date.now()`; для detail/stock может быть вычислен как timestamp + дата |
| `event` | enum | `probeg`, `fuel`, `oil`, `service`, `other`, `detail`, `tank` |
| `date` | string | `YYYY-MM-DDTHH:mm` (у `detail` — `YYYY-MM-DD` или дата из history) |
| `probeg` | string/number | Одометр на момент события (в единицах машины); может быть `""` |
| `hours` | string/number | Моточасы (если включены) |
| `wallet` | string | Сумма расхода/дохода в валюте настроек |
| `adress` | string | Место |
| `information` | string | Комментарий |
| `position` | `[lat, lng]` \| `[]` | Геопозиция |
| `photos`, `photosLink` | string[] | Имена/ссылки вложений |

### Типы событий

| `event` | Назначение | Ключевые поля |
|---|---|---|
| `probeg` | Точка одометра (пробег) | `probeg`, `information`, `hours`, `probeg_gasoline` |
| `fuel` | Заправка | `type`, `mark`, `volume`, `price`, `wallet`, `full`, `probeg`, `tank_volume`, `tank_volume_before`, `adblue_*`, `balls*`, `cond`, `speed`, `exp`, `fuel_lost`, `fuel_lost_oil` |
| `oil` | Долив/замена масла (если `car.oil = ["on"]`) | Как `fuel`, но `event:"oil"`, `type:"oil"`, `mark:""`; `fuel_lost_oil` |
| `service` | Сервис/ТО/ремонт | `type`, `name`, `wallet`, `detailes[]`, `walletLock`, `probeg`, `adress`, `information` |
| `other` | Прочие расходы и доходы | `name`, `wallet`, `profit` (`false` — расход, `"true"` — доход), `probeg`, `adress`, `information` |
| `detail` | Установленная деталь/расходник | `type` (категория), `name`, `info`, `a`, `a0`, `m`, `p`, `q`, `u`, `s`, `date`, `probegStart`, `history[]`, `archive` |
| `tank` | Служебное событие уровня бака | `event:"tank"`, `type` (`gasoline`/`gas`/`electric`), `probeg`, `hours`, `information` |

### Справочники

- `type` у `service` (RU): `ТО`, `Ремонт`, `Замена`, `Тюнинг`, `Запчасть`, `Диагностика`, `Шиномонтаж`, `Другое` (в коде id: `TO`, `Repairs`, `Replacement`, `Tuning`, `Detail`, `Diagnostics`, `Tires`, `Other`).
- Категории деталей (`type` у `detail`, RU): `Шины`, `Двигатель`, `Трансмиссия`, `Ходовая`, `Управление`, `Тормозная система`, `Электрика`, `Кузов`, `Фильтр`, `Топливо`; для шин используется `type:"Tires"` и `season: "summer"|"winter"|"all_season"`.
- Типы топлива: `gasoline`, `diesel`, `gas`, `electric` (+ `oil` при включённом масле; для дизеля метки `premium`/`winter`).
- Марки топлива (RU): бензин `АИ-98`, `АИ-95`, `АИ-92`, `АИ-91`, `АИ-80`, `Super`, `АИ-100`, `АИ-98+`, `АИ-95+`, `АИ-92+`, `+`; газ `Пропан`, `Метан`, `СПГ`; электро `Fast`, `Slow`.

### Detail entry внутри `service.detailes[]` / `task.detailes[]`

```json
[
  { "n": "Замена масла", "p": 1500, "q": "1", "e": "work" },
  {
    "n": "Масляный фильтр",
    "info": "MANN W 914/2",
    "a": "W 914/2",
    "m": "MANN",
    "p": 450,
    "q": 1,
    "u": "pcs",
    "s": 450,
    "type": "Фильтр",
    "season": "",
    "f": 1734567901234
  }
]
```

| Поле | Описание |
|---|---|
| `e: "work"` | Работа (не деталь): `n` — название, `q` — кол-во/объём, `p` — сумма |
| `n`, `info`, `information`, `a`, `a0`, `m` | Название, описание, комментарий, номер, оригинальный номер, производитель |
| `p`, `q`, `s`, `u` | Цена за единицу, количество, сумма, единица (`pcs`/`l`) |
| `type`, `season` | Категория; для шин `type:"Tires"`, `season` |
| `f`, `f2`, `d`, `id`, `id0` | Связи: `f` — новая устанавливаемая деталь (id будущего `detail`), `f2` — уже установленная деталь, `d` — позиция со склада, `id`/`id0` — служебные id |
| `date`, `adress`, `photos`, `photosLink`, `position` | Метаданные |

### History entry у `detail.history[]`

```json
{ "event": "install", "date": "2026-12-19", "probeg": "120980" }
```

`event`: `"install"` | `"remove"`; `probeg` и `hours` могут быть строками/числами.

---

## Task (напоминание)

```json
{
  "id": 1734567950000,
  "event": "service",
  "type": "ТО",
  "name": "Замена масла",
  "wallet": "4500",
  "adress": "Автосервис \"Гараж\"",
  "information": "Проверить уровень антифриза",
  "probeg": "130000",
  "run": "9020",
  "date": "2027-06-19T10:00",
  "task_date": "2026-12-19",
  "task_probeg": "120980",
  "done": false,
  "detailes": [],
  "photos": [],
  "photosLink": [],
  "position": []
}
```

| Поле | Тип | Описание |
|---|---|---|
| `id` | number | `Date.now()` |
| `event` | `"service"` \| `"other"` | Категория напоминания |
| `type`, `name` | string | Вид сервиса/название |
| `wallet` | string | Ожидаемая стоимость |
| `date` | string | Дата/время следующего срабатывания (`YYYY-MM-DDTHH:mm`) |
| `time` | string | Интервал повтора: `"1year"`, `"6month"`, `"2week"`, `"30day"` (число + единица в ед.ч.; отсутствует/`false`, если нет) |
| `probeg` | string/number | Целевой пробег срабатывания |
| `run` | string/number | Повтор по пробегу: следующий порог = `task_probeg + run` |
| `task_date` | string | Дата отсчёта (`YYYY-MM-DD`) |
| `task_probeg` | string/number | Пробег отсчёта |
| `task_hours`, `hours`, `run_hours` | string/number | Аналогично для моточасов |
| `probeg_gasoline`, `probeg_gas` | string/number | Порог по бензину/газу (для ГБО) |
| `fuel_volume`, `tank_volume`, `fuel_date` | string/number | Напоминание по сожжённому топливу/объёму бака |
| `done` | boolean \| string | `false` — активно; после выполнения — дата/время (`YYYY-MM-DDTHH:mm`) |
| `detailes` | array | Работы/детали, привязанные к напоминанию |
| `photos`, `photosLink`, `position` | | Вложения/геометка |

### Логика `doneTask()`

- Если у задачи есть `time`, `run` или `run_hours`, при выполнении:
  - `task_date` = дата выполнения;
  - `task_probeg` = текущий пробег; `probeg = task_probeg + run`;
  - `task_hours` = текущие моточасы; `hours = task_hours + run_hours`;
  - `date` = `task_date + time` (например, `+1year`);
  - `done` снова `false`.
- Если повторов нет — `done = now`, `task_probeg = lastProbeg`.
- После сохранения предлагается сразу создать событие (`add_<event>`).

```mermaid
flowchart TD
  A["doneTask(id)"] --> B{"Есть time/run/run_hours?"}
  B -->|"нет"| C["done = now<br/>task_probeg = lastProbeg"]
  B -->|"да"| D["task_date = дата выполнения<br/>task_probeg = lastProbeg<br/>probeg = task_probeg + run<br/>date = task_date + time"]
  C --> E["saveData('tasks', '', car, id)"]
  D --> E
  E --> F["Диалог: Добавить событие?"]
```

---

## StockItem

```json
{
  "id": 1734567990000,
  "event": "stock",
  "car": ["stock"],
  "type": "Тормозная система",
  "name": "Колодки тормозные",
  "season": "false",
  "info": "Передние",
  "a": "GDB1550",
  "m": "TRW",
  "p": "3200",
  "q": "1",
  "u": "pcs",
  "s": "3200",
  "adress": "Автозапчасти",
  "date": "2026-12-19",
  "history": [],
  "position": [],
  "photos": [],
  "photosLink": []
}
```

Поля те же, что у detail, плюс `event:"stock"`, `car:["stock"]`, `archive` при архивации. На складе может быть `history` (установки/снятия), `probegStart`, `probegEnd`.

---

## Note

```json
{
  "id": "1734567253698",
  "edit": 1734567261010,
  "name": "Регламент ТО",
  "note": "Замена масла каждые 10 000 км или раз в год.",
  "photos": [],
  "tags": [],
  "archive": ""
}
```

| Поле | Тип | Описание |
|---|---|---|
| `id` | string | Timestamp в виде строки |
| `edit` | number | Время последнего редактирования |
| `name` | string | Заголовок |
| `note` | string | Текст (ссылки авто-активируются) |
| `tags` | `{id, name, car?, tags?}[]` | Теги; `car` привязывает тег к машине |
| `archive` | `true` \| `""` | В архиве |
| `photos` | string[] | Вложения |

---

## Расчётные правила

### Актуальный пробег и моточасы (`loadProbegs`)

- `allProbegs` собирается из:
  - `car.start_probeg` + `car.start_date` (если заданы);
  - всех событий с непустым `probeg` и валидной `date`;
  - последних записей `history` у `detail` (с `probeg` и датой).
- Сортировка по дате (новые первыми). `lastProbeg = +allProbegs[0].probeg`.
- `lastHours` — аналогично по `hours` (если включён `car.hour`).
- События без `probeg` (например, напоминания/заметки) не влияют.

### Сортировка событий (`sort`)

- По дате (новые первыми); при равенстве — по `probeg`; затем по `id`.
- У `detail` дата/пробег берутся из `history` (последняя запись или первая — в зависимости от типа/архива).

### Коррекция одометра

```js
oldProbeg(p, d) = (car.new_probeg && car.old_probeg && p &&
  (d && new Date(d) >= new Date(car.new_probeg_date) || d === true))
  ? car.old_probeg - car.new_probeg + p : p;

newProbeg(p) = (car.new_probeg && car.old_probeg && p)
  ? (p - car.old_probeg + car.new_probeg > car.new_probeg
      ? p - car.old_probeg + car.new_probeg : p)
  : p;
```

### Расход топлива (`loadFuel`)

- Учитываются только заправки `event:"fuel"` с `full:["on"]` (и `tank` при включённом учёте бака); расчёт «от полного бака до полного».
- Формула для метрики: `(volume / probeg) * 100` л/100 км; для US/UK/Asia — мили/галлоны (MPG / km/l).
- Неполные заправки накапливаются до следующего полного бака.
- `event:"oil"` считается отдельным топливом (л/1000 км).
- Если `probeg` в милях, а единицы метрические — пересчёт `*1.60934`.

### Валидации при добавлении события

- Дата обязательна (для `fuel` — `date` в шапке листа).
- `probeg` должен быть не меньше последнего (иначе предупреждение о несоответствии дате/пробегу); допускается больше на 25 000 км с предупреждением.
- `volume` и `probeg` (или `hours`) для топлива обязательны (иначе подтверждение).
- Для `service` обязателен `type`; для `other` — `name`.
- При привышении объёма бака на +5…+15 л — предложение обновить `car.volume_tank`.

## Связанные документы

- [05. События: топливо и пробег](05-events-fuel-and-odometer.md)
- [06. События: сервис и прочее](06-events-service-and-other.md)
- [07. Напоминания и детали](07-reminders-and-details.md)
- [08. Склад и заметки](08-stock-and-notes.md)
- [09. Настройки и аккаунт](09-settings-and-account.md)
