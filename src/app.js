import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import { loadUser, sameOrigin, fail } from './auth.js';
import { UserError } from './ingest.js';
import { sitesHandler } from './sites.js';
import { publicRoutes } from './routes/public.js';
import { accountRoutes } from './routes/account.js';
import { projectRoutes } from './routes/projects.js';
import { adminRoutes } from './routes/admin.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('query parser', 'simple');
  app.set('view engine', 'ejs');
  app.set('views', path.join(here, '../views'));

  app.use(sitesHandler); // antes de tudo: sites de alunos nunca tocam em sessão

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; frame-src ${config.sites.cspSource}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Origin-Agent-Cluster': '?1',
      'Cross-Origin-Opener-Policy': 'same-origin',
    });
    next();
  });
  app.use('/static', express.static(path.join(here, '../public'), { maxAge: '1h' }));

  Object.assign(app.locals, {
    // O endereço muda quando o arquivo muda, para ninguém ver página nova com estilo antigo do cache.
    asset: (f) => `/static/${f}?v=${Math.round(fs.statSync(path.join(here, '../public', f)).mtimeMs).toString(36)}`,
    siteUrl: config.sites.url,
    date: (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' }),
    size: (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`),
    plural: (n, one, many) => `${n} ${n === 1 ? one : many}`,
    maxUploadMb: config.maxUpload / 1048576,
  });
  app.use((req, res, next) => { res.locals.path = req.path; res.locals.notice = null; next(); });
  app.use(loadUser, sameOrigin);
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use((req, _res, next) => { req.body ??= {}; next(); });

  app.use(publicRoutes, accountRoutes, projectRoutes, adminRoutes);

  app.use((req, res) => res.status(404).render('error', { title: 'Página não encontrada', message: 'Esse endereço não existe na plataforma.' }));
  app.use((err, req, res, _next) => {
    if (res.headersSent) return res.destroy();
    if (err instanceof UserError) return fail(req, res, 422, err.message);
    if (err.status >= 400 && err.status < 500) return fail(req, res, err.status, 'Não entendi o pedido. Volte e tente de novo.');
    console.error(err);
    fail(req, res, 500, 'Algo falhou no servidor. Tente de novo em alguns instantes.');
  });
  return app;
}
