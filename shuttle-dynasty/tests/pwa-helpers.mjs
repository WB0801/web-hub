import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function temporaryTLS(dir) {
  // Ephemeral key, never installed into the user or machine trust store.
  if (process.platform === 'win32') {
    const script = [
      "$ErrorActionPreference='Stop'",
      '$key=[Security.Cryptography.RSA]::Create(2048)',
      "$cert=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost',$key,'SHA256',[Security.Cryptography.RSASignaturePadding]::Pkcs1)",
      '$now=[DateTimeOffset]::UtcNow',
      '$issued=$cert.CreateSelfSigned($now.AddMinutes(-5),$now.AddDays(1))',
      "[Convert]::ToBase64String($issued.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx,'temporary'))",
      '[Convert]::ToBase64String($issued.RawData)'
    ].join('\n');
    const pfx = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
    const [bundle, leaf] = pfx.trim().split(/\s+/);
    return { tls: { pfx: Buffer.from(bundle, 'base64'), passphrase: 'temporary' },
      cert: Buffer.from(leaf, 'base64') };
  }
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'pipe' });
  const leaf = await readFile(cert);
  return { tls: { key: await readFile(key), cert: leaf }, cert: leaf };
}
