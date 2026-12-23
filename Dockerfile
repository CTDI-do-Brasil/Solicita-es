# ==============================================================================
# ESTÁGIO 1: Compilação do Frontend Vite e Preparação
# ==============================================================================
FROM node:20-alpine AS build

WORKDIR /app

# Copia arquivos de definição de dependências
COPY package*.json ./

# Instala todas as dependências necessárias para o build
RUN npm install

# Copia todo o código fonte
COPY . .

# Compila o frontend React (gera pasta dist/)
RUN npm run build

# ==============================================================================
# ESTÁGIO 2: Execução em Produção com Node.js + Express
# ==============================================================================
FROM node:20-alpine AS runner

WORKDIR /app

# Copia arquivos de dependência
COPY package*.json ./

# Instala apenas dependências de produção (incluindo tsx)
RUN npm install --omit=dev

# Copia o build estático do frontend e o código do servidor
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/database ./database
COPY --from=build /app/tsconfig.json ./

# Garante diretório de contingência com permissão para usuário não-root e permite bind na porta 80 sem root
RUN apk add --no-cache libcap \
  && setcap 'cap_net_bind_service=+ep' "$(which node)" \
  && mkdir -p /app/public/uploads/invoices \
  && chown -R node:node /app

# Executa processo como usuário não-root para reduzir superfície de ataque
USER node

# Configurações de ambiente para CapRover
EXPOSE 80
ENV PORT=80
ENV NODE_ENV=production

# Inicia o servidor backend Node.js (que serve tanto a API quanto o frontend compilado)
CMD ["./node_modules/.bin/tsx", "server/index.ts"]
