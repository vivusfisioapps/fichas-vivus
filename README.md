# Fichas Vivus

Cópia de desenvolvimento da app de fichas da VivusFisio, publicada em `https://vivusfisioapps.github.io/fichas-vivus/`. A app original `nandojorge/fichas` é independente.

## Como funciona

- `/entrar/` permite entrar por email e palavra-passe ou pedir um link de acesso. Após a primeira entrada por link, cada utilizador aprovado pode definir a sua palavra-passe em `/inicio/`. Só utilizadores convidados e com um perfil ativo em `public.profiles` acedem às fichas.
- `/agenda/` apresenta sessões futuras sem ficha guardada. O administrador vê todas; cada fisioterapeuta vê apenas as sessões associadas ao seu perfil.
- Ao abrir uma sessão, a ficha fica editável. Só é criada na base ao guardar. Depois passa para «Em edição». Sair com alterações por guardar pede confirmação.
- `/clinica/` abre a lista de fichas em edição do mesmo espaço de trabalho.
- Na avaliação é possível adicionar vários testes e exercícios, cada um com a sua observação. O próximo grupo só pode ser criado depois de preencher o anterior. As avaliações antigas são apresentadas no novo formato sem perder os campos já guardados.
- «Fechar e gerar PDF» guarda primeiro as alterações, produz um PDF e fecha a ficha. «Fechada» significa preparada para a visita; a ficha fica disponível para consulta em `/clinica/?estado=fechadas` e deixa de poder ser editada. Se o PDF ou o fecho falhar, a ficha continua em edição.
- Os novos PDFs ficam no bucket privado `fichas-vivus-documentos` do Supabase, separado dos documentos antigos. O administrador e a fisioterapeuta atualmente associada à ficha podem abrir o PDF através da app, sujeitos às mesmas regras de acesso das fichas. Não são criados links públicos.
- `/inicio/` reúne os acessos. O protótipo antigo da raiz usa apenas dados fictícios e armazenamento local do navegador.
- Em `/inicio/`, o administrador pode abrir «Gerir acessos», consultar os perfis e adicionar uma fisioterapeuta por email e pelo nome exato da lista de sessões. A função `manage-access` cria a conta Auth sem palavra-passe e o perfil com papel `therapist`; nenhuma chave secreta chega ao navegador. A primeira entrada é por link de email e a própria pessoa define a palavra-passe. O envio para endereços externos exige SMTP próprio no Supabase.

O registo livre está desativado no Supabase. O email autenticado tem de corresponder ao email de um perfil ativo; as políticas da base aplicam esta regra a sessões e fichas. Cada utilizador aprovado define a sua palavra-passe após entrar uma vez por link. O mínimo é 12 caracteres e a alteração de palavra-passe requer uma sessão recente.

As fichas e as sessões da nova app são guardadas no projeto Supabase `qlmynrfszahtfouybpap`. As tabelas `profiles`, `sessions`, `clinical_forms` e `sync_state` têm Row Level Security. O navegador usa apenas a chave pública do projeto. Perfis e sessões são criados pelo servidor ou pelo administrador, não pelo navegador.

## Estado da integração

A folha `sessoes` do Google Sheets da VivusApp 26 continua a ser a origem das marcações. O projeto Google Cloud `fichas-vivus-sync` tem a Google Sheets API ativa e uma conta de serviço usada pela função `sync-sessions`. A chave JSON está guardada apenas nos segredos da função Supabase. O código pede unicamente o âmbito Google Sheets de leitura e importa os campos necessários, sem o telefone.

A primeira sincronização real, em 14/12/2026, importou 44 sessões de hoje em diante, não canceladas. A agenda online foi ativada e a única ficha e sessão fictícias da base foram eliminadas após confirmação. A função fica agendada no Supabase Cron para `0 * * * *` (uma vez por hora, em UTC). O job usa uma chave interna guardada no Supabase Vault; a definição do job contém uma referência ao Vault, sem a chave em texto simples. Uma chamada via `pg_net` devolveu HTTP 200 e 44 sessões. O navegador da app consulta apenas o Supabase e carrega 50 sessões por página.

A coluna `fisioterapeuta` da folha é comparada com `profiles.therapist_name`. O administrador vê todas as sessões; cada fisioterapeuta vê só as suas por RLS. Sete nomes estão ainda sem perfis aprovados; criar os acessos e associar o nome exato da folha para que essas fisioterapeutas vejam as respetivas sessões. Não enviar convites antes de autorização do utilizador.

O login de administrador e o isolamento por fisioterapeuta foram validados com dados fictícios em 14/12/2026. A função aceita apenas JWT de administrador ou chave interna autenticada por `withSupabase`; a verificação JWT legada da plataforma está desligada apenas para esta função. Uma chamada sem credenciais foi recusada. Os privilégios do papel interno `service_role` estão documentados na segunda migração SQL.

**Atenção operacional:** a folha Google de origem tinha uma permissão `anyone` com edição quando foi inspecionada. Não alterar essa partilha sem confirmar o efeito na VivusApp 26. O código da sincronização usa apenas acesso de leitura; a partilha da folha deve ser revista separadamente para garantir a privacidade da origem.

A migração inicial, a correção de privilégios e a criação do armazenamento privado de PDFs estão em `supabase/migrations/`. A função de sincronização tem testes com linhas fictícias em `supabase/functions/_shared/sync-core.test.js`. As migrações foram aplicadas pelo editor SQL do Supabase; o histórico do CLI ainda precisa de ser alinhado antes de usar `supabase db push`. Nunca guardar chaves no repositório.

## Desenvolvimento

```sh
cd web
npm ci
npm run build
node --test test/*.test.js
node --test ../supabase/functions/_shared/sync-core.test.js
python3 ../scripts/verify_release.py
```

`npm run build` gera `agenda/`, `clinica/` e `access/` para GitHub Pages. O modo `?demo=1` funciona apenas no Vite de desenvolvimento e usa dados fictícios em memória.

O visual segue `docs/REFERENCIA-VISUAL-VIVUS.md`: cartões com contorno neutro, sem faixas coloridas laterais, e formulários adaptados ao telemóvel.
