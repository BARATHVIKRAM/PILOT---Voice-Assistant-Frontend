"""Flight booking tools — real-time via SerpApi Google Flights, mock fallback."""
import uuid, logging, datetime
import httpx

logger = logging.getLogger("pilot.tools.flights")

CITY_TO_CODE: dict[str, str] = {
    "delhi": "DEL", "new delhi": "DEL",
    "mumbai": "BOM", "bombay": "BOM",
    "bangalore": "BLR", "bengaluru": "BLR",
    "chennai": "MAA", "madras": "MAA",
    "kolkata": "CCU", "calcutta": "CCU",
    "hyderabad": "HYD",
    "ahmedabad": "AMD",
    "pune": "PNQ",
    "goa": "GOI",
    "kochi": "COK", "cochin": "COK",
    "jaipur": "JAI",
    "lucknow": "LKO",
    "new york": "JFK", "nyc": "JFK",
    "los angeles": "LAX",
    "boston": "BOS",
    "san francisco": "SFO",
    "london": "LHR",
    "dubai": "DXB",
    "singapore": "SIN",
    "tokyo": "NRT",
}

_MOCK_FLIGHTS = [
    {"id": "AI101", "airline": "Air India", "origin": "DEL", "destination": "BOM", "departure": "06:00", "arrival": "08:05", "price": 4200,  "currency": "INR", "seats": 14},
    {"id": "6E201", "airline": "IndiGo",    "origin": "DEL", "destination": "BOM", "departure": "10:30", "arrival": "12:40", "price": 3650,  "currency": "INR", "seats": 6},
    {"id": "SG301", "airline": "SpiceJet",  "origin": "DEL", "destination": "BOM", "departure": "18:45", "arrival": "20:55", "price": 3100,  "currency": "INR", "seats": 22},
    {"id": "AI102", "airline": "Air India", "origin": "BOM", "destination": "DEL", "departure": "07:15", "arrival": "09:20", "price": 4500,  "currency": "INR", "seats": 9},
    {"id": "AI501", "airline": "Air India", "origin": "DEL", "destination": "BLR", "departure": "08:20", "arrival": "11:05", "price": 5100,  "currency": "INR", "seats": 18},
    {"id": "6E601", "airline": "IndiGo",    "origin": "BLR", "destination": "DEL", "departure": "09:00", "arrival": "11:45", "price": 4800,  "currency": "INR", "seats": 7},
    {"id": "FL001", "airline": "Delta",     "origin": "JFK", "destination": "LAX", "departure": "08:00", "arrival": "11:30", "price": 299,   "currency": "USD", "seats": 12},
    {"id": "EK501", "airline": "Emirates",  "origin": "DEL", "destination": "DXB", "departure": "03:25", "arrival": "05:30", "price": 18500, "currency": "INR", "seats": 20},
]


def _iata(name: str) -> str:
    if not name:
        return ""
    n = name.strip().lower()
    return CITY_TO_CODE.get(n, name.strip().upper())


def _price_str(price: float, currency: str) -> str:
    return f"₹{price:,.0f}" if currency in ("INR", "₹") else f"${price:,.0f}"


def _parse_serpapi(data: dict, origin: str, dest: str) -> list[dict]:
    results = []
    for group in ("best_flights", "other_flights"):
        for offer in data.get(group, []):
            try:
                legs  = offer.get("flights", [])
                if not legs:
                    continue
                first = legs[0]
                last  = legs[-1]
                dep   = first["departure_airport"].get("time", "")[:5]
                arr   = last["arrival_airport"].get("time", "")[:5]
                airline = first.get("airline", "")
                fnum    = first.get("flight_number", "")
                price   = offer.get("price", 0)
                results.append({
                    "id":          fnum or f"{airline}{len(results)+1}",
                    "airline":     airline,
                    "origin":      origin,
                    "destination": dest,
                    "departure":   dep,
                    "arrival":     arr,
                    "price":       float(price),
                    "currency":    "INR",
                    "duration":    offer.get("total_duration", ""),
                    "seats":       "available",
                })
            except Exception:
                continue
            if len(results) >= 5:
                break
        if len(results) >= 5:
            break
    return results


async def flight_search(args: dict, session_id: str) -> dict:
    from core.config import settings

    origin = _iata(args.get("origin", ""))
    dest   = _iata(args.get("destination", ""))
    date   = args.get("date") or (datetime.date.today() + datetime.timedelta(days=1)).isoformat()

    origin_label = args.get("origin", origin).title()
    dest_label   = args.get("destination", dest).title()

    flights: list[dict] = []

    logger.info(f"flight_search: origin={origin!r} dest={dest!r} date={date}")

    # ── SerpApi Google Flights ─────────────────────────────────────────────────
    if settings.SERPAPI_KEY and origin and dest:
        try:
            async with httpx.AsyncClient(timeout=8) as client:
                r = await client.get(
                    "https://serpapi.com/search.json",
                    params={
                        "engine":         "google_flights",
                        "departure_id":   origin,
                        "arrival_id":     dest,
                        "outbound_date":  date,
                        "currency":       "INR",
                        "hl":             "en",
                        "api_key":        settings.SERPAPI_KEY,
                    },
                )
                r.raise_for_status()
                flights = _parse_serpapi(r.json(), origin, dest)
                logger.info(f"SerpApi: {len(flights)} flights {origin}→{dest} on {date}")
        except Exception as e:
            logger.error(f"SerpApi flight search failed: {e} — using mock fallback")

    # ── Mock fallback ──────────────────────────────────────────────────────────
    if not flights:
        flights = [
            f for f in _MOCK_FLIGHTS
            if (not origin or f["origin"] == origin)
            and (not dest   or f["destination"] == dest)
        ]

    if not flights:
        msg = (f"No flights found from {origin_label} to {dest_label} on {date}."
               if origin and dest else
               "Please tell me the origin and destination city.")
        return {"status": "ok", "flights": [], "spoken_reply": msg}

    parts = []
    for f in flights[:3]:
        dur = f" ({f['duration']} min)" if f.get("duration") else ""
        parts.append(
            f"{f['airline']} {f['id']} at {f['departure']}, "
            f"arrives {f['arrival']}{dur}, {_price_str(f['price'], f['currency'])}"
        )
    spoken = (
        f"Found {len(flights)} flight{'s' if len(flights) > 1 else ''} "
        f"from {origin_label} to {dest_label} on {date}. "
        + ". ".join(parts) + "."
    )
    return {"status": "ok", "flights": flights, "spoken_reply": spoken}


async def flight_book(args: dict, session_id: str) -> dict:
    fid       = args.get("flight_id", "")
    passenger = args.get("passenger_name", "")
    ref = f"BK{str(uuid.uuid4())[:6].upper()}"
    logger.info(f"Flight booked: {ref} for {passenger} on {fid}")
    return {
        "status":       "ok",
        "booking_ref":  ref,
        "flight_id":    fid,
        "passenger":    passenger,
        "spoken_reply": f"Done! Booking confirmed. Your reference is {ref}.",
    }
