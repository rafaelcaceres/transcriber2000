# Transcriber2000

App de transcrição de áudio/vídeo usando React, Convex e Scribe v3 da ElevenLabs.

## Setup

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar Convex

```bash
npx convex dev
```

Isso vai:
- Pedir para você fazer login no Convex (cria uma conta gratuita)
- Criar um projeto no Convex
- Gerar o arquivo `.env.local` com a URL do Convex

### 3. Configurar as APIs

Crie uma [chave da API](https://elevenlabs.io/app/settings/api-keys) com permissão de escrita em Speech to Text e leitura em User para consultar os créditos. Salve-a como
`ELEVENLABS_API_KEY` em **Settings → Environment Variables** no painel do Convex.
Para o GPT-Transcribe, configure também `OPENAI_API_KEY` no Convex. As chaves ficam no backend de cada ambiente. As tarifas em `convex/costs.ts` alimentam as estimativas antes do envio.

Para vídeos públicos do YouTube, configure `SUPADATA_API_KEY` somente no Convex.
O app tenta as legendas diretas, depois a Supadata em [modo native](https://docs.supadata.ai/get-transcript)
e, se autorizado no formulário, o Scribe v3. Consultas à Supadata podem consumir
créditos mesmo sem legendas. O histórico reutiliza o resultado do mesmo vídeo.

O acesso ao app exige uma senha única, verificada no backend. Defina uma senha longa e
aleatória em `APP_PASSWORD` no Convex; sem ela, ninguém entra. Trocar o valor encerra
o acesso dos navegadores que usavam a senha anterior.

### 4. Rodar o projeto

Em um terminal, mantenha o Convex rodando:
```bash
npx convex dev
```

Em outro terminal, inicie o frontend:
```bash
npm run dev
```

Acesse: http://localhost:5173

## Deploy na Vercel

### 1. Criar repositório no GitHub

```bash
git init
git add .
git commit -m "Initial commit"
gh repo create transcriber2000 --public --source=. --push
```

### 2. Deploy do Convex para produção

```bash
npx convex deploy
```

### 3. Conectar Vercel ao GitHub

1. Acesse https://vercel.com
2. Importe o repositório do GitHub
3. Adicione a variável de ambiente `VITE_CONVEX_URL` com a URL de produção do Convex

## Tecnologias

- React + TypeScript + Vite
- Convex (backend + database)
- Tailwind CSS
- ElevenLabs Speech to Text (`scribe_v3`)
