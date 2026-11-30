import path from 'node:path';

// O .env é opcional. Não usamos --env-file-if-exists: com --watch, o Node 22 cai se o arquivo não existir.
try { process.loadEnvFile(); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const num = (k, d) => {
  const n = Number(env(k, d));
  if (!Number.isFinite(n) || n < 0) throw new Error(`${k} precisa ser um número`);
  return n;
};
const MB = 1024 * 1024;

export function parseSitesUrl(template, appUrl) {
  if (template.split('{slug}').length !== 2) throw new Error('SITES_URL precisa conter {slug} uma vez');
  const app = new URL(appUrl);
  const inHost = /^https?:\/\/\{slug\}\./.test(template);
  const probe = new URL(template.replace('{slug}', 'slug-x'));
  if (!inHost && !probe.pathname.includes('slug-x')) {
    throw new Error('{slug} deve ser o subdomínio inicial ou parte do caminho em SITES_URL');
  }
  if (!inHost && probe.host === app.host) {
    throw new Error('SITES_URL precisa ter origem diferente de APP_URL: o JavaScript dos alunos não pode rodar na origem da plataforma');
  }
  const suffix = inHost ? probe.host.slice('slug-x'.length) : null;
  const prefix = inHost ? null : probe.pathname.slice(0, probe.pathname.indexOf('slug-x'));
  return {
    cspSource: inHost ? `${probe.protocol}//*${suffix}` : probe.origin,
    // Se a plataforma mora em app.escola.br e os sites em {slug}.escola.br, "app" não pode virar projeto.
    appSlug: inHost && app.host.endsWith(suffix) ? app.host.slice(0, -suffix.length) : null,
    url: (slug) => template.replace('{slug}', slug).replace(/\/?$/, '/'),
    /** {slug, rest, base} se o pedido é para um site de aluno; null se é para a plataforma. */
    match(host, pathname) {
      host = (host || '').toLowerCase();
      if (inHost) {
        if (host === app.host || !host.endsWith(suffix)) return null;
        return { slug: host.slice(0, -suffix.length), rest: pathname, base: '' };
      }
      if (host !== probe.host) return null;
      if (!pathname.startsWith(prefix)) return { slug: '', rest: '/', base: '' };
      const tail = pathname.slice(prefix.length);
      const i = tail.indexOf('/');
      const slug = i < 0 ? tail : tail.slice(0, i);
      return { slug, rest: i < 0 ? '' : tail.slice(i), base: prefix + slug };
    },
  };
}

const port = num('PORT', 4000);
const appUrl = new URL(env('APP_URL', `http://localhost:${port}`)).origin;

export const config = {
  port,
  sitesPort: num('SITES_PORT', 0),
  appUrl,
  secure: appUrl.startsWith('https:'),
  sites: parseSitesUrl(env('SITES_URL', `http://{slug}.localhost:${port}`), appUrl),
  dataDir: path.resolve(env('DATA_DIR', './data')),
  registrationCode: env('REGISTRATION_CODE', ''),
  trustProxy: num('TRUST_PROXY', 0),
  maxUpload: num('MAX_UPLOAD_MB', 60) * MB,
  maxProject: num('MAX_PROJECT_MB', 150) * MB,
  maxFiles: num('MAX_FILES', 2000),
  maxProjects: num('MAX_PROJECTS_PER_USER', 20),
};
