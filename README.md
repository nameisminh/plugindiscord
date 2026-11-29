# MediaPanel cho Discord

Trình phát nhạc nằm ngay dưới ô nhắn tin của Discord: điều khiển Spotify / YouTube, lời bài hát chạy theo nhạc, cửa sổ karaoke nổi trên màn hình.

![Thanh nhạc dưới ô nhắn tin](docs/images/bar.png)

> *English: a music bar under Discord's message box for Windows. It controls Spotify / YouTube, shows synced lyrics and a floating karaoke window. Download `MediaPanel-Discord.zip` from [Releases](../../releases/latest), unzip, double-click `CaiDat.bat`.*

## Tính năng

- **Điều khiển nhạc** đang phát trên máy: Spotify, YouTube / YouTube Music trên Edge, Chrome, Firefox, Opera, Brave, Cốc Cốc.
- **Lời bài hát chạy theo nhạc** (lấy từ [LRCLIB](https://lrclib.net)). Lời lệch thì chỉnh được ±0,5 giây, plugin nhớ cho từng bài.
- **Cửa sổ karaoke** nổi trên mọi ứng dụng, vẫn chạy đúng nhạc khi Discord thu nhỏ.
- **Gọn**: nút loa bấm mới hiện thanh âm lượng, mọi chức năng phụ gộp trong nút **⋯**.
- **Tên bài gọn**: tự bỏ các chữ như "(Official MV)", "Official Lyrics Video", "| tên kênh".
- **Màu theo ảnh bìa**, đĩa than quay, sóng nhạc. Thanh nhạc tự theo theme Discord của bạn.
- **Lệnh `/np`**: gửi bài đang nghe (kèm link) vào kênh.
- **Nhớ kích thước cửa sổ Discord**, mở lại y như lần trước.
- Giao diện **Tiếng Việt / English**.

| Khung lời bài hát | Âm lượng | Cửa sổ karaoke |
| --- | --- | --- |
| ![Khung lời](docs/images/lyrics.png) | ![Âm lượng](docs/images/volume.png) | ![Karaoke](docs/images/karaoke.png) |

## Cài đặt (3 bước)

Cần có: **Windows 10 hoặc 11** và **Discord bản cài trên máy** (tải ở [discord.com](https://discord.com/download), không phải Discord trên trình duyệt hay bản Microsoft Store).

1. Tải **`MediaPanel-Discord.zip`** ở mục [**Releases**](../../releases/latest/download/MediaPanel-Discord.zip).
2. Giải nén hết file zip ra một thư mục (đừng chạy thẳng trong file zip).
3. Bấm đúp **`CaiDat.bat`**.
   - Nếu Windows hiện *"Windows protected your PC"*: bấm **More info** → **Run anyway**.

Discord sẽ tự tắt rồi mở lại. Bật một bài trên Spotify hoặc YouTube là thấy thanh nhạc dưới ô nhắn tin.

Không cần cài Git, Node hay bất cứ thứ gì khác. Sau khi cài có thể xoá thư mục giải nén. Khi Discord tự cập nhật, plugin tự gắn lại.

### Gỡ cài đặt

Bấm đúp **`GoCaiDat.bat`** (có trong file zip). Discord trở về bản gốc.

## Cách dùng

| Nút | Tác dụng |
| --- | --- |
| Vạch màu trên cùng | Bấm / kéo để tua |
| ⏮ ⏯ ⏭ | Bài trước, phát / dừng, bài sau |
| Nút lời bài hát | Mở khung lời đầy đủ (hoặc bấm đúp câu đang hát) |
| 🔊 | Bấm để hiện thanh âm lượng, cuộn chuột trên nút để chỉnh nhanh |
| ⋯ | Tua lùi / tới, trộn bài, chia sẻ bài, chép lời, karaoke, tuỳ chỉnh nhanh, đổi ngôn ngữ, ẩn trình phát |
| ▾ | Thu thanh nhạc thành một dòng mỏng |

Tuỳ chỉnh đầy đủ: **User Settings → Equicord → Plugins → MediaPanel**.

## Câu hỏi thường gặp

**Plugin này có an toàn không?**
Gói cài là [Equicord](https://github.com/Equicord/Equicord) (bản mod Discord mã nguồn mở) đã build sẵn kèm plugin này. Toàn bộ mã nguồn nằm trong repo. Lưu ý: mod Discord trái với điều khoản của Discord. Rất hiếm khi bị khoá tài khoản vì mod giao diện, nhưng hãy tự cân nhắc.

**Plugin gửi gì ra ngoài?**
Chỉ tên bài và tên ca sĩ đang phát, gửi tới `lrclib.net` (tìm lời) và `itunes.apple.com` (tìm link bài khi bạn chia sẻ). Không gửi gì khác.

**Không thấy lời bài hát?**
LRCLIB chưa có lời của bài đó. Bạn có thể tự thêm file `.lrc` vào `%APPDATA%\Equicord\lyrics`, đặt tên file theo tên bài.

**Đã cài Vencord / Equicord từ trước?**
`CaiDat.bat` sẽ chuyển sang dùng bản này, các cài đặt và plugin cũ của Equicord vẫn giữ nguyên.

**Bản này có tự cập nhật không?**
Không. Muốn bản mới thì tải zip mới ở Releases rồi chạy lại `CaiDat.bat`.

## Dành cho người tự build

Thư mục `plugin/mediaPanel.desktop` là một userplugin của Equicord. Nếu bạn đã tự build Equicord, chép thư mục này vào `src/userplugins/` rồi chạy `pnpm build`.

Tạo file zip phát hành (cần Git, Node.js 22+ và pnpm):

```powershell
powershell -ExecutionPolicy Bypass -File tools\build-release.ps1
```

Script tự tải mã Equicord, gắn plugin, build (đã tắt trình cập nhật của Equicord) và tạo `release\MediaPanel-Discord.zip`.

```
plugin/mediaPanel.desktop/   mã nguồn plugin
installer/                   CaiDat.bat, GoCaiDat.bat, hướng dẫn và script cài
tools/build-release.ps1      build Equicord + plugin và đóng gói zip
docs/images/                 ảnh minh hoạ
```

## Giấy phép

[GPL-3.0](LICENSE), giống Equicord và Vencord. Lời bài hát do [LRCLIB](https://lrclib.net) cung cấp.
