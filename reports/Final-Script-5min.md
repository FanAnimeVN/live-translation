# Kịch bản thuyết trình cuối kỳ, 5 phút, 5 người

Slide: `official docs/Final_Presentation_Slides.pdf`. Slide 1–10 là bài nói. Slide B1–B3 dùng khi trả lời câu hỏi.
Mọi con số trên slide đều có nguồn và điều kiện đo ở slide B2. Tập theo bản tiếng Việt; bản tiếng Anh khớp với chữ trên slide.

**Trailer.** Chiếu `video/intro.mp4` (72 giây) trước khi bắt đầu, không tính vào 5 phút. Con số "0.7% → 47.0% trên 151 dòng" trong trailer là của một lượt chạy cũ. Số cuối cùng nằm ở slide 6; xem B2.

## Thời gian

| Người nói | Slide | Thời gian | Số từ (EN) |
|---|---|---|---|
| Châu Tiến Phát | 1, 2: tiêu đề, bài toán | 0:00–0:40 | ~95 |
| Hồ Anh Khoa | 3: phân rã, hai bộ nhãn | 0:40–1:15 | ~85 |
| Ao Trường Giang | 4: hai thuật toán | 1:15–2:00 | ~110 |
| Lê Nhật Huy | 5 và app chạy thật | 2:00–3:05 | ~120, nói trong lúc bấm |
| Nguyễn Minh Nghĩa | 6, 7, 8: kết quả, mục tiêu | 3:05–4:10 | ~150 |
| Châu Tiến Phát | 9, 10: reflection, kết | 4:10–4:55 | ~100 |
| Dự phòng | | 4:55–5:00 | |

**Chuyền lời.** Người sau nói ngay khi slide đổi. Không chào lại, không nói "tiếp theo là…".

**Nếu thầy cô tính cả trailer vào 5 phút:**
- Bỏ các câu có dấu ✂, tiết kiệm khoảng 20 giây.
- Huy trình bày demo trên ảnh của slide 5 thay vì mở app, tiết kiệm thêm khoảng 30 giây.
- Phần còn lại nói nhanh hơn một chút.

---

## Demo: chuẩn bị và các bước bấm

### Trước giờ trình bày (xong trước khi lên bục)

1. **Mở app trên máy chiếu.**
   - Chạy `start.bat`.
   - Mở `http://127.0.0.1:8000` bằng Chrome hoặc Edge, zoom 100%, toàn màn hình.
   - Tắt thông báo của máy.
2. **Kiểm tra `.env`.**
   - `MVP_API_MODEL=deepseek/deepseek-v4.1-flash-1017:floor`
   - `MVP_VISION_MODEL=anthropic/claude-haiku-5.5`
   - Số dư OpenRouter còn trên $1. Lượt 15 trang ngày 5/12 tốn $0,025.
3. **Tải và dịch bộ demo.**
   - Bấm **Tải trang lên**, chọn 15 tệp ở danh sách bên dưới, chờ OCR xong. Lượt ngày 5/12 mất 85 giây.
   - Bấm **Dịch cả bộ**. Lượt ngày 5/12 mất 98 giây.
   - Đây là bộ chạy live: dịch bằng API thật ngay trước giờ trình bày, không lấy từ cache của repo.
4. **Mở sẵn trang 2 của bộ vừa tải lên, chế độ Đọc.** Đây là trang trong ảnh bên trái slide 5.
5. **Tab thứ hai: Tojime no Siora, trang 5.**
   - Bộ này có sẵn trong cache: không gọi model, không cần mạng.
   - Dùng cho phần So sánh và Ngữ cảnh, và làm bản dự phòng.

**15 tệp cần tải lên.** Lấy từ Manga109, thư mục `images/UchiNoNyan'sDiary/`:

`000 001 002 003 004 006 007 009 013 018 019 022 023 024 026` (.jpg)

Không commit ảnh Manga109 vào repo, không đăng lên mạng.

### Trên sân khấu (Huy, 2:00–3:05)

| Khoảng | Bấm | Cho thấy |
|---|---|---|
| 2:00 | Từ slide 5 chuyển sang trình duyệt | |
| 2:10 | Bộ vừa tải lên, **Đọc** | Chữ Việt vẽ vào bóng thoại. Dải trang đánh dấu các trang hồi tưởng. |
| 2:22 | **Hiện chữ Nhật (J)** | Mỗi dòng có người nói và cặp xưng hô. |
| 2:30 | Tab Tojime no Siora, trang 5, **So sánh** | Dòng 4: có sổ là "tao – mày", không sổ là "tôi – bạn". |
| 2:45 | **Ngữ cảnh**, kéo tới **Tier 3 · Sổ xưng hô và hồi tưởng** | Đồ thị sổ: mỗi cạnh là một cặp có chiều, kèm bằng chứng. |
| 2:55 | **Khoá cặp…** ở một dòng, rồi nhấn Esc (không lưu) | Khoá của người đọc thắng mọi nguồn khác. |
| 3:05 | Về slide 6 | Nghĩa nói tiếp. |

### Khi có sự cố (không sửa lỗi trên sân khấu)

- **Bộ tải lên chưa dịch xong, hoặc mất mạng.** Làm cả phần demo trên Tojime no Siora: bộ này có trong cache và không cần mạng. Nói: "Bộ này đã dịch sẵn; bộ tải lên vẫn đang chạy."
- **App không hiện trong 10 giây.** Quay lại slide 5. Ảnh trên slide chụp từ chính app ngày 5/12; đọc bốn gạch đầu dòng bên phải.
- **Model báo lỗi giữa chừng.** Không bấm dịch lại; chuyển sang Tojime.
- **Lỗi đã biết ở Tojime trang 5.** Chế độ Đọc của trang này còn sót chữ 閉 trên tranh ở bóng 16; đây là lỗi bước xoá chữ. Phần demo dùng So sánh và Ngữ cảnh nên không gặp. Nếu có người hỏi thì nói thẳng.

---

## English script

**Châu Tiến Phát · slides 1–2**

[Slide 1] Good morning, professors. We are Generation of Miracles. At the proposal we promised a manga translator that remembers who speaks to whom, and when. Today we show what we built, what we measured, and what we learned.

[Slide 2] The problem fits in one line: "I will wait here." The Japanese has no subject and no listener, but Vietnamese must choose a directed pair. A mother says "Mẹ… con", a boyfriend "Anh… em", a girlfriend "Em… anh". In a flashback, the same people may speak differently. So the system must decide when before it decides who calls whom what.

**Hồ Anh Khoa · slide 3**

[Slide 3] Decomposition gave us nine small modules. Each answers one question before a line is translated: reading order, speaker and listener, cues, past or present, the ledger, the pair, recent context, the translation, and a final check. Each module has its own tests and can be replayed alone. To measure them, we labelled two gold sets ourselves: 200 Manga109 spreads for flashbacks, and 717 OpenMantra lines with speaker, listener and every acceptable Vietnamese term. ✂ Around the pipeline we built a reader that draws the Vietnamese into the art.

**Ao Trường Giang · slide 4**

[Slide 4] Two algorithms. The first scores each page for time. A dark gutter is a cue, not proof: it gives two points, and a flashback needs three. A time named in narration gives three. After the 200 spreads we changed the weights once: a vague past word now gives two, and a page with no dark gutter and no past word counts toward leaving. The second algorithm pushes the present ledger when a flashback starts and pops it when it ends. For each bubble the first match wins: a reader lock, the ledger, the character table, a cue rule, and finally a neutral "tôi – bạn" flagged for review.

**Lê Nhật Huy · slide 5 and the app**

[Slide 5] Now the real app. [Switch to the browser.] Before we began, we uploaded fifteen raw spreads. OCR ran on this laptop, a vision model guessed the speakers, and translating all fifteen took about a minute and a half, for two and a half cents. [Read] The Vietnamese is drawn into the balloons, and the page strip marks flashback pages. [Show Japanese] Each line shows its speaker and its address pair. [Tojime no Siora, Compare] Compare puts the run with the ledger beside the run without it. This threat keeps "tao – mày"; without the ledger it softens to "tôi – bạn". [Context] Context draws the ledger as a graph, and every edge has its evidence. [Lock pair] A reader can also lock a pair. The lock beats every other source and keeps its history.

**Nguyễn Minh Nghĩa · slides 6–8**

[Slide 6] On 673 labelled lines, with speakers taken from the labels, the ledger run uses an accepted address term on 44.3 percent of lines; without the ledger, 9.1. On the 72 lines that address the listener: 98.6 against 22.2. Line by line, it wins on 241 and loses on 4. ✂ A 4-billion-parameter model on our laptop reaches 40.5 percent.

[Slide 7] For flashbacks, tuning cut false alarms from 67 to 16 and raised F1 from 0.43 to 0.59, on the same pages. Tuned on four series and tested on the fifth, F1 is 0.50. Analysis takes 15.7 milliseconds per page. ✂ Twenty of the 25 misses carry no signal we compute.

[Slide 8] We met none of our numeric targets. The main reason: on 658 of 673 lines the pair came from the character table we approved. So the result shows the translator uses a given pair, not yet that the system works relationships out alone.

**Châu Tiến Phát · slides 9–10**

[Slide 9] What did computational thinking give us? Decomposition let us replay every decision offline and trace each error to one module. Abstraction made a relationship one directed edge with evidence, which a reader can open and lock. It also showed the limit: a past shown only through drawing style is invisible to our signals. Next time we would fix the metric first, change one thing at a time, hold out test pages before tuning, and measure with predicted speakers.

[Slide 10] In one line: a translator that remembers who speaks to whom, and when, and shows its evidence. Thank you. We welcome your questions.

---

## Kịch bản tiếng Việt (bản chính để tập)

**Châu Tiến Phát · slide 1–2**

[Slide 1] Kính chào quý thầy cô. Nhóm Generation of Miracles xin trình bày bản cuối kỳ. Ở buổi đề xuất, nhóm hứa làm một trình dịch manga nhớ ai đang nói với ai, và vào lúc nào. Hôm nay nhóm trình bày những gì đã làm, đã đo, và đã rút ra.

[Slide 2] Bài toán gói trong một câu: "Tôi sẽ đợi ở đây." Câu tiếng Nhật không có chủ ngữ, không có người nghe, nhưng tiếng Việt buộc phải chọn một cặp xưng hô có chiều. Mẹ nói "Mẹ… con", chàng trai nói "Anh… em", cô gái nói "Em… anh". Trong hồi tưởng, cùng những người đó có thể xưng hô khác. Vì vậy hệ thống phải xác định lúc nào, trước khi chọn ai gọi ai thế nào.

**Hồ Anh Khoa · slide 3**

[Slide 3] Phân rã cho nhóm chín module nhỏ. Mỗi module trả lời một câu hỏi trước khi câu được dịch: thứ tự đọc, ai nói với ai, các dấu hiệu, quá khứ hay hiện tại, sổ xưng hô, chọn cặp, ngữ cảnh gần, bản dịch, và bước kiểm tra cuối. Mỗi module có test riêng và chạy lại riêng được. Để đo, nhóm tự gán nhãn hai bộ dữ liệu: 200 trang đôi Manga109 cho hồi tưởng, và 717 câu OpenMantra có người nói, người nghe và mọi cách xưng hô tiếng Việt chấp nhận được. ✂ Bao quanh pipeline là một trình đọc vẽ chữ Việt thẳng vào tranh.

**Ao Trường Giang · slide 4**

[Slide 4] Hai thuật toán. Thuật toán một chấm điểm thời gian cho từng trang. Nền ngoài khung tối là dấu hiệu, chưa phải bằng chứng: được hai điểm, trong khi cần ba điểm mới tính là hồi tưởng. Lời dẫn nêu thời điểm được ba điểm. Sau khi chạy 200 trang, nhóm chỉnh trọng số một lần: từ quá khứ mơ hồ còn hai điểm, và trang không có nền tối, không có từ quá khứ được cộng điểm để thoát hồi tưởng. Thuật toán hai cất sổ hiện tại vào ngăn xếp khi hồi tưởng bắt đầu, và lấy lại khi kết thúc. Với mỗi bóng thoại, nguồn nào khớp trước thì dùng: khoá của người đọc, sổ, bảng nhân vật, luật từ dấu hiệu, cuối cùng là cặp trung tính "tôi – bạn" kèm cờ cần xem lại.

**Lê Nhật Huy · slide 5 và app**

[Slide 5] Giờ là app thật. [Chuyển sang trình duyệt.] Trước giờ trình bày, nhóm đã tải lên mười lăm trang đôi chưa dịch. OCR chạy ngay trên laptop này, một model thị giác đoán người nói, và dịch cả mười lăm trang mất khoảng một phút rưỡi, hết 0,025 đô la. [Đọc] Chữ Việt được vẽ thẳng vào bóng thoại, và dải trang đánh dấu những trang hồi tưởng. [Hiện chữ Nhật] Mỗi dòng có người nói và cặp xưng hô. [Tojime no Siora, So sánh] Chế độ So sánh đặt bản có sổ cạnh bản không sổ. Câu đe doạ này giữ "tao – mày"; không có sổ thì bị làm mềm thành "tôi – bạn". [Ngữ cảnh] Ngữ cảnh vẽ sổ thành đồ thị, mỗi cạnh có bằng chứng. [Khoá cặp…] Người đọc cũng có thể khoá một cặp. Khoá thắng mọi nguồn khác và giữ lại lịch sử.

**Nguyễn Minh Nghĩa · slide 6–8**

[Slide 6] Kết quả về xưng hô, trên 673 câu có nhãn, người nói lấy từ nhãn. Có sổ, cách xưng hô được chấp nhận xuất hiện ở 44,3% số câu; không có sổ chỉ 9,1%. Trên 72 câu có gọi người nghe: 98,6% so với 22,2%. So từng câu, bản có sổ đúng ở 241 câu mà bản kia sai, và chỉ thua ở 4 câu. ✂ Một model 4 tỉ tham số chạy trên laptop đạt 40,5%.

[Slide 7] Về hồi tưởng, tinh chỉnh giảm báo nhầm từ 67 xuống 16, F1 tăng từ 0,43 lên 0,59, đo trên chính các trang đã dùng để chỉnh. Chỉnh trên bốn bộ rồi thử trên bộ thứ năm thì F1 là 0,50. Phân tích mất 15,7 mili-giây mỗi trang. ✂ 20 trong 25 lần bỏ sót không có tín hiệu nào mà nhóm tính được.

[Slide 8] So với mục tiêu tự đặt, nhóm không đạt mục tiêu số nào. Lý do chính: ở 658 trên 673 câu, cặp xưng hô đến từ bảng nhân vật mà nhóm đã duyệt. Nên kết quả cho thấy trình dịch dùng đúng một cặp được cho sẵn, chứ chưa cho thấy hệ thống tự suy ra quan hệ.

**Châu Tiến Phát · slide 9–10**

[Slide 9] Tư duy tính toán giúp gì cho nhóm? Phân rã giúp nhóm chạy lại mọi quyết định ngoại tuyến và lần mỗi lỗi về đúng một module. Trừu tượng hoá biến một quan hệ thành một cạnh có chiều kèm bằng chứng, người đọc mở ra xem và khoá được. Nó cũng cho thấy giới hạn: quá khứ chỉ thể hiện qua nét vẽ thì các tín hiệu của nhóm không thấy được. Lần sau, nhóm sẽ sửa thước đo trước, mỗi lần chỉ đổi một thứ, giữ riêng trang kiểm tra trước khi chỉnh, và đo với người nói do máy đoán.

[Slide 10] Tóm lại: một trình dịch nhớ ai nói với ai, vào lúc nào, và cho xem bằng chứng. Nhóm em xin cảm ơn và sẵn sàng nhận câu hỏi.

---

## Câu hỏi dự kiến và nơi có bằng chứng

| Thầy cô hỏi | Trả lời, kèm slide |
|---|---|
| "Đây có phải extension không? Mở bằng trình duyệt nào?" | Không phải extension. Đây là web app chạy trên máy: `start.bat` mở `127.0.0.1:8000`, dùng được trên Chrome, Edge hoặc Firefox. Extension dịch thẳng trên trang manga là hướng tiếp theo, chưa làm. Slide B3. |
| "44,3% có thấp không?" | Đa số câu không gọi ai, ví dụ "mắt cha tôi cũng kém". Bản dịch tự nhiên bỏ đại từ, nhưng thước đo lại tính là trượt. Trên 72 câu có gọi người nghe, kết quả là 98,6%. Slide 6 (khối đen) và slide 9 ("sửa thước đo trước"). |
| "Người nói lấy từ đâu?" | Trong số đo: lấy từ nhãn (oracle). Khi tải trang lên: model thị giác đoán. Vì vậy người nói hiện dưới dạng mô tả, như "(cậu bé đeo kính)", và nhiều người nghe là chưa biết. Phần này chưa đo. Slide 8 và slide 9. |
| "F1 0,59 có đáng tin không?" | 0,59 đo trên chính tập dùng để chỉnh. Số trung thực là 0,50, khi để riêng từng bộ. Số này vẫn có thể lạc quan, vì 24 cấu hình được thiết kế sau khi đã xem lỗi. Slide 7. |
| "Bảng nhân vật do ai làm?" | AI soạn, nhóm duyệt sau khi đã xem nhãn. Vì vậy 44,3% cho thấy trình dịch dùng được cặp cho sẵn, chưa cho thấy hệ thống tự suy ra quan hệ. Slide 8. |
| "Trailer ghi 47%, sao slide ghi 44,3%?" | Trailer dùng một lượt chạy cũ: 151 câu, trước khi có bộ nhãn và bộ chấm cuối. Số cuối cùng ở slide 6. Slide B2. |
| "Chạy tốn bao nhiêu, mất bao lâu?" | 15 trang đôi: 0,025 đô la. OCR và đoán người nói mất 85 giây; dịch và vẽ mất 98 giây, trên laptop có GPU RTX 4060. Không muốn tốn tiền thì chạy model cục bộ: model 4B đạt 40,5%. Slide 5 và slide 6. |
| "So với MVP thay đổi những gì?" | Slide B1. |
| "p < 0,001 dựa trên giả định gì?" | Kiểm định dấu chính xác, coi các câu là độc lập. Thực tế câu trong cùng một bộ không hoàn toàn độc lập. Slide B2. |
| "Sao không dùng model thị giác để phát hiện hồi tưởng?" | Nhóm đã thử qwen3-vl-4b làm tín hiệu thêm. Nó báo nhầm 90 trên 145 trang hiện tại, và F1 giảm còn 0,49–0,51. Slide 7. |
| "Nhóm không đọc được tiếng Nhật thì gán nhãn thế nào?" | Dùng bản tiếng Anh, dấu hiệu trong tranh và một bảng dấu hiệu. Mọi bản nháp của AI đều có người kiểm; 19 nhãn hồi tưởng được sửa khi duyệt. Slide 3 và slide 9. |
| "Sao một số chữ trên tranh vẫn là tiếng Nhật?" | App chỉ xoá và vẽ lại chữ trong bóng thoại. Chữ hiệu ứng lớn vẽ trong tranh chưa được dịch, và nhóm ghi đây là giới hạn. |
