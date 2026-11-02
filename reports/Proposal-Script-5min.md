# Proposal script, 5 minutes, 5 speakers

Deck: https://claude.ai/artifact/R1UwLHSNuY2YMzNCcZUqwr (slides 1–13; slides 14–15 are backup for questions).
Every figure on the slides has a source listed on slide 15. Rehearse the Vietnamese version; the English version matches the English slides.

## Order and roles

| Order | Speaker | Role | Slides | Time |
|---|---|---|---|---|
| 1 | Ao Trường Giang | Context and motivation | 1 title, 2 context | 0:00–0:45 |
| 2 | Nguyễn Minh Nghĩa | Problem, input and output | 3 address terms, 4 flashbacks, 5 input and output with before and after | 0:45–1:55 |
| 3 | Hồ Anh Khoa | Existing work and benchmark | 6 related work and benchmark | 1:55–2:35 |
| 4 | Châu Tiến Phát | Pillars 1–2 | 7 decomposition, 8 pattern recognition | 2:35–3:10 |
| 5 | Lê Nhật Huy | Pillars 3–4 | 9 abstraction, 10 algorithm 1, 11 algorithm 2 | 3:10–4:10 |
| 6 | Ao Trường Giang | Feasibility and closing | 12 feasibility, 13 closing | 4:10–4:40 |
| | Buffer | | | 4:40–5:00 |

Flow: why (Giang) → what exactly breaks and what we build (Nghĩa) → what exists and what our pilot shows (Khoa) → how we think about it (Phát, Huy) → can it be done (Giang).
Giang opens and closes, so the “why” and the “is it feasible” frame the talk. If the team prefers another closer for slides 12–13, swap that part only.
Handover rule: the next speaker starts as soon as the slide changes. No greeting again, no “next is…”.

---

## English script

**Ao Trường Giang · slides 1–2**

[Slide 1] Good morning, professors. We are group Generation of Miracles. Our proposal is a manga translator that remembers who is speaking to whom, and when.

[Slide 2] Manga puts the meaning in the picture: who speaks, to whom, and when. A bubble holds only a few words, and Japanese often drops the pronoun. In one small study of simulated dialogue, 51 of 53 English pronouns had no Japanese counterpart. Vietnamese cannot leave the pair out. So we chose two problems. Address terms, because a wrong pair flips a relationship. And flashbacks, because the same pair changes over time. Page-level tools already exist, but their address-term quality is unmeasured, so we reuse OCR and focus here.

**Nguyễn Minh Nghĩa · slides 3–5**

[Slide 3] The first problem in one sentence. “I will wait here” has no subject and no listener. Vietnamese needs a pair: a mother says “Mẹ ở đây chờ con”, a boyfriend “Anh ở đây chờ em”, a girlfriend “Em ở đây chờ anh”. A sentence-level translator gave all three the same line.

[Slide 4] The second problem is the flashback. One classic way to draw a memory in manga is a black surround, like the left page. In our own example, Kenta is Haru’s teacher today, but ten years ago he and Ryo were classmates saying “tớ, cậu”. If past and present share one memory, address terms can leak across. We will measure that risk.

[Slide 5] So the input is a page image, bubble positions, OCR text and a character table. The output is a scene label, who speaks to whom, the address pair, and the line, flagged when unsure. Without context management, the model sees one line and gives one generic answer, as we measured. With the ledger, the target is: a black surround and a tail pointing at young Shinichi give a flashback, Shinichi to Ran, “cậu, tớ”. That row is a target, not a result.

**Hồ Anh Khoa · slide 6**

[Slide 6] To see how current tools behave, I built a small benchmark: 24 simulated situations in six relationship groups, and 72 runs on CPU with NLLB and Qwen. NLLB turned an elder sister into a “younger sister” and lost the name Kenta. Qwen, given context, turned a department head into a chairman. Adding context changed Qwen’s output in 19 of 24 cases, not always for the better. These cases are simulated and not yet rated by an independent reader. Published work gives us context and speaker detection, mostly for English. In our limited search, nothing targets Vietnamese address pairs or flashbacks.

**Châu Tiến Phát · slides 7–8**

[Slide 7] We use four computational-thinking pillars. Decomposition: five steps, so time is decided before words are translated. In our pilot, a small model did not label the return to the present, and its output format slipped when we added earlier pages.

[Slide 8] Pattern recognition: authors leave stable cues. Layout and black surrounds, time words in narration, role language such as “ore” and “watashi”, and kinship terms. The time cues are our hypotheses, which we will test.

**Lê Nhật Huy · slides 9–11**

[Slide 9] Abstraction. A page has millions of pixels, but we keep three facts: who speaks to whom, which point in time, and the address pair with its evidence. Unknown stays unknown.

[Slide 10] Algorithm one detects flashbacks. We measured a dark-gutter flag on all of Manga109: about one millisecond per page on one CPU core. But dark is not flashback: here a memory scene and a title page are both black. So visual signals score at most two points, a time word in narration scores three, and three points make a flashback. The weights are initial; we will tune them on 200 hand-labeled pages.

[Slide 11] Algorithm two. When a flashback starts we push the current ledger and use a temporary one; when it ends we pop it back. For each bubble we use a locked pair first, then the ledger, then inference. If confidence is low, we use a neutral pair and flag it for review.

**Ao Trường Giang · slides 12–13**

[Slide 12] Is it feasible? We measured the flag and ran 72 pilot generations. We reuse Manga109, Manga109Dialog, existing OCR and a working prototype. The risks are a weak visual signal, no flashback labels yet, and wrong address terms, and each has a mitigation. We will evaluate correct address terms, names, consistency, flashback precision and recall on 200 hand-labeled pages, and reader effort. These are targets, not results.

[Slide 13] In one line: a translator that remembers who speaks to whom, and when. Thank you. We welcome your questions.

---

## Kịch bản tiếng Việt (bản chính để tập)

**Ao Trường Giang · slide 1–2**

[Slide 1] Kính chào quý thầy cô. Nhóm Generation of Miracles xin trình bày đề xuất một trình dịch manga biết ai đang nói với ai, và vào thời điểm nào.

[Slide 2] Manga đặt ý nghĩa vào hình ảnh: ai nói, nói với ai, và khi nào. Một bóng thoại chỉ có vài từ, và tiếng Nhật hay lược đại từ. Trong một nghiên cứu nhỏ trên hội thoại mô phỏng, 51 trên 53 đại từ tiếng Anh không có đại từ tương ứng trong tiếng Nhật. Tiếng Việt thì không thể bỏ cặp xưng hô. Vì vậy nhóm chọn hai vấn đề. Xưng hô, vì chọn sai cặp sẽ làm đảo quan hệ. Và hồi tưởng, vì cùng một cặp có thể đổi theo thời gian. Công cụ dịch trên trang đã có, nhưng chất lượng xưng hô của chúng chưa được đo, nên nhóm dùng lại OCR và tập trung vào phần này.

**Nguyễn Minh Nghĩa · slide 3–5**

[Slide 3] Vấn đề thứ nhất trong một câu. “Tôi sẽ đợi ở đây” không có chủ ngữ và không có người nghe. Tiếng Việt cần một cặp: mẹ nói “Mẹ ở đây chờ con”, chàng trai nói “Anh ở đây chờ em”, cô gái nói “Em ở đây chờ anh”. Một mô hình dịch từng câu cho cả ba cùng một dòng.

[Slide 4] Vấn đề thứ hai là hồi tưởng. Một cách vẽ ký ức kinh điển trong manga là tô đen phần ngoài khung, như trang bên trái. Trong ví dụ của nhóm, hôm nay Kenta là thầy của Haru, nhưng mười năm trước Kenta và Ryo là bạn cùng lớp, xưng “tớ, cậu”. Nếu quá khứ và hiện tại dùng chung một bộ nhớ, cách xưng hô có thể bị rò sang nhau. Nhóm sẽ đo rủi ro này.

[Slide 5] Vì vậy đầu vào là ảnh trang, vị trí bóng thoại, chữ OCR và bảng nhân vật. Đầu ra là nhãn cảnh, ai nói với ai, cặp xưng hô, và câu dịch, có cờ khi chưa chắc. Khi không có quản lý ngữ cảnh, mô hình chỉ thấy một dòng và cho một đáp án chung, như nhóm đã đo. Với sổ xưng hô, mục tiêu là: nền đen và đuôi thoại chỉ vào Shinichi lúc nhỏ cho ra một cảnh hồi tưởng, Shinichi nói với Ran, “cậu, tớ”. Dòng đó là mục tiêu, chưa phải kết quả.

**Hồ Anh Khoa · slide 6**

[Slide 6] Để xem công cụ hiện nay xử lý ra sao, em dựng một bộ thử nhỏ: 24 tình huống mô phỏng thuộc sáu nhóm quan hệ, 72 lượt chạy trên CPU với NLLB và Qwen. NLLB biến chị gái thành “em gái” và làm mất tên Kenta. Qwen, khi có bối cảnh, biến trưởng phòng thành chủ tịch. Thêm bối cảnh làm đầu ra của Qwen thay đổi ở 19 trên 24 tình huống, không phải lúc nào cũng tốt hơn. Các tình huống này là mô phỏng và chưa có người ngoài chấm. Các nghiên cứu đã công bố cho ta ngữ cảnh và nhận diện người nói, chủ yếu cho tiếng Anh. Trong phạm vi tìm kiếm còn hạn chế của nhóm, chưa thấy công trình nào nhắm vào cặp xưng hô tiếng Việt hay hồi tưởng.

**Châu Tiến Phát · slide 7–8**

[Slide 7] Nhóm dùng bốn trụ cột của tư duy tính toán. Phân rã: năm bước, để thời gian được xác định trước khi dịch. Trong thí điểm của nhóm, một mô hình nhỏ không gắn được nhãn quay về hiện tại, và định dạng đầu ra bị lệch khi thêm các trang trước.

[Slide 8] Nhận dạng mẫu: tác giả để lại những dấu hiệu ổn định. Bố cục và nền đen, từ chỉ thời gian trong lời dẫn, ngôn ngữ vai diễn như “ore” và “watashi”, và từ thân tộc. Các dấu hiệu thời gian là giả thuyết của nhóm, sẽ được kiểm tra.

**Lê Nhật Huy · slide 9–11**

[Slide 9] Trừu tượng hóa. Một trang có hàng triệu điểm ảnh, nhưng nhóm chỉ giữ ba thông tin: ai nói với ai, thời điểm nào, và cặp xưng hô cùng bằng chứng. Chưa biết thì ghi là chưa biết.

[Slide 10] Thuật toán thứ nhất phát hiện hồi tưởng. Nhóm đo cờ nền đen trên toàn bộ Manga109: khoảng một mili-giây mỗi trang trên một nhân CPU. Nhưng nền đen chưa phải hồi tưởng: ở đây một cảnh ký ức và một trang tựa đều đen. Vì vậy tín hiệu thị giác chỉ được tối đa hai điểm, từ chỉ thời gian trong lời dẫn được ba điểm, và từ ba điểm trở lên mới tính là hồi tưởng. Các trọng số là giá trị khởi tạo, sẽ chỉnh trên 200 trang gán nhãn tay.

[Slide 11] Thuật toán thứ hai. Khi hồi tưởng bắt đầu, hệ thống cất sổ hiện tại vào ngăn xếp và dùng sổ tạm; khi kết thúc thì lấy lại. Với mỗi bóng thoại, hệ thống ưu tiên cặp đã khóa, rồi sổ, rồi suy luận. Nếu độ tin cậy thấp, hệ thống dùng cặp trung tính và gắn cờ xem lại.

**Ao Trường Giang · slide 12–13**

[Slide 12] Đề tài có khả thi không? Nhóm đã đo cờ nền đen và chạy 72 lượt thí điểm. Nhóm dùng lại Manga109, Manga109Dialog, OCR có sẵn và một bản chạy thử. Rủi ro là tín hiệu thị giác yếu, chưa có nhãn hồi tưởng và chọn sai xưng hô; mỗi rủi ro đều có cách giảm. Nhóm sẽ đánh giá độ đúng của xưng hô, tên và chức danh, tính nhất quán, precision và recall của hồi tưởng trên 200 trang gán nhãn tay, và công sức chỉnh sửa của người đọc. Đây là mục tiêu, chưa phải kết quả.

[Slide 13] Tóm lại: một trình dịch nhớ ai nói với ai, và khi nào. Nhóm em xin cảm ơn và sẵn sàng nhận câu hỏi.

---

## Câu hỏi dự kiến và nơi có bằng chứng

| Thầy hỏi | Trả lời, kèm slide | Ai trả lời |
|---|---|---|
| “Dữ liệu này lấy từ đâu?” | Slide 15: từng con số có nguồn; số “tự đo” ghi rõ không phải kết quả đã công bố. | Khoa |
| “51/53 là của manga à?” | Không. Là 94 câu hội thoại Nhật–Anh mô phỏng (Yoshimoto 1988), dùng để minh họa việc lược đại từ. | Giang |
| “Đo cờ nền đen thế nào?” | Slide 14: OpenCV, không dùng AI, Manga109, nhãn thay thế từ khung tranh, một nhân CPU, một lượt; chạy lại bằng hai script. | Huy |
| “F1 0,68 có cao không?” | Đó là nhận ra nền ngoài khung tối, không phải nhận ra hồi tưởng. Bước đo hồi tưởng thật là 200 trang gán nhãn tay. | Huy |
| “Sao không đưa hết các trang cho LLM?” | Lippmann (COLING 2025): ngữ cảnh dài hơn không luôn cải thiện kết quả. Pilot của nhóm: thêm bối cảnh làm Qwen đổi đầu ra ở 19/24 tình huống, không phải lúc nào cũng tốt hơn. | Khoa |
| “24 tình huống có đủ không?” | Không. Đó là thí điểm: tình huống do AI viết, đánh giá định tính, chưa có người ngoài chấm. Đây là lý do nhóm đặt bước gán nhãn tay. | Khoa |
| “Dòng ‘với sổ xưng hô’ ở slide 5 đã đo chưa?” | Chưa. Đó là mục tiêu, ghi rõ trên slide. | Nghĩa |
| “Đã làm được gì chưa?” | Có bản chạy thử dịch trang thật với sổ nhân vật; có thể demo. | Giang |
