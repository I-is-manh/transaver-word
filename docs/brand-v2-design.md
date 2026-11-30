# Transaver Word: Nhận diện v2 "Sổ tay của người đọc"

> Ngày chốt: 26/11/2026 · Người soạn: Orchestrator · Trạng thái: **đã dev xong và nghiệm thu 26/11/2026** (BE-18, FE-22 → FE-24) · Chủ sản phẩm duyệt bản xem thử [ui-preview-home-v2.html](ui-preview-home-v2.html)
>
> **Bản xem thử là nguồn chuẩn về giao diện.** Khi file này và bản xem thử khác nhau, làm theo bản xem thử. Mở bằng trình duyệt; ô chọn theme ở góc phải dưới đổi được 15 theme và chế độ sáng/tối (`?theme=christmas&mode=dark`).
>
> Thay cho nhận diện v1 (font Lexend, thẻ bo tròn phẳng). **Giữ nguyên**: logo, bảng màu brand trong `brand/themes/themes.css`, 15 theme, quy tắc hiệu ứng trong [theme-system.md](theme-system.md).

---

## 1. Ý tưởng

Người dùng **đọc web, bôi đen từ, lưu lại**. Sản phẩm là **cuốn sổ tay của người đọc**, và mọi chi tiết thị giác lấy từ chính logo: cuốn sổ có **dải đánh dấu trang** và **một dòng được tô vàng**.

| Motif | Ý nghĩa | Dùng ở đâu |
|---|---|---|
| **Vệt bút highlight** (vàng hoa cúc, hơi nghiêng, mép không đều) | Thao tác bôi đen từ trên web. **Chữ ký của Transaver** | Số/từ quan trọng trong tiêu đề, mục menu đang chọn, từ trong câu ngữ cảnh |
| **Mẩu cắt từ web** (tờ giấy nhỏ, xoay nhẹ, có nguồn) | Từ được nhặt khi đọc, có câu gốc và trang nguồn | Danh sách từ mới, popup dịch của extension |
| **Ruy băng bookmark** (hình chữ nhật cắt chữ V ở đáy) | Đánh dấu trang | Góc thẻ, con trỏ trên thanh cấp độ |
| **Mép trang giấy** | Tiến độ = số trang đã lật | Tiến độ mục tiêu ngày |
| **Con dấu** | Ngày đã học | Chuỗi ngày học |
| **Chương** | Cấp độ = chương sách | "Chương 7" thay "Cấp 7" |
| **Dải sổ cái** (kẻ ngang, chia cột bằng đường mảnh) | Không dùng lưới thẻ giống nhau | Khu số liệu hôm nay |
| **Số mục 01, 02, 03** + đường chấm | Mục lục sách | Tiêu đề khu vực |
| **Giấy kẻ dòng + lề đỏ** | Trang vở | Thẻ từ (flashcard), thẻ "Từ của ngày" |

**Tránh**: lưới thẻ đều nhau bo tròn lớn, gradient tím/xanh, emoji làm icon, bóng mờ lớn kiểu "glass". Đó là những thứ làm giao diện trông như AI làm, và chủ sản phẩm đã loại hướng này.

---

## 2. Chữ

| Vai trò | Font | Ghi chú |
|---|---|---|
| Tiêu đề, số lớn, từ vựng trên thẻ, câu ngữ cảnh | **Fraunces** (variable, trục `opsz` 9–144, `wght` 400–800, có nghiêng) | OFL. **Tự host** file woff2 có subset `latin` + `latin-ext` + `vietnamese`, không gọi Google Fonts lúc chạy (extension không gọi được, web cần chạy offline khi dev). Để trục `opsz` tự theo cỡ chữ (`font-optical-sizing: auto`). **Không** ép `"opsz" 144`: kiểu đó chỉ dành cho chữ trên 100px, ở 40–58px nét mảnh (gạch ngang chữ "e") gần như mất |
| Chữ giao diện, nút, nhãn, thân bài | **Be Vietnam Pro** 400/500/600/**700** | Đã có 400/500/600, **thêm 700** |
| Nhãn nhỏ viết hoa (kicker) | Be Vietnam Pro 600, 12px, `letter-spacing: .14em`, `uppercase` | |

Bỏ Lexend. Cập nhật `brand/tokens.json` mục `type.families`: `display` = Fraunces, `body` = Be Vietnam Pro.

Cỡ chữ tham khảo (desktop): tiêu đề hero `clamp(36px, 4.6vw, 58px)` Fraunces 400 với phần nhấn 800; tiêu đề khu vực 28px Fraunces 600; số lớn 40–52px Fraunces 800; từ trên thẻ 40px Fraunces 600; câu ngữ cảnh 17px Fraunces 400; thân 16px Be Vietnam Pro.

---

## 3. Màu: chỉ dùng token theme

**Không viết mã màu trực tiếp** ở bất kỳ component nào (trừ logo và icon favicon nguồn web). Mọi màu "giấy" là token **dẫn xuất** từ token theme, để 15 theme và chế độ tối tự chạy đúng. Đặt các token này cạnh token theme (web: `global.css`; extension: file CSS chung):

```css
:root {
  --paper:   color-mix(in oklab, var(--surface-0) 90%, var(--accent) 10%);  /* nền trang */
  --paper-2: color-mix(in oklab, var(--paper) 82%, var(--line-strong) 18%);  /* ô trống, rãnh */
  --sheet:   color-mix(in oklab, var(--surface-1) 96%, var(--accent) 4%);   /* tờ giấy, thẻ */
  --ink-2:   var(--ink-muted);
  --ink-3:   color-mix(in oklab, var(--ink-muted) 78%, var(--surface-0));     /* chữ phụ nhạt */
  --rule:    color-mix(in oklab, var(--line) 80%, var(--accent) 20%);        /* đường kẻ */
  --rule-2:  color-mix(in oklab, var(--line) 60%, var(--line-strong) 40%);   /* viền */
  --mark:    color-mix(in oklab, var(--accent) 50%, transparent);           /* vệt highlight */
  --shadow:  color-mix(in oklab, var(--ink) 35%, transparent);
}
[data-tv-mode="dark"] { --mark: color-mix(in oklab, var(--accent) 38%, transparent); }
```

Chế độ tối theo `prefers-color-scheme` cũng phải đặt `--mark` 38% (giống quy tắc tối hiện có trong `themes.css`).

Nền trang có **hạt giấy** rất nhẹ (SVG `feTurbulence`, alpha 0.05), xem `body` trong bản xem thử.

Nút đánh giá giữ quy tắc hiện tại: "Quên" dùng `again-*`, "Trung bình" nền `brand` chữ `on-brand`.

---

## 4. Thành phần

Tất cả lấy CSS từ bản xem thử, đổi tên class theo CSS Modules.

| Thành phần | Mô tả ngắn | Class trong bản xem thử |
|---|---|---|
| `Highlight` | Vệt `::before` nằm sau chữ: `top .52em`, `skewX(-8deg) rotate(-1.4deg)`, bo góc lệch. Vẽ ra khi hiện (`scaleX 0→1`, 700ms). `white-space: nowrap` | `.hl` |
| `Button` chính | Nền `brand`, chữ `on-brand`, bo 12px, **bóng đặc 4px màu `brand-strong` phía dưới**; hover nhấc 2px; bấm lún 3px | `.btn` |
| Link chữ | Chữ `brand`, gạch dưới 1.5px | `.tlink` |
| `Clipping` | Tờ giấy `--sheet`, viền `--rule`, bo 4px, bóng mềm; dòng nguồn (favicon chữ cái + domain + thời gian); câu Fraunces có `Highlight`; nghĩa dưới đường gạch đứt | `.clip` |
| `Ribbon` | Dải bookmark `brand`, `clip-path` chữ V | `.ribbon` |
| `Ledger` | Viền trên 2px `ink`, viền dưới `rule`, chia cột bằng đường 1px | `.ledger` |
| `PageProgress` | N vạch dọc (mép trang); đã xong = `brand`; mỗi vạch thứ 5 cao hơn. **Giữ khoảnh khắc 6 của theme** (theme-system 4.2): đặt `data-tv-progress` lên PageProgress, mỗi bộ hiệu ứng có kiểu vạch riêng (sao, sóng, hoa, lá…); dùng ở trang chủ và đầu màn ôn tập | `.pages` |
| `StreakStamps` | 7 vòng tròn; ngày đã học = viền + chữ `danger`, nền nhạt, xoay -8°; hôm nay viền `ink` | `.week .day` |
| `ChapterBar` | Thanh `accent` + con trỏ ruy băng `brand` | `.bm` |
| `SectionTitle` | Số mục nghiêng (Fraunces italic) + tiêu đề + đường chấm + link | `.sec` |
| `StatIndex` | 4 cột số lớn, ngăn bằng đường dọc, không viền thẻ; hover gạch chân vàng | `.toc` |
| `LinedCard` | Giấy kẻ dòng 32px + lề đỏ (`danger` 35%) ở 46px; dùng cho flashcard | `.entry`, `.face` |
| Header | Sticky, nền `--paper` 90% + blur nhẹ, viền dưới `rule`; logo + "Transaver *Word*" (Word nghiêng màu brand); menu có vệt highlight dưới mục đang chọn; streak/điểm dạng chữ + icon, avatar tròn chữ cái Fraunces | `header.top` |

Icon: dùng bộ `brand/icons` hiện có (nét 1.75). Không dùng emoji.

---

## 5. Áp dụng từng màn hình (web)

| Màn | Việc chính |
|---|---|
| **Layout + header** | Như bảng trên. Giữ quy tắc header co giãn và `min-width 1080` hiện có |
| **Trang chủ** | Làm **giống bản xem thử**: hero (lời chào + số từ đến hạn có highlight + nút "Bắt đầu ôn" + "Học N từ mới"), chồng 3 `Clipping` các từ đến hạn gần nhất, `Ledger` (mục tiêu ngày / chuỗi ngày / chương), `StatIndex` "01 Sổ từ của bạn", "02 Nhặt được khi đọc" (3 từ mới nhất kèm câu + domain + nút phát âm), "03 Từ của ngày" (thẻ kẻ dòng lật được: mặt trước từ + phiên âm + câu gợi ý che từ, mặt sau nghĩa + câu có highlight; dưới thẻ là nút phát âm + link "Xem chi tiết từ", **không** có 4 nút đánh giá vì API chỉ chấm thẻ trong buổi ôn; chọn cố định theo ngày trong các từ đang học có câu ngữ cảnh). Trạng thái rỗng và trạng thái "xong mục tiêu" giữ logic hiện có, đổi giao diện theo phong cách mới |
| **Ôn tập** | Flashcard = `LinedCard`; từ Fraunces 40px; câu ngữ cảnh Fraunces có `Highlight`; thanh tiến độ buổi = `PageProgress`; nút đánh giá như bản xem thử (vạch màu trên chữ, khoảng thời gian dưới chữ). Màn kết thúc buổi: tiêu đề Fraunces, số XP có highlight. Hiệu ứng theme giữ nguyên |
| **Từ của tôi / chi tiết từ** | Mỗi từ hiển thị như dòng sổ: từ Fraunces, nghĩa, câu ngữ cảnh có highlight, domain nguồn. Bộ lọc dạng tab gạch chân vàng. Chi tiết từ: các câu ngữ cảnh là `Clipping` |
| **Thống kê** | `SectionTitle` + `Ledger`; biểu đồ giữ dữ liệu, đổi màu sang token |
| **Cài đặt, onboarding, đăng nhập/đăng ký, admin** | Đổi font, nút, ô nhập, `SectionTitle`. Thẻ chọn theme giữ chức năng, đổi khung sang `--sheet` + `--rule` |

Chữ: "Cấp độ N" → **"Chương N"**; "lên cấp" → "sang chương".

---

## 6. Extension (đi theo theme người dùng chọn trên web)

Extension **đã** đồng bộ `theme`, `mode`, `motion` từ web qua `web-bridge.js`. Giữ cơ chế đó; chỉ đổi giao diện. Mọi màu dùng token theme + token dẫn xuất ở mục 3, đặt trong Shadow DOM.

| Phần | Thiết kế mới |
|---|---|
| **Nút "A" hiện cạnh chữ bôi đen** (ảnh chủ sản phẩm gửi: ô vuông teal có chữ A文) | Đổi thành **dấu bookmark nhỏ**: hình ruy băng `brand` 30×36px (đáy cắt chữ V như logo), có **vạch vàng** `accent` ngang thân như dòng tô vàng của logo, bóng mềm `--shadow`. Hover: nhấc lên 2px. Focus: viền `brand` 2px. Vẫn ≥ 32px vùng bấm, có `aria-label="Dịch với Transaver"` |
| **Popup dịch** (bong bóng cạnh từ) | Là một **`Clipping`**: nền `--sheet`, viền `--rule`, bo 6px, ruy băng nhỏ góc phải. Từ gốc Fraunces 22px + phiên âm; câu gốc Fraunces có `Highlight` đúng từ được chọn; bản dịch Be Vietnam Pro dưới đường gạch đứt; dòng nguồn (domain); nút **Lưu** là `Button` chính bóng đặc; nút phát âm icon. Hiệu ứng lưu (bay vào icon) giữ như hiện tại |
| **Popup của icon extension** | Header: logo + "Transaver *Word*" Fraunces. Số từ đến hạn có `Highlight`; mục tiêu ngày dạng `PageProgress` thu nhỏ; streak dạng chữ + icon; danh sách vài từ vừa lưu dạng dòng sổ; nút "Mở web để ôn" là `Button` chính. Màn đăng nhập trong popup đổi font/nút |
| **Gạch chân từ đã lưu trên trang web** (`highlight.js`) | Đổi sang **vệt highlight** `--mark` mảnh dưới từ (không che chữ) |

Font extension: tự host Fraunces + Be Vietnam Pro trong `extension/fonts`, khai báo `web_accessible_resources` nếu cần cho content script.

---

## 7. Nghiệm thu

1. Trang chủ web giống bản xem thử ở 1280px và 1080px (giữ `min-width: 1080`, web chưa làm giao diện điện thoại), ở ít nhất các theme `teal`, `christmas`, `autumn`, `starry` × sáng/tối.
2. `grep` không còn mã màu hex trong CSS component web và extension (trừ logo, favicon nguồn).
3. Đổi theme trên web → extension (nút A, popup dịch, popup icon) đổi theo trong ≤ 2 giây.
4. Tiếng Việt có dấu hiển thị đúng ở Fraunces (thử "Chương", "đợi", "gặp lại").
5. Tương phản chữ ≥ 4.5:1; vùng bấm ≥ 44px trên web (≥ 32px nút A); `prefers-reduced-motion` và `motion = off` tắt vệt vẽ, nhấc nút, lật thẻ.
6. `npm run build` web không lỗi; extension nạp lại không lỗi console.
