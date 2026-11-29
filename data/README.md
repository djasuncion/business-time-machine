# Data

Demo data: invented company. Thimblewick & Quill is an invented personalized-gift store. Every order, event and note here is invented. No real people, addresses or companies appear.

## Time and lateness

- All times are local store time, UTC-07:00 all year, with no daylight saving.
- Weeks start Monday 00:00. Weeks 1 and 2 end at the cutoff, `calendar.cutoffAt` in `company.json`. An event at exactly the cutoff belongs to weeks 3 and 4.
- No orders were open at the start of week 1.
- An order is late when the local date of its handoff is after its promised ship date. A handoff at any time on the promised date is on time.
- Cycle time is elapsed hours from `placed_at` to handoff.

## `data/dev/company.json`

| Field | Meaning |
|---|---|
| `staffing` | Number of staff at each step. `staffShared: false` means each person works at one step only |
| `workingHours` | Days and hours staff work. Customers may order or reply at any time |
| `carrier` | Days and time of the daily collection |
| `calendar` | Start of week 1, cutoff, end of week 4, holidays |

## `data/dev/orders.csv`

Clean. One row per order placed in weeks 1 and 2.

| Column | Meaning |
|---|---|
| `order_id` | Unique order id |
| `placed_at` | ISO 8601 with offset |
| `promised_ship_date` | `YYYY-MM-DD`, local date |

## `data/dev/events.csv`

Deliberately messy, as if typed into several tools. Contains only events before the cutoff.

| Column | Meaning |
|---|---|
| `record_id` | Unique row id, in logging order. Not an event id: the same event may be logged twice |
| `order_id` | Order in `orders.csv` |
| `event` | Event name as staff logged it. Names are inconsistent |
| `occurred_at` | When it happened. Formats vary and some values are missing. Slash dates are month first |
| `note` | Optional free text |

## `eval/holdout/inputs.json`

Example values are made up.

```json
{
  "cutoffAt": "2030-01-14T00:00:00-07:00",
  "openOrders": [
    { "orderId": "EX-1", "placedAt": "2030-01-11T10:00:00-07:00", "promisedShipDate": "2030-01-18", "step": "stock", "stepState": "queued" }
  ],
  "arrivals": [
    { "orderId": "EX-2", "placedAt": "2030-01-14T08:30:00-07:00", "promisedShipDate": "2030-01-21" }
  ]
}
```

- `openOrders`: placed before the cutoff and not handed off by then. They fill the queues and are not scored.
- `step`: `payment`, `stock`, `proof`, `pack` or `handoff`. `stepState`: `queued` (waiting for staff, or for the carrier at `handoff`), `in_progress` (staff have started), or `with_customer` (`proof` only).
- `arrivals`: every order placed in weeks 3 and 4. All are scored.

## `eval/holdout/expected.json`

Example values are made up.

```json
{
  "scoredOrders": 1,
  "lateCount": 0,
  "lateRate": 0,
  "medianCycleHours": 80,
  "orders": [{ "orderId": "EX-2", "handoffAt": "2030-01-17T16:30:00-07:00" }],
  "events": [{ "orderId": "EX-2", "step": "proof", "type": "sent", "at": "2030-01-15T11:00:00-07:00" }]
}
```

- `lateRate` is a fraction from 0 to 1. `medianCycleHours` is the middle value, or the mean of the two middle values.
- `orders`: true handoff for each scored order.
- `events`: clean log from the cutoff on, for scored and open orders, in time order. `type` is `start`, `done`, `sent`, `changes` or `approved`, and `collected` for `handoff`.
