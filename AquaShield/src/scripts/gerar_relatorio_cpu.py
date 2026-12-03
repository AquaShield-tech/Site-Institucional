import os
import sys
from datetime import datetime
import mysql.connector
from xhtml2pdf import pisa
from slack_sdk import WebClient
from slack_sdk.errors import SlackApiError

# ==========================================
# 1. CONFIGURAÇÕES (BANCO DE DADOS E SLACK)
# ==========================================
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "mysql-demo"),
    "user": os.getenv("DB_USER", "ubuntu"),
    "password": os.getenv("DB_PASSWORD", "urubu100"),
    "database": os.getenv("DB_DATABASE", "aquashield"),
    "port": int(os.getenv("DB_PORT", "3306"))
}

SLACK_BOT_TOKEN = os.getenv("SLACK_BOT_TOKEN", "")
SLACK_CHANNEL_ID = os.getenv("SLACK_CHANNEL_ID", "")


# ==========================================
# 2. CONSULTA DOS DADOS DE CPU NO MYSQL
# ==========================================
def buscar_dados_cpu(id_maquina, minutos=30):
    conexao = mysql.connector.connect(**DB_CONFIG)
    cursor = conexao.cursor(dictionary=True)

    # 2.1 Dados cadastrais da máquina monitorada
    cursor.execute("""
        SELECT id, hostname, sistema_operacional
        FROM maquina
        WHERE id = %s
    """, (id_maquina,))
    maquina = cursor.fetchone() or {
        "id": id_maquina,
        "hostname": f"Máquina #{id_maquina}",
        "sistema_operacional": "Linux / Windows"
    }

    # 2.2 Indicadores consolidados (KPIs e estabilidade) na janela selecionada
    cursor.execute("""
        SELECT
            COUNT(*) AS total_leituras,
            ROUND(MIN(frequencia_atual), 0) AS freq_minima,
            ROUND(AVG(frequencia_atual), 0) AS freq_media,
            ROUND(MAX(frequencia_maxima), 0) AS freq_maxima,
            ROUND(AVG(load_average_1m), 0) AS processos_medios,
            ROUND(AVG(tempo_iowait), 2) AS media_iowait,
            COALESCE(SUM(evento_saturacao), 0) AS total_saturacoes,
            MAX(nucleos_fisicos) AS nucleos_fisicos,
            MAX(nucleos_logicos) AS nucleos_logicos,
            SUM(CASE WHEN utilizacao_total < 50 THEN 1 ELSE 0 END) AS leituras_normais,
            SUM(CASE WHEN utilizacao_total >= 50 AND utilizacao_total < 80 THEN 1 ELSE 0 END) AS leituras_atencao,
            SUM(CASE WHEN utilizacao_total >= 80 THEN 1 ELSE 0 END) AS leituras_criticas
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = %s
          AND data_hora >= NOW() - INTERVAL %s MINUTE
    """, (id_maquina, minutos))
    resumo = cursor.fetchone() or {}

    # 2.3 Horário exato em que ocorreu a menor frequência na janela
    cursor.execute("""
        SELECT data_hora
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = %s
          AND data_hora >= NOW() - INTERVAL %s MINUTE
        ORDER BY frequencia_atual ASC, data_hora DESC
        LIMIT 1
    """, (id_maquina, minutos))
    reg_min = cursor.fetchone()
    resumo["hora_min_freq"] = reg_min["data_hora"].strftime("%H:%M:%S") if (reg_min and reg_min["data_hora"]) else "--:--:--"

    # 2.4 Últimas 10 capturas para compor a tabela analítica do relatório
    cursor.execute("""
        SELECT
            data_hora,
            utilizacao_total,
            tempo_user,
            tempo_system,
            tempo_iowait,
            capacidade_ociosa,
            load_average_1m,
            frequencia_atual,
            evento_saturacao
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = %s
          AND data_hora >= NOW() - INTERVAL %s MINUTE
        ORDER BY data_hora DESC
        LIMIT 10
    """, (id_maquina, minutos))
    leituras = cursor.fetchall()

    for reg in leituras:
        reg["horario"] = reg["data_hora"].strftime("%d/%m %H:%M:%S") if reg["data_hora"] else "--/-- --:--:--"

    cursor.close()
    conexao.close()
    return maquina, resumo, leituras


# ==========================================
# 3. MONTAGEM DO HTML/CSS PARA CONVERSÃO EM PDF
# ==========================================
def montar_html_pdf(maquina, resumo, leituras, minutos):
    nucleos_fis = resumo.get("nucleos_fisicos") or 0
    nucleos_log = resumo.get("nucleos_logicos") or 0

    # KPI 1: Frequência mínima comparada ao piso indicado (70% da frequência máxima)
    freq_min = int(resumo.get("freq_minima") or 0)
    freq_max = int(resumo.get("freq_maxima") or 0)
    piso_indicado = int(round(freq_max * 0.70)) if freq_max > 0 else 0
    cor_freq = "#dc2626" if (freq_min > 0 and piso_indicado > 0 and freq_min < piso_indicado) else "#082f43"
    sub_freq = f"Indicado: acima de {piso_indicado} MHz &bull; Às {resumo['hora_min_freq']}" if piso_indicado > 0 else "Sem leituras recentes"

    # KPI 2: Processos ativos comparados à capacidade de núcleos lógicos
    proc_ativos = int(resumo.get("processos_medios") or 0)
    excedente = max(0, proc_ativos - nucleos_log)
    cor_proc = "#dc2626" if (nucleos_log > 0 and excedente > 0) else "#082f43"
    sub_proc = f"{excedente} acima da capacidade" if excedente > 0 else "Dentro da capacidade"

    # KPI 3: Espera por disco e rede (limite saudável até 5%)
    iowait_val = float(resumo.get("media_iowait") or 0)
    cor_iowait = "#dc2626" if iowait_val > 5.0 else "#082f43"

    # KPI 4: Ocorrências de saturação (>= 80%)
    saturacoes = int(resumo.get("total_saturacoes") or 0)
    cor_sat = "#dc2626" if saturacoes > 0 else "#082f43"

    # Proporção de estabilidade (Normal, Atenção e Crítico)
    total = int(resumo.get("total_leituras") or 0)
    pct_norm = round((int(resumo.get("leituras_normais") or 0) / total) * 100, 1) if total > 0 else 0
    pct_aten = round((int(resumo.get("leituras_atencao") or 0) / total) * 100, 1) if total > 0 else 0
    pct_crit = round((int(resumo.get("leituras_criticas") or 0) / total) * 100, 1) if total > 0 else 0

    # Linhas da tabela com as últimas 10 leituras
    linhas_tabela = ""
    for reg in leituras:
        critico = reg["evento_saturacao"] == 1
        badge_cor = "#fde8e8" if critico else "#e8f6f0"
        texto_cor = "#c65353" if critico else "#2f8f6e"
        label_status = "CRÍTICO" if critico else "NORMAL"

        linhas_tabela += f"""
        <tr>
            <td>{reg['horario']}</td>
            <td><strong>{reg['utilizacao_total']:.1f}%</strong></td>
            <td>{reg['tempo_user']:.1f}%</td>
            <td>{reg['tempo_system']:.1f}%</td>
            <td>{reg['tempo_iowait']:.1f}%</td>
            <td>{reg['capacidade_ociosa']:.1f}%</td>
            <td>{reg['load_average_1m']:.2f}</td>
            <td>{int(reg['frequencia_atual'])} MHz</td>
            <td>
                <span style="background-color:{badge_cor}; color:{texto_cor}; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:8px;">
                    {label_status}
                </span>
            </td>
        </tr>
        """

    if not linhas_tabela:
        linhas_tabela = """
        <tr>
            <td colspan="9" style="padding: 14px; color: #8294a2;">Nenhuma captura registrada na janela selecionada.</td>
        </tr>
        """

    return f"""
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
    <meta charset="UTF-8">
    <style>
        @page {{ size: A4; margin: 0; }}
        body {{ font-family: Helvetica, Arial, sans-serif; background-color: #f4f7f9; color: #112d40; margin: 0; padding: 0; }}
        .topo-escuro {{ background-color: #073442; color: #ffffff; padding: 22px 30px; border-bottom: 4px solid #0d84b2; }}
        .topo-escuro h1 {{ font-size: 16px; margin: 0 0 5px 0; letter-spacing: 0.4px; }}
        .topo-escuro p {{ font-size: 9.5px; color: #a9c0c9; margin: 0; }}
        .conteudo {{ padding: 20px 30px; }}
        .card-maquina {{ background-color: #ffffff; border: 1px solid #dce5eb; border-left: 4px solid #0d84b2; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; }}
        .tabela-info {{ width: 100%; border-collapse: collapse; }}
        .label-info {{ font-size: 8px; color: #8294a2; text-transform: uppercase; font-weight: bold; }}
        .valor-info {{ font-size: 12px; color: #082f43; font-weight: bold; padding-top: 2px; }}
        .rodape-info {{ font-size: 9px; color: #506878; padding-top: 8px; border-top: 1px solid #eef2f4; }}
        .secao-titulo {{ font-size: 12px; font-weight: bold; color: #082f43; margin: 14px 0 8px 0; }}
        .grid-kpis {{ width: 100%; border-spacing: 8px 0; margin: 0 -8px 14px -8px; }}
        .kpi-box {{ background-color: #ffffff; border: 1px solid #dce5eb; border-radius: 8px; padding: 10px 12px; width: 25%; vertical-align: top; }}
        .kpi-nome {{ font-size: 8px; color: #506878; font-weight: bold; }}
        .kpi-dado {{ font-size: 17px; font-weight: bold; margin: 6px 0 4px 0; }}
        .kpi-dado small {{ font-size: 9px; color: #8294a2; font-weight: normal; }}
        .kpi-sub {{ font-size: 8px; color: #8294a2; }}
        .card-estabilidade {{ background-color: #ffffff; border: 1px solid #dce5eb; border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; }}
        .tabela-estabilidade {{ width: 100%; border-collapse: collapse; font-size: 9.5px; }}
        .card-tabela {{ background-color: #ffffff; border: 1px solid #dce5eb; border-radius: 8px; overflow: hidden; }}
        .tabela-leituras {{ width: 100%; border-collapse: collapse; font-size: 9px; }}
        .tabela-leituras th {{ background-color: #073442; color: #ffffff; padding: 7px 5px; text-align: center; font-weight: bold; }}
        .tabela-leituras td {{ padding: 6px 5px; border-bottom: 1px solid #eef2f4; text-align: center; color: #112d40; }}
        .rodape-doc {{ text-align: center; font-size: 8px; color: #8294a2; margin-top: 14px; }}
    </style>
    </head>
    <body>
        <div class="topo-escuro">
            <h1>AQUASHIELD &bull; RELATÓRIO ANALÍTICO DE CPU</h1>
            <p>Monitoramento SCADA / ETA &bull; Janela analisada: Últimos {minutos} min &bull; Emitido em {datetime.now().strftime('%d/%m/%Y às %H:%M:%S')}</p>
        </div>

        <div class="conteudo">
            <div class="card-maquina">
                <table class="tabela-info">
                    <tr>
                        <td style="width: 38%;">
                            <div class="label-info">SERVIDOR MONITORADO</div>
                            <div class="valor-info">{maquina['hostname']} (ID #{maquina['id']})</div>
                        </td>
                        <td style="width: 32%;">
                            <div class="label-info">SISTEMA OPERACIONAL</div>
                            <div class="valor-info">{maquina['sistema_operacional']}</div>
                        </td>
                        <td style="width: 30%;">
                            <div class="label-info">ARQUITETURA</div>
                            <div class="valor-info">{nucleos_fis} físicos / {nucleos_log} lógicos</div>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="3" class="rodape-info">
                            Total de capturas analisadas: <strong>{total} leituras</strong> &nbsp;|&nbsp; Frequência Média: <strong>{int(resumo.get('freq_media') or 0)} MHz</strong> &nbsp;|&nbsp; Frequência Máxima: <strong>{freq_max} MHz</strong>
                        </td>
                    </tr>
                </table>
            </div>

            <div class="secao-titulo">1. Indicadores Operacionais de Desempenho</div>
            <table class="grid-kpis">
                <tr>
                    <td class="kpi-box">
                        <div class="kpi-nome">Frequência Mínima de Operação</div>
                        <div class="kpi-dado" style="color:{cor_freq};">{freq_min} <small>MHz</small></div>
                        <div class="kpi-sub">{sub_freq}</div>
                    </td>
                    <td class="kpi-box">
                        <div class="kpi-nome">Processos em Execução</div>
                        <div class="kpi-dado" style="color:{cor_proc};">{proc_ativos} <small>ativos</small></div>
                        <div class="kpi-sub">{sub_proc}</div>
                    </td>
                    <td class="kpi-box">
                        <div class="kpi-nome">Espera por Disco e Rede</div>
                        <div class="kpi-dado" style="color:{cor_iowait};">{iowait_val:.2f} <small>%</small></div>
                        <div class="kpi-sub">Limite saudável: até 5% (P95)</div>
                    </td>
                    <td class="kpi-box">
                        <div class="kpi-nome">Eventos de Saturação</div>
                        <div class="kpi-dado" style="color:{cor_sat};">{saturacoes} <small>ocorrências</small></div>
                        <div class="kpi-sub">Picos críticos (&ge; 80% em {minutos} min)</div>
                    </td>
                </tr>
            </table>

            <div class="secao-titulo">2. Tempo por Nível de Carga (Estabilidade)</div>
            <div class="card-estabilidade">
                <table class="tabela-estabilidade">
                    <tr>
                        <td style="width: 33.3%; text-align: center;">
                            <span style="color:#19a99a; font-weight:bold;">&#9632; Normal (&lt; 50%):</span> <strong>{pct_norm}%</strong> ({resumo.get('leituras_normais') or 0} leituras)
                        </td>
                        <td style="width: 33.3%; text-align: center;">
                            <span style="color:#e9a23b; font-weight:bold;">&#9632; Atenção (50%–79%):</span> <strong>{pct_aten}%</strong> ({resumo.get('leituras_atencao') or 0} leituras)
                        </td>
                        <td style="width: 33.3%; text-align: center;">
                            <span style="color:#d64545; font-weight:bold;">&#9632; Crítico (&ge; 80%):</span> <strong>{pct_crit}%</strong> ({resumo.get('leituras_criticas') or 0} leituras)
                        </td>
                    </tr>
                </table>
            </div>

            <div class="secao-titulo">3. Decomposição e Telemetria Recente (Últimas 10 Leituras)</div>
            <div class="card-tabela">
                <table class="tabela-leituras">
                    <thead>
                        <tr>
                            <th>Horário</th>
                            <th>Total</th>
                            <th>Aplicações</th>
                            <th>Sistema</th>
                            <th>Disco/Rede</th>
                            <th>Ociosa</th>
                            <th>Load 1m</th>
                            <th>Clock</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {linhas_tabela}
                    </tbody>
                </table>
            </div>

            <div class="rodape-doc">
                AquaShield &bull; Sistema de Monitoramento de Infraestrutura SCADA em Estações de Tratamento de Água
            </div>
        </div>
    </body>
    </html>
    """


# ==========================================
# 4. CONVERSÃO PARA PDF E ENVIO VIA SLACK SDK
# ==========================================
def gerar_e_enviar_slack(id_maquina, minutos=30):
    maquina, resumo, leituras = buscar_dados_cpu(id_maquina, minutos)
    html = montar_html_pdf(maquina, resumo, leituras, minutos)

    nome_arquivo = f"Relatorio_CPU_{maquina['hostname'].replace(' ', '_')}_{minutos}min.pdf"
    caminho_pdf = os.path.join(os.path.dirname(__file__), nome_arquivo)

    # Renderiza o HTML em arquivo PDF temporário
    with open(caminho_pdf, "wb") as arquivo:
        status_pdf = pisa.CreatePDF(html.encode("utf-8"), dest=arquivo, encoding="utf-8")

    if status_pdf.err:
        raise RuntimeError("Falha ao renderizar o arquivo PDF.")

    # Envia o PDF como anexo para o canal do Slack e remove o arquivo local ao final
    client = WebClient(token=SLACK_BOT_TOKEN)
    comentario = (
        f"*Relatório de Análise de CPU — {maquina['hostname']}*\n"
        f"• Janela analisada: Últimos *{minutos} minutos*\n"
        f"• Frequência Mínima: *{int(resumo.get('freq_minima') or 0)} MHz* | Espera Disco/Rede: *{float(resumo.get('media_iowait') or 0):.2f}%*\n"
        f"• Eventos de Saturação (≥ 80%): *{int(resumo.get('total_saturacoes') or 0)}*"
    )

    try:
        client.files_upload_v2(
            channel=SLACK_CHANNEL_ID,
            file=caminho_pdf,
            title=nome_arquivo,
            initial_comment=comentario
        )
        print("Relatório PDF enviado com sucesso ao Slack!")
    except SlackApiError as erro:
        raise RuntimeError(f"Erro na API do Slack: {erro.response['error']}")
    finally:
        if os.path.exists(caminho_pdf):
            os.remove(caminho_pdf)


if __name__ == "__main__":
    id_maq = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    janela_min = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    gerar_e_enviar_slack(id_maq, janela_min)