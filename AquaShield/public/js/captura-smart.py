
import subprocess
import json
import time
import argparse
import socket
import os
import shutil
import mysql.connector

from getpass import getpass
from pathlib import Path
from datetime import datetime, timezone
from slack_disco import notificar_disco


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

HOSTNAME = socket.gethostname()

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_USER = os.getenv("DB_USER", "root")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_DATABASE = "aquashield"

DB_PASSWORD = os.getenv("DB_PASSWORD")

if DB_PASSWORD is None:

    DB_PASSWORD = getpass("Senha do MySQL: ")


# ==========================================
# CAMINHO DO SMARTCTL
# ==========================================

if os.name == "nt":

    SMARTCTL = shutil.which("smartctl") or (

        r"C:\Program Files\smartmontools\bin\smartctl.exe"
    )

else:

    SMARTCTL = (
        shutil.which("smartctl")
        or "/usr/sbin/smartctl"
    )


# ==========================================
# ARQUIVO JSON
# ==========================================

ARQUIVO_JSON = (

    Path(__file__).resolve().parent.parent

    / "data"

    / "saude-disco.json"
)

if (LIMITE_ALERTA is None) != (LIMITE_CRITICO is None):

    parser.error(
        "Informe os dois limites ou nenhum."
    )

if LIMITE_ALERTA is not None:

    if LIMITE_ALERTA >= LIMITE_CRITICO:

        parser.error(
            "O limite crítico deve ser maior "
            "que o de alerta."
        )

historico_temperatura = []

temperatura_maxima = None


# ==========================================
# 1. CONEXÃO COM MYSQL
# ==========================================

def conectar_banco():

    conexao = mysql.connector.connect(

        host=DB_HOST,

        user=DB_USER,

        password=DB_PASSWORD,

        database=DB_DATABASE,

        port=DB_PORT,

        autocommit=True,

        connection_timeout=10
    )

    print("Conexão com MySQL realizada com sucesso!")

    return conexao


# ==========================================
# 2. IDENTIFICAR MÁQUINA E COMPONENTE
# ==========================================

def identificar_maquina(conexao):

    cursor = conexao.cursor(dictionary=True)

    sql = """

        SELECT

            m.id AS id_maquina,

            comp.id AS id_componente

        FROM maquina m

        JOIN configuracao cfg
            ON cfg.fk_maquina = m.id

        JOIN componente comp
            ON cfg.fk_componente = comp.id

        JOIN tipo_componente tc
            ON comp.fk_tipoComponente = tc.id

        WHERE m.hostname = %s

          AND m.ativo = 1

          AND tc.tipo = 'Disco';

    """

    try:

        cursor.execute(sql, (HOSTNAME,))

        resultados = cursor.fetchall()

    finally:

        cursor.close()

    if len(resultados) == 0:

        raise RuntimeError(
            f"Máquina ou disco não cadastrado: {HOSTNAME}"
        )

    if len(resultados) > 1:

        raise RuntimeError(
            "Existe mais de uma configuração de disco "
            "para esta máquina."
        )

    resultado = resultados[0]

    return (

        resultado["id_maquina"],

        resultado["id_componente"]
    )


# ==========================================
# 3. CAPTURAR DADOS SMART
# ==========================================

def capturar_smart():

    comando = [

        SMARTCTL,

        "-a",

        "-j"
    ]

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

        raise RuntimeError(
            "Não foi possível acessar o disco."
        )

    dados = json.loads(resultado.stdout)

    return dados


# ==========================================
# 4. ESTADO GERAL SMART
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
# 5. TEMPERATURA DO DISCO
# ==========================================

def capturar_temperatura(dados):

    temperatura = dados.get(

        "temperature", {}

    ).get("current")

    if temperatura is None:

        temperatura = dados.get(

            "nvme_smart_health_information_log", {}

        ).get("temperature")

    return temperatura


# ==========================================
# 6. HORAS DE FUNCIONAMENTO
# ==========================================

def capturar_horas(dados):

    horas = dados.get(

        "power_on_time", {}

    ).get("hours")

    if horas is None:

        horas = dados.get(

            "nvme_smart_health_information_log", {}

        ).get("power_on_hours")

    return horas


# ==========================================
# 7. CONSULTAR LIMITES NO MYSQL
# ==========================================

def consultar_limites_temperatura(
    conexao,
    id_maquina,
    id_componente
):

    conexao.ping(

        reconnect=True,

        attempts=3,

        delay=2
    )

    cursor = conexao.cursor()

    try:

        cursor.execute("""

            SELECT

                limite_alerta_temperatura,

                limite_critico_temperatura

            FROM configuracao_saude_disco

            WHERE fk_maquina = %s

              AND fk_componente = %s

        """, (

            id_maquina,

            id_componente
        ))

        linha = cursor.fetchone()

        if not linha or None in linha:

            return None, None

        alerta, critico = map(float, linha)

        if alerta >= critico:

            return None, None

        return alerta, critico

    finally:

        cursor.close()


# ==========================================
# 8. CLASSIFICAR TEMPERATURA
# ==========================================

def classificar_temperatura(
    temperatura,
    alerta,
    critico
):

    if temperatura is None:

        return "Indeterminado"

    if alerta is None or critico is None:

        return "Sem limite definido"

    if temperatura >= critico:

        return "Crítico"

    elif temperatura >= alerta:

        return "Alerta"

    else:

        return "Normal"


# ==========================================
# 9. CALCULAR AVISOS ATIVOS
# ==========================================

def calcular_avisos(
    estado_smart,
    estado_temperatura
):

    alertas = 0

    criticos = 0

    if estado_smart == "Crítico":

        criticos += 1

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
# 10. HISTÓRICO DE TEMPERATURA
# ==========================================

def atualizar_historico(
    temperatura,
    horario
):

    global temperatura_maxima

    if temperatura is None:

        return

    historico_temperatura.append({

        "horario": horario,

        "temperatura": temperatura
    })

    if len(historico_temperatura) > 120:

        historico_temperatura.pop(0)

    if temperatura_maxima is None:

        temperatura_maxima = temperatura

    elif temperatura > temperatura_maxima:

        temperatura_maxima = temperatura


# ==========================================
# 11. SALVAR DADOS EM JSON
# ==========================================

def salvar_json(dados):

    ARQUIVO_JSON.parent.mkdir(

        parents=True,

        exist_ok=True
    )

    temporario = ARQUIVO_JSON.with_suffix(".tmp")

    with open(
        temporario,
        "w",
        encoding="utf-8"
    ) as arquivo:

        json.dump(

            dados,

            arquivo,

            indent=4,

            ensure_ascii=False
        )

    temporario.replace(ARQUIVO_JSON)


# ==========================================
# 12. SALVAR CAPTURAS NO MYSQL
# ==========================================

def salvar_mysql(
    conexao,
    id_maquina,
    id_componente,
    estado_smart,
    temperatura,
    horas
):

    if estado_smart == "Saudável":

        smart_banco = 1

    elif estado_smart == "Crítico":

        smart_banco = 0

    else:

        smart_banco = None

    conexao.ping(

        reconnect=True,

        attempts=3,

        delay=2
    )

    cursor = conexao.cursor()

    sql = """

        INSERT INTO leitura_saude_disco (

            estado_smart,

            temperatura,

            horas_funcionamento,

            data_hora,

            fk_maquina,

            fk_componente

        ) VALUES (

            %s,

            %s,

            %s,

            UTC_TIMESTAMP(),

            %s,

            %s
        );

    """

    valores = (

        smart_banco,

        temperatura,

        horas,

        id_maquina,

        id_componente
    )

    try:

        cursor.execute(sql, valores)

        print(
            "Captura registrada no MySQL com sucesso!"
        )

    finally:

        cursor.close()


# ==========================================
# 13. MONITORAMENTO DO DISCO
# ==========================================

def monitorar_disco(
    conexao,
    id_maquina,
    id_componente
):

    horario = datetime.now(
        timezone.utc
    ).isoformat()

    erro = None

    try:

        dados = capturar_smart()

        estado_smart = capturar_estado_smart(dados)

        temperatura = capturar_temperatura(dados)

        horas = capturar_horas(dados)

    except (

        OSError,

        ValueError,

        RuntimeError,

        subprocess.TimeoutExpired

    ) as e:

        estado_smart = "Indeterminado"

        temperatura = None

        horas = None

        erro = str(e)


    # CONSULTAR LIMITES DE TEMPERATURA

    alerta, critico = None, None

    if erro is None:

        try:

            alerta, critico = consultar_limites_temperatura(

                conexao,

                id_maquina,

                id_componente
            )

        except mysql.connector.Error as e:

            print(
                f"Erro ao consultar limites de temperatura: {e}"
            )


    estado_temperatura = classificar_temperatura(

        temperatura,

        alerta,

        critico
    )

    atualizar_historico(

        temperatura,

        horario
    )

    avisos = calcular_avisos(

        estado_smart,

        estado_temperatura
    )


    # DADOS UTILIZADOS PELO JSON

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


    # EXIBIÇÃO NO TERMINAL

    print("=" * 50)

    print("AQUASHIELD - MONITORAMENTO DE SAÚDE")

    print("=" * 50)

    print(f"Hostname: {HOSTNAME}")

    print(f"ID máquina: {id_maquina}")

    print(f"ID componente: {id_componente}")

    print(f"Disco: {DISCO}")

    print(f"Estado SMART: {estado_smart}")

    print(f"Temperatura atual: {temperatura} °C")

    print(f"Temperatura máxima: {temperatura_maxima} °C")

    print(f"Horas de funcionamento: {horas}")

    print(f"Estado da temperatura: {estado_temperatura}")

    print(f"Alertas ativos: {avisos['alertas']}")

    print(f"Críticos ativos: {avisos['criticos']}")


    # SALVAR NO BANCO

    if erro is None:

        try:

            salvar_mysql(

                conexao,

                id_maquina,

                id_componente,

                estado_smart,

                temperatura,

                horas
            )

        except mysql.connector.Error as e:

            print(f"Erro ao salvar no MySQL: {e}")

        else:

            # ==========================================
            # SLACK - TEMPERATURA DO DISCO
            # ==========================================

            limite = (

                critico

                if estado_temperatura == "Crítico"

                else alerta
            )

            notificar_disco(

                id_maquina,

                id_componente,

                HOSTNAME,

                "Temperatura do disco",

                estado_temperatura,

                f"{temperatura} °C"
                if temperatura is not None
                else "Indisponível",

                f"{limite:g} °C"
                if limite is not None
                else "Sem limite definido",

                "Verificar ventilação, refrigeração "
                "e condições de operação do disco."
            )


            # ==========================================
            # SLACK - ESTADO SMART
            # ==========================================

            notificar_disco(

                id_maquina,

                id_componente,

                HOSTNAME,

                "Estado SMART",

                estado_smart,

                estado_smart,

                "Falha SMART detectada",

                "Verificar o disco e realizar backup "
                "dos dados importantes."
            )

    else:

        print(f"Erro de captura: {erro}")

        print("Nenhuma leitura registrada no banco.")


    # MANTER COMPATIBILIDADE COM JSON

    try:

        salvar_json(resultado)

    except OSError as e:

        print(f"Erro ao atualizar JSON: {e}")

    if avisos["parcial"]:

        print("Avisos: avaliação parcial")

    print()


# ==========================================
# 14. EXECUÇÃO CONTÍNUA
# ==========================================

if __name__ == "__main__":

    conexao = None

    if LIMITE_ALERTA is not None:

        print(
            "Os limites de temperatura agora são "
            "consultados no MySQL. Os argumentos "
            "de limite não são utilizados."
        )

    try:

        print("Iniciando monitoramento do disco...")

        conexao = conectar_banco()

        id_maquina, id_componente = identificar_maquina(

            conexao
        )

        print(f"Máquina identificada: {HOSTNAME}")

        print(f"ID da máquina: {id_maquina}")

        print(f"ID do componente: {id_componente}")

        while True:

            monitorar_disco(

                conexao,

                id_maquina,

                id_componente
            )

            time.sleep(INTERVALO)

    except KeyboardInterrupt:

        print("Monitoramento encerrado.")

    except (mysql.connector.Error, RuntimeError) as e:

        print(f"Erro: {e}")

    finally:

        if conexao is not None:

            conexao.close()

            print("Conexão com MySQL encerrada.")
