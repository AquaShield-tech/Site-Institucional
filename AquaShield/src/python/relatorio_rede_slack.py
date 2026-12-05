from io import BytesIO
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

API_PADRAO = "https://slack.com/api"
TEMPO_LIMITE_S = 30

ERROS_AMIGAVEIS = {
    "not_authed": "Token do Slack ausente ou inválido.",
    "invalid_auth": "Token do Slack inválido.",
    "account_inactive": "Token do Slack inativo.",
    "token_revoked": "Token do Slack revogado.",
    "missing_scope": "O app do Slack não tem a permissão files:write (e chat:write).",
    "channel_not_found": "Canal não encontrado. Confira o SLACK_CHANNEL_ID.",
    "not_in_channel": "O bot não está no canal. Use /invite @nome-do-bot no Slack.",
    "is_archived": "O canal está arquivado.",
    "file_uploads_disabled": "O envio de arquivos está desativado neste workspace.",
    "ratelimited": "Limite de requisições do Slack atingido. Tente novamente em instantes.",
}


class ErroSlack(Exception):
    pass


def carregar_env_local():
    """Lê .env local caso exista (útil em testes fora do Docker), sem sobrescrever o ambiente."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    for rel in (".env", "../../.env", "../../.env.dev"):
        caminho = os.path.abspath(os.path.join(base_dir, rel))
        if not os.path.isfile(caminho):
            continue
        with open(caminho, encoding="utf-8") as arquivo:
            for linha in arquivo:
                linha = linha.strip()
                if not linha or linha.startswith("#") or "=" not in linha:
                    continue
                chave, valor = linha.split("=", 1)
                os.environ.setdefault(chave.strip(), valor.strip().strip('"').strip("'"))


def formatar_br(valor, casas=2):
    numero = float(valor or 0)
    formatado = f"{numero:,.{casas}f}"
    return formatado.replace(",", "X").replace(".", ",").replace("X", ".")


def montar_pdf_rede(dados):
    """Monta o PDF no modelo institucional AquaShield em 1 página A4."""
    buffer = BytesIO()
    margem = 34
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=margem,
        rightMargin=margem,
        topMargin=28,
        bottomMargin=24,
    )
    largura = doc.width

    azul_escuro = colors.HexColor("#0f2537")
    azul_destaque = colors.HexColor("#0d84b2")
    verde = colors.HexColor("#10b981")
    ambar = colors.HexColor("#f59e0b")
    vermelho = colors.HexColor("#dc2626")
    cinza_claro = colors.HexColor("#f8fafc")
    cinza_borda = colors.HexColor("#cbd5e1")
    texto_escuro = colors.HexColor("#0f2537")
    texto_medio = colors.HexColor("#475569")
    texto_suave = colors.HexColor("#64748b")

    estilo_titulo_header = ParagraphStyle(
        "TituloHeader",
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        textColor=colors.white,
    )
    estilo_sub_header = ParagraphStyle(
        "SubHeader",
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#cbd5e1"),
    )
    estilo_secao = ParagraphStyle(
        "Secao",
        fontName="Helvetica-Bold",
        fontSize=10.5,
        leading=14,
        textColor=azul_escuro,
    )
    estilo_label_pequeno = ParagraphStyle(
        "LabelPequeno",
        fontName="Helvetica-Bold",
        fontSize=7.5,
        leading=10,
        textColor=texto_suave,
    )
    estilo_valor_box = ParagraphStyle(
        "ValorBox",
        fontName="Helvetica-Bold",
        fontSize=9.5,
        leading=13,
        textColor=texto_escuro,
    )
    estilo_meta_box = ParagraphStyle(
        "MetaBox",
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=texto_medio,
    )
    estilo_rodape = ParagraphStyle(
        "Rodape",
        fontName="Helvetica",
        fontSize=8,
        leading=11,
        alignment=1,
        textColor=colors.HexColor("#94a3b8"),
    )

    elementos = []

    # 1. Cabeçalho institucional
    janela = escape(str(dados.get("janela", "1h")))
    data_emissao = escape(str(dados.get("dataEmissao", "")))
    cabecalho = Table(
        [
            [Paragraph("AQUASHIELD • RELATÓRIO DE INFRAESTRUTURA DE REDE", estilo_titulo_header)],
            [
                Paragraph(
                    f"Telemetria SCADA / ETA  •  Janela analisada: Últimas {janela}  •  Emitido em {data_emissao}",
                    estilo_sub_header,
                )
            ],
        ],
        colWidths=[largura],
    )
    cabecalho.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), azul_escuro),
                ("LEFTPADDING", (0, 0), (-1, -1), 16),
                ("RIGHTPADDING", (0, 0), (-1, -1), 16),
                ("TOPPADDING", (0, 0), (0, 0), 12),
                ("BOTTOMPADDING", (0, 0), (0, 0), 2),
                ("TOPPADDING", (0, 1), (0, 1), 0),
                ("BOTTOMPADDING", (0, 1), (0, 1), 12),
            ]
        )
    )
    elementos.append(cabecalho)
    elementos.append(Spacer(1, 12))

    # 2. Identificação da Estação
    nome_cco = escape(str(dados.get("nomeCco", "CCO")))
    id_eta = escape(str(dados.get("idEta", "1")))
    hostname = escape(str(dados.get("hostname", "Estação")))
    id_maquina = escape(str(dados.get("idMaquina", "")))
    mac_address = escape(str(dados.get("macAddress", "N/A")))
    cap_fmt = escape(str(dados.get("capacidadeFmt", "1.0 Gbps")))
    vel_placa_fmt = escape(str(dados.get("velocidadePlacaFmt", "1.0 Gbps")))

    bloco_estacao = Table(
        [
            [
                Paragraph("ESTAÇÃO / CCO", estilo_label_pequeno),
                Paragraph("HOSTNAME (ID)", estilo_label_pequeno),
                Paragraph("INTERFACE (MAC)", estilo_label_pequeno),
            ],
            [
                Paragraph(f"{nome_cco} (ETA #{id_eta})", estilo_valor_box),
                Paragraph(f"{hostname} (#{id_maquina})", estilo_valor_box),
                Paragraph(mac_address, estilo_valor_box),
            ],
            [
                Paragraph(
                    f"Capacidade contratada: <b>{cap_fmt}</b>   |   Velocidade física negociada (OSHI): <b>{vel_placa_fmt}</b>",
                    estilo_meta_box,
                ),
                "",
                "",
            ],
        ],
        colWidths=[largura * 0.40, largura * 0.30, largura * 0.30],
    )
    bloco_estacao.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), cinza_claro),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#e2e8f0")),
                ("SPAN", (0, 2), (2, 2)),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
                ("TOPPADDING", (0, 1), (-1, 1), 1),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 4),
                ("TOPPADDING", (0, 2), (-1, 2), 2),
                ("BOTTOMPADDING", (0, 2), (-1, 2), 8),
            ]
        )
    )
    elementos.append(bloco_estacao)
    elementos.append(Spacer(1, 14))

    # 3. Resumo Executivo e Saúde do Link (4 KPIs)
    elementos.append(Paragraph("1. Resumo Executivo e Saúde do Link", estilo_secao))
    elementos.append(Spacer(1, 6))

    score = int(dados.get("score", 100))
    cor_score = "#10b981" if score >= 85 else ("#f59e0b" if score >= 60 else "#dc2626")
    perda_atual = float(dados.get("perdaAtual", 0))
    cor_perda = "#10b981" if perda_atual < 0.5 else "#dc2626"

    kpis_info = [
        (
            "INTEGRIDADE DO LINK",
            f"{score} / 100",
            escape(str(dados.get("statusIntegridade", "Excelente"))),
            cor_score,
        ),
        (
            "UTILIZAÇÃO ATUAL",
            f"{formatar_br(dados.get('percentualUso', 0), 1)}%",
            f"{formatar_br(dados.get('vazaoAtualMbps', 0), 2)} Mbps ativos",
            "#0d84b2",
        ),
        (
            "LATÊNCIA P95",
            f"{formatar_br(dados.get('latenciaP95', 0), 1)} ms",
            f"Pico: {formatar_br(dados.get('latenciaPico', 0), 1)} ms",
            "#0f2537",
        ),
        (
            "PERDA DE PACOTES",
            f"{formatar_br(perda_atual, 2)}%",
            "Dentro da meta (&lt;0,5%)" if perda_atual < 0.5 else "Acima da meta",
            cor_perda,
        ),
    ]

    cards_kpi = []
    for titulo_k, valor_k, sub_k, cor_hex in kpis_info:
        estilo_num = ParagraphStyle(
            f"Num_{titulo_k}",
            fontName="Helvetica-Bold",
            fontSize=13,
            leading=16,
            textColor=colors.HexColor(cor_hex),
        )
        card = Table(
            [
                [Paragraph(titulo_k, estilo_label_pequeno)],
                [Paragraph(valor_k, estilo_num)],
                [Paragraph(sub_k, estilo_meta_box)],
            ],
            colWidths=[(largura - 24) / 4],
        )
        card.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                    ("BOX", (0, 0), (-1, -1), 0.75, cinza_borda),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, 0), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
                    ("TOPPADDING", (0, 1), (-1, 1), 1),
                    ("BOTTOMPADDING", (0, 1), (-1, 1), 2),
                    ("TOPPADDING", (0, 2), (-1, 2), 1),
                    ("BOTTOMPADDING", (0, 2), (-1, 2), 7),
                ]
            )
        )
        cards_kpi.append(card)

    largura_card = (largura - 24) / 4
    grade_kpis = Table(
        [[cards_kpi[0], "", cards_kpi[1], "", cards_kpi[2], "", cards_kpi[3]]],
        colWidths=[largura_card, 8, largura_card, 8, largura_card, 8, largura_card],
    )
    grade_kpis.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    elementos.append(grade_kpis)
    elementos.append(Spacer(1, 14))

    # 4. Tabela Consolidada dos Parâmetros Capturados
    elementos.append(Paragraph(f"2. Parâmetros de Rede Capturados ({janela})", estilo_secao))
    elementos.append(Spacer(1, 6))

    estilo_th = ParagraphStyle(
        "TH", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=colors.white
    )
    estilo_th_dir = ParagraphStyle(
        "THDir",
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11,
        alignment=2,
        textColor=colors.white,
    )
    estilo_td_nome = ParagraphStyle(
        "TDNome", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=texto_escuro
    )
    estilo_td_num = ParagraphStyle(
        "TDNum",
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        alignment=2,
        textColor=texto_medio,
    )
    estilo_td_max = ParagraphStyle(
        "TDMax",
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11,
        alignment=2,
        textColor=texto_escuro,
    )

    linhas_tabela = [
        [
            Paragraph("Parâmetro Monitorado", estilo_th),
            Paragraph("Amostras", estilo_th_dir),
            Paragraph("Mínimo", estilo_th_dir),
            Paragraph("Média", estilo_th_dir),
            Paragraph("Pico (Máx.)", estilo_th_dir),
        ]
    ]

    for item in dados.get("tabelaParametros", []):
        linhas_tabela.append(
            [
                Paragraph(escape(str(item.get("nome", ""))), estilo_td_nome),
                Paragraph(escape(str(item.get("amostras", 0))), estilo_td_num),
                Paragraph(escape(str(item.get("minimo", "—"))), estilo_td_num),
                Paragraph(escape(str(item.get("media", "—"))), estilo_td_num),
                Paragraph(escape(str(item.get("maximo", "—"))), estilo_td_max),
            ]
        )

    tabela_params = Table(
        linhas_tabela,
        colWidths=[largura * 0.40, largura * 0.13, largura * 0.15, largura * 0.15, largura * 0.17],
    )
    tabela_params.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), azul_escuro),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, cinza_claro]),
                ("GRID", (0, 1), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elementos.append(tabela_params)
    elementos.append(Spacer(1, 14))

    # 5. Análise Preditiva e Correlação Carga x Latência
    elementos.append(Paragraph("3. Análise Preditiva e Correlação Carga × Latência", estilo_secao))
    elementos.append(Spacer(1, 6))

    sat_texto = escape(str(dados.get("saturacaoTexto", "Estável")))
    sens_texto = escape(str(dados.get("sensibilidadeTexto", "0,00 ms a cada 100 Mbps")))
    bloco_preditivo = Table(
        [
            [Paragraph(f"<b>Previsão de saturação:</b> {sat_texto}", estilo_meta_box)],
            [Paragraph(f"<b>Sensibilidade da latência:</b> {sens_texto}", estilo_meta_box)],
        ],
        colWidths=[largura],
    )
    bloco_preditivo.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), cinza_claro),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#e2e8f0")),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
                ("TOPPADDING", (0, 1), (-1, 1), 2),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 7),
            ]
        )
    )
    elementos.append(bloco_preditivo)
    elementos.append(Spacer(1, 14))

    # 6. Ocorrências Recentes e Diagnóstico Operacional
    elementos.append(Paragraph("4. Ocorrências Recentes e Diagnóstico Operacional", estilo_secao))
    elementos.append(Spacer(1, 6))

    alertas = dados.get("alertas", [])
    if not alertas:
        estilo_ok = ParagraphStyle(
            "AlertaOk",
            fontName="Helvetica",
            fontSize=8.5,
            leading=12,
            textColor=colors.HexColor("#065f46"),
        )
        box_alerta = Table(
            [
                [
                    Paragraph(
                        "Nenhuma violação de limite registrada na tabela leitura_alerta durante o período.",
                        estilo_ok,
                    )
                ]
            ],
            colWidths=[largura],
        )
        box_alerta.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#ecfdf5")),
                    ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#a7f3d0")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 12),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        elementos.append(box_alerta)
        elementos.append(Spacer(1, 8))
    else:
        for ev in alertas[:3]:
            eh_critico = ev.get("nivel") == "critico"
            cor_fundo = colors.HexColor("#fef2f2" if eh_critico else "#fffbeb")
            cor_txt = colors.HexColor("#991b1b" if eh_critico else "#92400e")
            estilo_ev = ParagraphStyle(
                "Ev", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=cor_txt
            )
            nivel_txt = escape(str(ev.get("nivel", "alerta")).upper())
            desc_txt = escape(str(ev.get("descricao", "")))
            tempo_txt = escape(str(ev.get("tempo", "")))
            box_ev = Table(
                [[Paragraph(f"[{nivel_txt}] {desc_txt}  •  {tempo_txt}", estilo_ev)]],
                colWidths=[largura],
            )
            box_ev.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), cor_fundo),
                        ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#e2e8f0")),
                        ("LEFTPADDING", (0, 0), (-1, -1), 12),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            elementos.append(box_ev)
            elementos.append(Spacer(1, 4))
        elementos.append(Spacer(1, 4))

    recomendacao = escape(str(dados.get("recomendacao", "Operação nominal.")))
    elementos.append(Paragraph("<b>Recomendação técnica:</b>", estilo_meta_box))
    elementos.append(Spacer(1, 2))
    elementos.append(Paragraph(recomendacao, estilo_meta_box))
    elementos.append(Spacer(1, 14))

    # Rodapé
    elementos.append(
        Paragraph(
            "AquaShield Monitoring • Documento gerado automaticamente a partir da telemetria de rede.",
            estilo_rodape,
        )
    )

    doc.build(elementos)
    return buffer.getvalue()


def requisitar(req):
    try:
        with urllib.request.urlopen(req, timeout=TEMPO_LIMITE_S) as resposta:
            return resposta.read()
    except urllib.error.HTTPError as erro:
        if erro.code == 429:
            raise ErroSlack(ERROS_AMIGAVEIS["ratelimited"])
        raise ErroSlack(f"O Slack respondeu com HTTP {erro.code}.")
    except urllib.error.URLError as erro:
        raise ErroSlack(f"Não foi possível conectar ao Slack: {erro.reason}")


def chamar_api(base, metodo, token, dados=None, corpo_json=None):
    if corpo_json is not None:
        corpo = json.dumps(corpo_json).encode("utf-8")
        tipo = "application/json; charset=utf-8"
    else:
        corpo = urllib.parse.urlencode(dados or {}).encode("utf-8")
        tipo = "application/x-www-form-urlencoded"

    req = urllib.request.Request(
        f"{base}/{metodo}",
        data=corpo,
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": tipo},
    )

    resposta = json.loads(requisitar(req).decode("utf-8"))
    if not resposta.get("ok"):
        codigo = resposta.get("error", "erro_desconhecido")
        raise ErroSlack(ERROS_AMIGAVEIS.get(codigo, f"Erro do Slack: {codigo}"))

    return resposta


def enviar_pdf_slack(pdf_bytes, nome_arquivo, mensagem, token, canal, base=API_PADRAO):
    # 1) Solicita URL temporária de upload
    etapa1 = chamar_api(
        base,
        "files.getUploadURLExternal",
        token,
        dados={"filename": nome_arquivo, "length": len(pdf_bytes)},
    )

    # 2) Envia os bytes do PDF
    req_upload = urllib.request.Request(
        etapa1["upload_url"],
        data=pdf_bytes,
        method="POST",
        headers={"Content-Type": "application/octet-stream"},
    )
    requisitar(req_upload)

    # 3) Publica no canal configurado
    corpo = {
        "files": [{"id": etapa1["file_id"], "title": nome_arquivo}],
        "channel_id": canal,
    }
    if mensagem:
        corpo["initial_comment"] = mensagem

    etapa3 = chamar_api(base, "files.completeUploadExternal", token, corpo_json=corpo)
    arquivos = etapa3.get("files") or [{}]

    return {
        "ok": True,
        "arquivo": nome_arquivo,
        "file_id": etapa1["file_id"],
        "permalink": arquivos[0].get("permalink"),
    }


def main():
    carregar_env_local()

    token = os.environ.get("SLACK_BOT_TOKEN", "").strip()
    canal = os.environ.get("SLACK_CHANNEL_ID", "").strip()
    base = os.environ.get("SLACK_API_URL", API_PADRAO).rstrip("/")

    try:
        if not token:
            raise ErroSlack("SLACK_BOT_TOKEN não configurado no ambiente.")
        if not canal:
            raise ErroSlack("SLACK_CHANNEL_ID não configurado no ambiente.")

        entrada_bruta = sys.stdin.read()
        if not entrada_bruta.strip():
            raise ErroSlack("Nenhum dado JSON recebido para gerar o relatório.")

        dados = json.loads(entrada_bruta)

        hostname_limpo = re.sub(r"[^a-zA-Z0-9_-]", "_", str(dados.get("hostname", "Estacao")))
        janela = str(dados.get("janela", "1h"))
        nome_arquivo = f"Relatorio_Rede_{hostname_limpo}_{janela}.pdf"

        nome_cco = dados.get("nomeCco", "CCO")
        score = dados.get("score", 100)
        pct_uso = formatar_br(dados.get("percentualUso", 0), 1)
        vazao_mbps = formatar_br(dados.get("vazaoAtualMbps", 0), 2)

        comentario = (
            f":bar_chart: *Relatório de Telemetria de Rede — {dados.get('hostname', 'Estação')}* ({nome_cco})\n"
            f"• *Janela:* Últimas {janela}   |   *Integridade:* {score}/100   |   *Uso atual:* {pct_uso}% ({vazao_mbps} Mbps)"
        )

        pdf_bytes = montar_pdf_rede(dados)
        resultado = enviar_pdf_slack(pdf_bytes, nome_arquivo, comentario, token, canal, base)
        print(json.dumps(resultado, ensure_ascii=False))
        return 0

    except ErroSlack as erro:
        print(json.dumps({"ok": False, "erro": str(erro)}, ensure_ascii=False))
        return 1
    except Exception as erro:
        print(json.dumps({"ok": False, "erro": f"Falha ao gerar/enviar PDF: {erro}"}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())