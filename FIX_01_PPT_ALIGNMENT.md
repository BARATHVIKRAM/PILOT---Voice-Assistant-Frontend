# Fix 01 — PPT Slide Alignment & Thumbnail Strip

---

## Bug 1: Slide Content Going Out of Frame (Text at Right Edge)

### Symptom
After uploading a PPTX file, the slide content appeared at the far right of the black canvas instead of inside the slide bounding box. The "RAG Fundamentals" title floated at the edge with no visible layout.

### Root Cause
The backend extracted text from each shape but **ignored shape position data** (`shape.left`, `shape.top`, `shape.width`). The frontend rendered all shapes as a **centered flex column** — meaning every text box was stacked vertically in the middle regardless of where it actually sat in the original slide.

PPTX slides store shapes at specific X/Y coordinates (in EMU units). A title at the bottom-right of a designer's layout would still get placed center-top in our flex stack — completely wrong.

### Fix Applied

**Backend — `api/ppt.py` (`_extract_sync`)**

Added extraction of shape position as percentages of actual slide dimensions:

```python
SLIDE_W = int(prs.slide_width)  or 9144000
SLIDE_H = int(prs.slide_height) or 6858000

s_left  = round((shape.left  or 0) / SLIDE_W * 100, 2)   # % from left
s_top   = round((shape.top   or 0) / SLIDE_H * 100, 2)   # % from top
s_width = round((shape.width or SLIDE_W) / SLIDE_W * 100, 2)
```

Also extracted text alignment per paragraph:
```python
from pptx.enum.text import PP_ALIGN
a = para.alignment
if a == PP_ALIGN.CENTER: s_align = "center"
elif a == PP_ALIGN.RIGHT: s_align = "right"
```

Each shape dict now includes `left`, `top`, `width`, `align`.

**Frontend — `PPTView.tsx`**

Changed slide canvas from `display:"flex"` centering to `position:"relative"`:

```tsx
// Before
<div style={{ display:"flex", flexDirection:"column",
              alignItems:"center", justifyContent:"center",
              padding:"2.5rem", gap:"0.45rem", ... }}>

// After
<div style={{ position:"relative", overflow:"hidden", ... }}>
```

Each shape now renders with absolute positioning:

```tsx
<div style={{
  position: "absolute",
  left:     `${shape.left ?? 5}%`,
  top:      `${shape.top  ?? 10}%`,
  width:    `${Math.min(shape.width ?? 90, 95)}%`,
  fontSize: `${Math.max(shape.size * 0.75, 8)}px`,
  textAlign: shape.align || "left",
}}>
```

Font scale factor `0.75` maps PPTX points to display pixels for a ~720px-wide canvas (720px display / 960px at 96dpi = 0.75).

**Store — `SessionStore.ts`**

Updated `SlideShape` interface:
```typescript
export interface SlideShape {
  text: string; color: string; size: number; bold: boolean;
  left?: number; top?: number; width?: number; align?: string;
}
```

---

## Bug 2: Thumbnail Strip Showing All Slides at Once (Squishing Canvas)

### Symptom
The slide thumbnail row below the main canvas rendered every slide as a small card in a horizontally-scrolling row. With 21 slides, the strip height and overflow made the main canvas area too small to render the `aspectRatio:"16/9"` correctly.

### Root Cause
The strip used `display:"flex", overflowX:"auto"` with all slides rendered unconditionally. No height was capped; no fixed count was enforced.

### Fix Applied

**Frontend — `PPTView.tsx`**

Replaced the overflow strip with a fixed-height slider showing 6 thumbnails at a time with `‹` / `›` arrow buttons:

```tsx
const THUMB_COUNT = 6;
const [thumbStart, setThumbStart] = useState(0);

// Auto-scroll to keep the active slide visible
useEffect(() => {
  if (current < thumbStart) setThumbStart(current);
  else if (current >= thumbStart + THUMB_COUNT)
    setThumbStart(current - THUMB_COUNT + 1);
}, [current]);
```

Strip container is fixed at `height: 72px, flexShrink: 0` so it never steals space from the canvas above it. Arrows are disabled at the boundaries.

---

## Files Changed

| File | Change |
|------|--------|
| `backend/api/ppt.py` | Extract `left`, `top`, `width`, `align` from each shape |
| `frontend/src/components/PPTView.tsx` | Absolute-positioned shapes; slider thumbnail strip |
| `frontend/src/store/SessionStore.ts` | `SlideShape` type updated with optional position fields |
