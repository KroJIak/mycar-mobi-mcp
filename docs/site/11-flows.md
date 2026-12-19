# 11. Сквозные сценарии

## Сценарий 1. Первый запуск (гость → аккаунт)

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA
  participant FB as Firebase Auth
  participant O as mycar.mobi/oauth
  participant DB as mycar.mobi/db
  U->>SPA: Открыл app.mycar.mobi
  SPA->>SPA: localStorage пуст → /welcome/
  U->>SPA: SIGN IN
  U->>SPA: Google / Yandex / e-mail
  SPA->>O: g.php / y.php / y_user.php / m_sing.php
  O-->>SPA: токены / профиль
  SPA->>FB: signInWithIdp / signInWithEmailAndPassword
  FB-->>SPA: uid (localId), idToken
  SPA->>DB: POST get.php {uid}
  DB-->>SPA: {CarsData, Settings, Notes, Stock, date}
  SPA->>SPA: loadData(), context = CarsData
  alt машин нет
    SPA->>SPA: /welcome/ → «Добавить машину»
  else есть
    SPA->>SPA: /car/
  end
```

---

## Сценарий 2. Добавление машины и первичное заполнение

### Шаг 1. `/add_car/`

Поля: `#mark` (обязательно), `#model`, `#year`, `#fuel`, `#way` (radio, вычисляется из `units`), `#hour` (моточасы, для мото).

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_car/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Марка LADA (ВАЗ), модель Largus, год 2015, бензин
  SPA->>SPA: formData = getFormData('#add_car_form'), id = Date.now(), ts = '', way = 'km'
  SPA->>SPA: context.unshift({car: formData, events: [], tasks: []}), car = 0
  SPA->>DB: saveData('','',formData.id) → set.php {uid, CarsData, ...}
  DB-->>SPA: 200
  SPA->>SPA: listCars(), router.navigate('/car/')
  SPA->>U: Диалог «Машина добавлена» → [О машине] / [Настройки]
```

**Пример `CarsData[0]` после шага 1:**

```json
{
  "car": {
    "mark": "LADA (ВАЗ)",
    "model": "Largus",
    "year": "2015",
    "fuel": "gasoline",
    "way": "km",
    "hour": [],
    "id": 1734567890123,
    "ts": ""
  },
  "events": [],
  "tasks": []
}
```

### Шаг 2. `/edit_car/` — детали и начальный пробег

Поля: `mark`, `model`, `name`, `year`, `fuel`, `probeg`, `way`, `hour`, `hours`, `volume_tank`, `volume_tank_gas`, `other`, `engine`, `transmission`, `volume`, `power`, `number`, `sts`, `vin`, `other_number`, `osago`, `kasko`, `oil`, `tank`, `gas`, `start_probeg`, `start_price`, `start_date`, `finish_price`, `new_probeg`, `old_probeg`, `new_probeg_date`, `archive`, фото.

При сохранении:
1. Если `probeg` > последнего — `add_probeg(p)` создаёт событие `probeg`.
2. Если `hours` > последнего — создаёт `probeg` с `hours`.
3. Если заполнены `new_probeg`/`old_probeg` и их ещё не было — создаёт событие коррекции.
4. `Object.assign(carData, d)` → `saveData(false, false, car)`.

```mermaid
flowchart TD
  A["/edit_car/ OK"] --> B["convertToData('#edit_car_form')"]
  B --> C{"probeg > lastProbeg?"}
  C -->|"да"| D["add_probeg(p) → events.push(probeg)"]
  C -->|"нет"| E["пропуск"]
  D --> F["Object.assign(carData, d)"]
  E --> F
  F --> G["saveData(false,false,car) → set.php"]
```

---

## Сценарий 3. Заправка → расход → статистика

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (addFuel)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: «Заправка» → дата, 35.5 л, 59.15 ₽, одометр 120450, полный бак
  SPA->>SPA: volume+price → wallet = 2100
  SPA->>SPA: addEvent() → form(true) → event {event:'fuel', ...}
  SPA->>DB: saveData('events', d, car) → set.php (полный блоб)
  DB-->>SPA: 200
  SPA->>DB: touch {uid, date}
  DB-->>SPA: 200
  SPA->>SPA: loadFuel() → пересчёт расхода от полного бака
```

---

## Сценарий 4. Сервис с новой деталью

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_service/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Вид «ТО», «Замена масла», 4500 ₽, пробег 120950
  U->>SPA: «НОВАЯ» деталь → «Масляный фильтр», 450 ₽, «установить»
  SPA->>SPA: detailes.push({n,a,m,p,q,s,type,f:newId})
  U->>SPA: «ДОБАВИТЬ СОБЫТИЕ»
  SPA->>SPA: addEvent() → form(true) → d.detailes = detailes
  SPA->>DB: saveData('events', service, car)
  SPA->>SPA: addDetail(service) → создаёт detail event с history install
  SPA->>DB: saveData('events', detail, car)
  DB-->>SPA: 200
  SPA->>SPA: toast / refresh
```

---

## Сценарий 5. Напоминание и его выполнение

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_task/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: «Замена масла», ТО, пробег 130000, повтор 9020 км, дата 2027-06-19
  SPA->>SPA: d = convertToData('#form'), d.time = date_time, d.date_run = date_run
  SPA->>SPA: context[car].tasks.unshift(d), saveData('tasks', d, car)
  SPA->>DB: POST set.php
  DB-->>SPA: 200
  Note over SPA: Через 2 года/9020 км пользователь открывает напоминание
  U->>SPA: «Отметить выполненным» → doneTask(id)
  SPA->>SPA: task_probeg = 120990, probeg = 120990 + 9020 = 130010, task_date = 2026-12-19
  SPA->>DB: saveData('tasks','',car,id)
  SPA->>U: «Добавить событие "Замена масла"?» [НЕТ] [ДА]
```

---

## Сценарий 6. Архивация и удаление машины

### Архивация (`dialog_archive`)

- В `/edit_car/` кнопка «В архив» → `dialog_archive(true)`.
- Условие: если это не последняя машина или есть Plus/Pro, иначе предупреждение.
- `carData.archive = true` → `saveData(false,false,car)` → машина скрывается из активного списка, данные сохраняются.

### Удаление (`del_car_click`)

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/edit_car/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: «Удалить машину» → подтверждение
  SPA->>SPA: context.splice(car, 1), LS.Car = car = 0
  SPA->>DB: saveData('','',carid) → set.php (CarsData без машины)
  DB-->>SPA: 200
  SPA->>SPA: listCars(), router.navigate(context.length ? '/car/' : '/welcome/')
```

> [!CAUTION] Удаление машины необратимо
> Вместе с машиной удаляются все её события, напоминания и история деталей. Серверная резервная копия не создаётся автоматически.

---

## Сценарий 7. Конфликт синхронизации

```mermaid
sequenceDiagram
  autonumber
  participant SPA as SPA (syncStart)
  participant DB as mycar.mobi/db/get.php
  participant U as Пользователь
  SPA->>DB: POST get.php {uid, date:true}
  DB-->>SPA: серверный timestamp
  alt сервер новее
    SPA->>DB: POST get.php {uid}
    DB-->>SPA: полный блоб
    alt локально больше данных
      SPA->>U: Диалог «В новых данных меньше событий...»
      U-->>SPA: ДА → loadData(сервер)
      U-->>SPA: НЕТ → saveData(локальные)
    else
      SPA->>SPA: loadData(сервер)
    end
  else локально новее
    SPA->>DB: set.php (локальный блоб)
  end
```

---

## Сценарий 8. Экспорт данных

- Экран «Все события» / меню → `dialogExport()` → выбор типов (заправки, сервис, прочее, детали, доходы) и периода → `exportXLSX(..., toCSV)` или `exportPDF(...)`.
- Всё происходит на клиенте (`XLSX`, `jsPDF`), без серверных запросов.
- Подробнее — [12. Экспорт и импорт](12-export-and-import.md).

## Связанные документы

- [03. Данные и синхронизация](03-data-and-sync.md)
- [05. События: топливо и пробег](05-events-fuel-and-odometer.md)
- [06. События: сервис и прочее](06-events-service-and-other.md)
- [07. Напоминания и детали](07-reminders-and-details.md)
- [08. Склад и заметки](08-stock-and-notes.md)
