# Transaver Word: Kế hoạch dev hệ thống theme

> Ngày soạn: 14/11/2026 · Người soạn: Orchestrator · Trạng thái: **đã dev xong và nghiệm thu 14/11/2026** · API: [api-contract.md mục 6.5](api-contract.md) (v0.18)
>
> Đặc tả thiết kế đầy đủ (màu, hiệu ứng, thông số) ở [theme-system.md](theme-system.md). File này chỉ nói **sẽ dev thế nào, theo thứ tự nào, ai làm gì**.
>
> Xem trước giao diện các theme: mở [theme-preview.html](theme-preview.html) bằng trình duyệt.

---

## 1. Ý tưởng trong một đoạn

Người dùng vào **Cài đặt → Giao diện**, thấy một lưới 15 thẻ theme. Mỗi theme đổi **màu** và **hiệu ứng khi học**, nhưng bố cục và vị trí nút giữ nguyên:

- **3 theme miễn phí** dùng ngay: Teal Mực (mặc định), Biển Đêm, Sương Sớm.
- **7 theme mở khóa bằng điểm học**: Đêm Sao, Mùa Thu, Đại Dương, Anh Đào, Đom Đóm, Giấy Kẻ Ô, Bản Đồ Cổ. Mỗi theme có hiệu ứng riêng gắn với việc học. Ví dụ Mùa Thu lật thẻ như trang sách, trả lời đúng thì lá bung ra, thanh tiến độ là cành cây ra lá.
- **5 theme theo dịp tự bật cho mọi người**: Tết, Trung thu, Halloween, 20/11, Giáng sinh. Hết dịp thì quay về theme người dùng đã chọn. **Ngày Nhà giáo 20/11 tự bật từ 17/11, tức 3 ngày nữa**, nên làm phần này sớm là thấy kết quả ngay.

Theme chọn trên web thì extension đổi theo trong vòng 2 giây, giống cách nút Sáng/Tối đang đồng bộ.

Hiệu ứng luôn nhẹ: không có chuyển động lúc người học đang nghĩ đáp án, chỉ chạy **sau** khi lật thẻ, trả lời, lưu từ hoặc xong buổi. Hiệu ứng tắt được trong Cài đặt và tự tắt khi máy bật "giảm chuyển động".

---

## 2. Hiện trạng code (đã kiểm tra 14/11/2026)

| Phần | Đã có | Còn thiếu |
|---|---|---|
| Màu web | Web nạp `brand/themes/themes.css`, mọi component dùng token (`--brand`, `--surface-0`…). Sáng/tối qua `data-tv-mode` | Chưa đặt `data-tv-theme`, nên luôn là teal |
| Màu extension | Nút Sáng/Tối đồng bộ qua `web-bridge.js` | `popup.css`, `content.js`, `highlight.js` còn viết mã màu teal trực tiếp |
| Cài đặt | `settings.appearance` lưu trên server (contract 6.4) | Chưa có `theme`, `motion`, `seasonal` |
| Streak / XP | `user_progress.current_streak`, `total_xp`, huy hiệu | Chưa có **điểm để tiêu** (số dư, sổ điểm) |
| Hiệu ứng | Bản mẫu chạy được: `brand/themes/effects.{css,js}`, `seasonal.js` | Chưa đưa vào React; màn ôn tập dùng hiệu ứng riêng |
| Thanh toán | Không có | Phần "Mua" cần cổng thanh toán (khóa bí mật), **chủ sản phẩm tự gắn** |

---

## 3. Chia giai đoạn

Mỗi giai đoạn chạy được và nghiệm thu riêng. Back-end và Front-end làm song song trong cùng giai đoạn, orchestrator chốt contract trước.

### Giai đoạn 1: Chọn theme miễn phí, đồng bộ web ↔ extension

| Bên | Việc |
|---|---|
| **Back-end (BE-13)** | Thêm `settings.theme` (`teal` \| `sea` \| `mist`, mặc định `teal`) và `settings.motion` (`on` \| `off`, mặc định `on`) vào `GET/PUT /settings`. Từ chối theme không tồn tại (422). Đọc danh sách theme từ một file cấu hình sinh từ `themes.json` |
| **Front-end (FE-13), web** | Đặt `data-tv-theme` trên `<html>`. Script trong `index.html` đọc `localStorage` trước khi render để không nháy màu. Thêm mục **Giao diện** trong Cài đặt: lưới thẻ theme (ô màu xem trước + tên + dòng "Gắn với việc học"), công tắc "Hiệu ứng". Đổi là áp dụng ngay, rồi lưu lên server |
| **Front-end (FE-13), extension** | Popup và khung dịch (Shadow DOM) nạp `themes.css`, đặt `data-tv-theme`. Bỏ hết mã màu viết trực tiếp. `web-bridge.js` nhận thêm `theme`, `motion`, giống cách đang làm với `appearance` |

**Nghiệm thu:** đổi theme trên web thì extension đổi theo trong ≤ 2 giây. Mở popup trên máy khác cũng thấy theme mới. `grep` không còn mã màu trong popup và khung dịch.

### Giai đoạn 2: Theme theo dịp (làm trước 17/11 để kịp 20/11)

| Bên | Việc |
|---|---|
| **Back-end (BE-14)** | Bảng `seasonal_events` + seeder lấy từ `themes.json` (2026–2030). Logic `active_theme` đúng mục 7.3 của đặc tả, theo múi giờ người dùng. `GET /settings` trả thêm `active_theme: { theme, reason, ends_on, event }`. Thêm `settings.seasonal` (`on` \| `off`) và `POST /seasons/{key}/greeting-seen`. `GET /seasons` cho người chưa đăng nhập |
| **Front-end (FE-14)** | Web áp dụng `active_theme`, tự tính lại khi qua nửa đêm. Công tắc "Tự đổi theme theo dịp". Dòng trạng thái "Đang có dịp Ngày Nhà giáo: theme được bật tới hết 21/11". Lớp phủ lời chào, mỗi dịp chỉ hiện 1 lần. Nút "Quên" dùng token `again-*` (kiểu viền khi theme màu đỏ/cam). Extension cache lịch dịp và đổi theme lúc nửa đêm bằng `chrome.alarms` |

**Nghiệm thu:** giả lập ngày 20/11 thì cả web và extension hiện theme 20/11. Qua 22/11 thì tự quay về theme đã chọn. Tắt công tắc thì luôn giữ theme của mình.

### Giai đoạn 3: Hiệu ứng `basic` trên web

| Bên | Việc |
|---|---|
| **Front-end (FE-15)** | Chuyển `effects.js` thành module TypeScript và hook `useThemeEffects()`, khởi tạo một lần ở layout gốc. Gắn 8 khoảnh khắc vào màn ôn tập, trang chủ, màn kết thúc buổi, mốc streak: lật thẻ 3D, viền sáng khi đúng, rung khi sai, thanh tiến độ, dấu tích + pháo giấy khi xong buổi, ngọn lửa khi đạt mốc. Tắt hết khi `motion = off` hoặc khi máy bật giảm chuyển động. Extension chỉ có hiệu ứng **Lưu** |

**Nghiệm thu:** lật thẻ ≤ 500ms. Lúc đang nghĩ đáp án không có chuyển động. Tắt hiệu ứng thì lật thẻ tức thì và không có hạt nào.

### Giai đoạn 4: Điểm học và mở khóa theme

| Bên | Việc |
|---|---|
| **Back-end (BE-15)** | Bảng `user_theme_unlocks`, `streak_point_ledger` (chỉ thêm, không sửa, có `UNIQUE (user_id, reason, ref)`), cột `points_balance`. Cộng điểm khi đạt mục tiêu ngày và khi đạt mốc streak, trong cùng transaction với việc ghi sổ. `GET /themes`, `POST /themes/{id}/unlock` (409 đã mở, 402 không đủ điểm). `PUT /settings` từ chối theme chưa mở (403) và theme dịp (422). Chừa chỗ `method = purchase` cho thanh toán sau này |
| **Front-end (FE-16)** | Thẻ theme khóa có ổ khóa, nút "Đổi 30 điểm" (mờ khi thiếu, ghi "Còn thiếu 12 điểm"). Hiện số dư điểm. Xem trước 10 giây rồi quay về. Mở khóa xong thì chạy lớp phủ ăn mừng của chính theme đó |

### Giai đoạn 5: Hiệu ứng riêng của 7 theme mở khóa và 5 theme dịp

| Bên | Việc |
|---|---|
| **Front-end (FE-17)** | Thêm 12 bộ hiệu ứng theo mục 5.2 – 5.13 của đặc tả: hạt Canvas (sao, lá, bọt nước, cánh hoa, đom đóm, giọt mực, đồng xu, kẹo, hoa, tuyết, đèn lồng), kiểu lật thẻ, kiểu sai, thanh tiến độ, biểu tượng streak SVG. Nền động chỉ ở trang chủ. Giữ giới hạn số hạt ở mục 4.3 |

**Nghiệm thu:** 60 khung hình/giây khi có hạt. Đổi theme không làm đổi bố cục (so ảnh chụp hai theme).

---

## 4. Thứ tự và phụ thuộc

```
GĐ1 (màu + chọn theme) ──┬──> GĐ2 (theme dịp)       ← ưu tiên, kịp 17/11
                         ├──> GĐ3 (hiệu ứng basic) ──> GĐ5 (hiệu ứng riêng)
                         └──> GĐ4 (điểm + mở khóa) ──┘
```

Trong mỗi giai đoạn, orchestrator viết contract trước (`api-contract.md`, tăng phiên bản). Front-end dùng mock MSW trong lúc chờ Back-end. Khi cả hai báo `[DONE]`, orchestrator tự chạy test, gọi API thật và chụp màn hình trên Chrome headless rồi mới nghiệm thu.

---

## 5. Quyết định của chủ sản phẩm (14/11/2026)

Đã chốt: làm **cả 5 giai đoạn**; điểm học riêng như đề xuất; **mỗi theme một giá** (grid 30, ocean 40, autumn 50, sakura 50, firefly 60, starry 70, map 80, theme càng nhiều hiệu ứng càng đắt); tính lại điểm từ lịch sử; **bỏ hẳn mua bằng tiền**, không có nút Mua. Bảng dưới là đề xuất gốc.

### Đề xuất gốc

| # | Câu hỏi | Đề xuất của orchestrator |
|---|---|---|
| 1 | Dev tới giai đoạn nào? | **Cả 5 giai đoạn**, làm GĐ1 + GĐ2 trước để kịp dịp 20/11 |
| 2 | Điểm để mở khóa lấy từ đâu? | **Điểm streak riêng** như đặc tả: +1 mỗi ngày đạt mục tiêu, +5/+15/+50 ở mốc 7/30/100 ngày. Không dùng XP, vì XP tăng theo số thẻ nên người học nhiều mở khóa quá nhanh |
| 3 | Giá đổi 1 theme | **30 điểm**, khoảng 1 tháng học đều |
| 4 | Người dùng cũ có được cộng điểm cho những ngày đã học trước đây không? | **Có**, tính lại một lần từ lịch sử ôn tập khi chạy migration, để người đang có streak dài không bị thiệt |
| 5 | Nút "Mua" | **Ẩn** cho tới khi bạn gắn cổng thanh toán. Backend chừa sẵn `method = purchase` |
| 6 | Ngày âm lịch Tết, Trung thu 2026–2030 | Orchestrator đối chiếu lại với lịch vạn niên trước khi seed |

---

## 6. Ước lượng

| Giai đoạn | Back-end | Front-end |
|---|---|---|
| GĐ1 | Nhỏ | Vừa (web + extension) |
| GĐ2 | Vừa | Vừa |
| GĐ3 | Không | Vừa |
| GĐ4 | Vừa | Vừa |
| GĐ5 | Không | Lớn (12 bộ hiệu ứng) |
