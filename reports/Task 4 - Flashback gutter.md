# Task 4: Dấu hiệu hình ảnh ở khoảng trắng giữa khung (gutter) khi hồi tưởng

Ngày đo: 22/10/2026. Script: [tools/research/gutter_bench.py](../tools/research/gutter_bench.py), [gutter_score.py](../tools/research/gutter_score.py).
Kết quả từng trang nằm ở `.private/eval/flashback-gutter-{fast,full}/`, không commit.

## 1. Quy ước vẽ của manga Nhật

- **Cách làm phổ biến nhất:** tô đen (黒ベタ) toàn bộ phần ngoài khung (枠外), gồm gutter và lề trang, trong cảnh hồi tưởng (回想).
  - Nguồn: hướng dẫn vẽ của comico, các họa sĩ trên X, Yahoo! Chiebukuro, Book Riot.
  - Mục đích: báo cho người đọc biết đây là quá khứ, khác với hiện tại.
- **Nguồn gốc:** chưa rõ. Một câu trả lời trên Chiebukuro cho rằng có thể bắt đầu từ Tezuka, và có ví dụ từ khoảng năm 1950. Không có nguồn học thuật nào xác nhận.
- **Biến thể:**
  - nền ngoài khung màu xám, sepia hoặc nhạt, cho hồi ức êm đềm;
  - làm tối hoặc phủ nhiễu chính khung hồi tưởng, giữ gutter trắng;
  - viền khung lượn sóng, viền đôi hoặc bo góc;
  - dòng dẫn kiểu "một tuần trước".
- **Chuyển cảnh trong cùng trang:** đầu trang đen rồi nhạt dần sang trắng ở cuối, báo hiệu quay về hiện tại (Book Riot).
- **Nhược điểm (comico):** tô đen kéo dài làm trang nặng và chậm nhịp, nên ít dùng cho hồi ức vui. Vì vậy không phải tác giả nào cũng dùng, và có tác giả dùng cách khác.
- **Hệ quả cho thuật toán:** nền đen ngoài khung là dấu hiệu **cần**, chưa phải **đủ**. Nền đen còn xuất hiện ở:
  - cảnh đêm, vũ trụ, cảnh kinh dị;
  - trang tựa;
  - khoảnh khắc cảm xúc mạnh;
  - tranh tràn lề (タチキリ) có nền tối.

## 2. Thí nghiệm OpenCV trên CPU

**Dữ liệu:**
- Toàn bộ Manga109: 109 tập, 10.602 ảnh trang đôi, tức 21.204 trang.
- Đọc thẳng từ file zip trên máy, không giải nén, không gửi đi đâu.

**Máy và môi trường:**
- AMD Ryzen 7 7840H.
- OpenCV 4.10, Python 3.11.
- `cv2.setNumThreads(1)`, nghĩa là **một nhân CPU**.
- Đo một lượt, sau khi đã khởi động (warm).

**Ba bộ dò được so sánh:**

| Bộ dò | Cách làm |
|---|---|
| A. Viền (ring) | Tỉ lệ điểm tối (< 70) ở dải 4% quanh mép trang |
| B. Vùng nối mép | Ngưỡng tối/sáng → mở hình thái 3×3 → `connectedComponents` → so diện tích vùng tối và vùng sáng chạm mép trang |
| C. Cắt XY | Đệ quy theo hàng/cột: dải ≥ 97% cùng tông là gutter → tỉ lệ diện tích gutter tối. Cùng ý tưởng với `findGutters` trong `@lt/core` |

**Hai chế độ:**
- **nhanh:** libjpeg giải mã ở 1/4 kích thước (khoảng 292 px chiều cao mỗi trang), không resize;
- **đầy đủ:** giải mã ảnh gốc 1654×1170, resize về 512 px cho bộ B, chạy bộ C trên ảnh gốc.

### 2a. Thời gian (ms)

| Bước | Nhanh, trung vị | Nhanh, p95 | Đầy đủ, trung vị | Đầy đủ, p95 |
|---|---|---|---|---|
| Giải mã JPEG, mỗi trang đôi | 7,4 | 10,1 | 12,9 | 18,7 |
| A. Viền, mỗi trang | 0,11 | 0,25 | 0,51 | 0,91 |
| B. Vùng nối mép, mỗi trang | 2,0 | 2,9 | 8,7 | 12,3 |
| C. Cắt XY, mỗi trang | **1,0** | **2,6** | 11,2 | 16,5 |

**Tổng mỗi trang, chế độ nhanh, A + C:**
- khoảng 1,1 ms nếu ảnh đã giải mã sẵn (như trong pipeline, nơi detector đã có ảnh);
- khoảng 5 ms nếu tính cả giải mã.

Con số này dưới 1% thời gian dịch một trang, vốn mất cỡ vài giây.

### 2b. Độ chính xác so với nhãn khung của Manga109

Manga109 **không có nhãn "hồi tưởng"**. Nhãn thay thế dùng ở đây:
- lấy trung vị độ sáng của phần ngoài mọi khung đã gán nhãn;
- trang có giá trị < 100 được tính là "nền ngoài khung tối".

Như vậy thí nghiệm đo khả năng **phát hiện dấu hiệu hình ảnh**, không đo khả năng nhận ra hồi tưởng.

Phạm vi của dấu hiệu theo nhãn thay thế:
- 198 trang trong 19.277 trang có khung, tức **1,0%**;
- có ở 41/109 tập;
- 16 tập có ít nhất 5 trang.

Kết quả từng bộ dò (chế độ nhanh):

| Bộ dò | P | R | F1 | AUC |
|---|---|---|---|---|
| A. Viền > 0,5 | 0,81 | 0,45 | 0,58 | 0,991 |
| B. Vùng nối mép > 0,5 | 0,40 | 0,67 | 0,50 | 0,983 |
| C. Cắt XY > 0,5 | 0,51 | 0,73 | 0,60 | 0,926 |
| **A > 0,3 và C > 0,5** | **0,66** | **0,69** | **0,68** | — |

Chuyển cảnh, tức tông nền đổi giữa hai trang liền nhau, khớp nếu lệch tối đa ±1 trang:

| Cách | Bắt được | Báo sai | P | R |
|---|---|---|---|---|
| C, từng trang | 152/211 | 533 | 0,22 | 0,72 |
| A + C | 142/211 | 404 | 0,26 | 0,67 |
| A + C, phải 2 trang liền đồng ý | 62/211 | 61 | 0,50 | 0,29 |

Chế độ đầy đủ cho kết quả gần như y hệt: F1 của C là 0,61, của A + C là 0,65. Vì vậy giải mã 1/4 không làm mất độ chính xác.

### 2c. Xem tận mắt (12 trang ngẫu nhiên, ảnh trong `.private/eval/flashback-gutter-check/`)

- **6 trang nhãn "tối":**
  - khoảng một nửa đúng là trang có gutter đen;
  - nửa còn lại là trang hành động hoặc trang tựa có tranh tối tràn lề.
- **6 trang chỉ bộ dò báo, nhãn không báo:**
  - cảnh đêm, cảnh vũ trụ, cảnh kịch tính;
  - một trang đen hoàn toàn;
  - đều có nền tối thật, nhưng không chắc là hồi tưởng.

## 3. Kết luận

1. **Tốc độ khả thi:** khoảng 1 ms mỗi trang trên một nhân CPU, có thể chạy cả trên điện thoại hoặc trong extension.
2. **Không dùng độ sáng gutter một mình để kết luận "đây là hồi tưởng":**
   - báo sai còn cao, P chuyển cảnh chỉ 0,22–0,50;
   - nền tối còn mang nhiều nghĩa khác.
3. **Dùng như một gợi ý (hint) cho model ngôn ngữ:**
   - gắn cờ "trang có nền ngoài khung tối, có thể là hồi tưởng";
   - model kết hợp với lời thoại ("hồi đó…", "năm năm trước") rồi mới quyết định thì;
   - prompt hiện tại đã có câu về "flashback panel with dark or faded borders", nên chỉ cần thêm cờ đo được.
4. **Bộ nhớ truyện:** sự kiện thuộc trang bị gắn cờ không được ghi đè trạng thái "hiện tại" (ví dụ nhân vật đã chết, quan hệ cũ) nếu chưa có bằng chứng khác.
5. **Việc tiếp theo nếu cần số đo về ngữ nghĩa:** gán nhãn tay "hồi tưởng / không" cho khoảng 200 trang bị gắn cờ, rồi tính precision thật.

## Nguồn

- comico 編集部, 過去回想を色で自然に伝えよう — https://note.com/comico_jp/n/nb09e72fad5c2
- とかげねこ (X) — https://x.com/tokageneko_w/status/1763383656532623368
- 深井涼介 (X) — https://x.com/fpworks/status/1222046111268950018
- Yahoo!知恵袋 — https://detail.chiebukuro.yahoo.co.jp/qa/question_detail/q11174107466
- 回想シーンの漫画描き方 — https://manga.jpn.org/kaisoushinnomantekunikkukanzengaido.html
- Book Riot, A Beginner's Guide to Reading Manga — https://bookriot.com/2016/05/23/a-beginners-guide-to-reading-manga/
- Wikipedia, Manga iconography — https://en.wikipedia.org/wiki/Manga_iconography
- Aizawa et al., Manga109 annotations — https://arxiv.org/pdf/2005.04425
