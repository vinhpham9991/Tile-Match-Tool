# Layered Tile Match Level Editor - Tool Summary

## 1. Muc tieu tool
Web-based level editor cho game layered tile match (kieu Sheep a Sheep) voi logic merge theo category, ho tro:
- thiet ke level thu cong
- auto-generate level co solvability
- kiem tra solvability
- playtest ngay trong editor

## 2. Cong nghe
- React
- Tailwind CSS
- framer-motion
- lucide-react

## 3. Cau truc chinh giao dien

### 3.1 Level Metadata
- `Level ID`
- `Difficulty` (A-E, voi custom thi chi hien difficulty co du lieu)
- `Pattern`:
  - Heart
  - Butterfly
  - Pyramid
  - Square
  - X-Shape
  - Custom
- `Target Orders` (chon category muc tieu)

#### Custom layout controls trong Level Metadata
- `+ Custom`: mo cua so tao custom layout moi
- `Edit`: sua custom layout dang chon (chi hien khi dang o `Pattern = Custom`)
- `Delete`: xoa custom layout dang chon (chi hien khi dang o `Pattern = Custom`)
- Dropdown danh sach custom layouts (chi hien khi dang o `Pattern = Custom`)

### 3.2 Layer Manager
- Quan ly cac layer Z
- Quy uoc:
  - `Z0 = Bottom`
  - `Z lon hon = nam tren`
- `Add Layer`: them 1 layer moi len tren cung (`Z max + 1`)
- Toggle visibility tung layer
- Chon active layer de place tile
- Remove layer rong

### 3.3 Object Library
- Thu vien category/items
- Moi category co toi da 10 items
- Drag and drop object vao canvas de tao tile

### 3.4 Controls
- `Auto-Generate`
- `Check Solvability`
- `Playtest`
- `Export JSON`
- `Import JSON`

## 4. Canvas va tuong tac
- Board dang grid theo pattern
- Keo tha object vao o hop le
- Keo tile co san de doi vi tri
- Multi-select tiles (Shift/Ctrl/Cmd)
- Bulk actions:
  - doi category
  - move qua layer khac
  - delete selected
- Hover category de highlight tile cung category

## 5. Layering & visual behavior
- Layer tren chi block layer ngay duoi (`Z+1` block `Z`)
- Mo phong overlap kieu "che 1/2 tile ngay duoi"
- Khi co layer tren, layer duoi se transparent hon de giam roi
- Active layer duoc nhan manh ro rang

## 6. Auto-generate logic
- Sinh theo huong backward (theo triple)
- Moi object placement theo boi so cua 3
- Complexity `C` cho triple:
  - `C=0`: 0 blocker
  - `C=1`: 1 blocker
  - `C=2`: 2 blockers
- Safety valve tray:
  - gioi han pressure blocker trong tray
  - uu tien tranh softlock
- Pattern mask duoc ap dung cho spawn area
- Voi pattern mac dinh: difficulty anh huong so cell trong hinh

## 7. Solvability checker
- Nhan `Check Solvability` de chay simulation/search voi tray limit 7
- Tra ket qua:
  - solvable / khong solvable (trong search budget)
  - so state da explore

## 8. Playtest mode
- Chuyen `Playtest` de test level ngay
- Rule tray:
  - tile vao tray
  - du 3 cung category thi merge xoa
  - qua 7 slots thi lose
- Co trang thai `playing / win / lose`

## 9. Custom Pattern Editor

### 9.1 Co che quan ly nhieu custom layouts
- Co the tao nhieu custom layouts
- Moi layout co:
  - ten rieng
  - kich thuoc grid rieng (`Cols x Rows`)
  - masks theo difficulty tabs
- Co the edit/delete theo layout dang chon

### 9.2 Tinh nang trong popup custom
- Pattern name
- `Cols` / `Rows`
- Tabs difficulty `A-E` (co the de trong mot so tab)
- Ve nhanh bang:
  - click tung o
  - giu chuot + keo de paint nhanh
- Buttons:
  - `Confirm`
  - `Cancel`
  - `Reset`

### 9.3 Rule save custom
- Khong bat buoc day du tat ca difficulty
- Chi can it nhat 1 difficulty co cells la save duoc

### 9.4 Mobile preview
- Preview khung device ti le `900x1600`
- Grid preview:
  - tu dong scale theo so rows/cols
  - luon can giua trong device
  - tang grid -> cell nho lai
  - giam grid -> cell to len

## 10. Export format
JSON export theo schema:

```json
{
  "level_id": "LVL-001",
  "difficulty": "A",
  "layers": [
    {
      "z": 0,
      "tiles": [
        { "id": "tile-1", "x": 3, "y": 5, "category": "Fruit" }
      ]
    }
  ]
}
```

## 11. Luong dung khuyen nghi
1. Chon metadata (ID, pattern, difficulty, target orders)
2. Neu can custom: `+ Custom` -> ve/edit -> `Confirm`
3. Auto-generate hoac place tile thu cong
4. Check solvability
5. Playtest
6. Export JSON

## 12. File code chinh
- `src/App.tsx` (UI + workflow + custom pattern editor)
- `src/utils/levelEditorLogic.ts` (generator + logic + checker)
- `src/data/objectLibrary.ts` (library data)
- `src/types/level-editor.ts` (types/contracts)
