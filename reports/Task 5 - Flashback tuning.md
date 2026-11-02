# Task 5: chỉnh trọng số điểm hồi tưởng

**Lệnh:** `npx tsx tools/eval/src/flashback-tune.ts` (ngày 09/11/2026, 1 lượt, kết quả xác định).

## Dữ liệu

- **Dương:** 100 trang đôi `is_flashback: true` trong `dataset_flashback/flashback_benchmark.json`, 52 bộ (repo `oocsng/address-terms-and-flashbacks-JP-VI-manga`).
- **Âm:** 200 trang đôi khác của chính 52 bộ đó, cách mọi trang dương hơn 2 trang, có ít nhất 6 đoạn chữ (`tools/research/fb_pages.py`). **Chưa có người kiểm tra**, nên vài trang có thể thật ra là hồi tưởng.
- **Chia theo bộ:** 22 bộ để chỉnh (120 trang, 40 dương), 30 bộ để đo (180 trang, 60 dương).
- **Chữ:** lấy từ nhãn của bộ dữ liệu (OCR hoàn hảo). Detector chỉ dùng để biết chữ nằm trong bóng hay ngoài bóng.
- **Điểm +1 (xưng hô lệch sổ) không đo được:** các trang rời nhau nên chưa có sổ.
- **Tìm trên lưới:** rãnh đen 0–2, lời dẫn 1–5, từ quá khứ trong bóng 0 đến −3, sự việc hiện tại 0 đến −2. Ngưỡng giữ ở 3 và điểm hình ảnh tối đa 2, như slide 10.

## Kết quả

| Cách | Tập chỉnh: P / R / F1 | Tập đo: P / R / F1 | Tập đo: TP / FP / FN / TN |
|---|---|---|---|
| Chỉ rãnh đen | 1,00 / 0,07 / 0,14 | 0,67 / 0,03 / 0,06 | 2 / 1 / 58 / 119 |
| Có từ chỉ thời gian ở bất cứ đâu | 0,82 / 0,82 / 0,82 | 0,87 / 0,90 / 0,89 | 54 / 8 / 6 / 112 |
| **Trọng số slide 10** | 1,00 / 0,20 / 0,33 | 0,94 / 0,27 / 0,42 | 16 / 1 / 44 / 119 |
| Trọng số sau khi chỉnh | giống hệt slide 10 | giống hệt slide 10 | 16 / 1 / 44 / 119 |

Rãnh đen xuất hiện ở 5/100 trang dương và 1/200 trang âm.

## Đọc kết quả

1. **Việc chỉnh không đổi trọng số nào.** Trên lưới đã thử, trọng số của slide 10 đã cho F1 cao nhất ở tập chỉnh, nên code vẫn dùng chúng.
2. **Recall thấp (0,27) vì chữ nằm sai chỗ so với giả thuyết.** Từ chỉ thời gian chỉ nằm trong bóng ở 63/100 trang dương, chỉ ngoài bóng ở 19, cả hai ở 5, và 13 trang không khớp từ nào của code. Slide 8 coi từ quá khứ trong bóng trên nền trắng là "kể lại ở hiện tại", nên những trang này không đạt 3 điểm.
3. **Không nên dùng dòng "từ chỉ thời gian ở bất cứ đâu" làm kết quả.** F1 0,89 gần như vòng tròn: cả 100 trang dương đều có ít nhất một `text_cues`, nên có vẻ trang được chọn bằng từ khóa. Chỉ 4/100 trang có `dark_gutter_score` ≥ 0,3.
4. **Nhãn cần người kiểm tra.** Xem nhanh 12 trang lấy mẫu và các từ khóa khớp, nhiều trang trông như cảnh hiện tại có nhân vật nhắc tới chuyện cũ. Đây là nhận định sơ bộ từ ảnh nhỏ, chưa phải số đo.

## Việc tiếp theo

Nhóm xem lại 100 trang và ghi "có cảnh quá khứ được vẽ ra" hay "chỉ nhắc tới quá khứ", ghi vào file riêng, không sửa bộ dữ liệu gốc. Sau đó chạy lại lệnh trên. Khi đó mới biết nên giữ điểm −2 của slide 8 hay nên đổi.
