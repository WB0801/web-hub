import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
export async function launchBrowser({ trustedTestKey, args = [] } = {}) {
  const { chromium } = require('playwright-core');
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const installed = roots.flatMap(root => ['Google/Chrome/Application/chrome.exe',
    'Microsoft/Edge/Application/msedge.exe'].map(path => join(root, path)));
  const executablePath = process.env.BROWSER_EXECUTABLE || installed.find(existsSync);
  const certificates = trustedTestKey ? ['--ignore-certificate-errors-spki-list=' + trustedTestKey] : [];
  return chromium.launch({ executablePath, headless: true, args: [...certificates, ...args] });
}
