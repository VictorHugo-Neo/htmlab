import { config } from './config.js';
import { clearTmp } from './db.js';
import { createApp } from './app.js';

clearTmp();
const app = createApp();
const listen = (port) => {
  const s = app.listen(port, (err) => {
    if (err) { console.error(`Não consegui abrir a porta ${port}: ${err.message}`); process.exit(1); }
  });
  s.requestTimeout = 15 * 60 * 1000; // internet lenta de escola
  return s;
};
const servers = [listen(config.port)];
if (config.sitesPort) servers.push(listen(config.sitesPort));
console.log(`HTMLab em ${config.appUrl} (sites em ${config.sites.url('nome-do-projeto')})`);

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    for (const s of servers) s.close();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
