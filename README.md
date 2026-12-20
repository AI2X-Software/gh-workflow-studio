# Workflow Studio for GitHub

Guided visual GUI inside VS Code for **GitHub Actions CI/CD**, **GitHub Agentic Workflows (`gh-aw`)**, workflow runs & live logs, repository **Secrets / Variables / Environments / Rulesets**, and an integrated overview **Dashboard** — with full **English & Turkish** UI support.

[Türkçe Dokümantasyon](#türkçe-dokümantasyon)

---

## Features

- **Step-by-Step Guided Wizards**:
  - **CI Pipeline Wizard**: Auto-detects your project and scaffolds CI workflows across **8 languages/runtimes** (Node.js, Python, Go, Java Maven, Java Gradle, .NET, Rust, Docker-only) with configurable steps, matrix versions, triggers, and dependency caching.
  - **CD Pipeline Wizard**: Guided deployment setup for **8 targets** (GitHub Pages, GHCR, Docker Hub, AWS S3, Azure Web App, Vercel, Netlify, SSH) with staging/production environments and optional approval gates.
  - **Agentic Workflow (`gh-aw`) Wizard**: Create AI-powered workflows for Copilot, Claude, Codex, or Gemini with clear permission controls.
  - **Branch Protection Wizard**: Apply **Solo**, **Team**, or **Strict** branch ruleset presets without digging through complex API flags.
  - **Secrets Setup Wizard**: Step-by-step guide to creating repository or environment secrets safely.
- **Beginner-Friendly Settings & Presets**:
  - Plain-language cards and helpful tooltips for Secrets, Variables, Environments, and Rulesets.
  - **Solo / Team / Strict** ruleset presets for instant branch protection setup.
  - **Missing Secrets Lint with One-Click Fix**: Detects `${{ secrets.NAME }}` references missing from your repository/environment and lets you add them in one click.
- **English & Turkish UI Localization**: Complete bilingual interface across commands, sidebar views, wizards, settings, and dashboard (`en` / `tr`).
- **Actions Visual Editor**: Inspect, create, and edit `.github/workflows/*.yml` / `.yaml` workflows visually without memorizing every YAML field.
- **Agentic Workflows (`gh-aw`) Editor & CLI Integration**: Create and edit `.github/workflows/*.md` agentic workflows, compile `.lock.yml` files, check `gh-aw` status, and inspect agentic logs and audits.
- **Runs & Live Logs**: Browse workflow runs in the sidebar, trigger workflows, view run logs, rerun jobs, and cancel active runs.
- **Dashboard**: Unified overview of `gh` / `gh-aw` installation & authentication status, detected repository slug, workflow summary counts, quick guided wizard buttons, and the last 10 workflow runs.

## Screenshots

> *Screenshots coming soon — preview cards for the Guided Setup Wizards, Visual Workflow Editor, Beginner-Friendly Settings & Presets, and Dashboard will be added here after marketplace screenshots are captured.*

## Requirements

- **VS Code** `>= 1.85.0` (compatible with VS Code-based editors such as Antigravity, Cursor, and VSCodium)
- **GitHub CLI (`gh`)** installed and authenticated (`gh auth login`) — [cli.github.com](https://cli.github.com)
- **GitHub Agentic Workflows extension (`gh-aw`)** *(optional, required for compiling and auditing `.md` agentic workflows)*:
  ```bash
  gh extension install github/gh-aw
  ```

## Local Installation (from `.vsix`)

1. Build and package the extension:
   ```bash
   npm install
   npm run build
   npm run package
   ```
   This generates a `.vsix` file (for example `gh-workflow-studio-0.1.0.vsix`) in the project root.
2. Open the **Extensions** view in VS Code (`Ctrl+Shift+X` / `Cmd+Shift+X`).
3. Click the `...` (**Views and More Actions**) menu at the top right of the Extensions panel and select **Install from VSIX...**.
4. Choose the generated `.vsix` file and reload the editor if prompted.

Alternatively, install from the terminal:
```bash
code --install-extension gh-workflow-studio-0.1.0.vsix
```

## Development Scripts

| Script | Command | Description |
| --- | --- | --- |
| Build | `npm run build` | Bundle extension (`dist/extension.js`) and webview (`dist/webview.js`) with `esbuild` |
| Watch | `npm run watch` | Rebuild extension and webview automatically on file changes |
| Typecheck | `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| Test | `npm test` | Run unit tests with Vitest (`vitest run`) |
| Package | `npm run package` | Create a `.vsix` package via `vsce package --no-dependencies` |

## Security Note

- **No shell interpolation**: External CLI invocations use `child_process.execFile` directly with argument arrays (`shell: false`).
- **Secrets via `stdin`**: Secret values are passed to `gh` exclusively via standard input (`stdin`) and are never persisted on disk, logged, or echoed back in the UI.
- **Allowlisted webview commands**: Webview messages only dispatch explicitly allowlisted `workflowStudio.*` command IDs.

## Publishing

For complete step-by-step instructions on publishing to **VS Code Marketplace**, **Open VSX Registry** (Antigravity, Cursor, VSCodium), and setting up automated tag-based releases with `.github/workflows/release.yml`, see [docs/PUBLISHING.md](docs/PUBLISHING.md).

---

## Türkçe Dokümantasyon

**Workflow Studio for GitHub**; VS Code içinde **GitHub Actions CI/CD**, **GitHub Agentic Workflows (`gh-aw`)**, iş akışı çalıştırmaları (Runs) ve canlı günlükler, depo **Secrets / Variables / Environments / Rulesets** yönetimi ve birleşik bir **Dashboard** sunan — tam **Türkçe ve İngilizce** arayüz destekli — rehberli bir görsel eklentidir.

### Özellikler

- **Adım Adım Rehberli Kurulum Sihirbazları (Guided Wizards)**:
  - **CI Pipeline Sihirbazı**: Projenizi otomatik algılar ve **8 dil/çalışma zamanı** için (Node.js, Python, Go, Java Maven, Java Gradle, .NET, Rust, Docker-only) adımlar, sürüm matrisi, tetikleyiciler ve önbellekleme içeren CI iş akışı oluşturur.
  - **CD Pipeline Sihirbazı**: **8 dağıtım hedefi** için (GitHub Pages, GHCR, Docker Hub, AWS S3, Azure Web App, Vercel, Netlify, SSH) staging/production ortamları ve onay kapılarıyla dağıtım iş akışı hazırlar.
  - **Agentic Workflow (`gh-aw`) Sihirbazı**: Copilot, Claude, Codex veya Gemini motorlarıyla çalışan yapay zeka iş akışlarını güvenli izin seçenekleriyle oluşturur.
  - **Dal Koruma (Branch Protection) Sihirbazı**: Karmaşık ayarlar arasında kaybolmadan **Solo**, **Team** veya **Strict** hazır şablonlarıyla ana dalınızı koruyun.
  - **Secrets (Gizli Anahtar) Sihirbazı**: Depo veya ortam gizli anahtarlarını güvenli şekilde eklemek için adım adım rehberlik sunar.
- **Yeni Başlayan Dostu Ayarlar ve Hazır Şablonlar (Presets)**:
  - Secrets, Variables, Environments ve Rulesets için sade, anlaşılır açıklamalı kartlar ve ipucu (tooltip) metinleri.
  - Tek tıkla uygulanabilen **Solo / Team / Strict** dal koruma şablonları.
  - **Eksik Secret Denetimi (Missing Secrets Lint) ve Tek Tıkla Düzeltme**: İş akışlarında kullanılan ancak depoda tanımlı olmayan `${{ secrets.NAME }}` referanslarını yakalar ve tek tıkla eklemenizi sağlar.
- **Türkçe ve İngilizce Arayüz Yerelleştirmesi**: Komutlar, yan panel görünümleri, sihirbazlar, ayarlar ve kontrol paneli dahil eksiksiz iki dilli deneyim.
- **Actions Görsel Düzenleyici**: `.github/workflows/*.yml` / `.yaml` dosyalarını görsel arayüzle oluşturun ve düzenleyin.
- **Agentic Workflows (`gh-aw`) Düzenleyici ve CLI Entegrasyonu**: `.github/workflows/*.md` agentic iş akışlarını düzenleyin, `.lock.yml` derlemesi yapın, `gh-aw` durumunu kontrol edin ve audit/günlükleri inceleyin.
- **Runs ve Canlı Günlükler**: Çalıştırmaları yan panelden izleyin, iş akışlarını tetikleyin, günlükleri görüntüleyin, yeniden çalıştırın veya aktif çalıştırmaları iptal edin.
- **Dashboard**: `gh` CLI ve `gh-aw` kurulum/kimlik doğrulama durumunu, algılanan depo adını, iş akışı istatistiklerini, hızlı sihirbaz düğmelerini ve son 10 çalıştırmayı tek ekranda görün.

### Ekran Görüntüleri (Screenshots)

> *Ekran görüntüleri yakında eklenecektir — Adım Adım Kurulum Sihirbazları, Görsel İş Akışı Düzenleyici, Başlangıç Dostu Ayarlar & Şablonlar ve Dashboard görselleri mağaza yayınıyla birlikte buraya eklenecektir.*

### Gereksinimler

- **VS Code** `>= 1.85.0` (Antigravity, Cursor ve VSCodium gibi VS Code tabanlı editörlerle uyumludur)
- **GitHub CLI (`gh`)** kurulu ve oturum açılmış (`gh auth login`) — [cli.github.com](https://cli.github.com)
- **GitHub Agentic Workflows eklentisi (`gh-aw`)** *(isteğe bağlı; `.md` agentic iş akışlarını derlemek ve denetlemek için)*:
  ```bash
  gh extension install github/gh-aw
  ```

### `.vsix` Dosyasından Yerel Kurulum

1. Eklentiyi derleyip paketleyin:
   ```bash
   npm install
   npm run build
   npm run package
   ```
   Bu işlem proje kök dizininde bir `.vsix` paketi (ör. `gh-workflow-studio-0.1.0.vsix`) oluşturur.
2. VS Code'da **Extensions (Eklentiler)** görünümünü açın (`Ctrl+Shift+X` / `Cmd+Shift+X`).
3. Sağ üstteki `...` (**Views and More Actions**) menüsüne tıklayıp **Install from VSIX...** seçeneğini seçin.
4. Oluşturulan `.vsix` dosyasını seçin ve istenirse editörü yeniden yükleyin.

Alternatif olarak terminalden kurabilirsiniz:
```bash
code --install-extension gh-workflow-studio-0.1.0.vsix
```

### Geliştirme Komutları

| Script | Komut | Açıklama |
| --- | --- | --- |
| Build | `npm run build` | `esbuild` ile eklentiyi (`dist/extension.js`) ve webview'ı (`dist/webview.js`) paketler |
| Watch | `npm run watch` | Dosya değişikliklerinde otomatik yeniden derler |
| Typecheck | `npm run typecheck` | TypeScript tip denetimi çalıştırır (`tsc --noEmit`) |
| Test | `npm test` | Vitest birim testlerini çalıştırır (`vitest run`) |
| Package | `npm run package` | `vsce package --no-dependencies` ile `.vsix` paketi üretir |

### Güvenlik Notu

- **Kabuk (shell) yorumlaması yok**: Harici CLI çağrıları `child_process.execFile` ile doğrudan argüman dizisi kullanarak (`shell: false`) çalıştırılır.
- **Secret değerleri `stdin` üzerinden aktarılır**: Secret değerleri `gh` CLI'a yalnızca standart girdi (`stdin`) ile gönderilir; diske yazılmaz, günlüğe kaydedilmez ve arayüzde görüntülenmez.
- **İzin listeli komutlar**: Webview yalnızca izin verilen `workflowStudio.*` komutlarını tetikleyebilir.

### Yayınlama (Publishing)

**VS Code Marketplace**, **Open VSX Registry** (Antigravity, Cursor, VSCodium) ve `.github/workflows/release.yml` ile otomatik etiket tabanlı sürüm yayınlama adımlarının tamamı için [docs/PUBLISHING.md](docs/PUBLISHING.md) rehberine göz atın.

---

### Trademark Disclaimer / Marka Yasal Uyarısı

**English:** *Workflow Studio for GitHub* is an independent open-source project developed by AI2X and is not affiliated with, certified, sponsored, or otherwise endorsed by GitHub, Inc. or Microsoft Corporation. "GitHub" is a registered trademark of GitHub, Inc.

**Türkçe:** *Workflow Studio for GitHub*, AI2X tarafından geliştirilen bağımsız bir açık kaynak projesidir; GitHub, Inc. veya Microsoft Corporation ile resmi bir bağlantısı, ortaklığı ya da onayı yoktur. "GitHub", GitHub, Inc. şirketinin tescilli markasıdır.
