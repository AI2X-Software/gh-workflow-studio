import type { I18nModule } from '../i18n';

const dict: I18nModule = {
  en: {
    'dashboard.title': 'Workflow Studio for GitHub',
    'dashboard.subtitleOverview':
      'Guided setup, repository health, workflows, and recent runs',
    'dashboard.subtitleUpdated': 'Last updated: {time}',
    'dashboard.refreshing': 'Refreshing...',
    'dashboard.loading': 'Loading dashboard status...',

    // Get Started card
    'dashboard.getStarted.title': 'Get Started with Guided Wizards',
    'dashboard.getStarted.subtitle':
      'Choose a goal below and the step-by-step wizard will generate safe, ready-to-use configuration for you.',
    'dashboard.getStarted.ci.title': 'Set up CI (Tests & Build)',
    'dashboard.getStarted.ci.desc':
      'Automatically run tests, linting, and builds on every push and pull request.',
    'dashboard.getStarted.cd.title': 'Set up CD (Deploy & Release)',
    'dashboard.getStarted.cd.desc':
      'Publish releases, container images, or deploy to staging and production.',
    'dashboard.getStarted.agentic.title': 'Create AI Workflow',
    'dashboard.getStarted.agentic.desc':
      'Build an AI-powered GitHub Agentic Workflow for triage, reviews, or docs.',
    'dashboard.getStarted.protection.title': 'Protect Branches',
    'dashboard.getStarted.protection.desc':
      'Guard main against accidental force pushes and require checks before merging.',

    // Setup Checklist card
    'dashboard.checklist.title': 'Setup Checklist',
    'dashboard.checklist.progress': '{done} of {total} core checks ready',
    'dashboard.checklist.gh.label': 'GitHub CLI (gh) installed',
    'dashboard.checklist.gh.ok': 'Installed',
    'dashboard.checklist.gh.missing': 'Missing',
    'dashboard.checklist.gh.hint':
      'Install GitHub CLI from https://cli.github.com and reload VS Code.',
    'dashboard.checklist.auth.label': 'Logged in to GitHub',
    'dashboard.checklist.auth.ok': 'Signed in',
    'dashboard.checklist.auth.missing': 'Sign in needed',
    'dashboard.checklist.auth.hint':
      'Run "gh auth login" in your terminal to connect your GitHub account.',
    'dashboard.checklist.ci.label': 'CI workflow configured',
    'dashboard.checklist.ci.ok': 'Configured',
    'dashboard.checklist.ci.missing': 'Not set up',
    'dashboard.checklist.ci.cta': 'Set up CI',
    'dashboard.checklist.cd.label': 'CD / deploy workflow configured',
    'dashboard.checklist.cd.ok': 'Configured',
    'dashboard.checklist.cd.missing': 'Not detected',
    'dashboard.checklist.cd.cta': 'Set up CD',
    'dashboard.checklist.agentic.label': 'AI agentic workflow (optional bonus)',
    'dashboard.checklist.agentic.ok': 'Configured',
    'dashboard.checklist.agentic.missing': 'Optional bonus',
    'dashboard.checklist.agentic.cta': 'Create AI Workflow',
    'dashboard.checklist.protection.label': 'Branch protection rules',
    'dashboard.checklist.protection.status': 'Review recommended',
    'dashboard.checklist.protection.hint':
      'Branch protection status is managed on GitHub—review or configure rules in one click.',
    'dashboard.checklist.protection.cta': 'Review / Setup',
    'dashboard.checklist.protection.rulesets': 'Open Rulesets',

    // Tool & Repository Status card
    'dashboard.tools.title': 'Tool & Repository Status',
    'dashboard.tools.ghLabel': 'GitHub CLI (gh):',
    'dashboard.tools.ghInstalled': 'Installed',
    'dashboard.tools.ghMissing': 'Missing',
    'dashboard.tools.ghHint':
      'Install GitHub CLI from https://cli.github.com and restart VS Code.',
    'dashboard.tools.authLabel': 'GitHub Auth:',
    'dashboard.tools.authOk': 'Authenticated',
    'dashboard.tools.authMissing': 'Not authenticated',
    'dashboard.tools.authHint': 'Authenticate with GitHub CLI:',
    'dashboard.tools.awLabel': 'Agentic Extension (gh-aw):',
    'dashboard.tools.awInstalled': 'Installed',
    'dashboard.tools.awMissing': 'Optional · Missing',
    'dashboard.tools.awHint':
      'Install the gh-aw extension to compile & audit agentic workflows:',
    'dashboard.tools.repoLabel': 'Repository:',
    'dashboard.tools.repoNotDetected': 'Not detected',
    'dashboard.tools.repoNoWorkspace': 'No workspace',
    'dashboard.tools.repoHintWorkspace':
      'Open a folder linked to a GitHub remote to enable repository queries.',
    'dashboard.tools.repoHintNoWorkspace':
      'Open a workspace folder to manage workflows.',

    // Workflow Summary card
    'dashboard.summary.title': 'Workflow Summary',
    'dashboard.summary.total': 'Total Workflows',
    'dashboard.summary.actions': 'Actions (.yml / .yaml)',
    'dashboard.summary.agentic': 'Agentic (.md)',
    'dashboard.summary.lockStatus': 'Agentic Lock Status',
    'dashboard.summary.lockSub': '{compiled} compiled · {uncompiled} uncompiled',
    'dashboard.summary.emptyTitle': 'No workflows found in this workspace yet.',
    'dashboard.summary.emptyBody':
      'Start with a guided wizard to create your first CI, CD, or AI workflow.',
    'dashboard.summary.emptyCtaWizard': 'Launch CI Wizard',
    'dashboard.summary.emptyCtaNew': 'New Blank Workflow',

    // Quick Actions card
    'dashboard.actions.title': 'Quick Actions',
    'dashboard.actions.newWorkflow': 'New Actions Workflow',
    'dashboard.actions.newAgentic': 'New Agentic Workflow',
    'dashboard.actions.compileAgentic': 'Compile Agentic',
    'dashboard.actions.agenticStatus': 'Agentic Status',
    'dashboard.actions.manageSecrets': 'Manage Secrets',
    'dashboard.actions.manageRulesets': 'Manage Rulesets',
    'dashboard.actions.openSettings': 'Open Settings',

    // Recent Runs card
    'dashboard.runs.title': 'Recent Runs (Last 10)',
    'dashboard.runs.statTotal': 'Total: {count}',
    'dashboard.runs.statSuccess': 'Success: {count}',
    'dashboard.runs.statFailure': 'Failure: {count}',
    'dashboard.runs.statActive': 'Active: {count}',
    'dashboard.runs.emptyFallback':
      'No recent workflow runs found for this repository yet.',
    'dashboard.runs.emptyHint':
      'Once you push a workflow or trigger one manually, run results will appear here.',
    'dashboard.runs.ctaRun': 'Run a Workflow',
    'dashboard.runs.ctaSetupCi': 'Set up CI Workflow',
    'dashboard.runs.colWorkflow': 'Workflow',
    'dashboard.runs.colBranch': 'Branch',
    'dashboard.runs.colStatus': 'Status / Conclusion',
    'dashboard.runs.colCreated': 'Created',
    'dashboard.runs.badge.success': 'success',
    'dashboard.runs.badge.failure': 'failure',
    'dashboard.runs.badge.timed_out': 'timed out',
    'dashboard.runs.badge.startup_failure': 'startup failure',
    'dashboard.runs.badge.action_required': 'action required',
    'dashboard.runs.badge.cancelled': 'cancelled',
    'dashboard.runs.badge.skipped': 'skipped',
    'dashboard.runs.badge.neutral': 'neutral',
    'dashboard.runs.badge.unknown': 'unknown',
  },
  tr: {
    'dashboard.title': 'Workflow Studio for GitHub',
    'dashboard.subtitleOverview':
      'Rehberli kurulum, depo durumu, iş akışları ve son çalıştırmalar',
    'dashboard.subtitleUpdated': 'Son güncelleme: {time}',
    'dashboard.refreshing': 'Yenileniyor...',
    'dashboard.loading': 'Kontrol paneli durumu yükleniyor...',

    // Get Started card
    'dashboard.getStarted.title': 'Rehberli Sihirbazlarla Başlayın',
    'dashboard.getStarted.subtitle':
      'Aşağıdan bir hedef seçin; adım adım sihirbaz sizin için güvenli ve kullanıma hazır yapılandırma oluştursun.',
    'dashboard.getStarted.ci.title': 'CI Kur (Test ve Derleme)',
    'dashboard.getStarted.ci.desc':
      'Her push ve pull request işleminde testleri, kod kontrolünü ve derlemeyi otomatik çalıştırın.',
    'dashboard.getStarted.cd.title': 'CD Kur (Dağıtım ve Sürüm)',
    'dashboard.getStarted.cd.desc':
      'Sürümler yayınlayın, konteyner imajları oluşturun veya staging/production ortamlarına dağıtın.',
    'dashboard.getStarted.agentic.title': 'Yapay Zekâ İş Akışı Oluştur',
    'dashboard.getStarted.agentic.desc':
      'Triaj, inceleme veya dokümantasyon için GitHub Agentic Workflow oluşturun.',
    'dashboard.getStarted.protection.title': 'Dalları Koru',
    'dashboard.getStarted.protection.desc':
      'main dalını yanlışlıkla force push yapılmasından koruyun ve birleştirme öncesi kontroller zorunlu kılın.',

    // Setup Checklist card
    'dashboard.checklist.title': 'Kurulum Kontrol Listesi',
    'dashboard.checklist.progress': '{total} temel adımdan {done} tanesi hazır',
    'dashboard.checklist.gh.label': 'GitHub CLI (gh) kurulu',
    'dashboard.checklist.gh.ok': 'Kurulu',
    'dashboard.checklist.gh.missing': 'Eksik',
    'dashboard.checklist.gh.hint':
      'https://cli.github.com adresinden GitHub CLI kurun ve VS Code penceresini yeniden yükleyin.',
    'dashboard.checklist.auth.label': 'GitHub hesabına giriş yapıldı',
    'dashboard.checklist.auth.ok': 'Giriş yapıldı',
    'dashboard.checklist.auth.missing': 'Giriş gerekli',
    'dashboard.checklist.auth.hint':
      'GitHub hesabınızı bağlamak için terminalde "gh auth login" komutunu çalıştırın.',
    'dashboard.checklist.ci.label': 'CI iş akışı yapılandırıldı',
    'dashboard.checklist.ci.ok': 'Yapılandırıldı',
    'dashboard.checklist.ci.missing': 'Kurulmadı',
    'dashboard.checklist.ci.cta': 'CI Kur',
    'dashboard.checklist.cd.label': 'CD / dağıtım iş akışı yapılandırıldı',
    'dashboard.checklist.cd.ok': 'Yapılandırıldı',
    'dashboard.checklist.cd.missing': 'Algılanmadı',
    'dashboard.checklist.cd.cta': 'CD Kur',
    'dashboard.checklist.agentic.label':
      'Yapay zekâ iş akışı (isteğe bağlı bonus)',
    'dashboard.checklist.agentic.ok': 'Yapılandırıldı',
    'dashboard.checklist.agentic.missing': 'İsteğe bağlı bonus',
    'dashboard.checklist.agentic.cta': 'Yapay Zekâ İş Akışı Oluştur',
    'dashboard.checklist.protection.label': 'Dal koruma kuralları',
    'dashboard.checklist.protection.status': 'İnceleme önerilir',
    'dashboard.checklist.protection.hint':
      'Dal koruma durumu GitHub üzerinde yönetilir; kuralları tek tıkla inceleyin veya kurun.',
    'dashboard.checklist.protection.cta': 'İncele / Kur',
    'dashboard.checklist.protection.rulesets': 'Kural Setlerini Aç',

    // Tool & Repository Status card
    'dashboard.tools.title': 'Araç ve Depo Durumu',
    'dashboard.tools.ghLabel': 'GitHub CLI (gh):',
    'dashboard.tools.ghInstalled': 'Kurulu',
    'dashboard.tools.ghMissing': 'Eksik',
    'dashboard.tools.ghHint':
      'https://cli.github.com adresinden GitHub CLI kurun ve VS Code uygulamasını yeniden başlatın.',
    'dashboard.tools.authLabel': 'GitHub Oturumu:',
    'dashboard.tools.authOk': 'Doğrulandı',
    'dashboard.tools.authMissing': 'Giriş yapılmadı',
    'dashboard.tools.authHint': 'GitHub CLI ile oturum açın:',
    'dashboard.tools.awLabel': 'Agentic Eklentisi (gh-aw):',
    'dashboard.tools.awInstalled': 'Kurulu',
    'dashboard.tools.awMissing': 'İsteğe bağlı · Eksik',
    'dashboard.tools.awHint':
      'Agentic iş akışlarını derlemek ve denetlemek için gh-aw eklentisini kurun:',
    'dashboard.tools.repoLabel': 'Depo:',
    'dashboard.tools.repoNotDetected': 'Algılanmadı',
    'dashboard.tools.repoNoWorkspace': 'Çalışma alanı yok',
    'dashboard.tools.repoHintWorkspace':
      'Depo sorgularını etkinleştirmek için GitHub uzak deposuna bağlı bir klasör açın.',
    'dashboard.tools.repoHintNoWorkspace':
      'İş akışlarını yönetmek için bir çalışma alanı klasörü açın.',

    // Workflow Summary card
    'dashboard.summary.title': 'İş Akışı Özeti',
    'dashboard.summary.total': 'Toplam İş Akışı',
    'dashboard.summary.actions': 'Actions (.yml / .yaml)',
    'dashboard.summary.agentic': 'Agentic (.md)',
    'dashboard.summary.lockStatus': 'Agentic Kilit Durumu',
    'dashboard.summary.lockSub': '{compiled} derlenmiş · {uncompiled} derlenmemiş',
    'dashboard.summary.emptyTitle':
      'Bu çalışma alanında henüz iş akışı bulunamadı.',
    'dashboard.summary.emptyBody':
      'İlk CI, CD veya yapay zekâ iş akışınızı oluşturmak için rehberli sihirbazı başlatın.',
    'dashboard.summary.emptyCtaWizard': 'CI Sihirbazını Başlat',
    'dashboard.summary.emptyCtaNew': 'Yeni Boş İş Akışı',

    // Quick Actions card
    'dashboard.actions.title': 'Hızlı İşlemler',
    'dashboard.actions.newWorkflow': 'Yeni Actions İş Akışı',
    'dashboard.actions.newAgentic': 'Yeni Agentic İş Akışı',
    'dashboard.actions.compileAgentic': 'Agentic Derle',
    'dashboard.actions.agenticStatus': 'Agentic Durumu',
    'dashboard.actions.manageSecrets': 'Gizli Anahtarları Yönet',
    'dashboard.actions.manageRulesets': 'Kural Setlerini Yönet',
    'dashboard.actions.openSettings': 'Ayarları Aç',

    // Recent Runs card
    'dashboard.runs.title': 'Son Çalıştırmalar (Son 10)',
    'dashboard.runs.statTotal': 'Toplam: {count}',
    'dashboard.runs.statSuccess': 'Başarılı: {count}',
    'dashboard.runs.statFailure': 'Başarısız: {count}',
    'dashboard.runs.statActive': 'Aktif: {count}',
    'dashboard.runs.emptyFallback':
      'Bu depo için henüz son iş akışı çalıştırması bulunamadı.',
    'dashboard.runs.emptyHint':
      'Bir iş akışı gönderdiğinizde veya elle tetiklediğinizde çalıştırma sonuçları burada görünür.',
    'dashboard.runs.ctaRun': 'İş Akışı Çalıştır',
    'dashboard.runs.ctaSetupCi': 'CI İş Akışı Kur',
    'dashboard.runs.colWorkflow': 'İş Akışı',
    'dashboard.runs.colBranch': 'Dal',
    'dashboard.runs.colStatus': 'Durum / Sonuç',
    'dashboard.runs.colCreated': 'Oluşturulma',
    'dashboard.runs.badge.success': 'başarılı',
    'dashboard.runs.badge.failure': 'başarısız',
    'dashboard.runs.badge.timed_out': 'zaman aşımı',
    'dashboard.runs.badge.startup_failure': 'başlatma hatası',
    'dashboard.runs.badge.action_required': 'onay gerekli',
    'dashboard.runs.badge.cancelled': 'iptal edildi',
    'dashboard.runs.badge.skipped': 'atlandı',
    'dashboard.runs.badge.neutral': 'nötr',
    'dashboard.runs.badge.unknown': 'bilinmiyor',
  },
};

export default dict;
