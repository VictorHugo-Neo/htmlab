// npm run admin -- email@escola.br  → dá acesso de administração a uma conta já cadastrada
import { db } from '../db.js';

const email = process.argv[2];
if (!email) { console.error('Uso: npm run admin -- email@escola.br'); process.exit(1); }
const r = db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email);
if (!r.changes) { console.error(`Não há conta com o e-mail ${email}. Cadastre-se na plataforma primeiro.`); process.exit(1); }
console.log(`${email} agora é da administração.`);
