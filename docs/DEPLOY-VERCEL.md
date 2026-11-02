# Chế độ chia sẻ trên Vercel

Bản cho nhóm test và cho buổi demo. Máy của nhóm không cần bật.

- **Địa chỉ:** https://live-translation-ochre.vercel.app
- **Project Vercel:** `live-translation`
- **Gói:** Hobby, 1 vCPU, 2 GB RAM, mỗi request tối đa 300 giây.

## Cách chạy

| Phần | Chạy ở đâu |
|---|---|
| Giao diện đọc truyện | File tĩnh trên Vercel (`.vercel/output/static`) |
| Detector, OCR Baberu, MI-GAN | Trong Vercel Function, trên CPU. Model được tải lúc build, ghim revision và SHA-256 |
| Dịch | Model cloud qua OpenRouter (Haiku 5.5 mặc định, DeepSeek là chế độ nhanh) |
| Mã mời, quota, bộ nhớ truyện, kết quả, tổng tiền đã dùng | Upstash Redis nếu đã nối, nếu không thì `/tmp` của từng instance (mất khi instance tắt) |
| Ảnh trang người đọc mở | Chỉ nằm trong RAM. Nếu request rơi vào instance khác, trình duyệt tự gửi lại ảnh (id trang không đổi) |
| Trang demo dịch sẵn | `.private/demo-pack`, phát lại không gọi API, không trừ quota |

**Build:** `vercel.json` gọi `node tools/vercel/build.mjs`, script này xuất ra Build Output API v3.

**Upload lên Vercel:** `.vercelignore` dùng danh sách cho phép, nên không gửi `.env*`, `models/`, dataset hay `.private/`. Ngoại lệ duy nhất là gói demo.

## Biến môi trường (Production)

| Biến | Ý nghĩa |
|---|---|
| `OPENROUTER_API_KEY` | Key dịch. **Chủ tài khoản tự dán** trong Settings → Environment Variables |
| `SHARE_INVITES` | Danh sách mã mời, dạng JSON `[{code,name,dailyPages}]` |
| `BUDGET_USD` | Trần chi tiêu của bản Vercel (đang là 3). Sổ chi tiêu này tách khỏi `.private/ledger.jsonl` trên máy |
| `VERCEL_SUPPORT_LARGE_FUNCTIONS` | 1. Phòng khi function vượt 250 MB |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Tự có khi nối Upstash Redis (Storage → Upstash for Redis, gói Free) |
| `DEMO_ONLY` | 1 = chỉ phát lại trang demo, từ chối dịch mới (khi hết tiền hoặc không có key) |

Đổi biến xong phải **Redeploy** thì bản đang chạy mới nhận.

## Việc thường làm

```bash
# deploy lại (CLI cài ở D:\tools\vercel-cli vì ổ C đầy)
/d/tools/vercel-cli/node_modules/.bin/vercel deploy --prod --yes

# ghi lại gói demo từ trang nhóm có quyền đưa lên mạng (không dùng Manga109)
npx tsx tools/eval/src/make-demo-pack.ts --title "..." --rights "..." trang1.jpg trang2.jpg

# chạy thử bản build trên máy
node tools/vercel/build.mjs
```

## Giới hạn đã biết

- **Chưa nối Redis:**
  - quota và trần chi tiêu tính riêng từng instance;
  - bộ nhớ truyện mất khi instance tắt.
  - Nên đặt thêm giới hạn chi tiêu ngay trên key OpenRouter.
- **Lần mở đầu sau một lúc không ai dùng (cold start):** mất thêm vài giây để nạp model. Trang đầu đo được khoảng 11 giây, có tính cả detector và OCR.
