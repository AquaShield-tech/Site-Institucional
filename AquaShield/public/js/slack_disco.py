import os
import time
import math
import json
import sys

from io import BytesIO
from datetime import datetime, timezone
from xml.sax.saxutils import escape
from uuid import uuid4


# CONFIGURAÇÕES

_estados = {}
_proxima_tentativa = 0.0
_aviso_configuracao = False


# ==========================================
# GERAR RELATÓRIO PDF
# ==========================================

def gerar_pdf(titulo, campos, recomendacao, historico=None):

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4

    from reportlab.lib.styles import (
        getSampleStyleSheet,
        ParagraphStyle
    )

    from reportlab.platypus import (
        SimpleDocTemplate,
        Paragraph,
        Spacer,
        Table,
        TableStyle,
        PageBreak
    )

    arquivo = BytesIO()

    documento = SimpleDocTemplate(
        arquivo,
        pagesize=A4,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40
    )

    elementos = []

    azul = colors.HexColor("#073442")
    cinza = colors.HexColor("#F1F5F9")
    texto = colors.HexColor("#334155")

    severidade = campos.get("Severidade", "RELATÓRIO")

    if severidade == "CRÍTICO":

        cor_severidade = colors.HexColor("#B91C1C")

    elif severidade == "ALERTA":

        cor_severidade = colors.HexColor("#B45309")

    else:

        cor_severidade = azul

    estilos = getSampleStyleSheet()

    estilos.add(
        ParagraphStyle(
            name="CabecalhoAquaShield",
            fontName="Helvetica-Bold",
            fontSize=26,
            leading=32,
            textColor=colors.white
        )
    )

    estilos.add(
        ParagraphStyle(
            name="SubtituloAquaShield",
            fontName="Helvetica",
            fontSize=11,
            leading=16,
            textColor=colors.white
        )
    )

    estilos.add(
        ParagraphStyle(
            name="TituloOcorrencia",
            fontName="Helvetica-Bold",
            fontSize=16,
            leading=22,
            textColor=cor_severidade
        )
    )

    estilos.add(
        ParagraphStyle(
            name="TextoRelatorio",
            fontName="Helvetica",
            fontSize=11,
            leading=17,
            textColor=texto
        )
    )

    estilos.add(
        ParagraphStyle(
            name="CampoTabela",
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=15,
            textColor=azul
        )
    )

    estilos.add(
        ParagraphStyle(
            name="RodapeRelatorio",
            fontName="Helvetica",
            fontSize=9,
            leading=13,
            alignment=1,
            textColor=colors.HexColor("#64748B")
        )
    )

    # CABEÇALHO

    cabecalho = Table(

        [
            [
                Paragraph(
                    "AquaShield",
                    estilos["CabecalhoAquaShield"]
                )
            ],

            [
                Paragraph(
                    "Relatório de monitoramento de disco",
                    estilos["SubtituloAquaShield"]
                )
            ]
        ],

        colWidths=[documento.width]
    )

    cabecalho.setStyle(
        TableStyle([

            ("BACKGROUND", (0, 0), (-1, -1), azul),

            ("LEFTPADDING", (0, 0), (-1, -1), 18),

            ("RIGHTPADDING", (0, 0), (-1, -1), 18),

            ("TOPPADDING", (0, 0), (-1, -1), 10),

            ("BOTTOMPADDING", (0, 0), (-1, -1), 10)
        ])
    )

    elementos.append(cabecalho)
    elementos.append(Spacer(1, 25))

    # TÍTULO

    elementos.append(

        Paragraph(
            escape(str(titulo)),
            estilos["TituloOcorrencia"]
        )
    )

    elementos.append(Spacer(1, 18))

    # TABELA DE INFORMAÇÕES

    dados_tabela = []

    for nome, valor in campos.items():

        dados_tabela.append([

            Paragraph(
                escape(str(nome)),
                estilos["CampoTabela"]
            ),

            Paragraph(
                escape(str(valor)),
                estilos["TextoRelatorio"]
            )
        ])

    tabela = Table(

        dados_tabela,

        colWidths=[
            documento.width * 0.35,
            documento.width * 0.65
        ]
    )

    espacamento = 5 if historico is not None else 12

    tabela.setStyle(

        TableStyle([

            ("ROWBACKGROUNDS", (0, 0), (-1, -1),
             [cinza, colors.white]),

            ("LINEBELOW", (0, 0), (-1, -1),
             0.5, colors.HexColor("#CBD5E1")),

            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),

            ("LEFTPADDING", (0, 0), (-1, -1), 12),

            ("RIGHTPADDING", (0, 0), (-1, -1), 12),

            ("TOPPADDING", (0, 0), (-1, -1), espacamento),

            ("BOTTOMPADDING", (0, 0), (-1, -1), espacamento)
        ])
    )

    elementos.append(tabela)
    elementos.append(Spacer(1, 25))

    # AÇÃO RECOMENDADA

    elementos.append(

        Paragraph(
            "Ação recomendada",
            estilos["CampoTabela"]
        )
    )

    elementos.append(Spacer(1, 8))

    elementos.append(

        Paragraph(
            escape(str(recomendacao)),
            estilos["TextoRelatorio"]
        )
    )

    elementos.append(Spacer(1, 30))

    # HISTÓRICO DO RELATÓRIO MANUAL

    if historico:

        elementos.append(PageBreak())

        elementos.append(

            Paragraph(
                "Histórico recente do armazenamento",
                estilos["TituloOcorrencia"]
            )
        )

        elementos.append(Spacer(1, 12))

        elementos.append(
            grafico_historico(historico, documento.width)
        )

        elementos.append(Spacer(1, 10))

        elementos.append(

            Paragraph(
                "Até 60 capturas recentes, em ordem cronológica. "
                "Horários em UTC. A escala vertical acompanha "
                "os valores observados.",
                estilos["TextoRelatorio"]
            )
        )

        elementos.append(Spacer(1, 20))

    # RODAPÉ

    elementos.append(

        Paragraph(
            "AquaShield | Relatório gerado automaticamente",
            estilos["RodapeRelatorio"]
        )
    )

    documento.build(elementos)

    return arquivo.getvalue()


# ==========================================
# GERAR GRÁFICO HISTÓRICO
# ==========================================

def grafico_historico(historico, largura):

    from reportlab.graphics.shapes import (
        Drawing,
        Line,
        String,
        PolyLine,
        Circle
    )

    from reportlab.lib import colors

    pontos = []

    for item in historico:

        try:

            data = datetime.fromisoformat(
                item["data_hora"].replace("Z", "+00:00")
            )

            valor = float(item["espaco_utilizado"])

            if math.isfinite(valor):

                pontos.append((
                    data.timestamp(),
                    valor,
                    data.strftime("%H:%M:%S")
                ))

        except (KeyError, TypeError, ValueError, OverflowError):

            continue

    pontos.sort()

    desenho = Drawing(largura, 230)

    if not pontos:

        desenho.add(
            String(
                12,
                200,
                "Histórico indisponível",
                fontSize=11
            )
        )

        return desenho

    x0 = 62
    y0 = 35
    x1 = largura - 15
    y1 = 200

    valores = [p[1] for p in pontos]

    margem = max(
        (max(valores) - min(valores)) * 0.1,
        0.05
    )

    minimo = max(0, min(valores) - margem)

    maximo = max(valores) + margem

    primeiro_tempo = pontos[0][0]
    ultimo_tempo = pontos[-1][0]

    azul = colors.HexColor("#087e94")

    for i in range(5):

        y = y0 + (y1 - y0) * i / 4

        desenho.add(

            Line(
                x0, y, x1, y,
                strokeColor=colors.HexColor("#DCE5EB")
            )
        )

        desenho.add(

            String(
                x0 - 5,
                y - 3,
                f"{minimo + (maximo - minimo) * i / 4:.2f}",
                fontSize=8,
                textAnchor="end"
            )
        )

    coordenadas = []

    for tempo, valor, _ in pontos:

        if ultimo_tempo > primeiro_tempo:

            x = x0 + (x1 - x0) * (
                (tempo - primeiro_tempo) /
                (ultimo_tempo - primeiro_tempo)
            )

        else:

            x = (x0 + x1) / 2

        y = y0 + (y1 - y0) * (
            (valor - minimo) / (maximo - minimo)
        )

        coordenadas.extend([x, y])

    if len(coordenadas) >= 4:

        desenho.add(

            PolyLine(
                coordenadas,
                strokeColor=azul,
                strokeWidth=1.5
            )
        )

    for i in range(0, len(coordenadas), 2):

        desenho.add(

            Circle(
                coordenadas[i],
                coordenadas[i + 1],
                1.6,
                fillColor=azul,
                strokeColor=azul
            )
        )

    desenho.add(

        String(
            x0,
            18,
            pontos[0][2],
            fontSize=8
        )
    )

    desenho.add(

        String(
            x1,
            18,
            pontos[-1][2],
            fontSize=8,
            textAnchor="end"
        )
    )

    desenho.add(

        String(
            x0,
            215,
            "Espaço utilizado (GB)",
            fontSize=10,
            fillColor=azul
        )
    )

    return desenho


# ==========================================
# ENVIAR PDF AO SLACK
# ==========================================

def enviar_mensagem(titulo, campos, recomendacao, historico=None):

    global _proxima_tentativa
    global _aviso_configuracao

    token = os.getenv("SLACK_BOT_TOKEN", "").strip()

    canal = os.getenv("SLACK_CHANNEL_ID", "").strip()

    if not token.startswith("xoxb-") or not canal:

        if not _aviso_configuracao:

            print(
                "Slack: configure o token do bot "
                "e o ID do canal no ambiente."
            )

            _aviso_configuracao = True

        return False

    if time.monotonic() < _proxima_tentativa:

        return False

    try:

        from slack_sdk import WebClient
        from slack_sdk.errors import SlackApiError

    except ImportError:

        print("Slack: instale slack-sdk e reportlab.")

        _proxima_tentativa = time.monotonic() + 30

        return False

    try:

        # GERAR PDF

        pdf = gerar_pdf(

            titulo,

            campos,

            recomendacao,

            historico=historico
        )

        horario = datetime.now(timezone.utc).strftime(
            "%Y%m%d_%H%M%S"
        )

        identificador = uuid4().hex[:8]

        nome_arquivo = (
            f"AquaShield_Disco_{horario}_{identificador}.pdf"
        )

        # CONECTAR AO SLACK

        cliente = WebClient(
            token=token,
            timeout=10
        )

        # ENVIO REAL DO PDF

        resposta = cliente.files_upload_v2(

            channel=canal,

            file=pdf,

            filename=nome_arquivo,

            title=nome_arquivo,

            initial_comment=(

                titulo

                + "\nRelatório completo disponível no PDF abaixo."
            ),

            request_file_info=False
        )

        if resposta.get("ok") is True:

            _proxima_tentativa = time.monotonic() + 1

            print("Slack: relatório PDF enviado com sucesso!")

            return True

        print("Slack: envio do PDF não confirmado.")

    except SlackApiError as erro:

        codigo = erro.response.get(
            "error",
            "erro_desconhecido"
        )

        print(f"Slack: erro no envio ({codigo}).")

        if erro.response.status_code == 429:

            try:

                espera = max(
                    1,
                    int(erro.response.headers.get("Retry-After", "30"))
                )

            except (ValueError, TypeError):

                espera = 30

            _proxima_tentativa = time.monotonic() + espera

            print("Slack: limite de requisições atingido.")

            return False

    except ImportError:

        print("PDF: instale a biblioteca reportlab.")

    except Exception as erro:

        print(
            "Slack/PDF: falha no processamento "
            f"({type(erro).__name__})."
        )

    _proxima_tentativa = time.monotonic() + 30

    return False


# ==========================================
# ALERTAS AUTOMÁTICOS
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

    severidade = "CRÍTICO" if nivel == 2 else "ALERTA"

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
# RELATÓRIO SOLICITADO PELA DASHBOARD
# ==========================================

if __name__ == "__main__":

    import argparse

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--relatorio",
        action="store_true"
    )

    parser.add_argument(
        "--teste",
        action="store_true"
    )

    args = parser.parse_args()

    if args.relatorio and args.teste:

        parser.error("Escolha apenas um modo de execução.")

    if args.relatorio:

        try:

            dados = json.load(sys.stdin)

            sucesso = enviar_mensagem(

                dados["titulo"],

                dados["campos"],

                dados["recomendacao"],

                historico=dados["historico"]
            )

            raise SystemExit(0 if sucesso else 1)

        except Exception as erro:

            print(
                "Falha no relatório:",
                type(erro).__name__,
                file=sys.stderr
            )

            raise SystemExit(1)

    if args.teste:

        sucesso = enviar_mensagem(

            "[SIMULAÇÃO] AquaShield | TESTE de PDF",

            {
                "Máquina": "MAQUINA-TESTE",

                "Componente": "Disco",

                "Métrica": "Ocupação do disco",

                "Severidade": "CRÍTICO",

                "Valor atual": "95%",

                "Limite / condição": "90%",

                "Tipo": "Teste manual (não é alerta real)",

                "Horário (UTC)":
                    datetime.now(timezone.utc).strftime(
                        "%d/%m/%Y %H:%M:%S"
                    )
            },

            "Teste simulado. Nenhuma ação necessária."
        )

        raise SystemExit(0 if sucesso else 1)

    parser.print_help()