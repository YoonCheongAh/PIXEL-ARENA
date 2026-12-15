# PIXEL ARENA

Trang web gom 9 minigame chơi ngay trên trình duyệt, phần lớn chơi online cùng bạn bè. Không cần cài đặt hay đăng ký: mở game, tạo phòng, gửi link mời là chơi.

## Các game

| Game | Đường dẫn | Số người | Cách chơi |
| --- | --- | --- | --- |
| Word Chain | `/word-chain` | 2–4 | Nối từ tiếng Anh, 15 giây mỗi lượt, ai hết máu thì thua |
| Wordle | `/wordle` | 2–4 | Đoán từ tiếng Anh 5 chữ trong 6 lần thử |
| Cờ Cá Ngựa | `/ludo` | 2–4 | Đua ngựa về nhà, bắt quân đối thủ |
| Cờ Caro | `/caro` | 2 | Bàn 19×19, thắng khi có 5 quân liên tiếp, 45 giây mỗi lượt |
| Exploding Kitten | `/exploding-kitten` | 2–5 | Rút bài, tránh mèo nổ, dùng thẻ chiến lược |
| Scribble It | `/scribble` | 2–6 | Một người vẽ, những người còn lại đoán từ |
| Neon Hop | `/neon-hop` | 1 | Bay qua các cổng neon, có bảng xếp hạng |
| Sky War | `/sky-war` | 2–4 | Không chiến, đấu lẻ hoặc chia hai phe, có phòng tập một mình |
| Tiến Lên | `/tien-len` | 2–4 | Chọn luật miền Nam hoặc miền Bắc khi tạo phòng, tính điểm theo số lá còn lại |

### Vào phòng

1. Mở một game rồi tạo phòng. Mỗi phòng có mã 6 ký tự.
2. Gửi mã hoặc link mời cho bạn bè. Link có dạng `/<game>?room=ABC234` và điền sẵn mã phòng.
3. Người chơi mặc định vào bằng tài khoản ẩn danh. Đăng nhập Google là tuỳ chọn.

### Điều khiển Sky War

- **Bay:** WASD hoặc phím mũi tên.
- **Ngắm:** di chuột.
- **Bắn:** chuột trái hoặc phím cách.

Chủ phòng chỉnh được bản đồ, chế độ chơi và các chỉ số như máu, tốc độ bắn, sát thương, vòng bo trong phòng chờ.

## Chạy trên máy

Cần Node.js bản 20 (từ 20.19) hoặc từ 22.12 trở lên.

```bash
git clone https://github.com/YoonCheongAh/PIXEL-ARENA.git
cd PIXEL-ARENA
npm install
npm run dev
```

Mở địa chỉ Vite in ra, thường là `http://localhost:5173`.

> **Lưu ý:** bản chạy trên máy vẫn dùng Firebase thật khai báo trong `src/firebase.js`. Phòng và điểm tạo lúc thử sẽ nằm chung với dữ liệu thật. Muốn tách riêng, hãy thay `firebaseConfig` bằng dự án Firebase của bạn.

| Lệnh | Việc làm |
| --- | --- |
| `npm run dev` | Chạy bản phát triển |
| `npm run build` | Build ra thư mục `dist` |
| `npm run preview` | Xem thử bản đã build |
| `npm run lint` | Kiểm tra code bằng ESLint |
| `npm run test:rules` | Kiểm tra luật Firebase trên máy chủ giả lập (cần cài Java) |
| `node tests/tienLen.test.mjs` | Kiểm tra luật và cách tính điểm Tiến Lên |

## Công nghệ

- **Giao diện:** React 19, Vite, anime.js.
- **Dữ liệu và đăng nhập:** Firebase Realtime Database và Firebase Authentication. Dự án không có máy chủ riêng, luật chơi chạy trên trình duyệt.
- **Từ điển tiếng Anh:** [dictionaryapi.dev](https://dictionaryapi.dev), gọi qua đường dẫn `/api/dictionary`.

## Cấu trúc thư mục

```text
src/
  GameHub.jsx       Trang chủ, danh sách game và thanh trên cùng
  router.js         Đường dẫn của từng game và link mời
  roomService.js    Tạo phòng, vào phòng, rời phòng (dùng chung)
  firebase.js       Cấu hình Firebase và giờ theo máy chủ
  auth/             Đăng nhập và bảng cài đặt tài khoản
  hub/              Hình pixel của trang chủ
  components/       Avatar dùng chung
  shared/           Giao diện dùng chung giữa các game
  Caro/  ExplodingKitten/  Ludo/  NeonHop/  Scribble/
  SkyWar/  TienLen/  WordChain/  Wordle/
tests/              Kiểm tra luật Firebase và luật Tiến Lên
database.rules.json Luật bảo mật của Realtime Database
vercel.json         Cấu hình đường dẫn khi chạy trên Vercel
```

### Thêm một game mới

1. Tạo thư mục trong `src/` chứa giao diện và phần xử lý dữ liệu của game.
2. Thêm đường dẫn vào `GAME_SLUGS` trong `src/router.js`.
3. Trong `src/GameHub.jsx`, thêm game vào `GAME_LOADERS`, `GAMES`, `GAME_COMPONENTS`, `GAME_NAMES` và thêm ảnh bìa.
4. Dùng `createRoom` và `joinRoom` trong `src/roomService.js` nếu game chơi theo phòng. Luật Firebase không cho người ngoài phòng ghi đè cả phòng, nên đừng vào phòng bằng transaction trên toàn bộ phòng.

## Đưa lên mạng

**Trang web:** `vercel.json` đã có sẵn cấu hình cho Vercel, gồm chuyển tiếp `/api/dictionary` và trả về `index.html` cho mọi đường dẫn game. Nếu dùng nơi khác, bạn cần tự cấu hình hai phần này.

**Firebase:** bật đăng nhập ẩn danh và Google trong Authentication, thêm tên miền của trang vào danh sách được phép, rồi đưa luật lên mỗi khi `database.rules.json` thay đổi:

```bash
npx firebase-tools deploy --only database --project <mã-dự-án>
```

## Giới hạn đã biết

Luật chơi chạy trên trình duyệt và dữ liệu phòng được chia sẻ cho người đã đăng nhập, kể cả ẩn danh. Người rành kỹ thuật có thể xem dữ liệu ẩn, ví dụ bài trên tay người khác trong Tiến Lên. Trang phù hợp để chơi vui với bạn bè, không phù hợp để thi đấu có thưởng.

## Nguồn hình ảnh

Hình trong Sky War và bài trong Tiến Lên lấy từ [Pixel Shmup](https://kenney.nl/assets/pixel-shmup) và [Playing Cards Pack](https://kenney.nl/assets/playing-cards-pack) của Kenney, giấy phép CC0.
