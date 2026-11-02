# Webapp demo MVP: dịch manga Nhật → Việt, giữ đúng xưng hô qua hồi tưởng

Đây là bản đọc truyện chạy thật của nhóm: mở trang manga tiếng Nhật, chữ tiếng Việt được vẽ thẳng vào tranh,
và người xem thấy được **vì sao** mỗi câu chọn cặp xưng hô đó. Mọi người trong nhóm chạy cùng một bản, cùng giao
diện, và mở ra là có sẵn 18 trang đã dịch để demo, không cần key, không cần mạng, không tốn tiền.

| Chương demo | Trang | Dùng để chứng minh |
|---|---|---|
| **Tojime no Siora** (OpenMantra, CC BY-NC 4.0) | 1–10 | Xưng hô: anh em mafia, cô gái mù nói lịch sự, nhiều cặp A → B khác nhau |
| **Uchi no Nyan's Diary** (Manga109) | 0, 1, 2, 3, 4, 6, 7, 9 | Hồi tưởng: hiện tại (0–2) → hồi tưởng (3–7) → trở về (9) |

Ảnh lấy từ thư mục `dataset/` có sẵn trong repo này; webapp không chép thêm ảnh nào.

---

## 1. Chạy lần đầu (khoảng 5 phút, không cần key)

Cần: **Node.js 22 trở lên** ([nodejs.org](https://nodejs.org), chọn bản LTS) và Git.

```bash
git pull
cd webapp
npm install
npm start
```

Mở **http://127.0.0.1:8787**. Trang đầu tiên của *Tojime no Siora* hiện ra đã dịch sẵn, dòng dưới cùng ghi
“Bản dịch đã lưu … không gọi model”. Nếu thấy vậy là xong: bạn đang có đúng giao diện và dữ liệu demo của cả nhóm.

Tắt server: `Ctrl + C` trong cửa sổ terminal. Mở lại: `npm start`.

## 2. Dịch trang mới: thêm key và model (làm một lần)

Chỉ cần khi muốn bấm **Dịch trang** cho trang chưa có sẵn, hoặc dịch lại trước mặt lớp.

1. **Key**: tạo key ở [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) (nạp vài đô là đủ cả học kỳ).
   Chép file mẫu rồi dán key vào dòng `OPENROUTER_API_KEY=`:
   ```bash
   copy .env.example .env.local      # Windows
   cp .env.example .env.local        # macOS / Linux
   ```
   Một key OpenRouter dùng được mọi model trong ô **Cài đặt → Model** (Claude Haiku 5.5 mặc định, Gemini,
   DeepSeek…). `.env.local` đã nằm trong `.gitignore`: **không bao giờ commit, không gửi key vào nhóm chat.**
2. **Model chạy trên máy** (tìm vùng chữ, đọc chữ Nhật, vẽ lại nền tranh), khoảng 160 MB, mỗi file được kiểm
   tra SHA-256 trước khi lưu:
   ```bash
   npm run models
   ```
3. Tắt server rồi `npm start` lại.

Chi phí: khoảng **$0,001 một trang** với Claude Haiku 5.5. Nút **Dịch cả chương** hiện giá ước tính và hỏi lại
trước khi chạy. `BUDGET_USD` trong `.env.local` là trần chi tiêu của máy bạn.

## 3. Kịch bản demo (8–10 phút)

Trước giờ demo: mở app, nhấn `F11` cho toàn màn hình, để zoom trình duyệt 100%. Giữ **model mặc định Claude
Haiku 5.5** (đổi model thì các trang demo sẽ hiện như chưa dịch, vì bản dịch sẵn là của model này).

| # | Làm | Nói | Đề án |
|---|---|---|---|
| 1 | Mở *Tojime no Siora*, trang 1. Kéo **đường gạt 原文 / Việt** ở mép trái trang sang giữa. | Bên trái là bản gốc tiếng Nhật, bên phải là bản dịch vẽ thẳng vào tranh. Giữ `Space` để xem toàn bộ bản gốc. | |
| 2 | Sang trang 3–5 (`→`). Bấm **Trước: Dịch thẳng** (hoặc phím `B`). | Không có ngữ cảnh, máy dịch từng trang riêng lẻ nên xưng hô bị trung tính hoặc đoán bừa. Số đo của nhóm: không biết quan hệ, hệ thống dùng “tớ – cậu” cho 233/287 câu, đúng khoảng 5%. | Vấn đề |
| 3 | Bấm **Sau: Giải pháp nhóm** (`B`). Chỉ vào một bóng có cặp xưng hô đổi. | Cùng trang, cùng model; chỉ khác là có quản lý ngữ cảnh. Đổi qua lại không dịch lại, không tốn tiền. | Slide 5 |
| 4 | Bật **Lớp xưng hô** (phím `X`). | Mỗi bóng có nhãn: ai nói với ai, cặp xưng hô, và nguồn của cặp đó. Độ sáng là độ chắc chắn, đúng thứ tự Thuật toán 2B: **1 Bạn đã khóa → 2 Theo sổ → 3 Suy luận → 4 Trung tính, cần xem lại** (màu san hô = `[Needs Review]`). | Slide 11B |
| 5 | Bấm vào một bóng thoại. Bảng **Chi tiết** mở ra. | Câu gốc, bản dịch, người nói → người nghe, cặp xưng hô, độ tin cậy. Sửa câu ngay tại chỗ được. | Slide 5, 8 |
| 6 | Tab **Sổ xưng hô**. | Sổ chỉ ghi một chiều A → B, không bao giờ tự suy ra B → A; mỗi dòng ghi số trang làm bằng chứng (“AI đoán”, “khá chắc”, “bạn đã chốt”). Mục **Ai là ai?** cho người đọc chạm một nút để chốt quan hệ hoặc cặp xưng hô; lựa chọn của người đọc luôn thắng đề xuất của AI. | Slide 11A, 11B |
| 7 | Chuyển sang *Uchi no Nyan's Diary*, trang 0 → 2 (`→`). | Hiện tại: viền trang bình thường. | |
| 8 | Sang trang 3. | Trang được chấm là **hồi tưởng**: viền đồng, dòng điểm ghi các tín hiệu (rãnh tối, lời dẫn nhìn lại…). Cổng thời gian: dùng sổ xưng hô riêng của hồi tưởng, sổ hiện tại giữ nguyên, nên xưng hô thời quá khứ không rò sang hiện tại. | Slide 10, 11A |
| 9 | Sang trang 9. | Trở về hiện tại: viền đồng tắt, sổ hiện tại dùng lại. | Slide 11A |
| 10 | Tab **So sánh trước/sau**, rồi **Số đo**. | Bảng từng dòng Trước / Sau, các dòng khác nhau được tô; thời gian và chi phí của trang. | Slide 12 |

Nếu được hỏi về số liệu tổng (Accuracy, Needs Review rate, Flashback F1…), mở app Streamlit của nhóm
(`streamlit run src/app.py`, tab **Số liệu**): hai app bổ sung cho nhau, xem mục 4.

### Phím tắt

| Phím | Tác dụng |
|---|---|
| `←` `→` | Lật trang |
| `B` | Đổi Trước / Sau |
| `X` | Bật / tắt lớp xưng hô |
| Giữ `Space` | Xem toàn bộ bản gốc |
| Kéo đường gạt, bấm đúp để thu lại | So bản gốc với bản dịch |

### Kiểm tra 10 phút trước giờ demo

- [ ] `npm start` chạy, trang mở ra ghi “Bản dịch đã lưu”.
- [ ] Lật hết 18 trang một lượt ở cả **Trước** và **Sau**: trang nào cũng có chữ Việt.
- [ ] Model đang là Claude Haiku 5.5 (Cài đặt).
- [ ] Không cần mạng cho phần demo; chỉ cần mạng nếu định dịch trang mới.

## 4. Webapp này và app Streamlit (`src/app.py`) khác nhau thế nào

| | App Streamlit (`src/app.py`) | Webapp (thư mục này) |
|---|---|---|
| Mục đích | Đo đạc có kiểm soát, đúng như báo cáo | Sản phẩm chạy thật từ đầu đến cuối |
| Chữ và người nói | Lấy từ nhãn đã kiểm tra (oracle speaker), không chạy OCR | Tự tìm vùng chữ, tự đọc chữ Nhật, model tự đoán ai nói với ai |
| Kết quả | Bảng chữ, 4 tầng ngữ cảnh, C0 vs C1, số liệu lũy kế | Chữ Việt vẽ vào tranh, lớp xưng hô trên trang, viền hồi tưởng, sổ xưng hô |
| Ngôn ngữ | Python | TypeScript (Node.js) |
| Cần key | Có (mỗi trang dịch hai lần) | Không, với 18 trang demo; có, khi dịch trang mới |

Nói ngắn: Streamlit chứng minh thuật toán **đúng** (số liệu), webapp cho thấy nó **dùng được** khi đọc truyện thật.

## 5. Cập nhật dữ liệu demo (người giữ key làm)

Muốn dịch lại 18 trang (ví dụ sau khi sửa thuật toán), trong `webapp/`:

```bash
npm run demo:prepare
```

Lệnh này tự mở một server riêng với thư mục nháp trống, dịch lần lượt từng trang theo thứ tự đọc ở cả hai chế độ
(khoảng 36 lượt, dưới $0,10 với Claude Haiku), rồi ghi `demo/seed.json` (chỉ chữ và vị trí, không có ảnh).
Commit file đó là cả nhóm có bản mới sau `git pull`. Muốn đổi trang demo: sửa `demo/ground_truth_benchmark.json`.

Mã nguồn webapp được chép từ repo phát triển *Live translation* bằng `node tools/team/export.mjs <repo nhóm>`
(chỉ chép mã nguồn, có bước quét key trước khi xong). Sửa nhỏ ngay trong `webapp/` cũng được; báo người giữ repo
gốc để lần chép sau không ghi đè.

## 6. Lỗi thường gặp

| Thấy | Làm |
|---|---|
| `npm` không phải là lệnh | Cài Node.js 22 LTS rồi mở terminal mới. |
| `npm install` lỗi ở `onnxruntime-node` hoặc `@napi-rs/canvas` | Node quá cũ: kiểm tra `node -v` ≥ 22. |
| Cổng 8787 đang bận | Windows: `set PORT=8788 && npm start`; macOS: `PORT=8788 npm start`, rồi mở cổng 8788. |
| Trang demo hiện “Trang này chưa dịch” | Đổi lại model Claude Haiku 5.5; kiểm tra `.env.local` không đặt `DATASET_DIR`. |
| “API key không hợp lệ” hoặc “expired” | Key sai hoặc hết hạn: tạo key mới, sửa `.env.local`, mở lại server. |
| Dòng dưới ghi “Chưa có model vẽ lại nền…” | `npm run models`, rồi mở lại server. |
| Không thấy ảnh | Chạy lệnh trong thư mục `webapp/` của repo nhóm (ảnh nằm ở `../dataset/`). |

## 7. Dữ liệu và bản quyền

- Ảnh OpenMantra: CC BY-NC 4.0 (không thương mại, ghi nguồn: `dataset/openmantra/CITATION.md`).
- Ảnh Manga109: chỉ dùng cho học thuật, không chuyển cho bên thứ ba. Chỉ chiếu trong lớp.
- `demo/seed.json` chỉ chứa chữ (tiếng Nhật đọc được, bản dịch) và vị trí vùng chữ; không chứa ảnh hay key.
- Font chữ dịch Patrick Hand: SIL Open Font License (`apps/demo/public/fonts/`).
- Model: detector (Apache-2.0), MI-GAN (MIT), Baberu OCR (Apache-2.0, huấn luyện trên Manga109-s), tải về đúng
  revision và kiểm tra SHA-256.
