import { stringify } from 'yaml';
import type { RulesetItem } from '../../core/types';
import { AGENTIC_TEMPLATES, serializeAgentic, type AgenticModel } from '../agentic/agenticModel';
import type {
  AgenticEngine,
  AgenticWizardOptions,
  CDOptions,
  CDTarget,
  CIOptions,
  GeneratedResult,
  ProjectLanguage,
  ProtectionPresetId,
  ProtectionWizardOptions,
  RequiredSecretSpec,
} from './types';

function sanitizeWorkflowFileName(raw: string | undefined, fallback: string, ext: '.yml' | '.md'): string {
  const base = (raw ?? '')
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]/g, '-');

  if (!base || base === '.' || base === '..') {
    return fallback;
  }

  if (ext === '.yml') {
    if (/\.ya?ml$/i.test(base)) {
      return base;
    }
    return `${base.replace(/\.[^.]+$/, '')}.yml`;
  }

  if (/\.md$/i.test(base)) {
    return base;
  }
  return `${base.replace(/\.[^.]+$/, '')}.md`;
}

function serializeYaml(doc: Record<string, unknown>): string {
  return stringify(doc, { lineWidth: 0 });
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface LanguageSpec {
  label: string;
  matrixKey?: string;
  defaultVersions: string[];
  setupStep?: (versionExpr: string, caching: boolean) => Record<string, unknown>[];
  steps: {
    install: Record<string, unknown>[];
    lint: Record<string, unknown>[];
    test: Record<string, unknown>[];
    coverage: Record<string, unknown>[];
    build: Record<string, unknown>[];
  };
}

const LANGUAGE_SPECS: Record<ProjectLanguage, LanguageSpec> = {
  node: {
    label: 'Node.js',
    matrixKey: 'node-version',
    defaultVersions: ['20'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Node.js',
        uses: 'actions/setup-node@v4',
        with: {
          'node-version': versionExpr,
          ...(caching ? { cache: 'npm' } : {}),
        },
      },
    ],
    steps: {
      install: [{ name: 'Install dependencies', run: 'npm ci' }],
      lint: [{ name: 'Run linter', run: 'npm run lint --if-present' }],
      test: [{ name: 'Run tests', run: 'npm test' }],
      coverage: [{ name: 'Run tests with coverage', run: 'npm test -- --coverage' }],
      build: [{ name: 'Build project', run: 'npm run build --if-present' }],
    },
  },
  python: {
    label: 'Python',
    matrixKey: 'python-version',
    defaultVersions: ['3.12'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Python',
        uses: 'actions/setup-python@v5',
        with: {
          'python-version': versionExpr,
          ...(caching ? { cache: 'pip' } : {}),
        },
      },
    ],
    steps: {
      install: [
        {
          name: 'Install dependencies',
          run: [
            'python -m pip install --upgrade pip',
            'if [ -f requirements.txt ]; then pip install -r requirements.txt; fi',
            'if [ -f pyproject.toml ]; then pip install -e .; fi',
          ].join('\n'),
        },
      ],
      lint: [{ name: 'Lint with Ruff', run: 'pip install ruff && ruff check .' }],
      test: [{ name: 'Run tests', run: 'pytest' }],
      coverage: [{ name: 'Run tests with coverage', run: 'pytest --cov=. --cov-report=xml' }],
      build: [{ name: 'Build package', run: 'pip install build && python -m build' }],
    },
  },
  go: {
    label: 'Go',
    matrixKey: 'go-version',
    defaultVersions: ['1.22'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Go',
        uses: 'actions/setup-go@v5',
        with: {
          'go-version': versionExpr,
          cache: caching,
        },
      },
    ],
    steps: {
      install: [{ name: 'Download dependencies', run: 'go mod download' }],
      lint: [{ name: 'Run go vet', run: 'go vet ./...' }],
      test: [{ name: 'Run tests', run: 'go test -v ./...' }],
      coverage: [{ name: 'Run tests with coverage', run: 'go test -race -coverprofile=coverage.out ./...' }],
      build: [{ name: 'Build binary', run: 'go build ./...' }],
    },
  },
  'java-maven': {
    label: 'Java (Maven)',
    matrixKey: 'java-version',
    defaultVersions: ['21'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Java (Maven)',
        uses: 'actions/setup-java@v4',
        with: {
          distribution: 'temurin',
          'java-version': versionExpr,
          ...(caching ? { cache: 'maven' } : {}),
        },
      },
    ],
    steps: {
      install: [{ name: 'Resolve dependencies', run: 'mvn -B dependency:resolve' }],
      lint: [{ name: 'Validate & check style', run: 'mvn -B validate' }],
      test: [{ name: 'Run tests', run: 'mvn -B test' }],
      coverage: [{ name: 'Verify with coverage', run: 'mvn -B verify' }],
      build: [{ name: 'Package artifact', run: 'mvn -B package -DskipTests' }],
    },
  },
  'java-gradle': {
    label: 'Java (Gradle)',
    matrixKey: 'java-version',
    defaultVersions: ['21'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Java (Gradle)',
        uses: 'actions/setup-java@v4',
        with: {
          distribution: 'temurin',
          'java-version': versionExpr,
          ...(caching ? { cache: 'gradle' } : {}),
        },
      },
      {
        name: 'Grant execute permission for Gradle wrapper',
        run: 'chmod +x gradlew',
      },
    ],
    steps: {
      install: [{ name: 'Resolve dependencies', run: './gradlew dependencies' }],
      lint: [{ name: 'Run Gradle checks', run: './gradlew check -x test' }],
      test: [{ name: 'Run tests', run: './gradlew test' }],
      coverage: [{ name: 'Generate coverage report', run: './gradlew jacocoTestReport' }],
      build: [{ name: 'Build project', run: './gradlew build -x test' }],
    },
  },
  dotnet: {
    label: '.NET',
    matrixKey: 'dotnet-version',
    defaultVersions: ['8.0.x'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up .NET',
        uses: 'actions/setup-dotnet@v4',
        with: {
          'dotnet-version': versionExpr,
        },
      },
      ...(caching
        ? [
            {
              name: 'Cache NuGet packages',
              uses: 'actions/cache@v4',
              with: {
                path: '~/.nuget/packages',
                key: "${{ runner.os }}-nuget-${{ hashFiles('**/*.csproj', '**/packages.lock.json') }}",
                'restore-keys': '${{ runner.os }}-nuget-',
              },
            },
          ]
        : []),
    ],
    steps: {
      install: [{ name: 'Restore dependencies', run: 'dotnet restore' }],
      lint: [{ name: 'Verify formatting', run: 'dotnet format --verify-no-changes' }],
      test: [{ name: 'Run tests', run: 'dotnet test --no-restore' }],
      coverage: [
        {
          name: 'Run tests with coverage',
          run: 'dotnet test --no-restore --collect:"XPlat Code Coverage"',
        },
      ],
      build: [{ name: 'Build release', run: 'dotnet build --no-restore --configuration Release' }],
    },
  },
  rust: {
    label: 'Rust',
    matrixKey: 'toolchain',
    defaultVersions: ['stable'],
    setupStep: (versionExpr, caching) => [
      {
        name: 'Set up Rust toolchain',
        uses: 'dtolnay/rust-toolchain@master',
        with: {
          toolchain: versionExpr,
          components: 'clippy, rustfmt',
        },
      },
      ...(caching
        ? [
            {
              name: 'Cache Cargo registry and target',
              uses: 'actions/cache@v4',
              with: {
                path: '~/.cargo/bin/\n~/.cargo/registry/index/\n~/.cargo/registry/cache/\n~/.cargo/git/db/\ntarget/',
                key: "${{ runner.os }}-cargo-${{ hashFiles('**/Cargo.lock') }}",
                'restore-keys': '${{ runner.os }}-cargo-',
              },
            },
          ]
        : []),
    ],
    steps: {
      install: [{ name: 'Fetch crates', run: 'cargo fetch' }],
      lint: [
        { name: 'Check formatting', run: 'cargo fmt --all -- --check' },
        { name: 'Run Clippy', run: 'cargo clippy --all-targets -- -D warnings' },
      ],
      test: [{ name: 'Run tests', run: 'cargo test --verbose' }],
      coverage: [{ name: 'Run tests for coverage check', run: 'cargo test --no-fail-fast' }],
      build: [{ name: 'Build release binary', run: 'cargo build --release --verbose' }],
    },
  },
  'docker-only': {
    label: 'Docker',
    defaultVersions: [],
    setupStep: () => [
      {
        name: 'Set up Docker Buildx',
        uses: 'docker/setup-buildx-action@v3',
      },
    ],
    steps: {
      install: [],
      lint: [
        {
          name: 'Lint Dockerfile',
          run: 'docker run --rm -i hadolint/hadolint < Dockerfile',
        },
      ],
      test: [
        {
          name: 'Run container smoke check',
          run: 'docker run --rm ci-image:local echo "Container smoke test passed"',
        },
      ],
      coverage: [],
      build: [],
    },
  },
};

/**
 * Generates a GitHub Actions CI workflow YAML for any of the 8 supported project languages.
 */
export function generateCI(opts: CIOptions): GeneratedResult {
  const spec = LANGUAGE_SPECS[opts.language];
  if (!spec) {
    throw new Error(`Unsupported CI language: ${String(opts.language)}`);
  }

  const fileName = sanitizeWorkflowFileName(opts.fileName, 'ci.yml', '.yml');
  const workflowName = opts.workflowName?.trim() || 'CI';

  const on: Record<string, unknown> = {};
  const pushBranches = opts.pushBranches.map((b) => b.trim()).filter(Boolean);
  const prBranches = opts.prBranches.map((b) => b.trim()).filter(Boolean);

  if (pushBranches.length > 0) {
    on.push = { branches: pushBranches };
  }
  if (prBranches.length > 0) {
    on.pull_request = { branches: prBranches };
  }
  if (opts.manual || Object.keys(on).length === 0) {
    on.workflow_dispatch = {};
  }

  const versions = (opts.versions ?? [])
    .map((v) => v.trim())
    .filter(Boolean);
  const effectiveVersions = versions.length > 0 ? versions : spec.defaultVersions;
  const useMatrix = Boolean(spec.matrixKey && effectiveVersions.length > 1);

  const steps: Record<string, unknown>[] = [
    {
      name: 'Checkout repository',
      uses: 'actions/checkout@v4',
    },
  ];

  if (spec.setupStep) {
    const versionExpr = useMatrix && spec.matrixKey
      ? `\${{ matrix.${spec.matrixKey} }}`
      : (effectiveVersions[0] ?? '');
    steps.push(...spec.setupStep(versionExpr, opts.caching));
  }

  if (opts.language === 'docker-only') {
    if (opts.steps.lint) {
      steps.push(...spec.steps.lint);
    }
    if (opts.steps.build || opts.steps.test) {
      steps.push({
        name: 'Build Docker image',
        uses: 'docker/build-push-action@v6',
        with: {
          context: '.',
          push: false,
          load: true,
          tags: 'ci-image:local',
          ...(opts.caching
            ? {
                'cache-from': 'type=gha',
                'cache-to': 'type=gha,mode=max',
              }
            : {}),
        },
      });
    }
    if (opts.steps.test) {
      steps.push(...spec.steps.test);
    }
  } else {
    if (opts.steps.install) {
      steps.push(...spec.steps.install);
    }
    if (opts.steps.lint) {
      steps.push(...spec.steps.lint);
    }
    if (opts.steps.test) {
      steps.push(...spec.steps.test);
    }
    if (opts.steps.coverage) {
      steps.push(...spec.steps.coverage);
    }
    if (opts.steps.build) {
      steps.push(...spec.steps.build);
    }
  }

  const job: Record<string, unknown> = {
    name: `${spec.label} CI`,
    'runs-on': 'ubuntu-latest',
  };

  if (useMatrix && spec.matrixKey) {
    job.strategy = {
      'fail-fast': false,
      matrix: {
        [spec.matrixKey]: effectiveVersions,
      },
    };
  }

  job.steps = steps;

  const workflowDoc: Record<string, unknown> = {
    name: workflowName,
    on,
    permissions: {
      contents: 'read',
    },
    jobs: {
      build_and_test: job,
    },
  };

  const enabledSteps = Object.entries(opts.steps)
    .filter(([, enabled]) => enabled)
    .map(([key]) => key);

  const explanation: string[] = [
    `Configured a ${spec.label} CI workflow (${workflowName}) running on ubuntu-latest.`,
    useMatrix
      ? `Runs across a ${effectiveVersions.join(', ')} version matrix with fail-fast disabled.`
      : effectiveVersions.length > 0
        ? `Targets ${spec.label} version ${effectiveVersions[0]}.`
        : 'Uses Docker Buildx for container builds.',
    opts.caching
      ? 'Dependency/build caching is enabled to speed up repeat runs.'
      : 'Dependency caching is disabled.',
    enabledSteps.length > 0
      ? `Included steps: ${enabledSteps.join(', ')}.`
      : 'Only repository checkout and toolchain setup are included.',
  ];

  return {
    fileName,
    yaml: serializeYaml(workflowDoc),
    requiredSecrets: [],
    explanation,
  };
}

const CD_SECRET_SPECS: Record<CDTarget, RequiredSecretSpec[]> = {
  'github-pages': [
    {
      name: 'GITHUB_TOKEN',
      hint: 'Automatically provided by GitHub Actions. No manual secret needed — enable GitHub Pages in repository Settings -> Pages (Source: GitHub Actions).',
      docsUrl: 'https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow',
      optional: true,
    },
  ],
  'docker-ghcr': [
    {
      name: 'GITHUB_TOKEN',
      hint: 'Automatically provided by GitHub Actions to authenticate with ghcr.io when packages: write permission is granted.',
      docsUrl: 'https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry',
      optional: true,
    },
  ],
  'docker-hub': [
    {
      name: 'DOCKERHUB_USERNAME',
      hint: 'Your Docker Hub username from hub.docker.com.',
      docsUrl: 'https://docs.docker.com/docker-hub/repos/',
    },
    {
      name: 'DOCKERHUB_TOKEN',
      hint: 'Create an Access Token in Docker Hub -> Account Settings -> Security -> New Access Token.',
      docsUrl: 'https://docs.docker.com/security/for-developers/access-tokens/',
    },
  ],
  'aws-s3': [
    {
      name: 'AWS_ACCESS_KEY_ID',
      hint: 'Create an IAM user with S3 write permissions in AWS Console -> IAM -> Users -> Security credentials -> Create access key.',
      docsUrl: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html',
    },
    {
      name: 'AWS_SECRET_ACCESS_KEY',
      hint: 'The secret access key paired with your AWS_ACCESS_KEY_ID (shown when you create the IAM access key).',
      docsUrl: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html',
    },
    {
      name: 'AWS_S3_BUCKET',
      hint: 'The name of your destination S3 bucket from AWS Console -> S3 (for example, my-app-bucket).',
      docsUrl: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/creating-bucket.html',
    },
  ],
  'azure-webapp': [
    {
      name: 'AZURE_WEBAPP_PUBLISH_PROFILE',
      hint: 'Download the XML publish profile in Azure Portal -> App Services -> your app -> Overview -> Get publish profile.',
      docsUrl: 'https://learn.microsoft.com/en-us/azure/app-service/deploy-github-actions',
    },
  ],
  vercel: [
    {
      name: 'VERCEL_TOKEN',
      hint: 'Create a personal or team token in Vercel Dashboard -> Account Settings -> Tokens.',
      docsUrl: 'https://vercel.com/docs/accounts/create-a-token',
    },
    {
      name: 'VERCEL_ORG_ID',
      hint: 'Your Vercel Organization or Team ID (found in .vercel/project.json after `vercel link` or Team Settings).',
      docsUrl: 'https://vercel.com/docs/projects/project-configuration',
    },
    {
      name: 'VERCEL_PROJECT_ID',
      hint: 'Your Vercel Project ID (found in Vercel Project Settings -> General or .vercel/project.json).',
      docsUrl: 'https://vercel.com/docs/projects/project-configuration',
    },
  ],
  netlify: [
    {
      name: 'NETLIFY_AUTH_TOKEN',
      hint: 'Generate a Personal Access Token in Netlify -> User Settings -> Applications -> New access token.',
      docsUrl: 'https://docs.netlify.com/api/get-started/#authentication',
    },
    {
      name: 'NETLIFY_SITE_ID',
      hint: 'Your Netlify Site ID (API ID) from Netlify -> Site configuration -> General -> Site details.',
      docsUrl: 'https://docs.netlify.com/cli/get-started/#link-and-initialize-a-site',
    },
  ],
  ssh: [
    {
      name: 'SSH_HOST',
      hint: 'Hostname or IP address of your target server (for example, deploy.example.com).',
      docsUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions',
    },
    {
      name: 'SSH_USER',
      hint: 'SSH login user on the target server (for example, deploy or ubuntu).',
      docsUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions',
    },
    {
      name: 'SSH_KEY',
      hint: 'Private SSH key (OpenSSH/PEM). Add the corresponding public key to ~/.ssh/authorized_keys on the server.',
      docsUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions',
    },
    {
      name: 'SSH_TARGET_DIR',
      hint: 'Destination directory path on the remote server (for example, /var/www/app).',
      docsUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions',
    },
  ],
};

function buildNodeBuildSteps(opts: CDOptions): Record<string, unknown>[] {
  const nodeVersion = opts.nodeVersion?.trim() || '20';
  return [
    {
      name: 'Set up Node.js',
      uses: 'actions/setup-node@v4',
      with: {
        'node-version': nodeVersion,
        cache: 'npm',
      },
    },
    { name: 'Install dependencies', run: 'npm ci' },
    { name: 'Build site', run: 'npm run build' },
  ];
}

function buildTargetSteps(opts: CDOptions, envKind: 'staging' | 'production' | 'default'): Record<string, unknown>[] {
  const buildDir = opts.buildDir?.trim() || 'dist';
  const imageName = opts.imageName?.trim() || '${{ github.repository }}';
  const awsRegion = opts.awsRegion?.trim() || 'us-east-1';
  const azureAppName = opts.azureAppName?.trim() || 'my-azure-webapp';
  const isProd = envKind === 'production';

  const checkout: Record<string, unknown> = {
    name: 'Checkout repository',
    uses: 'actions/checkout@v4',
  };

  switch (opts.target) {
    case 'github-pages':
      return [
        checkout,
        ...buildNodeBuildSteps(opts),
        { name: 'Configure Pages', uses: 'actions/configure-pages@v5' },
        {
          name: 'Upload Pages artifact',
          uses: 'actions/upload-pages-artifact@v3',
          with: { path: buildDir },
        },
        {
          id: 'deployment',
          name: 'Deploy to GitHub Pages',
          uses: 'actions/deploy-pages@v4',
        },
      ];

    case 'docker-ghcr':
      return [
        checkout,
        { name: 'Set up Docker Buildx', uses: 'docker/setup-buildx-action@v3' },
        {
          name: 'Log in to GitHub Container Registry',
          uses: 'docker/login-action@v3',
          with: {
            registry: 'ghcr.io',
            username: '${{ github.actor }}',
            password: '${{ secrets.GITHUB_TOKEN }}',
          },
        },
        {
          id: 'meta',
          name: 'Extract Docker metadata',
          uses: 'docker/metadata-action@v5',
          with: {
            images: `ghcr.io/${imageName}`,
            tags: envKind === 'staging' ? 'type=raw,value=staging' : 'type=sha\ntype=raw,value=latest',
          },
        },
        {
          name: 'Build and push image to GHCR',
          uses: 'docker/build-push-action@v6',
          with: {
            context: '.',
            push: true,
            tags: '${{ steps.meta.outputs.tags }}',
            labels: '${{ steps.meta.outputs.labels }}',
            'cache-from': 'type=gha',
            'cache-to': 'type=gha,mode=max',
          },
        },
      ];

    case 'docker-hub':
      return [
        checkout,
        { name: 'Set up Docker Buildx', uses: 'docker/setup-buildx-action@v3' },
        {
          name: 'Log in to Docker Hub',
          uses: 'docker/login-action@v3',
          with: {
            username: '${{ secrets.DOCKERHUB_USERNAME }}',
            password: '${{ secrets.DOCKERHUB_TOKEN }}',
          },
        },
        {
          id: 'meta',
          name: 'Extract Docker metadata',
          uses: 'docker/metadata-action@v5',
          with: {
            images: opts.imageName?.trim() || '${{ secrets.DOCKERHUB_USERNAME }}/app',
            tags: envKind === 'staging' ? 'type=raw,value=staging' : 'type=sha\ntype=raw,value=latest',
          },
        },
        {
          name: 'Build and push image to Docker Hub',
          uses: 'docker/build-push-action@v6',
          with: {
            context: '.',
            push: true,
            tags: '${{ steps.meta.outputs.tags }}',
            labels: '${{ steps.meta.outputs.labels }}',
            'cache-from': 'type=gha',
            'cache-to': 'type=gha,mode=max',
          },
        },
      ];

    case 'aws-s3':
      return [
        checkout,
        ...buildNodeBuildSteps(opts),
        {
          name: 'Configure AWS credentials',
          uses: 'aws-actions/configure-aws-credentials@v4',
          with: {
            'aws-access-key-id': '${{ secrets.AWS_ACCESS_KEY_ID }}',
            'aws-secret-access-key': '${{ secrets.AWS_SECRET_ACCESS_KEY }}',
            'aws-region': awsRegion,
          },
        },
        {
          name: 'Sync build output to S3',
          run: `aws s3 sync ${buildDir} s3://\${{ secrets.AWS_S3_BUCKET }} --delete`,
        },
      ];

    case 'azure-webapp':
      return [
        checkout,
        ...buildNodeBuildSteps(opts),
        {
          name: 'Deploy to Azure Web App',
          uses: 'azure/webapps-deploy@v3',
          with: {
            'app-name': azureAppName,
            'publish-profile': '${{ secrets.AZURE_WEBAPP_PUBLISH_PROFILE }}',
            package: buildDir,
          },
        },
      ];

    case 'vercel':
      return [
        checkout,
        {
          name: 'Install Vercel CLI',
          run: 'npm install --global vercel@latest',
        },
        {
          name: 'Pull Vercel environment configuration',
          env: {
            VERCEL_ORG_ID: '${{ secrets.VERCEL_ORG_ID }}',
            VERCEL_PROJECT_ID: '${{ secrets.VERCEL_PROJECT_ID }}',
          },
          run: `vercel pull --yes --environment=${isProd ? 'production' : 'preview'} --token=\${{ secrets.VERCEL_TOKEN }}`,
        },
        {
          name: 'Build project artifacts',
          env: {
            VERCEL_ORG_ID: '${{ secrets.VERCEL_ORG_ID }}',
            VERCEL_PROJECT_ID: '${{ secrets.VERCEL_PROJECT_ID }}',
          },
          run: `vercel build ${isProd ? '--prod ' : ''}--token=\${{ secrets.VERCEL_TOKEN }}`,
        },
        {
          name: 'Deploy to Vercel',
          env: {
            VERCEL_ORG_ID: '${{ secrets.VERCEL_ORG_ID }}',
            VERCEL_PROJECT_ID: '${{ secrets.VERCEL_PROJECT_ID }}',
          },
          run: `vercel deploy --prebuilt ${isProd ? '--prod ' : ''}--token=\${{ secrets.VERCEL_TOKEN }}`,
        },
      ];

    case 'netlify':
      return [
        checkout,
        ...buildNodeBuildSteps(opts),
        {
          name: 'Deploy to Netlify',
          uses: 'nwtgck/actions-netlify@v3.0',
          with: {
            'publish-dir': buildDir,
            'production-deploy': isProd || !opts.useStaging,
          },
          env: {
            NETLIFY_AUTH_TOKEN: '${{ secrets.NETLIFY_AUTH_TOKEN }}',
            NETLIFY_SITE_ID: '${{ secrets.NETLIFY_SITE_ID }}',
          },
        },
      ];

    case 'ssh':
      return [
        checkout,
        ...buildNodeBuildSteps(opts),
        {
          name: 'Deploy via rsync over SSH',
          env: {
            SSH_KEY: '${{ secrets.SSH_KEY }}',
            SSH_HOST: '${{ secrets.SSH_HOST }}',
            SSH_USER: '${{ secrets.SSH_USER }}',
            SSH_TARGET_DIR: '${{ secrets.SSH_TARGET_DIR }}',
          },
          run: [
            'mkdir -p ~/.ssh',
            'printf "%s\\n" "$SSH_KEY" > ~/.ssh/deploy_key',
            'chmod 600 ~/.ssh/deploy_key',
            'ssh-keyscan -H "$SSH_HOST" >> ~/.ssh/known_hosts',
            `rsync -avz --delete -e "ssh -i ~/.ssh/deploy_key" ${buildDir}/ "$SSH_USER@$SSH_HOST:$SSH_TARGET_DIR/"`,
          ].join('\n'),
        },
      ];
  }
}

function buildCdPermissions(target: CDTarget): Record<string, string> {
  if (target === 'github-pages') {
    return {
      contents: 'read',
      pages: 'write',
      'id-token': 'write',
    };
  }
  if (target === 'docker-ghcr') {
    return {
      contents: 'read',
      packages: 'write',
    };
  }
  return {
    contents: 'read',
  };
}

/**
 * Generates a GitHub Actions CD / deployment workflow YAML for any of the 8 supported targets.
 */
export function generateCD(opts: CDOptions): GeneratedResult {
  const secretSpecs = CD_SECRET_SPECS[opts.target];
  if (!secretSpecs) {
    throw new Error(`Unsupported CD target: ${String(opts.target)}`);
  }

  const fileName = sanitizeWorkflowFileName(opts.fileName, 'deploy.yml', '.yml');
  const workflowName = opts.workflowName?.trim() || 'Deploy';

  const on: Record<string, unknown> = {};
  if (opts.trigger === 'after-ci') {
    on.workflow_run = {
      workflows: [opts.ciWorkflowName?.trim() || 'CI'],
      types: ['completed'],
    };
  } else if (opts.trigger === 'tag') {
    on.push = {
      tags: [opts.tagPattern?.trim() || 'v*'],
    };
  } else {
    on.workflow_dispatch = {};
  }

  const jobs: Record<string, unknown> = {};
  const afterCiCondition =
    opts.trigger === 'after-ci'
      ? "${{ github.event.workflow_run.conclusion == 'success' }}"
      : undefined;

  const makeJob = (
    displayName: string,
    envName: string | undefined,
    envKind: 'staging' | 'production' | 'default',
    needs?: string[]
  ): Record<string, unknown> => {
    const job: Record<string, unknown> = {
      name: displayName,
      'runs-on': 'ubuntu-latest',
    };
    if (afterCiCondition) {
      job.if = afterCiCondition;
    }
    if (needs && needs.length > 0) {
      job.needs = needs;
    }
    if (opts.target === 'github-pages') {
      job.environment = {
        name: envName ?? 'github-pages',
        url: '${{ steps.deployment.outputs.page_url }}',
      };
    } else if (envName) {
      job.environment = envName;
    }
    job.steps = buildTargetSteps(opts, envKind);
    return job;
  };

  if (opts.useStaging && opts.useProduction) {
    jobs.deploy_staging = makeJob('Deploy to Staging', 'staging', 'staging');
    jobs.deploy_production = makeJob('Deploy to Production', 'production', 'production', ['deploy_staging']);
  } else if (opts.useStaging) {
    jobs.deploy_staging = makeJob('Deploy to Staging', 'staging', 'staging');
  } else if (opts.useProduction) {
    jobs.deploy_production = makeJob('Deploy to Production', 'production', 'production');
  } else {
    jobs.deploy = makeJob(`Deploy (${opts.target})`, undefined, 'default');
  }

  const workflowDoc: Record<string, unknown> = {
    name: workflowName,
    on,
    permissions: buildCdPermissions(opts.target),
    jobs,
  };

  const explanation: string[] = [
    `Configured a deployment workflow (${workflowName}) targeting ${opts.target}.`,
  ];

  if (opts.trigger === 'after-ci') {
    explanation.push(
      `Triggered automatically after the "${opts.ciWorkflowName?.trim() || 'CI'}" workflow completes successfully.`
    );
  } else if (opts.trigger === 'tag') {
    explanation.push(`Triggered when pushing tags matching "${opts.tagPattern?.trim() || 'v*'}".`);
  } else {
    explanation.push('Triggered manually via workflow_dispatch from GitHub Actions or VS Code.');
  }

  if (opts.useStaging && opts.useProduction) {
    explanation.push('Deploys to the staging environment first, then proceeds to the production environment.');
  } else if (opts.useStaging) {
    explanation.push('Deploys to the staging environment.');
  } else if (opts.useProduction) {
    explanation.push('Deploys to the production environment.');
  }

  if (opts.useProduction || opts.requireProductionApproval) {
    explanation.push(
      'Production approval note: To pause before production deployment, open your GitHub repository Settings -> Environments -> production and enable "Required reviewers".'
    );
  }

  return {
    fileName,
    yaml: serializeYaml(workflowDoc),
    requiredSecrets: cloneJson(secretSpecs),
    explanation,
  };
}

const ENGINE_SECRETS: Record<AgenticEngine, RequiredSecretSpec> = {
  copilot: {
    name: 'COPILOT_GITHUB_TOKEN',
    hint: 'Optional if using repository Copilot setup: create a fine-grained PAT with Copilot Requests permission in GitHub Settings -> Developer settings.',
    docsUrl: 'https://github.github.com/gh-aw/reference/engines/',
    optional: true,
  },
  claude: {
    name: 'ANTHROPIC_API_KEY',
    hint: 'Create an API key in Anthropic Console -> API Keys and store it as a repository secret when running Claude agentic workflows.',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    optional: true,
  },
  codex: {
    name: 'OPENAI_API_KEY',
    hint: 'Create an API key in OpenAI Platform -> API Keys and store it as a repository secret when running Codex agentic workflows.',
    docsUrl: 'https://platform.openai.com/api-keys',
    optional: true,
  },
  gemini: {
    name: 'GEMINI_API_KEY',
    hint: 'Create an API key in Google AI Studio -> Get API key and store it as a repository secret when running Gemini agentic workflows.',
    docsUrl: 'https://aistudio.google.com/apikey',
    optional: true,
  },
};

/**
 * Generates an Agentic Workflow (.md with YAML frontmatter) from a preset template and safe-output preferences.
 */
export function generateAgentic(opts: AgenticWizardOptions): GeneratedResult {
  const template =
    AGENTIC_TEMPLATES.find((tpl) => tpl.id === opts.presetId) ?? AGENTIC_TEMPLATES[0];

  const model: AgenticModel = cloneJson(template.model);
  model.engine = opts.engine;

  // Agentic workflows always keep read-only GitHub token permissions and rely on safe-outputs for writes.
  model.permissions = {
    contents: 'read',
    issues: 'read',
    pull_requests: 'read',
  };

  const originalSafeOutputs = template.model.safeOutputs ?? {};

  if (opts.readOnly) {
    delete model.safeOutputs;
  } else {
    const safeOutputs: Record<string, unknown> = {};

    if (opts.allowLabels) {
      safeOutputs['add-labels'] = cloneJson(
        originalSafeOutputs['add-labels'] ?? {
          allowed: ['bug', 'enhancement', 'documentation', 'question', 'triage'],
        }
      );
    }

    if (opts.allowComments) {
      if (originalSafeOutputs['create-pull-request-review-comment']) {
        safeOutputs['create-pull-request-review-comment'] = cloneJson(
          originalSafeOutputs['create-pull-request-review-comment']
        );
      }
      if (originalSafeOutputs['create-issue']) {
        safeOutputs['create-issue'] = cloneJson(originalSafeOutputs['create-issue']);
      }
      safeOutputs['add-comment'] = cloneJson(originalSafeOutputs['add-comment'] ?? { max: 1 });
    }

    if (opts.allowPullRequests) {
      safeOutputs['create-pull-request'] = cloneJson(
        originalSafeOutputs['create-pull-request'] ?? { max: 1 }
      );
    }

    if (Object.keys(safeOutputs).length > 0) {
      model.safeOutputs = safeOutputs;
    } else {
      delete model.safeOutputs;
    }
  }

  const fileName = sanitizeWorkflowFileName(opts.fileName, template.fileName, '.md');
  const markdown = serializeAgentic(model);
  const engineSecret = ENGINE_SECRETS[opts.engine];

  const enabledOutputs = model.safeOutputs ? Object.keys(model.safeOutputs) : [];
  const explanation: string[] = [
    `Generated Agentic Workflow "${model.name ?? template.label}" using the ${opts.engine} AI engine.`,
    'GitHub Actions token permissions are scoped to read-only (contents, issues, pull_requests).',
    opts.readOnly
      ? 'Read-only mode is enabled: all write safe-outputs are omitted.'
      : enabledOutputs.length > 0
        ? `Enabled safe-outputs: ${enabledOutputs.join(', ')}.`
        : 'No write safe-outputs selected; the workflow operates read-only.',
    'Compile with `gh aw compile` before committing so the locked workflow YAML is generated.',
  ];

  return {
    fileName,
    yaml: markdown,
    requiredSecrets: engineSecret ? [engineSecret] : [],
    explanation,
  };
}

export const PROTECTION_PRESETS: Record<
  ProtectionPresetId,
  Omit<RulesetItem, 'branches' | 'name'>
> = {
  solo: {
    target: 'branch',
    enforcement: 'active',
    requiredReviewCount: 0,
    requiredStatusChecks: [],
    blockForcePush: true,
    requireLinearHistory: false,
  },
  team: {
    target: 'branch',
    enforcement: 'active',
    requiredReviewCount: 1,
    requiredStatusChecks: ['ci'],
    blockForcePush: true,
    requireLinearHistory: false,
  },
  strict: {
    target: 'branch',
    enforcement: 'active',
    requiredReviewCount: 2,
    requiredStatusChecks: ['ci'],
    blockForcePush: true,
    requireLinearHistory: true,
  },
};

function normalizeBranchRef(branch: string): string {
  const trimmed = branch.trim();
  if (!trimmed) {
    return '~DEFAULT_BRANCH';
  }
  if (trimmed.startsWith('refs/') || trimmed.startsWith('~')) {
    return trimmed;
  }
  return `refs/heads/${trimmed}`;
}

/**
 * Builds a GitHub RulesetItem from a branch protection preset and user overrides.
 */
export function buildProtectionRuleset(opts: ProtectionWizardOptions): RulesetItem {
  const preset = PROTECTION_PRESETS[opts.preset];
  if (!preset) {
    throw new Error(`Unsupported protection preset: ${String(opts.preset)}`);
  }

  const branchLabel = opts.branch.trim() || 'default';
  const name = opts.rulesetName?.trim() || `Protect ${branchLabel} (${opts.preset})`;
  const requiredStatusChecks =
    opts.requiredStatusChecks !== undefined
      ? opts.requiredStatusChecks.map((s) => s.trim()).filter(Boolean)
      : [...preset.requiredStatusChecks];

  return {
    name,
    target: preset.target,
    enforcement: preset.enforcement,
    branches: [normalizeBranchRef(opts.branch)],
    requiredReviewCount: preset.requiredReviewCount,
    requiredStatusChecks,
    blockForcePush: preset.blockForcePush,
    requireLinearHistory: preset.requireLinearHistory,
  };
}
