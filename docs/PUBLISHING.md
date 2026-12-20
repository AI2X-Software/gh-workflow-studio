# Yayınlama Rehberi / Publishing Guide

Bu rehber, **Workflow Studio for GitHub** eklentisini **VS Code Marketplace** ve **Open VSX Registry** (Antigravity, Cursor, VSCodium) üzerinde yayınlamak için gereken adımları açıklar.

[English Guide](#english-guide)

---

## Türkçe Rehber

> [!IMPORTANT]
> **Güvenlik Hatırlatması:** Erişim anahtarlarınızı (Token / PAT) **asla** Git deposuna commit etmeyin, kaynak koda yazmayın veya sohbet pencerelerine yapıştırmayın.

### Adım 1: Projeyi GitHub Deposuna Gönderin

1. GitHub üzerinde `https://github.com/AI2X-Software/gh-workflow-studio` deposunu (Public) oluşturun.
2. Projeyi depoya gönderin:
   ```bash
   git push -u origin main
   ```

### Adım 2: VS Code Marketplace — Trusted Publishing (Önerilen, Tokensız & Azure Aboneliksiz)

Microsoft artık Azure DevOps organizasyonu veya PAT gerektirmeden doğrudan GitHub Actions OIDC (**Trusted Publishing**) ile yayınlamayı destekler:

1. [https://marketplace.visualstudio.com/manage/publishers/ai2x](https://marketplace.visualstudio.com/manage/publishers/ai2x) sayfasına gidin.
2. **Trusted Publishing** sekmesine tıklayın ve yeni bir GitHub kuralı ekleyin:
   - **GitHub Owner / Organization**: `AI2X-Software` *(büyük/küçük harf duyarlıdır)*
   - **Repository**: `gh-workflow-studio`
   - **Workflow Filename**: `release.yml`
   - **Environment**: *(boş bırakın)*
3. **İlk sürümü hemen yüklemek isterseniz:** Aynı sayfada **Extensions** sekmesine dönüp **`+ New extension` → `Visual Studio Code`** butonundan yerel `gh-workflow-studio-0.1.0.vsix` dosyasını yükleyebilirsiniz — veya doğrudan aşağıdaki Adım 4 ile etiketi (`v0.1.0`) gönderip GitHub Actions'ın otomatik yayınlamasını sağlayabilirsiniz.

### Adım 3: Open VSX Registry'ye Yayınlayın (Antigravity, Cursor, VSCodium)

1. [https://open-vsx.org](https://open-vsx.org) adresine **GitHub** hesabınızla giriş yapın.
2. Profil ayarlarından **Eclipse Publisher Agreement** sözleşmesini imzalayın.
3. **Access Tokens** sekmesinden bir token oluşturun.
4. İlk seferde `ai2x` alan adını oluşturun (ve dilerseniz ilk yayını yapın):
   ```bash
   npx ovsx create-namespace ai2x -p <OPEN_VSX_TOKEN>
   npx ovsx publish --no-dependencies -p <OPEN_VSX_TOKEN>
   ```
5. Otomatik yayın için GitHub deponuzda **Settings → Secrets and variables → Actions → New repository secret** altından `OVSX_PAT` adıyla bu token'ı kaydedin.

### Adım 4: GitHub Actions ile Otomatik Sürüm Yayınlama

`.github/workflows/release.yml` iş akışı `id-token: write` izni ve `npx @vscode/vsce@^4 publish --oidc --no-dependencies` komutuyla hazırdır. Yeni bir sürüm yayınlamak için:

```bash
git tag v0.1.0
git push origin v0.1.0
```
*(Veya GitHub'da **Actions → Release Extension → Run workflow** butonuna tıklayın.)*

---

## English Guide

> [!IMPORTANT]
> **Security Reminder:** **Never** commit Access Tokens or PATs to Git, hardcode them in source files, or paste them into chats.

### Step 1: Push the Repository to GitHub

1. Create the public repository `https://github.com/AI2X-Software/gh-workflow-studio` on GitHub.
2. Push the `main` branch:
   ```bash
   git push -u origin main
   ```

### Step 2: VS Code Marketplace — Trusted Publishing (Recommended, No PAT or Azure Subscription Required)

Visual Studio Marketplace supports passwordless GitHub Actions OIDC (**Trusted Publishing**):

1. Open [https://marketplace.visualstudio.com/manage/publishers/ai2x](https://marketplace.visualstudio.com/manage/publishers/ai2x).
2. Click the **Trusted Publishing** tab and add your GitHub workflow:
   - **GitHub Owner / Organization**: `AI2X-Software` *(case-sensitive)*
   - **Repository**: `gh-workflow-studio`
   - **Workflow Filename**: `release.yml`
   - **Environment**: *(leave blank)*
3. **Optional manual first upload:** In the **Extensions** tab, click **`+ New extension` → `Visual Studio Code`** and upload `gh-workflow-studio-0.1.0.vsix`, or let GitHub Actions publish automatically in Step 4.

### Step 3: Publish to Open VSX Registry (Antigravity, Cursor, VSCodium)

1. Sign in to [https://open-vsx.org](https://open-vsx.org) with **GitHub**.
2. Sign the **Eclipse Publisher Agreement** in your profile settings.
3. Generate a token under **Access Tokens**.
4. Create the `ai2x` namespace once (and optionally publish directly):
   ```bash
   npx ovsx create-namespace ai2x -p <OPEN_VSX_TOKEN>
   npx ovsx publish --no-dependencies -p <OPEN_VSX_TOKEN>
   ```
5. Save the token as `OVSX_PAT` under **Settings → Secrets and variables → Actions** in your GitHub repository for automated future releases.

### Step 4: Automated Releases via GitHub Actions

`.github/workflows/release.yml` is configured with `id-token: write` and `npx @vscode/vsce@^4 publish --oidc --no-dependencies`. To cut and publish a release:

```bash
git tag v0.1.0
git push origin v0.1.0
```
*(Or trigger **Actions → Release Extension → Run workflow** on GitHub.)*
