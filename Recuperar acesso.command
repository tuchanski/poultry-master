#!/bin/zsh
set -eu
cd -- "${0:A:h}"

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  print "Instale o Node.js 22.13 ou superior para recuperar o acesso."
  read -r "?Pressione Enter para fechar."
  exit 1
fi
if [[ ! -d node_modules ]]; then
  npm ci
fi
if ! npm run auth:recover; then
  read -r "?Pressione Enter para fechar."
  exit 1
fi
read -r "?Pressione Enter para fechar."
