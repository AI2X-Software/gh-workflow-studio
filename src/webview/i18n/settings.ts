import type { I18nModule } from '../i18n';

const dict: I18nModule = {
  en: {
    'settings.title': 'Repository Settings',
    'settings.working': 'Working...',
    'settings.confirm': 'Confirm',
    'settings.scope.repo': 'Repository (all workflows)',
    'settings.scope.env': 'Environment: {name}',

    // Tabs
    'settings.tab.secrets': 'Secrets',
    'settings.tab.variables': 'Variables',
    'settings.tab.environments': 'Environments',
    'settings.tab.rulesets': 'Rulesets',
    'settings.tab.lint': 'Missing secrets',

    // Secrets tab
    'settings.secrets.introTitle': 'What are Secrets?',
    'settings.secrets.introBody':
      'Passwords, API keys, and tokens that your workflows use. They are encrypted immediately and hidden forever after saving—even you cannot read them back.',
    'settings.secrets.scopeLabel': 'Where to store',
    'settings.secrets.scopeTip':
      'Choose Repository for all workflows, or pick an environment (like production) to restrict access.',
    'settings.secrets.scopeHelper':
      'Repository secrets are available across the whole repo; environment secrets only run during deployments to that stage.',
    'settings.secrets.count': '{count} secret(s) in {scope}',
    'settings.secrets.formTitle': 'Add or Update Secret',
    'settings.secrets.securityNote':
      'For security, secret values are sent directly to GitHub CLI and are never stored or displayed here.',
    'settings.secrets.nameLabel': 'Secret Name',
    'settings.secrets.nameTip':
      'Use uppercase letters, numbers, and underscores (for example: DEPLOY_TOKEN).',
    'settings.secrets.nameHelper':
      'Reference this in workflows as ${{ secrets.YOUR_NAME }}.',
    'settings.secrets.namePlaceholder': 'e.g. DEPLOY_TOKEN',
    'settings.secrets.valueLabel': 'Secret Value',
    'settings.secrets.valueTip':
      'The sensitive password or token. This input clears automatically after saving.',
    'settings.secrets.valueHelper':
      'Hidden for safety and never shown again once saved.',
    'settings.secrets.valuePlaceholder': 'Paste or type secret value',
    'settings.secrets.saveBtn': 'Save Secret',
    'settings.secrets.requiredError':
      'Both a secret name and a secret value are required.',
    'settings.secrets.listTitle': 'Saved Secrets',
    'settings.secrets.emptyTitle': 'No secrets in this scope yet.',
    'settings.secrets.emptyBody':
      'Add passwords or API tokens here instead of hardcoding them in workflow files.',
    'settings.secrets.emptyCta': 'Add your first secret',
    'settings.secrets.colName': 'Name',
    'settings.secrets.colScope': 'Scope',
    'settings.secrets.colUpdated': 'Updated',
    'settings.secrets.colActions': 'Actions',

    // Variables tab
    'settings.variables.introTitle': 'What are Variables?',
    'settings.variables.introBody':
      'Non-secret configuration values visible in plaintext—great for URLs, feature flags, Node versions, or region names. Never put passwords here.',
    'settings.variables.scopeLabel': 'Where to store',
    'settings.variables.scopeTip':
      'Repository variables apply everywhere; environment variables override them for a specific deploy stage.',
    'settings.variables.scopeHelper':
      'Pick Repository for shared defaults or an environment for stage-specific values.',
    'settings.variables.count': '{count} variable(s) in {scope}',
    'settings.variables.formTitle': 'Add or Update Variable',
    'settings.variables.nameLabel': 'Variable Name',
    'settings.variables.nameTip':
      'Use uppercase letters, numbers, and underscores (for example: NODE_ENV).',
    'settings.variables.nameHelper':
      'Reference this in workflows as ${{ vars.YOUR_NAME }}.',
    'settings.variables.namePlaceholder': 'e.g. NODE_ENV',
    'settings.variables.valueLabel': 'Value',
    'settings.variables.valueTip':
      'Plaintext value visible in workflow logs and settings.',
    'settings.variables.valueHelper':
      'Safe for non-sensitive settings like URLs or build targets.',
    'settings.variables.valuePlaceholder': 'Enter variable value',
    'settings.variables.saveBtn': 'Save Variable',
    'settings.variables.requiredError': 'Variable name is required.',
    'settings.variables.listTitle': 'Saved Variables',
    'settings.variables.emptyTitle': 'No variables in this scope yet.',
    'settings.variables.emptyBody':
      'Store reusable non-secret settings so you can update them without editing workflow files.',
    'settings.variables.emptyCta': 'Add your first variable',
    'settings.variables.colName': 'Name',
    'settings.variables.colValue': 'Value',
    'settings.variables.colScope': 'Scope',
    'settings.variables.colUpdated': 'Updated',
    'settings.variables.colActions': 'Actions',

    // Environments tab
    'settings.environments.introTitle': 'What are Environments?',
    'settings.environments.introBody':
      'Deployment stages like staging or production. Environments can require manual approval, wait timers, or scoped secrets before a workflow is allowed to deploy.',
    'settings.environments.formTitle': 'Create or Update Environment',
    'settings.environments.nameLabel': 'Environment Name',
    'settings.environments.nameTip':
      'Common names are staging, preview, or production.',
    'settings.environments.nameHelper':
      'Match the "environment:" name used in your deployment workflow jobs.',
    'settings.environments.namePlaceholder': 'e.g. production',
    'settings.environments.waitLabel': 'Delay Before Deploy (minutes)',
    'settings.environments.waitTip':
      'Optional pause (0–43,200 minutes) before jobs targeting this environment start.',
    'settings.environments.waitHelper':
      'Leave blank or 0 to deploy immediately without waiting.',
    'settings.environments.createBtn': 'Save Environment',
    'settings.environments.requiredError': 'Environment name is required.',
    'settings.environments.waitError':
      'Delay must be a non-negative number of minutes.',
    'settings.environments.listTitle': 'Deployment Environments',
    'settings.environments.emptyTitle': 'No environments created yet.',
    'settings.environments.emptyBody':
      'Create stages like staging or production to isolate secrets and add safety delays before deploying.',
    'settings.environments.emptyCta': 'Create an environment',
    'settings.environments.colName': 'Name',
    'settings.environments.colWait': 'Wait Timer',
    'settings.environments.colReviewers': 'Reviewers',
    'settings.environments.colProtected': 'Protected Branches Only',
    'settings.environments.colActions': 'Quick Actions',
    'settings.environments.waitMinutes': '{min} min',
    'settings.environments.yes': 'Yes',
    'settings.environments.no': 'No',
    'settings.environments.secretsBtn': 'Secrets',
    'settings.environments.variablesBtn': 'Variables',

    // Rulesets tab
    'settings.rulesets.introTitle': 'What are Rulesets?',
    'settings.rulesets.introBody':
      'Safety rules that protect important branches (like main) from accidental mistakes—such as force-pushing over history or merging code before checks pass.',
    'settings.rulesets.listTitle': 'Active Branch & Tag Rulesets',
    'settings.rulesets.newBtn': 'New Ruleset',
    'settings.rulesets.emptyTitle': 'No rulesets configured yet.',
    'settings.rulesets.emptyBody':
      'Start with a preset below to protect your main branch in one click.',
    'settings.rulesets.emptyCta': 'Start with Solo preset',
    'settings.rulesets.colName': 'Name',
    'settings.rulesets.colTarget': 'Protects',
    'settings.rulesets.colMode': 'Mode',
    'settings.rulesets.colBranches': 'Patterns',
    'settings.rulesets.colActions': 'Actions',
    'settings.rulesets.target.branch': 'Branches',
    'settings.rulesets.target.tag': 'Tags',
    'settings.rulesets.mode.active': 'Active (enforced)',
    'settings.rulesets.mode.disabled': 'Disabled',
    'settings.rulesets.mode.evaluate': 'Test mode (evaluate)',

    'settings.rulesets.createTitle': 'Create Branch Protection Ruleset',
    'settings.rulesets.editTitle': 'Edit Ruleset: {name}',
    'settings.rulesets.cancelEdit': 'Cancel Edit',
    'settings.rulesets.presetsHeading': 'Choose a starting preset',
    'settings.rulesets.preset.solo.title': 'Solo',
    'settings.rulesets.preset.solo.desc':
      'Blocks force pushes on main without requiring PR approvals from others.',
    'settings.rulesets.preset.team.title': 'Team',
    'settings.rulesets.preset.team.desc':
      'Requires 1 pull request approval and blocks force pushes on main.',
    'settings.rulesets.preset.strict.title': 'Strict',
    'settings.rulesets.preset.strict.desc':
      'Requires 2 approvals, linear commit history, and blocks force pushes.',

    'settings.rulesets.summaryText':
      'Summary: {branches} · {reviews} approval(s) · {forcePush} · {linear} · {checks} check(s)',
    'settings.rulesets.summaryForceBlocked': 'force push blocked',
    'settings.rulesets.summaryForceAllowed': 'force push allowed',
    'settings.rulesets.summaryLinearOn': 'linear history',
    'settings.rulesets.summaryLinearOff': 'any merge style',

    'settings.rulesets.customizeShow': 'Customize rules',
    'settings.rulesets.customizeHide': 'Hide advanced options',

    'settings.rulesets.nameLabel': 'Ruleset Name',
    'settings.rulesets.nameTip':
      'A clear name shown in GitHub repository settings (for example: Protect main).',
    'settings.rulesets.nameHelper':
      'Pick a name that explains which branch or workflow this rule protects.',
    'settings.rulesets.namePlaceholder': 'e.g. Protect main',

    'settings.rulesets.targetLabel': 'What to protect',
    'settings.rulesets.targetTip':
      'Branches protect code lines like main; Tags protect release labels like v1.0.',
    'settings.rulesets.targetHelper':
      'Most projects choose Branches to protect main or release branches.',

    'settings.rulesets.modeLabel': 'Rule status',
    'settings.rulesets.modeTip':
      'Active enforces rules immediately; Test mode logs what would happen without blocking.',
    'settings.rulesets.modeHelper':
      'Use Active to enforce protection, or Test mode to preview impact safely.',

    'settings.rulesets.branchesLabel': 'Branches or tags to protect',
    'settings.rulesets.branchesTip':
      'Comma-separated patterns such as refs/heads/main or ~DEFAULT_BRANCH.',
    'settings.rulesets.branchesHelper':
      'Separate multiple patterns with commas (e.g. refs/heads/main, ~DEFAULT_BRANCH).',
    'settings.rulesets.branchesPlaceholder': 'e.g. refs/heads/main, ~DEFAULT_BRANCH',

    'settings.rulesets.reviewsLabel': 'Require pull request before merging (approvals needed)',
    'settings.rulesets.reviewsTip':
      'How many teammates must approve a pull request before it can merge (0 = no PR review required).',
    'settings.rulesets.reviewsHelper':
      'Set to 0 for solo work, 1 for small teams, or 2+ for critical repositories.',

    'settings.rulesets.safetyLabel': 'Branch safety options',
    'settings.rulesets.safetyTip':
      'Extra guardrails that prevent accidental history loss or messy merge commits.',
    'settings.rulesets.safetyHelper':
      'Recommended: keep "Block force push" enabled on shared branches.',
    'settings.rulesets.blockForcePush': 'Block force push',
    'settings.rulesets.blockForcePushTip':
      'Prevents rewriting or overwriting existing commits on the protected branch.',
    'settings.rulesets.linearHistory': 'Keep history linear',
    'settings.rulesets.linearHistoryTip':
      'Requires squash or rebase merges so branch history stays clean and easy to follow.',

    'settings.rulesets.checksLabel': 'Checks that must pass before merge',
    'settings.rulesets.checksTip':
      'Select workflow jobs from this repository or type custom check names that must succeed.',
    'settings.rulesets.checksHelper':
      'Merges are blocked until every selected check finishes with a passing status.',
    'settings.rulesets.noDiscoveredChecks':
      'No workflow job names found yet. Add a check name manually below.',
    'settings.rulesets.manualCheckPlaceholder':
      'Type a check name (e.g. build or ci / test)',
    'settings.rulesets.addCheckBtn': 'Add Check',
    'settings.rulesets.createBtn': 'Create Ruleset',
    'settings.rulesets.updateBtn': 'Update Ruleset',
    'settings.rulesets.requiredError': 'Ruleset name is required.',

    // Missing secrets (lint) tab
    'settings.lint.introTitle': 'What is Missing Secrets?',
    'settings.lint.introBody':
      'Scans your workflow files in .github/workflows for secrets you forgot to add on GitHub. Built-in GITHUB_TOKEN is automatically ignored.',
    'settings.lint.cardTitle': 'Missing Secret References',
    'settings.lint.emptyBanner':
      'All set! Every secret used in your workflows is already configured.',
    'settings.lint.emptyCta': 'Go to Secrets',
    'settings.lint.colWorkflow': 'Workflow File',
    'settings.lint.colSecret': 'Missing Secret',
    'settings.lint.colAction': 'Quick Fix',
    'settings.lint.fixBtn': 'Fix: Add secret',
  },
  tr: {
    'settings.title': 'Depo Ayarları',
    'settings.working': 'İşleniyor...',
    'settings.confirm': 'Onayla',
    'settings.scope.repo': 'Depo geneli (tüm iş akışları)',
    'settings.scope.env': 'Ortam: {name}',

    // Tabs
    'settings.tab.secrets': 'Gizli Anahtarlar',
    'settings.tab.variables': 'Değişkenler',
    'settings.tab.environments': 'Ortamlar',
    'settings.tab.rulesets': 'Kural Setleri',
    'settings.tab.lint': 'Eksik gizli anahtarlar',

    // Secrets tab
    'settings.secrets.introTitle': 'Gizli Anahtarlar (Secrets) nedir?',
    'settings.secrets.introBody':
      'İş akışlarınızın kullandığı parola, API anahtarı ve token değerleridir. Kaydedildikten hemen sonra şifrelenir ve bir daha asla görüntülenemez.',
    'settings.secrets.scopeLabel': 'Kapsam',
    'settings.secrets.scopeTip':
      'Tüm iş akışları için Depo genelini, yalnızca belirli dağıtım aşaması için bir ortamı seçin.',
    'settings.secrets.scopeHelper':
      'Depo gizli anahtarları tüm iş akışlarında, ortam gizli anahtarları yalnızca o ortamdaki dağıtımlarda kullanılır.',
    'settings.secrets.count': '{scope} içinde {count} gizli anahtar',
    'settings.secrets.formTitle': 'Gizli Anahtar Ekle veya Güncelle',
    'settings.secrets.securityNote':
      'Güvenlik için değerler doğrudan GitHub CLI üzerinden iletilir; burada saklanmaz veya gösterilmez.',
    'settings.secrets.nameLabel': 'Gizli Anahtar Adı',
    'settings.secrets.nameTip':
      'Büyük harf, rakam ve alt çizgi kullanın (örneğin: DEPLOY_TOKEN).',
    'settings.secrets.nameHelper':
      'İş akışlarında ${{ secrets.ADINIZ }} şeklinde kullanılır.',
    'settings.secrets.namePlaceholder': 'örn. DEPLOY_TOKEN',
    'settings.secrets.valueLabel': 'Gizli Değer',
    'settings.secrets.valueTip':
      'Hassas parola veya token değeri. Kaydedildikten sonra alan otomatik temizlenir.',
    'settings.secrets.valueHelper':
      'Güvenlik nedeniyle gizlenir ve kaydedildikten sonra tekrar gösterilmez.',
    'settings.secrets.valuePlaceholder': 'Değeri yapıştırın veya yazın',
    'settings.secrets.saveBtn': 'Gizli Anahtarı Kaydet',
    'settings.secrets.requiredError':
      'Hem gizli anahtar adı hem de değeri zorunludur.',
    'settings.secrets.listTitle': 'Kayıtlı Gizli Anahtarlar',
    'settings.secrets.emptyTitle': 'Bu kapsamda henüz gizli anahtar yok.',
    'settings.secrets.emptyBody':
      'Parola veya API anahtarlarını iş akışı dosyalarına yazmak yerine burada güvenle saklayın.',
    'settings.secrets.emptyCta': 'İlk gizli anahtarı ekle',
    'settings.secrets.colName': 'Ad',
    'settings.secrets.colScope': 'Kapsam',
    'settings.secrets.colUpdated': 'Güncelleme',
    'settings.secrets.colActions': 'İşlemler',

    // Variables tab
    'settings.variables.introTitle': 'Değişkenler (Variables) nedir?',
    'settings.variables.introBody':
      'Düz metin olarak okunabilen gizli olmayan yapılandırma değerleridir—URL, özellik bayrağı veya sürüm numarası için idealdir. Parola eklemeyin.',
    'settings.variables.scopeLabel': 'Kapsam',
    'settings.variables.scopeTip':
      'Depo değişkenleri her yerde geçerlidir; ortam değişkenleri yalnızca ilgili dağıtım aşamasında geçerlidir.',
    'settings.variables.scopeHelper':
      'Ortak ayarlar için Depo genelini, aşamaya özel ayarlar için bir ortamı seçin.',
    'settings.variables.count': '{scope} içinde {count} değişken',
    'settings.variables.formTitle': 'Değişken Ekle veya Güncelle',
    'settings.variables.nameLabel': 'Değişken Adı',
    'settings.variables.nameTip':
      'Büyük harf, rakam ve alt çizgi kullanın (örneğin: NODE_ENV).',
    'settings.variables.nameHelper':
      'İş akışlarında ${{ vars.ADINIZ }} şeklinde kullanılır.',
    'settings.variables.namePlaceholder': 'örn. NODE_ENV',
    'settings.variables.valueLabel': 'Değer',
    'settings.variables.valueTip':
      'İş akışı günlüklerinde ve ayarlarda düz metin olarak görünen değer.',
    'settings.variables.valueHelper':
      'URL veya derleme hedefi gibi gizli olmayan ayarlar için uygundur.',
    'settings.variables.valuePlaceholder': 'Değişken değerini girin',
    'settings.variables.saveBtn': 'Değişkeni Kaydet',
    'settings.variables.requiredError': 'Değişken adı zorunludur.',
    'settings.variables.listTitle': 'Kayıtlı Değişkenler',
    'settings.variables.emptyTitle': 'Bu kapsamda henüz değişken yok.',
    'settings.variables.emptyBody':
      'İş akışı dosyalarını değiştirmeden güncelleyebileceğiniz ayarları burada saklayın.',
    'settings.variables.emptyCta': 'İlk değişkeni ekle',
    'settings.variables.colName': 'Ad',
    'settings.variables.colValue': 'Değer',
    'settings.variables.colScope': 'Kapsam',
    'settings.variables.colUpdated': 'Güncelleme',
    'settings.variables.colActions': 'İşlemler',

    // Environments tab
    'settings.environments.introTitle': 'Ortamlar (Environments) nedir?',
    'settings.environments.introBody':
      'staging veya production gibi dağıtım aşamalarıdır. Dağıtım öncesinde manuel onay, bekleme süresi veya ortama özel gizli anahtarlar isteyebilir.',
    'settings.environments.formTitle': 'Ortam Oluştur veya Güncelle',
    'settings.environments.nameLabel': 'Ortam Adı',
    'settings.environments.nameTip':
      'Yaygın kullanılan adlar: staging, preview veya production.',
    'settings.environments.nameHelper':
      'Dağıtım işlerinizdeki "environment:" adıyla birebir eşleşmelidir.',
    'settings.environments.namePlaceholder': 'örn. production',
    'settings.environments.waitLabel': 'Dağıtım Öncesi Bekleme (dakika)',
    'settings.environments.waitTip':
      'Bu ortama dağıtım başlamadan önce isteğe bağlı bekleme süresi (0–43.200 dk).',
    'settings.environments.waitHelper':
      'Beklemeden hemen dağıtım yapmak için boş bırakın veya 0 girin.',
    'settings.environments.createBtn': 'Ortamı Kaydet',
    'settings.environments.requiredError': 'Ortam adı zorunludur.',
    'settings.environments.waitError':
      'Bekleme süresi negatif olmayan bir dakika sayısı olmalıdır.',
    'settings.environments.listTitle': 'Dağıtım Ortamları',
    'settings.environments.emptyTitle': 'Henüz ortam oluşturulmadı.',
    'settings.environments.emptyBody':
      'Gizli anahtarları ayırmak ve dağıtım öncesi güvenlik gecikmesi eklemek için staging veya production gibi aşamalar oluşturun.',
    'settings.environments.emptyCta': 'Ortam oluştur',
    'settings.environments.colName': 'Ad',
    'settings.environments.colWait': 'Bekleme Süresi',
    'settings.environments.colReviewers': 'Onaylayıcılar',
    'settings.environments.colProtected': 'Yalnızca Korumalı Dallar',
    'settings.environments.colActions': 'Hızlı İşlemler',
    'settings.environments.waitMinutes': '{min} dk',
    'settings.environments.yes': 'Evet',
    'settings.environments.no': 'Hayır',
    'settings.environments.secretsBtn': 'Gizli Anahtarlar',
    'settings.environments.variablesBtn': 'Değişkenler',

    // Rulesets tab
    'settings.rulesets.introTitle': 'Kural Setleri (Rulesets) nedir?',
    'settings.rulesets.introBody':
      'main gibi önemli dalları yanlışlıkla yapılan işlemlerden (zorla gönderme / force push veya kontroller geçmeden birleştirme gibi) koruyan güvenlik kurallarıdır.',
    'settings.rulesets.listTitle': 'Kayıtlı Dal ve Etiket Kuralları',
    'settings.rulesets.newBtn': 'Yeni Kural Seti',
    'settings.rulesets.emptyTitle': 'Henüz kural seti yapılandırılmadı.',
    'settings.rulesets.emptyBody':
      'Ana dalınızı tek tıklamayla korumak için aşağıdaki hazır şablonlardan birini seçin.',
    'settings.rulesets.emptyCta': 'Solo şablonuyla başla',
    'settings.rulesets.colName': 'Ad',
    'settings.rulesets.colTarget': 'Hedef',
    'settings.rulesets.colMode': 'Durum',
    'settings.rulesets.colBranches': 'Desenler',
    'settings.rulesets.colActions': 'İşlemler',
    'settings.rulesets.target.branch': 'Dallar',
    'settings.rulesets.target.tag': 'Etiketler',
    'settings.rulesets.mode.active': 'Etkin (zorunlu)',
    'settings.rulesets.mode.disabled': 'Devre dışı',
    'settings.rulesets.mode.evaluate': 'Test modu (değerlendirme)',

    'settings.rulesets.createTitle': 'Dal Koruma Kural Seti Oluştur',
    'settings.rulesets.editTitle': 'Kural Setini Düzenle: {name}',
    'settings.rulesets.cancelEdit': 'Düzenlemeyi İptal Et',
    'settings.rulesets.presetsHeading': 'Bir başlangıç şablonu seçin',
    'settings.rulesets.preset.solo.title': 'Solo',
    'settings.rulesets.preset.solo.desc':
      'Başkasından PR onayı istemeden main dalında zorla göndermeyi (force push) engeller.',
    'settings.rulesets.preset.team.title': 'Ekip (Team)',
    'settings.rulesets.preset.team.desc':
      '1 pull request onayı zorunlu kılar ve main dalında zorla göndermeyi engeller.',
    'settings.rulesets.preset.strict.title': 'Sıkı (Strict)',
    'settings.rulesets.preset.strict.desc':
      '2 onay, doğrusal geçmiş gerektirir ve zorla göndermeyi engeller.',

    'settings.rulesets.summaryText':
      'Özet: {branches} · {reviews} onay · {forcePush} · {linear} · {checks} kontrol',
    'settings.rulesets.summaryForceBlocked': 'force push engelli',
    'settings.rulesets.summaryForceAllowed': 'force push serbest',
    'settings.rulesets.summaryLinearOn': 'doğrusal geçmiş',
    'settings.rulesets.summaryLinearOff': 'tüm birleştirme türleri',

    'settings.rulesets.customizeShow': 'Kuralları özelleştir',
    'settings.rulesets.customizeHide': 'Gelişmiş seçenekleri gizle',

    'settings.rulesets.nameLabel': 'Kural Seti Adı',
    'settings.rulesets.nameTip':
      'GitHub depo ayarlarında görünecek açıklayıcı bir ad (örneğin: Protect main).',
    'settings.rulesets.nameHelper':
      'Hangi dalı veya süreci koruduğunu anlatan kısa bir ad girin.',
    'settings.rulesets.namePlaceholder': 'örn. Protect main',

    'settings.rulesets.targetLabel': 'Korunacak öğe',
    'settings.rulesets.targetTip':
      'Dallar main gibi kod hatlarını, Etiketler v1.0 gibi sürüm etiketlerini korur.',
    'settings.rulesets.targetHelper':
      'Çoğu proje main veya sürüm dallarını korumak için Dallar seçeneğini kullanır.',

    'settings.rulesets.modeLabel': 'Kural modu',
    'settings.rulesets.modeTip':
      'Etkin modu kuralları uygular; Test modu engellemeden ne olacağını gözlemler.',
    'settings.rulesets.modeHelper':
      'Korumayı uygulamak için Etkin, denemek için Test modunu seçin.',

    'settings.rulesets.branchesLabel': 'Korunacak dal veya etiket desenleri',
    'settings.rulesets.branchesTip':
      'Virgülle ayrılmış desenler: refs/heads/main veya ~DEFAULT_BRANCH.',
    'settings.rulesets.branchesHelper':
      'Birden fazla deseni virgülle ayırın (örn. refs/heads/main, ~DEFAULT_BRANCH).',
    'settings.rulesets.branchesPlaceholder': 'örn. refs/heads/main, ~DEFAULT_BRANCH',

    'settings.rulesets.reviewsLabel': 'Birleştirmeden önce pull request iste (gereken onay sayısı)',
    'settings.rulesets.reviewsTip':
      'Bir pull request birleştirilmeden önce kaç ekip üyesinin onaylaması gerektiğini belirler (0 = PR onayı gerekmez).',
    'settings.rulesets.reviewsHelper':
      'Tek başınıza çalışıyorsanız 0, küçük ekipler için 1, kritik depolar için 2+ seçin.',

    'settings.rulesets.safetyLabel': 'Dal güvenlik seçenekleri',
    'settings.rulesets.safetyTip':
      'Yanlışlıkla geçmiş kaybını veya karmaşık birleştirme kayıtlarını önleyen ek korumalar.',
    'settings.rulesets.safetyHelper':
      'Önerilen: Paylaşılan dallarda "Zorla göndermeyi engelle" seçeneğini açık tutun.',
    'settings.rulesets.blockForcePush': 'Zorla göndermeyi (force push) engelle',
    'settings.rulesets.blockForcePushTip':
      'Korunan daldaki mevcut kayıtların üzerine yazılmasını veya geçmişin değiştirilmesini engeller.',
    'settings.rulesets.linearHistory': 'Geçmişi doğrusal tut',
    'settings.rulesets.linearHistoryTip':
      'Dal geçmişinin temiz kalması için squash veya rebase birleştirmeyi zorunlu kılar.',

    'settings.rulesets.checksLabel': 'Birleştirmeden önce geçmesi gereken kontroller',
    'settings.rulesets.checksTip':
      'Bu depodaki iş akışı işlerini seçin veya başarılı olması gereken kontrol adlarını ekleyin.',
    'settings.rulesets.checksHelper':
      'Seçilen tüm kontroller başarılı olmadan birleştirme engellenir.',
    'settings.rulesets.noDiscoveredChecks':
      'Henüz keşfedilen iş akışı işi yok. Aşağıdan manuel kontrol adı ekleyebilirsiniz.',
    'settings.rulesets.manualCheckPlaceholder':
      'Kontrol adı yazın (örn. build veya ci / test)',
    'settings.rulesets.addCheckBtn': 'Kontrol Ekle',
    'settings.rulesets.createBtn': 'Kural Setini Oluştur',
    'settings.rulesets.updateBtn': 'Kural Setini Güncelle',
    'settings.rulesets.requiredError': 'Kural seti adı zorunludur.',

    // Missing secrets (lint) tab
    'settings.lint.introTitle': 'Eksik Gizli Anahtarlar nedir?',
    'settings.lint.introBody':
      '.github/workflows klasöründeki iş akışı dosyalarını tarayarak GitHub üzerinde henüz eklenmemiş gizli anahtarları bulur. Yerleşik GITHUB_TOKEN otomatik olarak yoksayılır.',
    'settings.lint.cardTitle': 'Eksik Gizli Anahtar Referansları',
    'settings.lint.emptyBanner':
      'Her şey tamam! İş akışlarınızda kullanılan tüm gizli anahtarlar tanımlanmış.',
    'settings.lint.emptyCta': 'Gizli Anahtarlara Git',
    'settings.lint.colWorkflow': 'İş Akışı Dosyası',
    'settings.lint.colSecret': 'Eksik Gizli Anahtar',
    'settings.lint.colAction': 'Hızlı Çözüm',
    'settings.lint.fixBtn': 'Düzelt: Gizli anahtar ekle',
  },
};

export default dict;
