# Fix 02 — Flight Search Pipeline

---

## Bug 1: "Flight from Delhi to Mumbai" Returns No Results

### Symptom
Saying "search me flights from Chennai to Mumbai" → agent said "Let me check flights for you" → silence. No flight results were spoken back.

### Root Cause (3 layers)

**Layer 1 — Mock data had no Indian routes**
`MOCK_FLIGHTS` only contained `JFK→LAX` and `BOS→SFO`. Any Indian city pair returned an empty list.

**Layer 2 — Origin/destination never extracted (regex bug)**
`_fill_args` used this regex to parse "from X to Y" from the voice transcript:
```python
r'from\s+([a-zA-Z ]+?)\s+to\s+([a-zA-Z ]+?)(?:\s+on\b|...\s*$)'
```
The transcript ends with a period: `"search me flights from chennai to mumbai."`. The `\s*$` anchor requires optional whitespace then end-of-string — but the `.` character sits between "mumbai" and end-of-string, so the match **always fails**. Origin and destination stayed empty.

**Layer 3 — Wrong field name in fallback reply**
`bg_supervisor._fallback_reply` contained:
```python
f.get('dep','')   # field doesn't exist
```
The actual field is `departure`. So even when the fallback path ran, the spoken reply said "departing  for 0" (blank, broken).

---

### Fix Applied

**Regex — strip trailing punctuation before matching (`front_llm.py`)**
```python
# Before
t = text.lower()

# After — strip trailing .,!? so "Mumbai." matches
t = re.sub(r'[.,!?]+$', '', text.lower().strip())
```

**Mock data — added Indian and international routes (`flight_booking.py`)**
```python
_MOCK_FLIGHTS = [
    {"id":"AI101", "airline":"Air India", "origin":"DEL", "destination":"BOM",
     "departure":"06:00", "arrival":"08:05", "price":4200, "currency":"INR", ...},
    {"id":"6E201", "airline":"IndiGo",    "origin":"DEL", "destination":"BOM", ...},
    {"id":"SG301", "airline":"SpiceJet",  "origin":"DEL", "destination":"BOM", ...},
    # + BOM→DEL, DEL→BLR, BLR→DEL, DEL→DXB, JFK→LAX, ...
]
```

**City-name resolver — maps spoken names to IATA codes**
```python
CITY_TO_CODE = {
    "delhi": "DEL", "new delhi": "DEL",
    "mumbai": "BOM", "bombay": "BOM",
    "bangalore": "BLR", "bengaluru": "BLR",
    "chennai": "MAA", "hyderabad": "HYD",
    ...
}

def _iata(name: str) -> str:
    n = name.strip().lower()
    return CITY_TO_CODE.get(n, name.strip().upper())
```

**Fallback reply — correct field name (`bg_supervisor.py`)**
```python
# Before
f.get('dep','')

# After
f.get('departure','')
```

Also added early return if `spoken_reply` is already in the result:
```python
if result.get("spoken_reply"):
    return result["spoken_reply"]
```

---

## Bug 2: Amadeus API Decommissioned (July 17, 2026)

### Symptom
Amadeus for Developers self-service portal is being shut down on July 17, 2026 — any credentials obtained there will stop working.

### Fix Applied

Switched to **SerpApi Google Flights** — stable, free tier (100 searches/month), supports Indian airports.

**Config (`core/config.py`)**
```python
# Removed
AMADEUS_CLIENT_ID: Optional[str] = None
AMADEUS_CLIENT_SECRET: Optional[str] = None

# Added
SERPAPI_KEY: Optional[str] = None
```

**API call (`flight_booking.py`)**
```python
async with httpx.AsyncClient(timeout=8) as client:
    r = await client.get(
        "https://serpapi.com/search.json",
        params={
            "engine":        "google_flights",
            "departure_id":  origin,   # e.g. "DEL"
            "arrival_id":    dest,     # e.g. "BOM"
            "outbound_date": date,
            "currency":      "INR",
            "hl":            "en",
            "api_key":       settings.SERPAPI_KEY,
        },
    )
```

Response parsed from `best_flights` and `other_flights` arrays in SerpApi's Google Flights schema.

**Setup**
1. Sign up free at [serpapi.com](https://serpapi.com)
2. Add to `backend/.env`:
   ```
   SERPAPI_KEY=your_key_here
   ```
3. Without a key, the tool automatically falls back to mock data (no crash, no config change needed).

---

## Bug 3: 20-Second Silent Pause After Preamble

### Symptom
After the agent said "Let me check the flights for you", there was a ~20-second silence. The user kept speaking but never heard flight results.

### Root Cause
The SerpApi HTTP request used `timeout=20`. When the key was invalid or the network was slow, the tool held for the full 20 seconds before falling back to mock data. During that window, the TTS pipeline was idle and the user heard nothing.

### Fix Applied
Reduced timeout to `8` seconds. Mock fallback kicks in much faster.

```python
# Before
async with httpx.AsyncClient(timeout=20) as client:

# After
async with httpx.AsyncClient(timeout=8) as client:
```

Also added a log line at the start of `flight_search` so the extracted cities are always visible in backend logs:
```python
logger.info(f"flight_search: origin={origin!r} dest={dest!r} date={date}")
```

---

## End-to-End Flow After Fix

```
User: "Search me flights from Chennai to Mumbai."
         ↓
ASR transcribes → Ollama classifies → tool=flight_search
         ↓
_fill_args:
  t = "search me flights from chennai to mumbai"  ← period stripped
  regex matches: origin="chennai", destination="mumbai"
  _iata("chennai") → "MAA"
  _iata("mumbai")  → "BOM"
         ↓
flight_search(origin="MAA", dest="BOM", date="2026-06-16")
  → SerpApi (if key set) OR mock fallback
  → returns spoken_reply: "Found 3 flights from Chennai to Mumbai..."
         ↓
bg_supervisor reads spoken_reply → TTS → user hears results
```

---

## Files Changed

| File | Change |
|------|--------|
| `backend/tools/flight_booking.py` | SerpApi integration, city-name resolver, Indian mock routes, `spoken_reply` in responses |
| `backend/core/config.py` | `SERPAPI_KEY` replaces Amadeus keys |
| `backend/.env.example` | Updated key name |
| `backend/services/front_llm.py` | Strip trailing punctuation before regex; `_fill_args` for `flight_search` |
| `backend/core/bg_supervisor.py` | Fixed `dep` → `departure`; check `spoken_reply` first in fallback |
