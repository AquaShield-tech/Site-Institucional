
import json
import os
import time

from datetime import datetime, timezone
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError


# ==========================================
# CONFIGURAÇÕES DO SLACK
# ==========================================

URL_SLACK = "https://slack.com/api/chat.postMessage"

_estados = {}
_proxima_tentativa = 0.0
_aviso_configuracao = False


# ==========================================
# ENVIAR MENSAGEM AO SLACK
# ==========================================

def enviar_mensagem(titulo, campos, recomendacao):

    global _proxima_tentativa
    global _aviso_configuracao

    token = os.getenv("SLACK_BOT_TOKEN", "").strip()
    canal = os.getenv("SLACK_CHANNEL_ID", "").strip()

    if not token.startswith("xoxb-") or not canal:

        if not _aviso_configuracao:

            print(
                "Slack: configure SLACK_BOT_TOKEN "
                "e SLACK_CHANNEL_ID."
            )

            _aviso_configuracao = True

        return False

    if time.monotonic() < _proxima_tentativa:
        return False


    # ==========================================
    # FORMATAR CAMPOS DA MENSAGEM
    # ==========================================

    campos_formatados = [

        {
            "type": "plain_text",
            "text": f"{nome}\n{valor}"[:2000]
        }

        for nome, valor in campos.items()
    ]

    blocos = [

        {
            "type": "header",

            "text": {
                "type": "plain_text",
                "text": titulo[:150]
            }
        },

        {
            "type": "divider"
        },

        {
            "type": "section",
            "fields": campos_formatados
        },

        {
            "type": "divider"
        },

        {
            "type": "section",

            "text": {
                "type": "plain_text",

                "text": (
                    f"Ação recomendada: {recomendacao}"
                )[:3000]
            }
        }
    ]

    texto = (
        titulo
        + "\n"
        + "\n".join(
            f"{nome}: {valor}"
            for nome, valor in campos.items()
        )
        + "\nAção recomendada: "
        + recomendacao
    )

    payload = {

        "channel": canal,

        "text": texto,

        "blocks": blocos,

        "mrkdwn": False,

        "unfurl_links": False,

        "unfurl_media": False
    }


    # ==========================================
    # REQUISIÇÃO HTTP
    # ==========================================

    requisicao = Request(

        URL_SLACK,

        data=json.dumps(
            payload,
            ensure_ascii=False
        ).encode("utf-8"),

        headers={

            "Authorization": f"Bearer {token}",

            "Content-Type":
                "application/json; charset=utf-8"
        },

        method="POST"
    )

    try:

        with urlopen(
            requisicao,
            timeout=5
        ) as resposta:

            dados = json.load(resposta)

        if dados.get("ok") is True:

            _proxima_tentativa = time.monotonic() + 1

            print(
                "Slack: notificação enviada com sucesso!"
            )

            return True

        print(
            "Slack: envio recusado "
            f"({dados.get('error', 'erro_desconhecido')})."
        )

    except HTTPError as erro:

        if erro.code == 429:

            try:

                espera = max(
                    1,
                    int(
                        erro.headers.get(
                            "Retry-After",
                            "30"
                        )
                    )
                )

            except (ValueError, TypeError):

                espera = 30

            _proxima_tentativa = (
                time.monotonic() + espera
            )

            print(
                "Slack: limite de requisições atingido."
            )

            return False

        print(f"Slack: erro HTTP {erro.code}.")

    except (URLError, OSError, ValueError) as erro:

        print(
            "Slack: falha de comunicação "
            f"({type(erro).__name__})."
        )

    _proxima_tentativa = time.monotonic() + 30

    return False


# ==========================================
# CONTROLAR NOTIFICAÇÕES DUPLICADAS
# ==========================================

def notificar_disco(
    id_maquina,
    id_componente,
    hostname,
    metrica,
    estado,
    valor,
    limite,
    recomendacao
):

    niveis = {

        "Normal": 0,

        "Saudável": 0,

        "Atenção": 1,

        "Alerta": 1,

        "Crítico": 2
    }

    nivel = niveis.get(estado)

    if nivel is None:
        return

    chave = (
        id_maquina,
        id_componente,
        metrica
    )

    anterior = _estados.get(chave, 0)

    if nivel <= anterior:

        _estados[chave] = nivel

        return

    severidade = (
        "CRÍTICO" if nivel == 2 else "ALERTA"
    )

    campos = {

        "Máquina":
            f"{hostname} (ID {id_maquina})",

        "Componente":
            f"Disco (ID {id_componente})",

        "Métrica":
            metrica,

        "Severidade":
            severidade,

        "Valor atual":
            valor,

        "Limite / condição":
            limite,

        "Horário (UTC)":
            datetime.now(timezone.utc).strftime(
                "%d/%m/%Y %H:%M:%S"
            )
    }

    sucesso = enviar_mensagem(

        f"AquaShield | {severidade} - {metrica}",

        campos,

        recomendacao
    )

    if sucesso:

        _estados[chave] = nivel


# ==========================================
# TESTE MANUAL DE INTEGRAÇÃO
# ==========================================

if __name__ == "__main__":

    import argparse

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--teste",
        action="store_true"
    )

    args = parser.parse_args()

    if args.teste:

        sucesso = enviar_mensagem(

            "AquaShield | TESTE de integração",

            {

                "Componente": "Disco",

                "Tipo":
                    "Teste manual (não é alerta real)",

                "Horário (UTC)":
                    datetime.now(timezone.utc).strftime(
                        "%d/%m/%Y %H:%M:%S"
                    )
            },

            "Nenhuma ação necessária."
        )

        raise SystemExit(0 if sucesso else 1)

    parser.print_help()
