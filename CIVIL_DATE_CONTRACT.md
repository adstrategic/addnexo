# Civil Date Contract — Calendar Days vs Instants

Reference for migrating features to the same date handling as **dispatch orders**.
Infrastructure is already in place. Each remaining feature needs a deliberate
backend of this contract — do not mix old and new helpers on the same field.

**Reference implementation:** dispatch orders (`DispatchOrderG.DOGFechaCreado`).

---

## 1. Why this exists

A JavaScript `Date` is an **instant** (a point in time). JSON serializes it as
an ISO datetime, e.g. `"2026-09-03T05:00:00.000Z"`.

A Prisma `DateTime @db.Date` is a **calendar day** (Postgres `DATE`). There is
no time and no timezone. `"2026-09-03"` means September 3 for everyone.

If you send a `Date` for a day-only field:

1. The client builds a local midnight `Date`.
2. `JSON.stringify` converts it to UTC ISO.
3. Another timezone (or the server) parses that ISO and can land on a **different
   civil day** (classic off-by-one east of UTC).

The contract: **calendar days travel as `YYYY-MM-DD` strings on HTTP**. `Date`
objects exist only (a) inside the calendar widget and (b) after backend
validation, for Prisma.

---

## 2. Two Prisma types — always start here

Look at `packages/db/prisma/schema/business.prisma` (or the feature model).
That column type decides every helper you pick.

Dispatch order example:

```prisma
// Fechas del ciclo de vida
DOGFechaCreado      DateTime  @db.Date    // calendar day
DOGFechaEmision     DateTime?             // instant
DOGFechaDespacho    DateTime?
DOGFechaFacturacion DateTime?
// ...
creadoOModificado DateTime @default(now()) // instant
```

| Prisma | Meaning | Wire format | Example fields |
|---|---|---|---|
| `DateTime @db.Date` | Calendar day | `"2026-09-03"` | `DOGFechaCreado`, `PSFechaPedido`, `MCFecha`, `CFechaIngreso` |
| `DateTime` | Instant | ISO datetime | `DOGFechaEmision`, `creadoOModificado`, payment timestamps |

**Do not** apply civil-date helpers to instants. You would strip the time.

### 2.1 What day is today

The sections below cover days the user **picks**. When the system needs "today" or
"this month" by itself, the rule is:

> **Today is the organization's**, wherever the server or the user are.

At 4 pm on December 31 in Los Angeles it is 7 pm in Bogota and already January 1
in UTC. The server clock and the device clock both give wrong answers.

Each organization has one IANA timezone (`OrganizationSettings.OSTimezone`), set
when it is created and editable in Settings. Empty means not confirmed yet: it runs
on `America/Bogota` and its admins see a notice. Changing it never rewrites saved
documents.

| Need | Backend (`apps/backend/src/lib/organization-clock.ts`) | Frontend (`usePeriod()`) |
|---|---|---|
| Today, `YYYY-MM-DD` | `getOrganizationToday(organizationId)` | `todayIso()` |
| Today for a `@db.Date` column | `getOrganizationTodayDateOnly(organizationId)` | send the string |
| Current month | `currentPeriod(organizationId)` | `periodOfIsoDate(todayIso())` |
| Day of an instant | `toDateStringInTimezone(instant, timeZone)` | `toIsoDateInTimeZone(instant, timezone)` |
| Today for many organizations (jobs) | `getTodayByOrganization(ids)` | n/a |

- Call `todayIso()` when the form or dialog opens, not once per page: a tab can stay
  open past midnight.
- Exact moments (audit, emission, payment time) keep using `new Date()`. Only the
  **day** they are shown on needs the timezone.
- `clock-guard.test.ts` (one per app) fails on code that asks the machine what day it
  is. If a new case is legitimate, add its file to `allowedIn` with the reason.
- Scheduled jobs work out the day per organization, so **they must run every hour**,
  not once a day at a fixed UTC time: at 06:00 UTC on Monday it is still Sunday in
  Los Angeles. Repeated runs are safe, each send is logged per day. They are not
  scheduled yet; add a local sending hour before turning them on.
- Governments change their clocks now and then. The rules come with Node, so rebuild
  the server image from time to time to get them.

---

## 3. End-to-end flow (calendar day)

```
User picks a day in the calendar (local Date, UI only)
        │  toDateParam / DateOnlyPicker
        ▼
React Hook Form state          "2026-09-03"
        │  z.iso.date()  (no transform)
        ▼
HTTP JSON body / query         { DOGFechaCreado: "2026-09-03" }
        │  civilDateToPrismaSchema
        ▼
Service / Prisma               Date at UTC midnight
        │  @db.Date
        ▼
Postgres DATE                  2026-09-03
        │  Prisma Date
        │  toIsoDateOnly in API mapper
        ▼
HTTP JSON response             { DOGFechaCreado: "2026-09-03" }
        │  frontend z.iso.date()
        ▼
Parsed API type / form         "2026-09-03"
        │  formatearFecha(string)
        ▼
Table / details display
```

**Form type = request type = response type** for calendar days: `string`.

Instants skip this path: keep ISO datetime, parse with `prismaDateTimeNullableSchema`,
display with `formatearFecha(value, { conTiempo: true, timeZone })`, where `timeZone`
is `usePeriod().timezone`.

---

## 4. Shared helpers — when to use which

### 4.1 Backend (generic — reuse as-is)

| Symbol | File | Role |
|---|---|---|
| `toPrismaDateOnly` | `apps/backend/src/lib/civil-date.ts` | `"YYYY-MM-DD"` → `Date` UTC midnight for Prisma |
| `toIsoDateOnly` | same | Prisma `Date` → `"YYYY-MM-DD"` (UTC calendar parts) |
| `civilDateToPrismaSchema` | `apps/backend/src/lib/civil-date.schema.ts` | Zod: validate wire string + transform to Prisma `Date` |
| `optionalCivilDateToPrismaSchema` | same | List filters (`dateFrom` / `dateTo`) |

```ts
// apps/backend/src/lib/civil-date.ts
export function toPrismaDateOnly(isoDate: string): Date {
  // Date.UTC(year, month - 1, day) — never local timezone
}

export function toIsoDateOnly(value: Date | string): string {
  // getUTCFullYear / getUTCMonth / getUTCDate
}
```

```ts
// apps/backend/src/lib/civil-date.schema.ts
export const civilDateToPrismaSchema = z.iso.date().transform(toPrismaDateOnly);
```

**Inbound:** put `civilDateToPrismaSchema` on the validator field. After `parse()`,
the service already has a `Date`. Do **not** write `mapXxxFechaToPrisma` per field.

**Outbound:** call `toIsoDateOnly` in the feature API mapper before `res.json`.
You cannot skip this: Prisma returns a `Date`; default JSON would emit ISO
datetime. One `if` per field is acceptable for now (dispatch orders do that).
A `mapCivilDateFields(entity, ["DOGFechaCreado"])` helper (same idea as
`mapDecimalFields`) is optional later — not required to migrate a feature.

**Tests:** `apps/backend/src/lib/civil-date.test.ts`.

### 4.2 Frontend — new pattern (use this)

| Symbol | File | Role |
|---|---|---|
| `z.iso.date()` | feature form + response Zod | Civil string in/out; **no** `Date` transform |
| `DateOnlyField` / `DateOnlyPicker` | `apps/frontend/components/date-only-picker/DateOnlyPicker.tsx` | Calendar UI; stores `"YYYY-MM-DD"` |
| `toDateParam` | `apps/frontend/lib/date.ts` | Local `Date` → `"YYYY-MM-DD"` (defaults, picker) |
| `fromDateParam` | same | `"YYYY-MM-DD"` → local midnight `Date` (picker only) |
| `formatearFecha(string)` | `apps/frontend/lib/utils.ts` | Display; civil strings use `parsearFechaSinZonaHoraria` |
| `prismaDateTimeSchema` / `prismaDateTimeNullableSchema` | `apps/frontend/lib/date.schema.ts` | **Instants only** |

`toDateParam` / `fromDateParam` use **local** Y-M-D (the day the user picked).
Backend `toPrismaDateOnly` / `toIsoDateOnly` use **UTC** (how Prisma stores
`@db.Date`). Do not mix those directions.

### 4.3 Frontend — legacy (do not use on new / migrated fields)

These remain because **other features are not migrated yet**.

| Symbol | What it assumes | Replace with |
|---|---|---|
| `prismaDateOnlySchema` | API sends `"2026-09-03T00:00:00.000Z"`, form holds `Date` | `z.iso.date()` |
| `fromPrismaDateOnly` | Same ISO-midnight normalization | not needed if API sends `YYYY-MM-DD` |
| `isoDateOnlyToLocalDateSchema` | Wire is `YYYY-MM-DD` but form still wants `Date` | Option B: keep string + `DateOnlyField` |
| `z.date()` on form schemas for `@db.Date` | Form state is `Date` | `z.iso.date()` |
| Inline `<Calendar selected={field.value} onSelect={field.onChange} />` | `field.value` is `Date` | `DateOnlyField` |

Do **not** mix: `DateOnlyField` requires `string` form state. Dropping it onto a
`z.date()` field will type-error and/or send the wrong payload.

---

## 5. Dispatch orders — layer by layer (copy this)

### 5.1 Backend validator

File: `apps/backend/src/api/dispatch-order/dispatch-order.validator.ts`

```ts
import {
  civilDateToPrismaSchema,
  optionalCivilDateToPrismaSchema,
} from "../../lib/civil-date.schema.js";

export const listDispatchOrdersSchema = z.object({
  // ...
  dateFrom: optionalCivilDateToPrismaSchema,
  dateTo: optionalCivilDateToPrismaSchema,
});

const baseDispatchOrderSchema = z.object({
  // ...
  DOGFechaCreado: civilDateToPrismaSchema,
});
```

After parse, `DOGFechaCreado`, `dateFrom`, and `dateTo` are `Date`. Rejects
`"2026-03-15T05:00:00.000Z"` (must be civil date only).

### 5.2 Backend controller

File: `apps/backend/src/api/dispatch-order/dispatch-order.controller.ts`

List handler parses query with `listDispatchOrdersSchema` and passes
`query.dateFrom` / `query.dateTo` straight to the service. No `new Date(string)`.

### 5.3 Backend service

File: `apps/backend/src/api/dispatch-order/dispatch-order.service.ts`

Persist:

```ts
DOGFechaCreado: data.DOGFechaCreado, // already Date
```

List filters:

```ts
if (dateFrom || dateTo) {
  where.DOGFechaCreado = {};
  if (dateFrom) where.DOGFechaCreado.gte = dateFrom;
  if (dateTo) where.DOGFechaCreado.lte = dateTo;
}
```

No civil-date imports in the service.

### 5.4 Backend API mapper (outbound)

File: `apps/backend/src/api/dispatch-order/dispatch-order.mapper.ts`

```ts
if (mapped.DOGFechaCreado != null) {
  mapped.DOGFechaCreado = toIsoDateOnly(mapped.DOGFechaCreado);
}
```

This is the **only** place the Prisma `Date` becomes `"YYYY-MM-DD"` for JSON.
Every list/get/create/update/emit path that returns an order goes through
`mapDispatchOrderGToApi`.

Leave **instant** fields (`DOGFechaEmision`, etc.) alone.

### 5.5 Backend PDF

File: `apps/backend/src/api/dispatch-order/pdf/dispatch-order-pdf.service.ts`

If the PDF builder reads a mapped API object, the field may already be a string.
`toIsoDateOnly` is idempotent for `"YYYY-MM-DD"`. Then format for print
(`M/D/YYYY`) by splitting the civil string — do not `new Date(iso)` for display.

### 5.6 Frontend form schema

File: `apps/frontend/features/dispatch-orders/schemas/dispatch-order-schema.ts`

```ts
DOGFechaCreado: z.iso.date({ error: "Issue date is required" }),
```

Inferred type: `string`. Partial update schema inherits that.

### 5.7 Frontend response schema

File: `apps/frontend/features/dispatch-orders/schemas/dispatch-order-response.schema.ts`

The response schema **extends** the header schema, then **overrides** the
calendar field (keep it a string) and marks instants separately:

```ts
DOGFechaEmision: prismaDateTimeNullableSchema,
DOGFechaDespacho: prismaDateTimeNullableSchema,
DOGFechaFacturacion: prismaDateTimeNullableSchema,
DOGFechaCreado: z.iso.date(),
```

List query params:

```ts
dateFrom: z.iso.date().optional(),
dateTo: z.iso.date().optional(),
```

Those stay strings on the client (query params). Only the **backend** converts
them to `Date`.

### 5.8 Frontend form hook

File: `apps/frontend/features/dispatch-orders/forms/hooks/useDispatchOrderForm.ts`

Create default (the organization's today, from `usePeriod()`):

```ts
DOGFechaCreado: todayIso(),
```

Edit: `values: toHeaderFormValues(initialData)` copies the API string as-is.

### 5.9 Frontend UI

File: `apps/frontend/features/dispatch-orders/forms/form-fields/DispatchOrderHeaderFields.tsx`

```tsx
<Controller
  control={control}
  name="DOGFechaCreado"
  render={({ field, fieldState }) => (
    <DateOnlyField
      label="Created Date"
      value={field.value}
      onChange={field.onChange}
      fieldState={fieldState}
    />
  )}
/>
```

Period-bounded calendars (purchase orders, invoices) can pass `fromDate` /
`toDate` (`Date` or `"YYYY-MM-DD"`).

Non-RHF filters can use `DateOnlyPicker` alone.

### 5.10 Frontend feature mapper

File: `apps/frontend/features/dispatch-orders/lib/dispatch-order-mappers.ts`

`toHeaderFormValues` is **structural only** (`DOGFechaCreado: order.DOGFechaCreado`).
No `toHeaderSubmitPayload`. Date conversion in a frontend mapper is a smell on
this pattern.

### 5.11 Frontend service

File: `apps/frontend/features/dispatch-orders/service/dispatch-orders.service.ts`

```ts
await apiClient.post(`${BASE_URL}/headers`, dto);
```

Post the validated form DTO. No serialize-on-submit helper.

### 5.12 Frontend display

Tables / details / mobile cards: `formatearFecha(dispatchOrder.DOGFechaCreado)`
**without** `{ conTiempo: true }`.

Instants: `formatearFecha(dispatchOrder.DOGFechaEmision ?? null, { conTiempo: true, timeZone: timezone })`.

---

## 6. Migration checklist (per feature)

Do **backend first** so the frontend does not parse `YYYY-MM-DD` while the API
still returns ISO midnight (or the reverse).

1. **Classify columns** in Prisma: `@db.Date` vs `DateTime`.
2. **Backend validator:** `@db.Date` body fields → `civilDateToPrismaSchema`;
   list filters → `optionalCivilDateToPrismaSchema`. Remove `z.coerce.date()` on
   those fields.
3. **Backend service:** persist/filter the `Date` from the DTO; delete per-field
   civil mappers.
4. **Backend mapper:** `toIsoDateOnly` on each `@db.Date` field in the API
   mapper. Leave instants untouched.
5. **PDFs / emails / exports** that format that field: civil string, not
   `new Date(iso).toLocaleDateString()`.
6. **Frontend form schema:** `z.date()` → `z.iso.date()`.
7. **Frontend response schema:** `prismaDateOnlySchema` → `z.iso.date()`.
   Instants stay on `prismaDateTime*`.
8. **Form defaults:** `todayIso()` from `usePeriod()` (or a business default day).
9. **UI:** `DateOnlyField` / `DateOnlyPicker`; remove inline Calendar that
   binds `Date` to RHF.
10. **Service / hooks:** delete submit date mappers.
11. **Display:** drop `{ conTiempo: true }` on calendar days.
12. **Typecheck** frontend + backend. Round-trip create → list → edit in a
    timezone that is not UTC (e.g. `America/Bogota` or a UTC+ offset).

---

## 7. Features still on the old pattern

Treat these as migration candidates. They typically use `z.date()`,
`prismaDateOnlySchema` and a `Date`-backed `<Calendar />`.

- Invoices / balance invoices
- Purchase orders
- Payable invoices
- Clients (`CFechaIngreso`)
- Payments, credit notes, debit notes (CXC and CXP)
- Package lists and other `@db.Date` headers (confirm in Prisma)

Migrate **one feature at a time**. Until a feature is done, keep its current
helpers.

---

## 8. Decision tree

```
Prisma column?
│
├─ DateTime @db.Date
│     Backend in:   civilDateToPrismaSchema
│     Backend out:  toIsoDateOnly in API mapper
│     Frontend:     z.iso.date() + DateOnlyField
│     Display:      formatearFecha(string)
│     Submit:       post the string (no mapper)
│
└─ DateTime (instant)
      Backend:      datetime validation (not civil-date helpers)
      Frontend:     prismaDateTimeNullableSchema
      Display:      formatearFecha(value, { conTiempo: true, timeZone })
```

---

## 9. Anti-patterns

| Don’t | Why |
|---|---|
| `JSON.stringify` a form `Date` for `@db.Date` | Timezone shift |
| `z.coerce.date()` on civil fields | Accepts ISO datetimes; ambiguous day |
| `new Date("2026-09-03")` in the browser | ES5 UTC-date parsing; can shift the day |
| `toISOString().slice(0, 10)` from a local `Date` | Can be yesterday/tomorrow vs local calendar |
| `new Date()` to get today or this month | Machine's day, not the organization's (see 2.1) |
| Per-field `mapFooFechaToPrisma` | Validator transform already did it |
| `toIsoDateOnly` on `DOGFechaEmision` | That is an instant |
| `DateOnlyField` while form schema is still `z.date()` | Types and wire format disagree |
| Global `JSON.stringify` replacer for all `Date`s | Would corrupt instants |

---

## 10. File index

| Path | Purpose |
|---|---|
| `apps/backend/src/lib/civil-date.ts` | UTC civil ↔ Prisma `Date` |
| `apps/backend/src/lib/civil-date.schema.ts` | Request/query Zod |
| `apps/backend/src/lib/civil-date.test.ts` | Unit tests |
| `apps/backend/src/lib/organization-clock.ts` | Today and timezone of an organization |
| `apps/frontend/lib/context/period-context.tsx` | `todayIso()` and `timezone` for screens |
| `apps/{backend/src,frontend}/lib/clock-guard.test.ts` | Fail when code uses the machine's day |
| `apps/backend/src/api/dispatch-order/dispatch-order.validator.ts` | Inbound example |
| `apps/backend/src/api/dispatch-order/dispatch-order.mapper.ts` | Outbound example |
| `apps/backend/src/api/dispatch-order/dispatch-order.service.ts` | Persist / filter `Date` |
| `apps/frontend/lib/date.ts` | `toDateParam` / `fromDateParam` (+ legacy helpers) |
| `apps/frontend/lib/date.schema.ts` | Instant Zod + legacy date-only Zod |
| `apps/frontend/components/date-only-picker/DateOnlyPicker.tsx` | Shared UI |
| `apps/frontend/features/dispatch-orders/schemas/dispatch-order-schema.ts` | Form `z.iso.date()` |
| `apps/frontend/features/dispatch-orders/schemas/dispatch-order-response.schema.ts` | Response `z.iso.date()` |
| `apps/frontend/features/dispatch-orders/forms/form-fields/DispatchOrderHeaderFields.tsx` | `DateOnlyField` |
| `apps/frontend/features/dispatch-orders/forms/hooks/useDispatchOrderForm.ts` | String defaults |
| `apps/frontend/features/dispatch-orders/service/dispatch-orders.service.ts` | Post DTO as-is |
