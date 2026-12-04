#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Envia o resumo em PDF da tela "Visão Geral do Gestor" para um canal do Slack.

Uso (chamado pelo servidor Node em POST /gestor/slack, mas também funciona sozinho):

    python enviar_resumo_slack.py resumo.pdf --nome visao-geral.pdf --mensagem "texto"

Configuração (variáveis de ambiente, definidas no .env / .env.dev do site):

    SLACK_BOT_TOKEN   token do bot (xoxb-...), com os escopos files:write e chat:write
    SLACK_CHANNEL_ID  ID do canal (ex.: C0123456789). O bot precisa estar no canal.

O envio usa o fluxo atual da API do Slack, só com a biblioteca padrão do Python
(sem pip install): files.getUploadURLExternal -> upload -> files.completeUploadExternal.

Saída: uma linha JSON no stdout ({"ok": true, ...} ou {"ok": false, "erro": "..."})
e código de saída 0 (sucesso) ou 1 (falha).
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

API_PADRAO = "https://slack.com/api"
TEMPO_LIMITE_S = 30

ERROS_AMIGAVEIS = {
    "not_authed": "Token do Slack ausente ou inválido.",
    "invalid_auth": "Token do Slack inválido.",
    "account_inactive": "Token do Slack inativo.",
    "token_revoked": "Token do Slack revogado.",
    "missing_scope": "O app do Slack não tem a permissão files:write (e chat:write). Adicione os escopos e reinstale o app.",
    "channel_not_found": "Canal não encontrado. Confira o SLACK_CHANNEL_ID (use o ID, não o nome).",
    "not_in_channel": "O bot não está no canal. No Slack, use /invite @nome-do-bot no canal.",
    "is_archived": "O canal está arquivado.",
    "file_uploads_disabled": "O envio de arquivos está desativado neste workspace.",
    "ratelimited": "Limite de requisições do Slack atingido. Tente novamente em instantes.",
}


class ErroSlack(Exception):
    pass


def carregar_env_local():
    """Lê um arquivo .env ao lado do script (opcional), sem sobrescrever o ambiente."""
    caminho = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if not os.path.isfile(caminho):
        return

    with open(caminho, encoding="utf-8") as arquivo:
        for linha in arquivo:
            linha = linha.strip()
            if not linha or linha.startswith("#") or "=" not in linha:
                continue
            chave, valor = linha.split("=", 1)
            os.environ.setdefault(chave.strip(), valor.strip().strip('"').strip("'"))


def requisitar(req):
    try:
        with urllib.request.urlopen(req, timeout=TEMPO_LIMITE_S) as resposta:
            return resposta.read()
    except urllib.error.HTTPError as erro:
        if erro.code == 429:
            raise ErroSlack(ERROS_AMIGAVEIS["ratelimited"])
        raise ErroSlack("O Slack respondeu com HTTP %d." % erro.code)
    except urllib.error.URLError as erro:
        raise ErroSlack("Não foi possível conectar ao Slack: %s" % erro.reason)


def chamar_api(base, metodo, token, dados=None, corpo_json=None):
    if corpo_json is not None:
        corpo = json.dumps(corpo_json).encode("utf-8")
        tipo = "application/json; charset=utf-8"
    else:
        corpo = urllib.parse.urlencode(dados or {}).encode("utf-8")
        tipo = "application/x-www-form-urlencoded"

    req = urllib.request.Request(
        "%s/%s" % (base, metodo),
        data=corpo,
        method="POST",
        headers={"Authorization": "Bearer %s" % token, "Content-Type": tipo},
    )

    resposta = json.loads(requisitar(req).decode("utf-8"))

    if not resposta.get("ok"):
        codigo = resposta.get("error", "erro_desconhecido")
        raise ErroSlack(ERROS_AMIGAVEIS.get(codigo, "Erro do Slack: %s" % codigo))

    return resposta


def enviar_pdf(caminho_pdf, nome_arquivo, mensagem, token, canal, base=API_PADRAO):
    with open(caminho_pdf, "rb") as arquivo:
        conteudo = arquivo.read()

    if not conteudo.startswith(b"%PDF-"):
        raise ErroSlack("O arquivo informado não é um PDF válido.")

    # 1) pede ao Slack uma URL de upload
    etapa1 = chamar_api(base, "files.getUploadURLExternal", token,
                        dados={"filename": nome_arquivo, "length": len(conteudo)})

    # 2) envia os bytes do PDF para a URL
    req = urllib.request.Request(
        etapa1["upload_url"],
        data=conteudo,
        method="POST",
        headers={"Content-Type": "application/octet-stream"},
    )
    requisitar(req)

    # 3) finaliza e compartilha no canal
    corpo = {
        "files": [{"id": etapa1["file_id"], "title": nome_arquivo}],
        "channel_id": canal,
    }
    if mensagem:
        corpo["initial_comment"] = mensagem

    etapa3 = chamar_api(base, "files.completeUploadExternal", token, corpo_json=corpo)
    arquivos = etapa3.get("files") or [{}]

    return {"ok": True, "file_id": etapa1["file_id"], "permalink": arquivos[0].get("permalink")}


def main():
    carregar_env_local()

    parser = argparse.ArgumentParser(description="Envia o PDF da Visão Geral do Gestor para o Slack.")
    parser.add_argument("pdf", help="caminho do arquivo PDF")
    parser.add_argument("--nome", help="nome do arquivo exibido no Slack")
    parser.add_argument("--mensagem", default="", help="texto que acompanha o arquivo")
    parser.add_argument("--canal", help="ID do canal (padrão: SLACK_CHANNEL_ID)")
    args = parser.parse_args()

    token = os.environ.get("SLACK_BOT_TOKEN", "").strip()
    canal = (args.canal or os.environ.get("SLACK_CHANNEL_ID", "")).strip()
    base = os.environ.get("SLACK_API_URL", API_PADRAO).rstrip("/")

    try:
        if not token:
            raise ErroSlack("SLACK_BOT_TOKEN não configurado no servidor.")
        if not canal:
            raise ErroSlack("SLACK_CHANNEL_ID não configurado no servidor.")
        if not os.path.isfile(args.pdf):
            raise ErroSlack("Arquivo PDF não encontrado.")

        nome = args.nome or os.path.basename(args.pdf)
        resultado = enviar_pdf(args.pdf, nome, args.mensagem, token, canal, base)
        print(json.dumps(resultado, ensure_ascii=False))
        return 0

    except ErroSlack as erro:
        print(json.dumps({"ok": False, "erro": str(erro)}, ensure_ascii=False))
        return 1
    except Exception as erro:  # qualquer falha inesperada vira uma resposta legível
        print(json.dumps({"ok": False, "erro": "Falha inesperada: %s" % erro}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
