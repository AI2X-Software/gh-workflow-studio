import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DetectedProject, ProjectLanguage } from './types';

function exists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

function readTextSafe(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

function listEntriesSafe(dirPath: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

function detectNodeVersions(repoRoot: string): string[] {
  const pkgRaw = readTextSafe(path.join(repoRoot, 'package.json'));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as { engines?: { node?: unknown } };
      if (typeof pkg.engines?.node === 'string') {
        const match = pkg.engines.node.match(/\b(1[89]|2[0-4])\b/);
        if (match) {
          const major = match[1];
          return major === '20' ? ['20', '22'] : [major, '20'];
        }
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  const nvmrc = readTextSafe(path.join(repoRoot, '.nvmrc')) ?? readTextSafe(path.join(repoRoot, '.node-version'));
  if (nvmrc) {
    const match = nvmrc.trim().match(/^v?(\d+)/);
    if (match) {
      return [match[1]];
    }
  }

  return ['20', '22'];
}

function detectGoVersions(repoRoot: string): string[] {
  const goMod = readTextSafe(path.join(repoRoot, 'go.mod'));
  if (goMod) {
    const match = goMod.match(/^go\s+(1\.\d+)/m);
    if (match) {
      const ver = match[1];
      return ver === '1.23' ? ['1.22', '1.23'] : [ver, '1.23'];
    }
  }
  return ['1.22', '1.23'];
}

function findDotnetMarkers(repoRoot: string): string[] {
  const markers: string[] = [];
  const rootEntries = listEntriesSafe(repoRoot);

  for (const entry of rootEntries) {
    if (entry.isFile() && /\.(csproj|sln)$/i.test(entry.name)) {
      markers.push(entry.name);
    }
  }

  if (markers.length === 0) {
    // Check one directory level down for common layouts like src/App/App.csproj or App/App.csproj
    for (const entry of rootEntries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') {
        continue;
      }
      const subEntries = listEntriesSafe(path.join(repoRoot, entry.name));
      for (const sub of subEntries) {
        if (sub.isFile() && /\.(csproj|sln)$/i.test(sub.name)) {
          markers.push(`${entry.name}/${sub.name}`);
        }
      }
    }
  }

  return markers;
}

/**
 * Inspects files in `repoRoot` using Node `fs` to detect the primary project language/build system.
 */
export function detectProjectType(repoRoot: string): DetectedProject {
  if (!repoRoot || !exists(repoRoot)) {
    return {
      language: 'node',
      confidence: 'low',
      evidence: ['Workspace root not found; defaulting to Node.js.'],
      suggestedVersions: ['20', '22'],
    };
  }

  // 1. Node.js
  if (exists(path.join(repoRoot, 'package.json'))) {
    const evidence = ['Found package.json'];
    for (const lockFile of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'tsconfig.json']) {
      if (exists(path.join(repoRoot, lockFile))) {
        evidence.push(`Found ${lockFile}`);
      }
    }
    return {
      language: 'node',
      confidence: 'high',
      evidence,
      suggestedVersions: detectNodeVersions(repoRoot),
    };
  }

  // 2. Python
  const pythonMarkers = ['pyproject.toml', 'requirements.txt', 'setup.py'].filter((f) =>
    exists(path.join(repoRoot, f))
  );
  if (pythonMarkers.length > 0) {
    const evidence = pythonMarkers.map((f) => `Found ${f}`);
    const confidence = pythonMarkers.includes('pyproject.toml') ? 'high' : 'medium';
    return {
      language: 'python',
      confidence,
      evidence,
      suggestedVersions: ['3.11', '3.12'],
    };
  }

  // 3. Go
  if (exists(path.join(repoRoot, 'go.mod'))) {
    return {
      language: 'go',
      confidence: 'high',
      evidence: ['Found go.mod'],
      suggestedVersions: detectGoVersions(repoRoot),
    };
  }

  // 4. Java (Maven)
  if (exists(path.join(repoRoot, 'pom.xml'))) {
    return {
      language: 'java-maven',
      confidence: 'high',
      evidence: ['Found pom.xml'],
      suggestedVersions: ['17', '21'],
    };
  }

  // 5. Java (Gradle)
  const gradleMarkers = ['build.gradle.kts', 'build.gradle'].filter((f) =>
    exists(path.join(repoRoot, f))
  );
  if (gradleMarkers.length > 0) {
    return {
      language: 'java-gradle',
      confidence: 'high',
      evidence: gradleMarkers.map((f) => `Found ${f}`),
      suggestedVersions: ['17', '21'],
    };
  }

  // 6. .NET
  const dotnetMarkers = findDotnetMarkers(repoRoot);
  if (dotnetMarkers.length > 0) {
    return {
      language: 'dotnet',
      confidence: 'high',
      evidence: dotnetMarkers.map((f) => `Found ${f}`),
      suggestedVersions: ['8.0.x'],
    };
  }

  // 7. Rust
  if (exists(path.join(repoRoot, 'Cargo.toml'))) {
    return {
      language: 'rust',
      confidence: 'high',
      evidence: ['Found Cargo.toml'],
      suggestedVersions: ['stable'],
    };
  }

  // 8. Docker-only
  if (exists(path.join(repoRoot, 'Dockerfile'))) {
    return {
      language: 'docker-only',
      confidence: 'medium',
      evidence: ['Found Dockerfile (no language-specific manifest detected)'],
    };
  }

  const fallbackLanguage: ProjectLanguage = 'node';
  return {
    language: fallbackLanguage,
    confidence: 'low',
    evidence: ['No recognized project manifest found; defaulting to Node.js.'],
    suggestedVersions: ['20', '22'],
  };
}
