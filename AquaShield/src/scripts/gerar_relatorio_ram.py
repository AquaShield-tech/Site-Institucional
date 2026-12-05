import html
import json
import os
import sys
import tempfile
from datetime import datetime
from io import BytesIO

from slack_sdk import WebClient
from slack_sdk.errors import SlackApiError
from xhtml2pdf import pisa


def texto_seguro(valor):
    return html.escape(str(valor if valor is not None else ""))


def numero(valor):
    try:
        return float(valor or 0)
    except (TypeError, ValueError):
        return 0


def montar_html(dados):
    periodo = texto_seguro(dados["periodo"])
    limite = numero(dados["limiteFalha"])
    em_falha = numero(dados["emFalha"])
    total_ativos = numero(dados["totalAtivos"])
    total_ocorrencias = numero(dados["totalOcorrencias"])

    linhas_agrupadas = "".join(
        "<tr><td>{}</td><td>{}</td></tr>".format(
            texto_seguro(item.get("label")),
            int(numero(item.get("falhas")))
        )
        for item in dados["agrupado"]
    )
    if not linhas_agrupadas:
        linhas_agrupadas = '<tr><td colspan="2">Nenhuma falha registrada neste intervalo.</td></tr>'

    linhas_historico = "".join(
        "<tr><td>{}</td><td>{}</td><td>{}</td><td>{:.2f}%</td></tr>".format(
            texto_seguro(registro.get("data_hora")),
            texto_seguro(registro.get("maquina") or "Máquina #{}".format(registro.get("id_maquina", ""))),
            texto_seguro(registro.get("cco")),
            numero(registro.get("valor_capturado"))
        )
        for registro in dados["historico"]
    )
    if not linhas_historico:
        linhas_historico = '<tr><td colspan="4">Nenhum evento acima do limite encontrado.</td></tr>'

    return """<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<style>
    @page {{ size: A4; margin: 28pt; }}
    body {{ font-family: Helvetica, Arial, sans-serif; color: #112d40; font-size: 10pt; }}
    h1 {{ color: #0d84b2; font-size: 18pt; margin-bottom: 4pt; }}
    h2 {{ color: #112d40; font-size: 13pt; margin-top: 20pt; }}
    .subtitulo {{ color: #5b707d; font-size: 9pt; }}
    .resumo {{ background-color: #eef5f8; padding: 10pt; margin-top: 16pt; }}
    .resumo p {{ margin: 5pt 0; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: 8pt; }}
    th {{ background-color: #073442; color: white; text-align: left; }}
    th, td {{ border: 1px solid #dce5eb; padding: 6pt; }}
    .rodape {{ color: #8294a2; font-size: 8pt; text-align: center; margin-top: 18pt; }}
</style>
</head>
<body>
    <h1>AquaShield - Relatório de Falhas de Memória RAM</h1>
    <div class="subtitulo">Emitido em: {emitido} | Período: {periodo} | Parâmetro de falha: &gt; {limite:.0f}%</div>

    <div class="resumo">
        <h2>1. Resumo Operacional</h2>
        <p>Máquinas com RAM em falha (últimas 24h): <strong>{em_falha:.0f}</strong></p>
        <p>Total de memórias RAM ativas: <strong>{total_ativos:.0f}</strong></p>
        <p>Ocorrências registradas no período ({periodo}): <strong>{total_ocorrencias:.0f}</strong></p>
    </div>

    <h2>2. Ocorrências Agrupadas no Período</h2>
    <table>
        <thead><tr><th>Período</th><th>Ocorrências</th></tr></thead>
        <tbody>{linhas_agrupadas}</tbody>
    </table>

    <h2>3. Histórico Detalhado de Erros Capturados (Últimos 30 registros)</h2>
    <table>
        <thead><tr><th>Data e hora</th><th>Máquina</th><th>CCO</th><th>Uso capturado</th></tr></thead>
        <tbody>{linhas_historico}</tbody>
    </table>

    <div class="rodape">AquaShield - Sistema de Monitoramento de Infraestrutura</div>
</body>
</html>
""".format(
        emitido=datetime.now().strftime("%d/%m/%Y %H:%M:%S"),
        periodo=periodo,
        limite=limite,
        em_falha=em_falha,
        total_ativos=total_ativos,
        total_ocorrencias=total_ocorrencias,
        linhas_agrupadas=linhas_agrupadas,
        linhas_historico=linhas_historico
    )


def gerar_e_enviar(dados):
    token = os.environ.get("SLACK_BOT_TOKEN", "").strip()
    canal = os.environ.get("SLACK_CHANNEL_ID", "").strip()
    if not token:
        raise RuntimeError("SLACK_BOT_TOKEN não configurado no servidor.")
    if not token.startswith("xoxb-"):
        raise RuntimeError(
            "SLACK_BOT_TOKEN deve ser um Bot User OAuth Token do Slack, iniciado por xoxb-. "
            "Atualize a variável no arquivo .env.dev."
        )
    if not canal:
        raise RuntimeError("SLACK_CHANNEL_ID não configurado no servidor.")

    conteudo_pdf = BytesIO()
    status_pdf = pisa.CreatePDF(
        montar_html(dados).encode("utf-8"),
        dest=conteudo_pdf,
        encoding="utf-8"
    )
    if status_pdf.err:
        raise RuntimeError("Falha ao renderizar o relatório PDF.")

    caminho_pdf = None
    try:
        with tempfile.NamedTemporaryFile(prefix="aquashield_ram_", suffix=".pdf", delete=False) as arquivo:
            caminho_pdf = arquivo.name
            arquivo.write(conteudo_pdf.getvalue())

        periodo = dados["periodo"]
        nome_arquivo = "relatorio_ram_aquashield_{}_{}.pdf".format(
            periodo,
            datetime.now().strftime("%Y%m%d_%H%M%S")
        )
        comentario = (
            "*Relatório AquaShield de RAM ({})*\n"
            "• RAMs em falha (24h): *{}*\n"
            "• Ocorrências no período: *{}*"
        ).format(periodo, int(numero(dados["emFalha"])), int(numero(dados["totalOcorrencias"])))

        resposta = WebClient(token=token).files_upload_v2(
            channel=canal,
            file=caminho_pdf,
            title=nome_arquivo,
            initial_comment=comentario
        )
        return {
            "ok": True,
            "file_id": resposta.get("file", {}).get("id"),
            "permalink": resposta.get("file", {}).get("permalink")
        }
    except SlackApiError as erro:
        codigo = erro.response.get("error", "erro_desconhecido")
        if codigo in ("invalid_auth", "not_authed"):
            raise RuntimeError(
                "O Slack rejeitou SLACK_BOT_TOKEN. Gere ou copie novamente o Bot User OAuth Token "
                "iniciado por xoxb- e atualize o arquivo .env.dev."
            ) from erro
        raise RuntimeError("Erro na API do Slack: {}".format(codigo)) from erro
    finally:
        if caminho_pdf and os.path.exists(caminho_pdf):
            os.remove(caminho_pdf)


def main():
    try:
        dados = json.load(sys.stdin)
        if not isinstance(dados, dict):
            raise ValueError("Os dados do relatório devem ser um objeto JSON.")
        if dados.get("periodo") not in ("24h", "7d", "30d"):
            raise ValueError("Período inválido para o relatório.")
        for chave in ("agrupado", "historico"):
            if not isinstance(dados.get(chave), list):
                raise ValueError("Dados inválidos para a seção {}.".format(chave))

        print(json.dumps(gerar_e_enviar(dados), ensure_ascii=False))
        return 0
    except Exception as erro:
        print(json.dumps({"ok": False, "erro": str(erro)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
