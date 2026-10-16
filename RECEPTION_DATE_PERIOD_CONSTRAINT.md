# Reception Date Must Sit Inside the Active Period

Short note for whoever builds the package-list reception form.

---

## The rule

A package list's `PLGFechaRecepcion` must fall inside this window:

```
max(PO issue date, first day of active period)
  .. min(today, last day of active period)
```

The **active period is the hard frame**; the purchase order raises the floor and
today lowers the ceiling. Neither can widen the window past the period. An order
issued in an earlier period — closed or not — pushes the floor nowhere, so the
window simply opens on day 1 of the active period.

Three distinct rejections, in the order they are checked:

```
Movements for this period must be dated within July 2026.
Reception date cannot be in the future. Today is 2026-07-20.
Reception date cannot be earlier than the purchase order's issue date (2026-07-10).
```

Enforced in `registerPackageList` via `assertReceptionDateAllowed`
([package-list.service.ts](apps/backend/src/api/package-list/package-list.service.ts),
helper + unit tests in
[package-list.dates.ts](apps/backend/src/api/package-list/package-list.dates.ts)).
A closed active period is rejected first, by an explicit `validarMesCerrado` at
the top of the transaction — `crearMovimientoConTx` also checks it, but only
after the header write, so the error would otherwise surface from deep inside
the kardex.

### Which column is the "issue date"

`POGFechaEmision ?? POGFechaCreado`, and the two need **different** handling:
`POGFechaEmision` is a real instant, so it collapses to a civil day in
`BUSINESS_TZ`; `POGFechaCreado` is `@db.Date`, already anchored at UTC midnight,
and running that one through a timezone shifts it a day back. Do not merge them
into one `Date` before comparing. "Today" is an instant too — read as UTC it
rolls over at 19:00 local and hands the user a free extra day every evening.

## Why the rule exists

Two separate things decide where a reception lands in the books:

| | Source | What it controls |
|---|---|---|
| `KardexDet.KDMes` / `KDAno` | the **active period** | which month's kardex the movement is filed under |
| `Movkar.MVFecha` | the **date the user typed** | where it sorts inside that month |

Nothing structurally ties them together. Working in July and entering a reception
dated June 15 produces a **July kardex row carrying a June date**.

That breaks costing: `recomputarCostosPeriodo` sorts its replay timeline by
`MVFecha`, so a June-dated entry sorts ahead of every genuinely-July movement.
The whole month is then costed as if that stock had been on hand since day one,
and every July exit gets the wrong COGS.

## Why we reject instead of silently correcting the date

`PLGFechaRecepcion` is transcribed from a physical packing document. Snapping
June 15 to July 1 would make the kardex disagree with the paper in the warehouse
— a discrepancy the system created deliberately and never disclosed.

(Contrast `CostVariance.CVFecha`, which **is** clamped into its period. That one
is an internal replay-ordering key with no business meaning, so clamping costs
nothing. Don't generalize one behavior to the other.)

## What the frontend does

`PackageListForm` restricts the picker to the same window, so the user cannot
pick a date the server will reject:

```ts
const { mes, ano } = usePeriodo();        // 1-12, 2-digit year
const year = 2000 + ano;

const periodoInicio = new Date(year, mes - 1, 1);
const periodoFin    = new Date(year, mes, 0);
const hoy           = toDateOnly(new Date());

const fromDate = poDate > periodoInicio ? poDate : periodoInicio;
const toDate   = hoy < periodoFin ? hoy : periodoFin;
```

Also done there:

- **Default the field to today** when today falls inside the window, otherwise
  to its nearest edge. Do not leave it blank — an empty date is the most common
  way users end up guessing — and do not seed a raw `new Date()`: that is
  out of range the moment the active period stops being the current month.
- **Show the period label near the field** (`"Receiving into July 2026"`), so a
  disabled calendar reads as intentional rather than broken. Still worth doing.
- **Re-run the min/max when the period changes.** Period lives in
  `PeriodoContext` and can change mid-session from the period switcher; a picker
  that captured `mes`/`ano` once will silently go stale. See the same class of
  bug documented in `PERIOD_LOGIC.md` §9.

## This is UX, not enforcement

The picker only saves the user a round trip. The backend check stays regardless —
the API is callable directly, and the active period is resolved server-side per
request from `periodos_activos`, never from the request body. Never drop the
server guard because the client got stricter.

## Consequence to be aware of

**Backdating a reception is impossible.** Goods that arrived in June but weren't
registered until July is active cannot be entered with their real date. The user
must switch their active period back to June and register there.

If June is already **closed**, that door is shut too — the reception has to go in
under a July date, and the document date and system date will differ.

This is a real workflow constraint the old system did not have. If receptions are
routinely registered days or weeks late, the answer is procedural (close the month
later), not a code change. Worth confirming with whoever runs the warehouse before
this ships.

## Where this rule does *not* apply

- **`PIGFechaCreado` (payable invoice date)** — deliberately unconstrained. A
  supplier's invoice legitimately carries a date outside your active period.
  That is precisely why `CVFecha` is computed as
  `clampToPeriod(PIGFechaCreado, mes, ano)` instead of being used directly.
- **Dispatch orders and sales invoices** — unchanged. `crearMovimientoConTx` does
  not self-enforce this; only the package-list flow calls the helper. Don't add it
  to the shared function without checking what else it would start rejecting.

## One thing left open

The backend allows a **future** date as long as it is inside the active period —
so on July 3rd you can record a reception dated July 28th. `registrarPackageListSchema`
does not cap it at today.

Whether the picker should cap `maxDate` at `min(today, endOfPeriod)` is a product
call nobody has made yet. Recording goods as arrived before they have is the
obvious argument for capping; back-office data entry catching up on paperwork is
the argument against. Decide it before building the picker, and if you cap it on
the client, add the matching `.max()` to the Zod schema so the two agree.
