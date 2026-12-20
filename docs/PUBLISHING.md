# Yayınlama Rehberi / Publishing Guide

Bu rehber, **GitHub Workflow Studio** eklentisini **VS Code Marketplace** ve **Open VSX Registry** (Antigravity, Cursor, VSCodium) üzerinde yayınlamak için gereken tüm adımları açıklar.

[English Guide](#english-guide)

---

## Türkçe Rehber

> [!IMPORTANT]
> **Güvenlik Hatırlatması:** Kişisel Erişim Anahtarlarınızı (PAT / Access Token) **asla** Git deposuna commit etmeyin, kaynak koda yazmayın veya sohbet pencerelerine yapıştırmayın. Anahtarları yalnızca güvenli CLI oturumlarında veya GitHub Repository Secrets ayarlarında saklayın.

### Adım 1: GitHub Deposu Oluşturun ve Projeyi Gönderin

1. GitHub üzerinde yeni bir depo oluşturun (ör. `https://github.com/<kullanici-adiniz>/gh-workflow-studio`).
2. Yerel projeyi Git deposuna bağlayıp gönderin:
   ```bash
   git init
   git add .
   git commit -m "chore: initial release prep"
   git branch -M main
   git remote add origin https://github.com/<kullanici-adiniz>/gh-workflow-studio.git
   git push -u origin main
   ```

### Adım 2: Azure DevOps Organizasyonu ve PAT Oluşturun

VS Code Marketplace yayınlama işlemleri için Azure DevOps üzerinden bir Personal Access Token (PAT) gerekir:

1. [https://dev.azure.com](https://dev.azure.com) adresine gidin ve Microsoft/GitHub hesabınızla ücretsiz bir Azure DevOps organizasyonu oluşturun.
2. Sağ üstteki **User Settings** (kullanıcı simgesi) → **Personal access tokens** → **+ New Token** yolunu izleyin.
3. Token ayarlarını şu şekilde yapın:
   - **Name**: `vsce-marketplace` (veya açıklayıcı bir ad)
   - **Organization**: **All accessible organizations** *(önemli: tek bir organizasyon seçmeyin)*
   - **Expiration**: İhtiyacınıza göre seçin (ör. 90 gün veya 1 yıl)
   - **Scopes**: Altta **Show all scopes** seçeneğine tıklayın ve **Marketplace → Manage** kutucuğunu işaretleyin.
4. **Create** butonuna basın ve üretilen PAT değerini güvenli bir parola yöneticisine kopyalayın (bir daha gösterilmeyecektir).

### Adım 3: VS Code Marketplace Publisher Oluşturun

1. [https://marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage) adresine gidin.
2. **Create publisher** butonuna tıklayın.
3. Benzersiz bir **ID** (ör. `adiniz-dev`) ve görünen ad belirleyin. Bu ID, `package.json` içindeki `"publisher"` alanıyla birebir aynı olmalıdır.

### Adım 4: `package.json` Bilgilerini Güncelleyin

Yayınlamadan önce `package.json` dosyasındaki meta verileri kendi bilgilerinizle güncelleyin:

- `"publisher"`: Adım 3'te oluşturduğunuz Publisher ID (ör. `"adiniz-dev"`)
- `"repository"`: GitHub depo adresiniz (ör. `{ "type": "git", "url": "https://github.com/<kullanici-adiniz>/gh-workflow-studio.git" }`)
- `"bugs"`: Sorun bildirim bağlantısı (ör. `{ "url": "https://github.com/<kullanici-adiniz>/gh-workflow-studio/issues" }`)
- `"homepage"`: Proje ana sayfası (ör. `"https://github.com/<kullanici-adiniz>/gh-workflow-studio#readme"`)

### Adım 5: VS Code Marketplace'e Yayınlayın

Proje kök dizininde derleme yapıp `vsce` ile giriş yapın ve yayınlayın:

```bash
npm run build
npx vsce login <publisher-id>
npx vsce publish
```

> `npx vsce login` komutu Adım 2'de oluşturduğunuz Azure DevOps PAT değerini isteyecektir.

### Adım 6: Open VSX Registry'ye Yayınlayın (Antigravity, Cursor, VSCodium)

1. [https://open-vsx.org](https://open-vsx.org) adresine gidin ve **GitHub** hesabınızla giriş yapın.
2. Profil ayarlarından **Eclipse Publisher Agreement** sözleşmesini okuyup imzalayın (henüz Eclipse hesabınız yoksa yönlendirilen adımlarla bağlayın).
3. Profilinizdeki **Access Tokens** sekmesinden yeni bir erişim anahtarı oluşturun ve güvenli bir yere kaydedin.
4. Publisher namespace'ini ilk seferde bir kez oluşturup eklentiyi yayınlayın:
   ```bash
   npm run build
   npx ovsx create-namespace <publisher-id> -p <OPEN_VSX_TOKEN>
   npx ovsx publish -p <OPEN_VSX_TOKEN>
   ```

### Adım 7: GitHub Actions ile Otomatik Sürüm Yayınlama

Projede `.github/workflows/release.yml` iş akışı hazırdır (`v*` etiketleri ile tetiklenir).

1. GitHub deponuzda **Settings → Secrets and variables → Actions → New repository secret** yolunu açın.
2. Şu iki secret değerini ekleyin:
   - `VSCE_PAT`: Adım 2'de oluşturduğunuz Azure DevOps PAT
   - `OVSX_PAT`: Adım 6'da oluşturduğunuz Open VSX Access Token
3. `package.json` içindeki sürümü (`"0.1.0"`) doğrulayın, değişiklikleri gönderin ve bir sürüm etiketi oluşturup push edin:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
   GitHub Actions otomatik olarak testleri, tip denetimini ve derlemeyi çalıştırıp her iki mağazaya da yayınlayacaktır.

### Adım 8: Güvenlik Hatırlatması

- Hiçbir token değerini `.env`, `package.json`, `README.md` veya başka bir dosyaya yazıp commit etmeyin.
- Token'ları sohbet pencerelerine, issue yorumlarına veya ekran görüntülerine yapıştırmayın.
- Sızdırıldığından şüphelendiğiniz token'ları hemen Azure DevOps veya Open VSX üzerinden iptal edip yenileyin.

---

## English Guide

> [!IMPORTANT]
> **Security Reminder:** **Never** commit Personal Access Tokens (PATs) or Access Tokens to Git, hardcode them in source files, or paste them into chats. Store tokens only in local credential stores or GitHub Repository Secrets.

### Step 1: Create a GitHub Repository and Push the Project

1. Create a new repository on GitHub (for example, `https://github.com/<your-username>/gh-workflow-studio`).
2. Initialize Git (if not already initialized) and push your project:
   ```bash
   git init
   git add .
   git commit -m "chore: initial release prep"
   git branch -M main
   git remote add origin https://github.com/<your-username>/gh-workflow-studio.git
   git push -u origin main
   ```

### Step 2: Create an Azure DevOps Organization and PAT

Publishing to the VS Code Marketplace requires a Personal Access Token (PAT) from Azure DevOps:

1. Go to [https://dev.azure.com](https://dev.azure.com) and create a free Azure DevOps organization.
2. Open **User Settings** (top right) → **Personal access tokens** → **+ New Token**.
3. Configure the token:
   - **Name**: `vsce-marketplace`
   - **Organization**: **All accessible organizations** *(important: do not scope to a single org)*
   - **Expiration**: Choose an appropriate lifetime
   - **Scopes**: Click **Show all scopes** at the bottom and check **Marketplace → Manage**.
4. Click **Create** and copy the PAT into a secure password manager (you will not be able to view it again).

### Step 3: Create a Publisher on Visual Studio Marketplace

1. Visit [https://marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage).
2. Click **Create publisher**.
3. Choose a unique **ID** (for example `yourname-dev`) and display name. This ID must match `"publisher"` in `package.json`.

### Step 4: Update `package.json` Metadata

Before publishing, update these fields in `package.json`:

- `"publisher"`: The Publisher ID created in Step 3
- `"repository"`: Your GitHub repository URL (e.g. `{ "type": "git", "url": "https://github.com/<your-username>/gh-workflow-studio.git" }`)
- `"bugs"`: Your issue tracker URL (e.g. `{ "url": "https://github.com/<your-username>/gh-workflow-studio/issues" }`)
- `"homepage"`: Your project homepage (e.g. `"https://github.com/<your-username>/gh-workflow-studio#readme"`)

### Step 5: Publish to VS Code Marketplace

Build the extension, authenticate `vsce`, and publish:

```bash
npm run build
npx vsce login <publisher>
npx vsce publish
```

> `npx vsce login <publisher>` will prompt you for the Azure DevOps PAT created in Step 2.

### Step 6: Publish to Open VSX Registry (Antigravity, Cursor, VSCodium)

1. Go to [https://open-vsx.org](https://open-vsx.org) and sign in with your **GitHub** account.
2. Complete and sign the **Eclipse Publisher Agreement** in your profile settings.
3. Generate an **Access Token** in your Open VSX profile and save it securely.
4. Create your publisher namespace once and publish:
   ```bash
   npm run build
   npx ovsx create-namespace <publisher> -p <TOKEN>
   npx ovsx publish -p <TOKEN>
   ```

### Step 7: Automated Releases via GitHub Actions

This repository includes `.github/workflows/release.yml`, which triggers on `v*` tags.

1. In your GitHub repository, go to **Settings → Secrets and variables → Actions → New repository secret**.
2. Add both secrets:
   - `VSCE_PAT`: Your Azure DevOps PAT from Step 2
   - `OVSX_PAT`: Your Open VSX Access Token from Step 6
3. Ensure `"version"` in `package.json` matches your release (e.g. `"0.1.0"`), commit your changes, and push a version tag:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
   GitHub Actions will run tests, typecheck, build, and publish to both registries automatically.

### Step 8: Security Reminder

- Never commit tokens to version control or paste them into chat conversations or issue comments.
- Rotate/revoke any token immediately in Azure DevOps or Open VSX if you suspect accidental exposure.
