# 0018: Build bản Mac trên máy Intel của GitHub

Trạng thái: chốt.

## Vấn đề
- `macos-latest` là máy arm64. Từ 22/12/2026 GitHub hay hết máy loại này: job chờ 15 phút rồi bị huỷ, chưa chạy bước nào.
- Chạy lại chỉ là xếp hàng lại, không chắc có máy.

## Quyết định
- CI và phát hành dùng `macos-26-intel`, build với `--target aarch64-apple-darwin`. App ra vẫn là bản arm64 cho máy M1 trở lên.
- Ghi rõ target cho cả Windows để hai nền tảng chạy cùng một kiểu lệnh.

## Đánh đổi
- Test Rust trong CI chạy trên x86_64, không phải arm64. Trên arm64 thì chạy ở máy phát triển trước mỗi commit.
- Máy Intel không mở được app arm64, nên CI chỉ build, không chạy app. Trước đây cũng vậy.
- GitHub có thể bỏ máy Intel sau này. Khi đó đổi lại nhãn arm64.

## Không chọn
- Máy của chủ dự án làm self-hosted runner: repo công khai, code lạ từ PR có thể chạy trên máy đó.
- Nhãn `macos-15`, `macos-26`: cũng là arm64, cùng chỗ thiếu.
