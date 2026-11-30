import subprocess
import json
import time
import argparse

from pathlib import Path
from datetime import datetime, timezone


# ==========================================
# CONFIGURAÇÕES
# ==========================================

parser = argparse.ArgumentParser()

parser.add_argument("--disco", required=True)
parser.add_argument("--tipo", default=None)
parser.add_argument("--alerta", type=float, default=None)
parser.add_argument("--critico", type=float, default=None)

args = parser.parse_args()

DISCO = args.disco
INTERVALO = 5

LIMITE_ALERTA = args.alerta
LIMITE_CRITICO = args.critico

# Caminho corrigido para funcionar dentro de public/js

ARQUIVO_JSON = (
    Path(__file__).resolve().parent.parent
    / "data"
    / "saude-disco.json"
)

if (LIMITE_ALERTA is None) != (LIMITE_CRITICO is None):
    parser.error("Informe os dois limites de temperatura ou nenhum.")

if LIMITE_ALERTA is not None:
    if LIMITE_ALERTA >= LIMITE_CRITICO:
        parser.error("O limite crítico deve ser maior que o de alerta.")


historico_temperatura = []
temperatura_maxima = None


# ==========================================
# 1. CAPTURA DOS DADOS SMART
# ==========================================

def capturar_smart():

    comando = [
        r"C:\Program Files\smartmontools\bin\smartctl.exe",
        "-a",
        "-j"]

    if args.tipo:
        comando.extend(["-d", args.tipo])

    comando.append(DISCO)

    resultado = subprocess.run(
        comando,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20
    )

    if resultado.returncode < 0 or resultado.returncode & 3:
        raise RuntimeError("Não foi possível acessar o disco.")

    dados = json.loads(resultado.stdout)

    return dados


# ==========================================
# 2. ESTADO GERAL SMART
# ==========================================

def capturar_estado_smart(dados):

    estado = dados.get(
        "smart_status", {}
    ).get("passed")

    if estado is True:
        return "Saudável"

    elif estado is False:
        return "Crítico"

    else:
        return "Indeterminado"


# ==========================================
# 3. TEMPERATURA DO DISCO
# ==========================================

def capturar_temperatura(dados):

    temperatura = dados.get(
        "temperature", {}
    ).get("current")

    # Alternativa para discos NVMe

    if temperatura is None:

        temperatura = dados.get(
            "nvme_smart_health_information_log", {}
        ).get("temperature")

    return temperatura


# ==========================================
# 4. HORAS DE FUNCIONAMENTO
# ==========================================

def capturar_horas(dados):

    horas = dados.get(
        "power_on_time", {}
    ).get("hours")

    # Alternativa para discos NVMe

    if horas is None:

        horas = dados.get(
            "nvme_smart_health_information_log", {}
        ).get("power_on_hours")

    return horas


# ==========================================
# 5. CLASSIFICAÇÃO DA TEMPERATURA
# ==========================================

def classificar_temperatura(temperatura):

    if temperatura is None:
        return "Indeterminado"

    if LIMITE_ALERTA is None:
        return "Sem limite definido"

    if temperatura >= LIMITE_CRITICO:
        return "Crítico"

    elif temperatura >= LIMITE_ALERTA:
        return "Alerta"

    else:
        return "Normal"


# ==========================================
# 6. QUANTIDADE DE AVISOS
# ==========================================

def calcular_avisos(estado_smart, estado_temperatura):

    alertas = 0
    criticos = 0

    # Avisos relacionados ao SMART

    if estado_smart == "Crítico":
        criticos += 1

    # Avisos relacionados à temperatura

    if estado_temperatura == "Crítico":
        criticos += 1

    elif estado_temperatura == "Alerta":
        alertas += 1

    parcial = (
        estado_smart == "Indeterminado"
        or estado_temperatura == "Indeterminado"
        or estado_temperatura == "Sem limite definido"
    )

    return {
        "alertas": alertas,
        "criticos": criticos,
        "total": alertas + criticos,
        "parcial": parcial
    }


# ==========================================
# 7. HISTÓRICO DE TEMPERATURA
# ==========================================

def atualizar_historico(temperatura, horario):

    global temperatura_maxima

    if temperatura is None:
        return

    historico_temperatura.append({
        "horario": horario,
        "temperatura": temperatura
    })

    # Mantém as últimas 120 capturas

    if len(historico_temperatura) > 120:
        historico_temperatura.pop(0)

    # Registra a maior temperatura capturada

    if temperatura_maxima is None:
        temperatura_maxima = temperatura

    elif temperatura > temperatura_maxima:
        temperatura_maxima = temperatura


# ==========================================
# 8. SALVAR DADOS EM JSON
# ==========================================

def salvar_json(dados):

    ARQUIVO_JSON.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temporario = ARQUIVO_JSON.with_suffix(".tmp")

    with open(temporario, "w", encoding="utf-8") as arquivo:

        json.dump(
            dados,
            arquivo,
            indent=4,
            ensure_ascii=False
        )

    temporario.replace(ARQUIVO_JSON)


# ==========================================
# 9. MONITORAMENTO DO DISCO
# ==========================================

def monitorar_disco():

    horario = datetime.now(
        timezone.utc
    ).isoformat()

    erro = None

    try:

        dados = capturar_smart()

        estado_smart = capturar_estado_smart(dados)

        temperatura = capturar_temperatura(dados)

        horas = capturar_horas(dados)

    except (OSError, ValueError, RuntimeError,
            subprocess.TimeoutExpired) as e:

        estado_smart = "Indeterminado"
        temperatura = None
        horas = None

        erro = str(e)

    estado_temperatura = classificar_temperatura(
        temperatura
    )

    atualizar_historico(temperatura, horario)

    avisos = calcular_avisos(
        estado_smart,
        estado_temperatura
    )

    resultado = {

        "disco": DISCO,

        "estado_smart": estado_smart,

        "temperatura_atual": temperatura,

        "temperatura_maxima": temperatura_maxima,

        "estado_temperatura": estado_temperatura,

        "horas_funcionamento": horas,

        "avisos": avisos,

        "historico_temperatura": historico_temperatura,

        "ultima_captura": horario,

        "erro": erro
    }

    salvar_json(resultado)

    print("=" * 45)
    print("AQUASHIELD - MONITORAMENTO DE SAÚDE")
    print("=" * 45)

    print(f"Disco: {DISCO}")
    print(f"Estado SMART: {estado_smart}")
    print(f"Temperatura atual: {temperatura}")
    print(f"Temperatura máxima: {temperatura_maxima}")
    print(f"Horas de funcionamento: {horas}")
    print(f"Estado da temperatura: {estado_temperatura}")
    print(f"Alertas ativos: {avisos['alertas']}")
    print(f"Críticos ativos: {avisos['criticos']}")

    if avisos["parcial"]:
        print("Avisos: avaliação parcial")

    if erro:
        print(f"Erro de captura: {erro}")

    print(f"Arquivo atualizado: {ARQUIVO_JSON}")
    print()


# ==========================================
# 10. EXECUÇÃO CONTÍNUA
# ==========================================

if __name__ == "__main__":

    print("Iniciando monitoramento do disco...")

    try:

        while True:

            monitorar_disco()

            time.sleep(INTERVALO)

    except KeyboardInterrupt:

        print("Monitoramento encerrado.")