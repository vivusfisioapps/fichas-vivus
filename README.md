# Fichas Vivus

Cópia de desenvolvimento da app de fichas da VivusFisio, publicada em `https://vivusfisioapps.github.io/fichas-vivus/`. A app original `nandojorge/fichas` é independente.

## Como funciona

- `/entrar/` envia um link de acesso por email. Só utilizadores convidados e com um perfil ativo em `public.profiles` entram.
- `/agenda/` apresenta sessões futuras sem ficha guardada. O administrador vê todas; cada fisioterapeuta vê apenas as sessões associadas ao seu perfil.
- Ao abrir uma sessão, a ficha fica editável. Só é criada na base ao guardar. Depois passa para «Em edição». Sair com alterações por guardar pede confirmação.
- `/clinica/` abre a lista de fichas em edição do mesmo espaço de trabalho.
- `/inicio/` reúne os acessos. O protótipo antigo da raiz usa apenas dados fictícios e armazenamento local do navegador.

As fichas e as sessões da nova app são guardadas no projeto Supabase `qlmynrfszahtfouybpap`. As tabelas `profiles`, `sessions`, `clinical_forms` e `sync_state` têm Row Level Security. O navegador usa apenas a chave pública do projeto. Perfis e sessões são criados pelo servidor ou pelo administrador, não pelo navegador.

## Estado da integração

A folha Google Sheets da VivusApp 26 continua a ser a origem das sessões. O login de administrador e o isolamento por fisioterapeuta foram validados com dados fictícios em 14/12/2026. A função `sync-sessions` está publicada com validação própria de JWT/chave secreta e `SOURCE_SHEET_ID` configurado no projeto Supabase. Uma chamada sem credenciais foi recusada. Faltam a conta de serviço Google com acesso de leitura, o segredo `GOOGLE_SERVICE_ACCOUNT_JSON` e a execução de hora a hora. Nunca guardar a credencial Google no repositório.

A versão publicada apresenta apenas sessões fictícias nesta fase. O botão de sincronização está oculto até a função e as credenciais da folha estarem configuradas. Para ativar a agenda real, configurar os segredos, publicar e testar a função, remover os registos fictícios, agendar a sincronização e alterar `TEST_ENVIRONMENT` em `web/src/workspace.js`.

A associação da sessão à fisioterapeuta vem do nome na coluna `fisioterapeuta` da folha, comparado com `profiles.therapist_name`. O administrador vê também sessões sem correspondência. A app carrega 50 sessões por página, sem ler a folha ao abrir.

A migração inicial está em `supabase/migrations/`. A função de sincronização tem testes com linhas fictícias em `supabase/functions/_shared/sync-core.test.js`. A verificação JWT da plataforma está desligada apenas para esta função em `supabase/config.jsonc`; a função valida um JWT de utilizador ou uma chave secreta através de `withSupabase`.

No projeto atual, a migração inicial foi aplicada pelo editor SQL do Supabase. O histórico de migrações do CLI ainda precisa de ser alinhado antes de usar `supabase db push`.

## Desenvolvimento

```sh
cd web
npm ci
npm run build
node --test ../supabase/functions/_shared/sync-core.test.js
python3 ../scripts/verify_release.py
```

`npm run build` gera `agenda/`, `clinica/` e `access/` para GitHub Pages. O modo `?demo=1` funciona apenas no Vite de desenvolvimento e usa dados fictícios em memória.

O visual segue `docs/REFERENCIA-VISUAL-VIVUS.md`: cartões com contorno neutro, sem faixas coloridas laterais, e formulários adaptados ao telemóvel.
