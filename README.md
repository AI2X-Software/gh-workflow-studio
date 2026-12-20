# GitHub Workflow Studio

Visual GUI inside VS Code for managing **GitHub Actions**, **GitHub Agentic Workflows (`gh-aw`)**, workflow runs & live logs, repository **Secrets / Variables / Environments / Rulesets**, and an integrated overview **Dashboard**.

[Türkçe Dokümantasyon](#türkçe-dokümantasyon)

---

## Features

- **Actions Visual Editor**: Inspect, create, and edit `.github/workflows/*.yml` / `.yaml` workflows visually without memorizing every YAML field.
- **Agentic Workflows (`gh-aw`) Editor & CLI Integration**: Create and edit `.github/workflows/*.md` agentic workflows, compile lock files (`.lock.yml`), check `gh-aw` status, and inspect agentic logs and audits.
- **Runs & Live Logs**: Browse workflow runs in the sidebar, trigger workflows, view run logs, rerun jobs, and cancel active runs.
- **Secrets, Variables, Environments & Rulesets**: Manage repository and environment secrets, variables, deployment environments, and branch/tag rulesets with secret reference linting (`${{ secrets.NAME }}`).
- **Dashboard**: Unified overview of `gh` / `gh-aw` installation & authentication status, detected repository slug, workflow summary counts (Actions vs. Agentic, compiled vs. uncompiled), quick action buttons, and the last 10 workflow runs.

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
   This generates a `.vsix` file (for example `gh-workflow-studio-0.0.1.vsix`) in the project root.
2. Open the **Extensions** view in VS Code (`Ctrl+Shift+X` / `Cmd+Shift+X`).
3. Click the `...` (**Views and More Actions**) menu at the top right of the Extensions panel and select **Install from VSIX...**.
4. Choose the generated `.vsix` file and reload the editor if prompted.

Alternatively, install from the terminal:
```bash
code --install-extension gh-workflow-studio-0.0.1.vsix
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

Before publishing, update `"publisher"` (and optionally `"version"`, `"repository"`, etc.) in `package.json`.

### 1. VS Code Marketplace

1. Create a free [Azure DevOps](https://dev.azure.com) organization.
2. Create a Publisher ID in the [Visual Studio Marketplace Manage Publishers](https://marketplace.visualstudio.com/manage) portal matching `"publisher"` in `package.json`.
3. In Azure DevOps, create a **Personal Access Token (PAT)** with **All accessible organizations** and **Marketplace → Manage** scope.
4. Build and publish with `@vscode/vsce`:
   ```bash
   npm run build
   npx @vscode/vsce login <your-publisher-id>
   npx @vscode/vsce publish
   ```

### 2. Open VSX Registry (Antigravity, Cursor, VSCodium)

1. Sign in to [open-vsx.org](https://open-vsx.org) with a free Eclipse Foundation account and accept the Open VSX Publisher Agreement.
2. Generate an **Access Token** under your Open VSX profile settings.
3. Create your publisher namespace once and publish:
   ```bash
   npm run build
   npm run package
   npx ovsx create-namespace <your-publisher-id> -p <your-open-vsx-token>
   npx ovsx publish gh-workflow-studio-0.0.1.vsix -p <your-open-vsx-token>
   ```

---

## Türkçe Dokümantasyon

**GitHub Workflow Studio**; VS Code içinde **GitHub Actions**, **GitHub Agentic Workflows (`gh-aw`)**, iş akışı çalıştırmaları (Runs) ve canlı günlükler, depo **Secrets / Variables / Environments / Rulesets** yönetimi ve birleşik bir **Dashboard** sunan görsel bir eklentidir.

### Özellikler

- **Actions Görsel Düzenleyici**: `.github/workflows/*.yml` / `.yaml` dosyalarını görsel arayüzle oluşturun ve düzenleyin.
- **Agentic Workflows (`gh-aw`) Düzenleyici ve CLI Entegrasyonu**: `.github/workflows/*.md` agentic iş akışlarını düzenleyin, `.lock.yml` derlemesi yapın, `gh-aw` durumunu kontrol edin ve audit/günlükleri inceleyin.
- **Runs ve Canlı Günlükler**: Çalıştırmaları yan panelden izleyin, iş akışlarını tetikleyin, günlükleri görüntüleyin, yeniden çalıştırın veya aktif çalıştırmaları iptal edin.
- **Secrets, Variables, Environments ve Rulesets**: Depo ve ortam gizli anahtarlarını (secrets), değişkenleri, deployment ortamlarını ve dal/etiket kurallarını (rulesets) yönetin; eksik `${{ secrets.NAME }}` referansları için lint kontrolü yapın.
- **Dashboard**: `gh` CLI ve `gh-aw` eklenti kurulum/kimlik doğrulama durumunu, algılanan depo adını, Actions ve Agentic iş akışı istatistiklerini (derlenmiş / derlenmemiş), hızlı eylem düğmelerini ve son 10 çalıştırmayı tek ekranda görün.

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
   Bu işlem proje kök dizininde bir `.vsix` paketi (ör. `gh-workflow-studio-0.0.1.vsix`) oluşturur.
2. VS Code'da **Extensions (Eklentiler)** görünümünü açın (`Ctrl+Shift+X` / `Cmd+Shift+X`).
3. Sağ üstteki `...` (**Views and More Actions**) menüsüne tıklayıp **Install from VSIX...** seçeneğini seçin.
4. Oluşturulan `.vsix` dosyasını seçin ve istenirse editörü yeniden yükleyin.

Alternatif olarak terminalden kurabilirsiniz:
```bash
code --install-extension gh-workflow-studio-0.0.1.vsix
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

Yayınlamadan önce `package.json` içindeki `"publisher"` alanını (ve gerekirse `"version"` bilgisini) güncelleyin.

#### 1. VS Code Marketplace

1. Ücretsiz bir [Azure DevOps](https://dev.azure.com) organizasyonu oluşturun.
2. [Visual Studio Marketplace Manage Publishers](https://marketplace.visualstudio.com/manage) portalında `package.json` içindeki `"publisher"` ile eşleşen bir Publisher ID oluşturun.
3. Azure DevOps üzerinde **All accessible organizations** ve **Marketplace → Manage** yetkisine sahip bir **Personal Access Token (PAT)** üretin.
4. `@vscode/vsce` ile derleyip yayınlayın:
   ```bash
   npm run build
   npx @vscode/vsce login <publisher-id>
   npx @vscode/vsce publish
   ```

#### 2. Open VSX Registry (Antigravity, Cursor, VSCodium)

1. Ücretsiz bir Eclipse Foundation hesabıyla [open-vsx.org](https://open-vsx.org) adresine giriş yapın ve Open VSX Publisher Agreement sözleşmesini onaylayın.
2. Open VSX profil ayarlarından bir **Access Token** oluşturun.
3. Namespace oluşturup `.vsix` paketini yayınlayın:
   ```bash
   npm run build
   npm run package
   npx ovsx create-namespace <publisher-id> -p <open-vsx-token>
   npx ovsx publish gh-workflow-studio-0.0.1.vsix -p <open-vsx-token>
   ```
