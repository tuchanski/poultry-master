#!/bin/zsh
set -eu
cd -- "${0:A:h}"

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  print "Instale o Node.js 22.13 ou superior para iniciar o Poultry Master."
  read -r "?Pressione Enter para fechar."
  exit 1
fi
if ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number); process.exit(major>22 || (major===22 && minor>=13) ? 0 : 1)'; then
  print "O Poultry Master precisa do Node.js 22.13 ou superior."
  read -r "?Pressione Enter para fechar."
  exit 1
fi

poultry_url="http://127.0.0.1:${PORT:-3001}"
if curl --connect-timeout 1 --max-time 2 --fail --silent "${poultry_url}/api/health" | /usr/bin/grep -q '"mode":"real"'; then
  open "$poultry_url"
  exit 0
fi

if [[ ! -d node_modules ]]; then
  npm ci
fi
print "Preparando o Poultry Master…"
npm run build
node web/backend/dist/server.js &
poultry_server_pid=$!
trap 'kill "$poultry_server_pid" 2>/dev/null || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for poultry_attempt in {1..100}; do
  if curl --connect-timeout 1 --max-time 2 --fail --silent "${poultry_url}/api/health" >/dev/null; then
    open "$poultry_url"
    print "Poultry Master aberto em ${poultry_url}"
    print "Mantenha esta janela aberta. Pressione Ctrl+C para encerrar."
    wait "$poultry_server_pid"
    exit 0
  fi
  if ! kill -0 "$poultry_server_pid" 2>/dev/null; then
    print "Não foi possível iniciar o servidor. Confira a mensagem acima."
    read -r "?Pressione Enter para fechar."
    exit 1
  fi
  sleep 0.1
done
print "O servidor ainda está iniciando. Acesse ${poultry_url} quando estiver pronto."
wait "$poultry_server_pid"
