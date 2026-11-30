# Transaver Word: Hướng dẫn deploy production

> Soạn ngày 15/11/2026. Làm lần lượt từ bước 0 đến bước 7. Mọi lệnh viết cho **Ubuntu 24.04**.
>
> **Thay các giá trị mẫu** trước khi chạy: `transaver.vn` (tên miền web), `api.transaver.vn` (tên miền API), `deploy` (user Linux), `<MẬT_KHẨU_DB>`, `<IP_VPS>`, link repo git.

## Kiến trúc

```
Người dùng ──► https://transaver.vn        Nginx, web React (file tĩnh trong dist/)
           └─► https://api.transaver.vn    Nginx + PHP-FPM 8.3, Laravel 12
                                            ├─ PostgreSQL 16 (chỉ nghe 127.0.0.1)
                                            ├─ queue:work (Supervisor), gửi email
                                            └─ schedule:run (cron mỗi phút)
Extension Chrome ──► https://api.transaver.vn/api
                 └─► web-bridge.js chỉ chạy trên https://transaver.vn
```

Hai tên miền con vì Laravel có cả các route ngoài `/api` (`/auth/google/callback`, `/email/verify/...`). Tách tên miền thì các route này không đụng route của React. CORS đã đọc `FRONTEND_URL` nên chỉ cần cấu hình `.env`.

---

## Bước 0. Sửa code cho production (làm trên máy dev, commit trước khi deploy)

| # | File | Sửa |
|---|---|---|
| 0.1 | `extension/src/config.js` | `API_BASE_URL: 'https://api.transaver.vn/api'`, `WEB_APP_URL: 'https://transaver.vn'` |
| 0.2 | `extension/manifest.json` | `host_permissions`: bỏ `http://localhost:8000/*`, thêm `https://api.transaver.vn/*`. Content script `web-bridge.js`: `matches` đổi thành `["https://transaver.vn/*"]`. Tăng `version` |
| 0.3 | `extension/src/background.js` | Chỗ kiểm tra origin của tin nhắn từ web (appearance, theme) chỉ chấp nhận `https://transaver.vn` |
| 0.4 | `backend/database/seeders/DatabaseSeeder.php` | **Không chạy ở production**, vì nó tạo `demo@` / `admin@` / `superadmin@` mật khẩu `password123`. Production chỉ chạy `AchievementSeeder`. `SeasonalEventSeeder` đã được migration tự gọi |
| 0.5 | Kiểm tra | `web`: `VITE_USE_MOCKS=false npm run build` không chứa MSW (`grep -l msw dist/assets/*.js` không ra gì) |
| 0.6 | `extension/src/config.js` | Kiểm tra `WEB_APP_URL` đúng tên miền production (`https://transaver.vn`): extension **không dịch, không gạch chân** trên trang có origin trùng `WEB_APP_URL`, sai thì web app thật sẽ bị hiện nút dịch |

Gợi ý: có thể giao 0.1–0.3 cho Front-end, 0.4 cho Back-end (thêm lệnh tạo superadmin `php artisan user:create-superadmin`), thay vì sửa tay.

---

## Bước 1. Chuẩn bị tên miền và VPS

1. VPS tối thiểu: **2 vCPU, 4 GB RAM, 40 GB SSD**, Ubuntu 24.04.
2. DNS (ở nơi mua tên miền), tạo bản ghi A:
   - `transaver.vn` → `<IP_VPS>`
   - `api.transaver.vn` → `<IP_VPS>`
3. Google Cloud Console → OAuth client: thêm redirect URI `https://api.transaver.vn/auth/google/callback`, authorized origin `https://transaver.vn`.
4. Chọn nhà cung cấp email (Resend, Postmark, Amazon SES, Mailgun…), xác minh tên miền gửi (SPF, DKIM), lấy thông tin SMTP hoặc API.

---

## Bước 2. Dựng máy chủ

Đăng nhập bằng root lần đầu:

```bash
# Cập nhật và tạo user deploy
apt update && apt upgrade -y
adduser deploy && usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy   # để SSH bằng key cho user deploy

# Tường lửa: chỉ mở SSH, HTTP, HTTPS
ufw allow OpenSSH && ufw allow 'Nginx Full' 2>/dev/null || true
ufw allow 80 && ufw allow 443 && ufw enable
```

Từ đây đăng nhập bằng `deploy`:

```bash
# Nginx, PHP 8.3 và extension cần cho Laravel + PostgreSQL
sudo apt install -y nginx git unzip supervisor \
  php8.3-fpm php8.3-cli php8.3-pgsql php8.3-mbstring php8.3-xml php8.3-curl \
  php8.3-intl php8.3-zip php8.3-bcmath

# Composer
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer

# Node 20 (chỉ để build web; có thể build trên máy khác rồi copy dist/)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs

# PostgreSQL 16
sudo apt install -y postgresql-16
sudo -u postgres psql -c "CREATE USER transaver WITH PASSWORD '<MẬT_KHẨU_DB>';"
sudo -u postgres psql -c "CREATE DATABASE transaver OWNER transaver;"
# Mặc định PostgreSQL chỉ nghe localhost, không mở cổng 5432 ra ngoài.

# SSL
sudo apt install -y certbot python3-certbot-nginx
```

---

## Bước 3. Deploy backend

```bash
sudo mkdir -p /var/www/transaver && sudo chown deploy:www-data /var/www/transaver
cd /var/www/transaver
git clone <link-repo> app && cd app/backend

composer install --no-dev --optimize-autoloader
cp .env.example .env
php artisan key:generate
nano .env        # điền theo bảng dưới
```

`.env` production (chỉ liệt kê các dòng phải đổi):

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_URL=https://api.transaver.vn
FRONTEND_URL=https://transaver.vn
LOG_LEVEL=warning

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=transaver
DB_USERNAME=transaver
DB_PASSWORD=<MẬT_KHẨU_DB>

QUEUE_CONNECTION=database
CACHE_STORE=database
SESSION_DRIVER=database

MAIL_MAILER=smtp            # hoặc resend/postmark/ses tùy nhà cung cấp
MAIL_HOST=...
MAIL_PORT=587
MAIL_USERNAME=...
MAIL_PASSWORD=...
MAIL_FROM_ADDRESS=no-reply@transaver.vn
MAIL_FROM_NAME="Transaver Word"

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://api.transaver.vn/auth/google/callback

AI_PROVIDER=                # để trống nếu chưa gắn AI nghĩa theo ngữ cảnh
AI_API_KEY=
```

Khởi tạo database và tối ưu:

```bash
php artisan migrate --force                              # cũng tự nạp lịch dịp lễ
php artisan db:seed --class=AchievementSeeder --force    # KHÔNG chạy db:seed trơn
php artisan config:cache && php artisan route:cache && php artisan view:cache

sudo chown -R deploy:www-data storage bootstrap/cache
sudo chmod -R 775 storage bootstrap/cache
```

Tạo tài khoản superadmin (mật khẩu mạnh, không dùng mật khẩu dev):

```bash
php artisan tinker
>>> $u = app(App\Actions\CreateUser::class)->handle(['email'=>'ban@email.com','name'=>'admin','password'=>'<MẬT_KHẨU_MẠNH>','timezone'=>'Asia/Ho_Chi_Minh','role'=>App\Models\User::ROLE_SUPERADMIN,'email_verified_at'=>now()]);
```

Nginx cho API, file `/etc/nginx/sites-available/api.transaver.vn`:

```nginx
server {
    listen 80;
    server_name api.transaver.vn;
    root /var/www/transaver/app/backend/public;
    index index.php;
    client_max_body_size 10m;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
    }
    location ~ /\.(?!well-known) { deny all; }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/api.transaver.vn /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.transaver.vn
curl https://api.transaver.vn/api/health        # phải ra {"ok":true}
```

Queue worker (bắt buộc, mọi email đều đi qua queue). File `/etc/supervisor/conf.d/transaver-queue.conf`:

```ini
[program:transaver-queue]
command=php /var/www/transaver/app/backend/artisan queue:work --tries=3 --sleep=3 --max-time=3600
user=deploy
numprocs=1
autostart=true
autorestart=true
stopwaitsecs=60
redirect_stderr=true
stdout_logfile=/var/www/transaver/app/backend/storage/logs/queue.log
```

```bash
sudo supervisorctl reread && sudo supervisorctl update && sudo supervisorctl status
```

Scheduler (dọn thùng rác 03:00, nhắc học mỗi 15 phút, báo cáo tuần mỗi giờ):

```bash
crontab -e
# thêm dòng:
* * * * * cd /var/www/transaver/app/backend && php artisan schedule:run >> /dev/null 2>&1
```

---

## Bước 4. Deploy web

```bash
cd /var/www/transaver/app/web
npm ci
VITE_USE_MOCKS=false VITE_API_BASE_URL=https://api.transaver.vn/api npm run build
sudo mkdir -p /var/www/transaver/web && sudo rsync -a --delete dist/ /var/www/transaver/web/
```

Nginx cho web, file `/etc/nginx/sites-available/transaver.vn`:

```nginx
server {
    listen 80;
    server_name transaver.vn;
    root /var/www/transaver/web;
    index index.html;

    # File có hash trong tên: cache 1 năm
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }
    # index.html không cache, để bản mới hiện ngay sau khi deploy
    location = /index.html {
        add_header Cache-Control "no-cache";
    }
    # React Router: mọi đường dẫn khác trả về index.html
    location / {
        try_files $uri /index.html;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/transaver.vn /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d transaver.vn
```

---

## Bước 5. Phát hành extension

1. Kiểm tra bước 0.1–0.3 đã sửa, rồi nén: `cd extension && zip -r ../transaver-extension-<version>.zip . -x '*.DS_Store'`.
2. Đăng ký [Chrome Web Store Developer](https://chrome.google.com/webstore/devconsole) (phí 5 USD một lần).
3. Tạo mục mới, tải file zip lên, điền:
   - Mô tả, ảnh chụp màn hình 1280×800, icon 128px (đã có trong `extension/icons`).
   - Chính sách quyền riêng tư: `https://transaver.vn/privacy`.
   - Giải thích từng quyền (đọc nội dung trang để dịch từ được bôi đen, lưu trữ, alarms để nhắc học, notifications).
4. Chọn chế độ hiển thị **Unlisted** để tự thử trước. Google duyệt mất vài ngày đến vài tuần, nên **nộp sớm**, làm song song với bước 2–4.
5. Duyệt xong và thử ổn thì chuyển sang **Public**.

---

## Bước 6. Thử toàn bộ trước khi công bố

- [ ] `https://api.transaver.vn/api/health` → `{"ok":true}`
- [ ] Đăng ký tài khoản mới, nhận email xác nhận thật (queue đang chạy: `sudo supervisorctl status`)
- [ ] Đăng nhập Google
- [ ] Cài extension bản Unlisted, bôi đen một từ trên trang báo, bấm Lưu, thấy từ trên web
- [ ] Ôn một buổi, streak và điểm tăng; đổi theme trên web, extension đổi theo
- [ ] Đăng nhập superadmin, vào trang Quản trị
- [ ] Mở web bằng tên miền khác (ví dụ IP trực tiếp) → API phải từ chối CORS

---

## Bước 7. Vận hành

**Sao lưu database mỗi ngày.** File `/home/deploy/backup.sh`:

```bash
#!/bin/bash
set -e
F=/home/deploy/backups/transaver-$(date +%F).sql.gz
mkdir -p /home/deploy/backups
PGPASSWORD='<MẬT_KHẨU_DB>' pg_dump -h 127.0.0.1 -U transaver transaver | gzip > "$F"
find /home/deploy/backups -name '*.sql.gz' -mtime +14 -delete
# Đẩy ra ngoài VPS (chọn một): rclone copy "$F" remote:transaver-backups
```

```bash
chmod +x /home/deploy/backup.sh
crontab -e   # thêm: 30 2 * * * /home/deploy/backup.sh
```

Mỗi tháng thử khôi phục một bản vào database tạm để chắc bản sao lưu dùng được.

**Cập nhật phiên bản mới:**

```bash
cd /var/www/transaver/app && git pull
cd backend && composer install --no-dev --optimize-autoloader
php artisan down --retry=30
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
php artisan queue:restart          # worker nạp code mới
php artisan up
cd ../web && npm ci && VITE_USE_MOCKS=false VITE_API_BASE_URL=https://api.transaver.vn/api npm run build \
  && sudo rsync -a --delete dist/ /var/www/transaver/web/
```

Quy tắc: migration chỉ **thêm**, không xóa hay đổi tên cột trong cùng lần phát hành (để quay lại bản cũ được). Extension có thay đổi thì tăng `version` và nộp lại lên Chrome Web Store.

**Giám sát:**
- Uptime check miễn phí (UptimeRobot, Better Stack) cho `https://api.transaver.vn/api/health`.
- Log: `backend/storage/logs/laravel.log`, `queue.log`. Job lỗi: `php artisan queue:failed`, chạy lại: `php artisan queue:retry all`.
- Có thể gắn Sentry sau để nhận báo lỗi.

---

## Khi muốn nâng cấp sau này

- Tự động hóa bước 7 bằng GitHub Actions (chạy test, build, SSH vào VPS chạy script cập nhật), hoặc dùng Laravel Forge.
- Deploy không gián đoạn: thư mục `releases/<thời-gian>` + symlink `current` (Deployer, Envoyer).
- Đông người dùng: tách PostgreSQL sang dịch vụ managed, web lên CDN (Cloudflare Pages), thêm Redis cho queue và cache.
