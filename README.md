# MastiBase Self-Hosted Video Backend & Admin Panel

MastiBase एक 100% Self-Hosted शॉर्ट-वीडियो बैकएंड, मीडिया स्ट्रीमिंग इंजन (HTTP 206 Byte-Range + Multi-Quality HLS) और क्रिएटर मोनेटाइजेशन प्लेटफॉर्म है। इसे आप **Windows 10/11**, **Windows 7 (32-bit x86 / 64-bit x64 — प्रोडक्शन बंडल मोड)** या किसी भी **Linux VPS / Cloud Server** पर चला सकते हैं।

---

## 1. Windows 10 / 11 पर चलाने के लिए जरूरी सॉफ्टवेयर

अपने Windows 10/11 PC पर ये टूल इंस्टॉल करें:

1. **Node.js (v20.19+ या v22 LTS):** [https://nodejs.org/](https://nodejs.org/)
2. **PostgreSQL (v14/15/16+):** [https://www.postgresql.org/download/windows/](https://www.postgresql.org/download/windows/)
   - *(वैकल्पिक: यदि अभी PostgreSQL इंस्टॉल नहीं है, तो बैकएंड अपने-आप सुरक्षित Local JSON डेटाबेस मोड में भी चल जाता है।)*
3. **FFmpeg (वैकल्पिक — Auto 260p/360p/460p/720p/1080p व HLS स्ट्रीमिंग के लिए):**
   ```powershell
   winget install Gyan.FFmpeg
   ```

> **Windows 7 (32-bit x86 और 64-bit x64) उपयोगकर्ता नीचे Section 8 पढ़ें — उसमें अलग वर्ज़न, लिमिटेशन, सुरक्षित विकल्प और अलग इंस्टॉलेशन स्क्रिप्ट दी गई हैं।**

---

## 2. Windows 10 / 11 पर इंस्टॉल करना

1. इस पूरे प्रोजेक्ट फोल्डर को अपने PC के किसी फोल्डर में रखें (उदाहरण: `C:\MastiBase` या `D:\MastiBase`)।
2. `scripts\install-windows.bat` पर डबल-क्लिक करें, **या** PowerShell में चलाएँ:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/install-windows.ps1
   ```
यह स्क्रिप्ट:
- सभी `npm` पैकेज इंस्टॉल करेगी
- `.env.example` से आपकी निजी `.env` फाइल बनाएगी और अपने-आप एक नया रैंडम `JWT_SECRET` जनरेट करेगी
- वीडियो और डेटा के लिए `storage\uploads` और `storage\data` फोल्डर तैयार करेगी

---

## 3. PostgreSQL और Local Video Storage की Settings (`.env`)

इंस्टॉलेशन के बाद `.env` फाइल खोलें और अपने कंप्यूटर के हिसाब से अपडेट करें:

```env
NODE_ENV=development
HOST=0.0.0.0
PORT=3000
APP_URL="http://localhost:3000"

# PostgreSQL की जानकारी भरें (या Local JSON मोड के लिए PGPASSWORD खाली रखें):
PGHOST=localhost
PGPORT=5432
PGUSER=postgres
PGPASSWORD=APNA_POSTGRES_PASSWORD_YAHAN_LIKHEIN
PGDATABASE=mastibase
PGPOOL_MAX=15
PGSSL=false

# Local Video Storage (Windows Path उदाहरण):
STORAGE_DRIVER=local
STORAGE_ROOT=./storage
UPLOADS_DIR=./storage/uploads
DATA_DIR=./storage/data

# वैकल्पिक: Windows 7 पर portable FFmpeg उपयोग करने के लिए
# FFMPEG_PATH="C:/ffmpeg/bin/ffmpeg.exe"
# FFPROBE_PATH="C:/ffmpeg/bin/ffprobe.exe"

ADMIN_EMAIL="your-admin-email@example.com"
```

> **सुरक्षा टिप:** कभी भी अपनी असली `.env` फाइल या डेटाबेस पासवर्ड को GitHub या पब्लिक जगह अपलोड न करें (`.env` पहले से `.gitignore` में शामिल है)।

---

## 4. PostgreSQL Database तैयार करना

1. **pgAdmin 4** या **SQL Shell (psql)** में नया डेटाबेस बनाएँ:
   ```sql
   CREATE DATABASE mastibase;
   ```
2. सभी टेबल्स बनाने के लिए चलाएँ:
   ```bash
   npm run db:push
   ```
   *(या Pure-JS SQL माइग्रेशन चलाने के लिए — Windows 7 के लिए सुरक्षित विकल्प:)*
   ```bash
   npm run db:migrate:sql
   ```

---

## 5. Server Run करना (Windows 10 / 11)

- **Development Mode:** `scripts\start-windows.bat` या `npm run dev`
- **Production Mode:** `scripts\start-windows.bat --prod` या:
  ```bash
  npm run build:all
  npm run start:prod
  ```

ब्राउज़र में खोलें: **http://localhost:3000**

---

## 6. Mobile App से कनेक्ट करना (Same Wi-Fi या Public Domain)

1. Windows CMD में `ipconfig` चलाकर अपना IPv4 Address देखें (जैसे `192.168.1.25`)।
2. Windows Firewall में पोर्ट `3000` (TCP) Allow करें।
3. मोबाइल ऐप की Base URL सेटिंग में `http://192.168.1.25:3000` डालें।
4. पुराने मोबाइल ऐप के सभी API (`/api/auth/firebase-login`, `/api/auth/email-sync`, `/api/auth/quick-key`, `x-api-key`, `/api/videos/feed`, `/api/v1/media/upload`, `/api/v1/social/*`) पूरी तरह सुरक्षित और चालू हैं।

---

## 7. मुख्य NPM Commands

| Command | काम |
| :--- | :--- |
| `npm run setup` | स्टोरेज फोल्डर्स और `.env` सेटअप करना |
| `npm run check:win7` | Windows 7 (x86 / x64) Compatibility डायग्नोस्टिक चलाना |
| `npm run build:server` | Pure-JS प्रोडक्शन बैकएंड (`dist-server/server.mjs`) बनाना |
| `npm run build:all` | Frontend (`dist/`) + Pure-JS Backend (`dist-server/`) दोनों बनाना |
| `npm run db:push` | PostgreSQL में टेबल्स पुश करना (`drizzle-kit`) |
| `npm run db:migrate:sql` | Pure-JS `pg` से SQL माइग्रेशन चलाना (`drizzle-kit` के बिना) |
| `npm run dev` | डेवलपमेंट सर्वर चलाना (`localhost:3000`) |
| `npm run start:prod` | प्रोडक्शन मोड में सर्वर चलाना |
| `npm test` | सभी बैकएंड व सुरक्षा टेस्ट चलाना |
| `npm run lint` | TypeScript जांच (`tsc --noEmit`) |

---

## 8. Windows 7 Compatibility Guide (32-bit x86 और 64-bit x64)

### 8.1 Windows 7 पर Node.js और PostgreSQL की वास्तविक स्थिति

| सॉफ्टवेयर | Windows 7 32-bit (x86) | Windows 7 64-bit (x64) | MastiBase नोट |
| :--- | :--- | :--- | :--- |
| **Node.js (आधिकारिक आखिरी Win7 वर्ज़न)** | `v13.14.0` (`x86.msi`) | `v13.14.0` (`x64.msi`) | **MastiBase Node v13 पर नहीं चलेगा** (Web Fetch `Request`/`Response`, `Readable.toWeb`, `@noble/hashes >= 20.19` और `vite >= 20.19` आवश्यक हैं)। |
| **Node.js (MastiBase के लिए आवश्यक)** | **Node v20.19+ / v22 LTS `win-x86.zip`** + Win7 Backport / **VxKex** + `NODE_SKIP_PLATFORM_CHECK=1` (v22 अंतिम 32-bit वर्ज़न है) | **Node v20.19+ / v22 LTS `win-x64.zip`** + SP1 + **KB2999226 (UCRT)** + **VxKex** / Win7 Backport + `NODE_SKIP_PLATFORM_CHECK=1` | Stock बिना-पैच Win7 में Node 20+ `.exe` `GetSystemTimePreciseAsFileTime` की कमी से रुकता है, इसलिए Win7 Backport या VxKex जरूरी है। |
| **PostgreSQL (Compatible वर्ज़न)** | **PostgreSQL 10.23 (32-bit x86)** — अंतिम 32-bit Windows वर्ज़न | **PostgreSQL 14.x (64-bit x64)** — आधिकारिक Win7 सपोर्ट मैट्रिक्स का अंतिम मेजर वर्ज़न *(pgAdmin 4 अलग से पुराना v4.29 या CLI `psql` उपयोग करें)* | हमारी `0003_selfhosted_postgres_schema.sql` में केवल PostgreSQL 9.5+ SQL है, इसलिए PG 10 व PG 14 दोनों पर schema सुरक्षित है। |
| **FFmpeg (वैकल्पिक HLS ट्रांसकोडिंग)** | **FFmpeg 4.3.1 (win32 static)** | **FFmpeg 7.0 (win64, pre-Win10 build)** + UCRT KB2999226 | `.env` में `FFMPEG_PATH` और `FFPROBE_PATH` सेट करके portable `.exe` सीधे उपयोग कर सकते हैं। |

---

### 8.2 Dependencies Compatibility Audit व सुरक्षित विकल्प

हमने प्रोजेक्ट के हर पैकेज की `engines`, `os`/`cpu` बाइनरी और रनटाइम इंपोर्ट की जाँच की है:

| पैकेज समूह | Win7 32-bit (x86) | Win7 64-bit (x64) | कारण और सुरक्षित विकल्प |
| :--- | :--- | :--- | :--- |
| `express`, `pg`, `drizzle-orm`, `bcryptjs`, `dotenv`, `uuid`, `pathe`, `@noble/hashes` | **Pure-JS (Compatible)** *(Node 20.19+/22+ पर)* | **Pure-JS (Compatible)** *(Node 20.19+/22+ पर)* | इनमें कोई C++ / Rust `.node` बाइनरी नहीं है। `node dist-server/server.mjs` सीधे इन्हीं Pure-JS मॉड्यूल से चलता है। |
| `vite`, `rolldown`, `@tailwindcss/oxide`, `lightningcss` | **Unsupported (`win32-ia32` बाइनरी नहीं है)** | **Conditional** *(UCRT + VxKex + Node 20/22 x64 पर निर्भर)* | **सुरक्षित विकल्प:** `npm run build:all` किसी Windows 10/11 या Linux PC पर चलाकर बनी हुई `dist/` और `dist-server/` कॉपी करें, और Win7 पर `NODE_ENV=production` (`node dist-server/server.mjs`) चलाएँ — तब `vite`, `rolldown`, `oxide`, `lightningcss` बिल्कुल लोड नहीं होते। |
| `typescript` (`@7.0.2`) | **Unsupported (`win32-ia32` बाइनरी नहीं है)** | Conditional (`win32-x64` बाइनरी उपलब्ध) | केवल `npm run lint` (डेवलपमेंट टाइप-चेक) के लिए है; प्रोडक्शन सर्वर चलाने के लिए इसकी जरूरत नहीं है। |
| `tsx` / `esbuild` | `@esbuild/win32-ia32` उपलब्ध (optional) | `@esbuild/win32-x64` उपलब्ध | **सुरक्षित विकल्प:** `dist-server/server.mjs` को `npm run build:server` से पहले से बंडल करके उपयोग करें, तो रनटाइम पर `tsx` व `esbuild` की भी जरूरत नहीं पड़ती। |
| `drizzle-kit` | Dev/CLI टूल (`esbuild` पर निर्भर) | Dev/CLI टूल | **सुरक्षित विकल्प:** `npm run db:migrate:sql` सीधे Pure-JS `pg` से `0003_selfhosted_postgres_schema.sql` चलाता है। |
| `vitest` / `jsdom` | केवल टेस्टिंग (Node >= 22.12/22.22) | केवल टेस्टिंग | प्रोडक्शन रनटाइम में लोड नहीं होता। |

---

### 8.3 Windows 7 32-bit (x86) Setup Instructions

> **महत्वपूर्ण:** चूँकि Vite 8 / Tailwind v4 / LightningCSS के 32-bit Windows बाइनरी नहीं हैं, इसलिए फ्रंटएंड (`dist/`) व सर्वर बंडल (`dist-server/`) को पहले किसी 64-bit Windows/Linux PC पर तैयार करना होगा।

1. **64-bit PC (या जहाँ प्रोजेक्ट तैयार किया गया है) पर चलाएँ:**
   ```bash
   npm install
   npm run build:all
   ```
   अब पूरा प्रोजेक्ट फोल्डर (`dist\` और `dist-server\` सहित) अपने Windows 7 32-bit PC पर कॉपी करें (जैसे `C:\MastiBase`)।
2. **Windows 7 32-bit PC पर पूर्व-आवश्यकताएँ:**
   - Windows 7 SP1 (32-bit) + **KB2999226 (Universal CRT)** अपडेट इंस्टॉल करें।
   - Compatible Win7 Node.js v20.19+ / v22 `win-x86` पोर्टेबल बिल्ड (VxKex / Win7 backport के साथ) सेटअप करें और सिस्टम Environment Variable जोड़ें:
     ```cmd
     setx NODE_SKIP_PLATFORM_CHECK 1 /m
     ```
   - *(वैकल्पिक डेटाबेस)* **PostgreSQL 10.23 (32-bit x86)** इंस्टॉल करें और `CREATE DATABASE mastibase;` बनाएँ।
   - *(वैकल्पिक वीडियो)* **FFmpeg 4.3.1 (32-bit)** डाउनलोड कर `C:\ffmpeg-win32\bin\` में रखें।
3. **32-bit इंस्टॉलेशन स्क्रिप्ट चलाएँ:**
   ```bat
   scripts\install-win7-x86.bat
   ```
4. `.env` में `PGPASSWORD` (यदि PostgreSQL उपयोग कर रहे हैं) और `FFMPEG_PATH` / `FFPROBE_PATH` अपडेट करें।
5. डेटाबेस टेबल्स बनाने के लिए Pure-JS माइग्रेशन चलाएँ:
   ```bat
   npm run db:migrate:sql
   ```
6. सर्वर स्टार्ट करें (Pure-JS Production Mode):
   ```bat
   scripts\start-win7-x86.bat
   ```

---

### 8.4 Windows 7 64-bit (x64) Setup Instructions

1. **Windows 7 SP1 64-bit (x64) पूर्व-आवश्यकताएँ:**
   - **Windows 7 SP1 x64** + Microsoft **KB2999226 (Universal CRT)** और **KB3063858** अपडेट इंस्टॉल करें।
   - **Node.js v20.19+ / v22 LTS `win-x64.zip`** को Windows 7 पर चलाने के लिए **VxKex** या Win7-backported Node x64 बिल्ड उपयोग करें और सेट करें:
     ```cmd
     setx NODE_SKIP_PLATFORM_CHECK 1 /m
     ```
   - *(वैकल्पिक डेटाबेस)* **PostgreSQL 14.x (64-bit x64)** इंस्टॉल करें और `CREATE DATABASE mastibase;` बनाएँ।
   - *(वैकल्पिक वीडियो)* **FFmpeg 7.0 (64-bit, pre-Win10)** डाउनलोड कर `C:\ffmpeg\bin\` में रखें।
2. **64-bit इंस्टॉलेशन स्क्रिप्ट चलाएँ:**
   ```bat
   scripts\install-win7-x64.bat
   ```
   *(यदि आपके Win7 x64 पर स्थानीय `vite build` किसी Rust `.node` त्रुटि से रुके, तो किसी Win 10/11 या Linux PC से `npm run build:all` चलाकर `dist\` और `dist-server\` कॉपी कर लें।)*
3. `.env` फाइल में PostgreSQL पासवर्ड (या Local JSON मोड के लिए खाली) व `FFMPEG_PATH` अपडेट करें।
4. PostgreSQL टेबल्स बनाएँ:
   ```bat
   npm run db:push
   ```
   *(या Pure-JS विकल्प: `npm run db:migrate:sql`)*
5. सर्वर स्टार्ट करें:
   ```bat
   scripts\start-win7-x64.bat
   ```

---

### 8.5 Testing & Verification Notice (ईमानदार जांच रिपोर्ट)

- **जो वास्तव में यहाँ टेस्ट व वेरिफाई किया गया है:**
  - `npm run build:all` (`dist/` और Pure-JS `dist-server/server.mjs` बंडल)
  - `node dist-server/server.mjs` (`NODE_ENV=production`) बिना `vite`, `tsx`, `rolldown`, `lightningcss` या `@tailwindcss/oxide` लोड किए `/api/health`, `/api/health/db` और `/` HTML सर्व करता है
  - `scripts/check-win7-compat.mjs` द्वारा सभी Pure-JS रनटाइम मॉड्यूल, Web Stream APIs व PostgreSQL 10+ SQL schema की जांच
  - Vitest टेस्ट सूट (`npm test`) और TypeScript (`npm run lint`)
- **जो इस क्लाउड Linux एनवायरनमेंट में लाइव नहीं चलाया जा सकता:**
  - वास्तविक Windows 7 (NT 6.1 x86/x64) ऑपरेटिंग सिस्टम पर `.bat` स्क्रिप्ट, VxKex/Node20 बैकपोर्ट, PostgreSQL 10/14 इंस्टॉलर और FFmpeg 4.3.1/7.0 का लाइव रन — इन्हें अपने Windows 7 PC पर चलाकर `npm run check:win7` से अंतिम सत्यापन अवश्य करें।
