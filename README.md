# HTMLab

Plataforma onde alunos publicam os sites que fizeram (HTML, CSS e JavaScript) e qualquer pessoa abre e usa.

## Rodar no computador

```bash
npm install
npm run dev          # http://localhost:4000
```

Cadastre-se na plataforma e dê acesso de administração à sua conta:

```bash
npm run admin -- seu@email.com
```

Testes: `npm test`. Configuração: copie `.env.example` para `.env`.

## O que faz

| Quem | Pode |
|---|---|
| Visitante | ver, buscar e filtrar por turma; usar cada projeto em tela cheia, nos formatos computador, tablet e celular, e ver quem desenvolveu |
| Aluno | cadastrar-se, editar e excluir a conta; enviar (ZIP ou pasta), editar, trocar a versão e excluir projetos |
| Administração | tirar projetos do ar, editar ou excluir, gerar senha nova, promover e excluir contas |

Ao receber um projeto, o sistema acha a página inicial, lê título, descrição e tecnologias, escolhe uma capa
e avisa sobre arquivos que faltam. PHP, Python e outros códigos de servidor não são executados nem guardados.

## Acessibilidade

- Toda ação termina com um aviso claro. Excluir, tirar do ar e trocar senha ou permissão pedem confirmação antes.
- Guia em cada tela: abre sozinho na primeira visita e pode ser revisto no botão **Ajuda**. Fica guardado na conta (visitantes: no navegador). Os textos estão em `public/guide.js`.
- Botões com texto, erros ao lado do campo com o que fazer, uso completo por teclado e leitor de tela.

## Segurança: por que há dois endereços

O JavaScript dos alunos roda de verdade. Por isso cada projeto fica em **origem separada** da plataforma
(`SITES_URL` diferente de `APP_URL`; o servidor não inicia se forem iguais). Assim o projeto usa
`localStorage` normalmente, mas não alcança a sessão de quem está logado.

| Modo | `SITES_URL` | Observação |
|---|---|---|
| Subdomínio por projeto (recomendado) | `https://{slug}.projetos.escola.com` | Exige DNS curinga `*.projetos` e certificado curinga. Cada projeto isolado dos outros. |
| Um domínio para todos | `https://projetos.escola.com/{slug}/` | Certificado comum. Projetos compartilham `localStorage` entre si, e caminhos como `/css/x.css` não funcionam. |
| Rede local da escola | `http://192.168.0.10:4001/{slug}/` com `SITES_PORT=4001` | Sem domínio. Mesmas limitações do modo acima. |

Em produção, o ideal é um domínio totalmente diferente para os projetos.

## Publicar (Docker, Easypanel)

O `Dockerfile` está pronto. Defina `APP_URL`, `SITES_URL`, `TRUST_PROXY=1` e `REGISTRATION_CODE`,
monte um volume em `/data` e aponte os dois domínios para a porta 4000.

Tudo fica em `DATA_DIR`: banco, capas e sites. Faça backup dessa pasta.
Rode uma única instância (SQLite e limites de tentativa ficam no processo).
