var discoModel = require("../models/discoModel");

const path = require("path");
const { spawn } = require("child_process");

var HISTORICO_MINIMO = 300;

// CALCULAR PREVISÃO

function calcularPrevisao(historico, espacoLivre) {

    function resultado(dias, crescimento, motivo) {
        return { dias, crescimento, motivo };
    }

    if (!Number.isFinite(espacoLivre) || espacoLivre < 0) {
        return resultado(null, null, "dados_invalidos");
    }

    if (espacoLivre === 0) {
        return resultado(0, null, "calculada");
    }

    if (!Array.isArray(historico)) {
        return resultado(null, null, "dados_invalidos");
    }

    if (historico.length < 2) {
        return resultado(null, null, "historico_insuficiente");
    }

    var primeiraCaptura =
        new Date(historico[0].primeira_captura).getTime();

    var ultimaCaptura =
        new Date(historico[historico.length - 1].ultima_captura).getTime();

    var tempoMonitorado =
        (ultimaCaptura - primeiraCaptura) / 1000;

    if (!Number.isFinite(tempoMonitorado) || tempoMonitorado < 0) {
        return resultado(null, null, "dados_invalidos");
    }

    if (tempoMonitorado < HISTORICO_MINIMO) {
        return resultado(null, null, "historico_insuficiente");
    }

    var primeiroTimestamp = Number(historico[0].timestamp_segundos);
    var primeiroUso = Number(historico[0].espaco_utilizado);

    var quantidade = historico.length;

    var somaX = 0;
    var somaY = 0;
    var somaXY = 0;
    var somaX2 = 0;

    for (var i = 0; i < quantidade; i++) {

        var registro = historico[i];

        var x = (
            Number(registro.timestamp_segundos) - primeiroTimestamp
        ) / 86400;

        var y = Number(registro.espaco_utilizado) - primeiroUso;

        if (
            registro.timestamp_segundos == null ||
            registro.espaco_utilizado == null ||
            !Number.isFinite(x) ||
            !Number.isFinite(y)
        ) {
            return resultado(null, null, "dados_invalidos");
        }

        somaX += x;
        somaY += y;
        somaXY += x * y;
        somaX2 += x * x;
    }

    var denominador =
        quantidade * somaX2 - somaX * somaX;

    if (!Number.isFinite(denominador) || denominador <= 0) {
        return resultado(null, null, "dados_invalidos");
    }

    var crescimentoDiario = (
        quantidade * somaXY - somaX * somaY
    ) / denominador;

    if (!Number.isFinite(crescimentoDiario)) {
        return resultado(null, null, "dados_invalidos");
    }

    if (crescimentoDiario <= 0) {

        return resultado(
            null,
            crescimentoDiario,
            "sem_tendencia_alta"
        );
    }

    var previsao = espacoLivre / crescimentoDiario;

    if (!Number.isFinite(previsao)) {
        return resultado(null, crescimentoDiario, "dados_invalidos");
    }

    return resultado(
        Number(previsao.toFixed(2)),
        crescimentoDiario,
        "calculada"
    );
}

// CLASSIFICAR OCUPAÇÃO

function classificarOcupacao(percentual, alerta, critico) {

    if (critico !== null && percentual >= Number(critico)) {
        return "Crítico";
    }

    if (percentual >= Number(alerta)) {
        return "Atenção";
    }

    return "Normal";
}

// BUSCAR KPIs

function buscarKpis(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);

    if (
        !Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0 ||
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0
    ) {

        return res.status(400).json({
            mensagem: "Empresa ou máquina inválida!"
        });
    }

    discoModel.buscarKpis(idEmpresa, idMaquina)

        .then(function (resultado) {

            if (resultado.length === 0) {

                return res.status(404).json({
                    mensagem: "Nenhuma captura encontrada."
                });
            }

            var dados = resultado[0];

            return discoModel.buscarHistoricoPrevisao(
                idEmpresa,
                idMaquina,
                dados.id_componente
            )

                .then(function (historico) {

                    var previsao = calcularPrevisao(
                        historico,
                        dados.espaco_livre == null
                            ? NaN
                            : Number(dados.espaco_livre)
                    );

                    var status = classificarOcupacao(
                        Number(dados.percentual_ocupacao),
                        dados.limite_alerta,
                        dados.limite_critico
                    );

                    res.status(200).json({

                        capacidade_total: Number(dados.capacidade_total),
                        espaco_utilizado: Number(dados.espaco_utilizado),
                        espaco_livre: Number(dados.espaco_livre),

                        percentual_ocupacao:
                            Number(dados.percentual_ocupacao),

                        previsao_esgotamento: previsao.dias,
                        crescimento_diario_gb: previsao.crescimento,
                        motivo_previsao: previsao.motivo,

                        status_ocupacao: status,

                        limite_alerta: Number(dados.limite_alerta),

                        limite_critico:
                            dados.limite_critico === null
                                ? null
                                : Number(dados.limite_critico),

                        id_componente: dados.id_componente,

                        data_hora: dados.data_hora

                    });
                });
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({
                mensagem: "Erro ao buscar KPIs de ocupação."
            });
        });
}

// BUSCAR HISTÓRICO

function buscarHistorico(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);
    var idComponente = Number(req.params.idComponente);

    if (
        ![idEmpresa, idMaquina, idComponente].every(
            id => Number.isSafeInteger(id) && id > 0
        )
    ) {

        return res.status(400).json({
            mensagem: "Identificadores inválidos."
        });
    }

    discoModel.buscarHistorico(
        idEmpresa,
        idMaquina,
        idComponente
    )

        .then(function (resultado) {

            res.status(200).json(resultado.reverse());
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({
                mensagem: "Erro ao buscar histórico."
            });
        });
}

// BUSCAR AVISOS

function buscarAvisos(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);
    var idComponente = Number(req.params.idComponente);

    if (
        ![idEmpresa, idMaquina, idComponente].every(
            id => Number.isSafeInteger(id) && id > 0
        )
    ) {

        return res.status(400).json({
            mensagem: "Identificadores inválidos."
        });
    }

    discoModel.buscarAvisos(
        idEmpresa,
        idMaquina,
        idComponente
    )

        .then(function (resultado) {

            if (resultado.length === 0) {

                return res.status(200).json({
                    alertas: 0,
                    criticos: 0,
                    parcial: true
                });
            }

            var dados = resultado[0];

            res.status(200).json({

                alertas: Number(dados.alertas),
                criticos: Number(dados.criticos),

                parcial:
                    Number(dados.parcial) !== 0 ||
                    dados.parcial == null
            });
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({
                mensagem: "Erro ao buscar avisos de ocupação."
            });
        });
}

// ==========================================
// RELATÓRIO MANUAL
// ==========================================

// EXECUTAR PYTHON

function executarPython(dados) {

    return new Promise((resolve, reject) => {

        const python = process.env.PYTHON_BIN ||
            (process.platform === "win32" ? "python" : "python3");

        const script = path.resolve(
            __dirname,
            "../../public/js/slack_disco.py"
        );

        const filho = spawn(
            python,
            [script, "--relatorio"],
            {
                shell: false,
                windowsHide: true,
                stdio: ["pipe", "ignore", "ignore"],
                env: {
                    ...process.env,
                    PYTHONIOENCODING: "utf-8"
                }
            }
        );

        let expirou = false;

        const timer = setTimeout(() => {

            expirou = true;
            filho.kill();

        }, 90000);

        filho.once("error", erro => {

            clearTimeout(timer);
            reject(erro);
        });

        filho.once("close", codigo => {

            clearTimeout(timer);

            if (!expirou && codigo === 0) {

                resolve();

            } else {

                reject(new Error(
                    expirou
                        ? "Tempo excedido"
                        : "Python retornou código " + codigo
                ));
            }
        });

        filho.stdin.on("error", erro => {

            clearTimeout(timer);
            filho.kill();

            reject(erro);
        });

        filho.stdin.end(JSON.stringify(dados), "utf8");
    });
}

// FORMATAR NÚMEROS DO RELATÓRIO

function numero(valor, unidade = "", casas = 2) {

    if (
        valor == null ||
        valor === "" ||
        !Number.isFinite(Number(valor))
    ) {
        return "Indisponível";
    }

    return Number(valor).toLocaleString("pt-BR", {

        minimumFractionDigits: casas,
        maximumFractionDigits: casas

    }) + unidade;
}

// FORMATAR HORÁRIO

function horario(valor) {

    if (!valor) return "Indisponível";

    const d = new Date(valor);

    return Number.isFinite(d.getTime())
        ? d.toISOString().replace("T", " ").slice(0, 19) + " UTC"
        : "Indisponível";
}

// CLASSIFICAR PREVISÃO

function statusPrevisao(dias) {

    if (dias <= 7) return "Crítico";
    if (dias <= 15) return "Alerta";
    if (dias <= 30) return "Atenção";

    return "Normal";
}

// CONTROLAR SOLICITAÇÕES

let relatorioEmAndamento = false;
let proximoEnvioRelatorio = 0;

// GERAR RELATÓRIO

async function gerarRelatorio(req, res) {

    const idEmpresa = Number(req.params.idEmpresa);
    const idMaquina = Number(req.params.idMaquina);

    if (
        ![idEmpresa, idMaquina].every(
            id => Number.isSafeInteger(id) && id > 0
        )
    ) {

        return res.status(400).json({
            mensagem: "Identificadores inválidos."
        });
    }

    
    if (
        !process.env.SLACK_BOT_TOKEN?.startsWith("xoxb-") ||
        !process.env.SLACK_CHANNEL_ID?.trim()
    ) {

        return res.status(503).json({
            mensagem: "Configure as credenciais do Slack no servidor."
        });
    }

    if (
        relatorioEmAndamento ||
        Date.now() < proximoEnvioRelatorio
    ) {

        return res.status(429).json({
            mensagem: "Aguarde o envio anterior e o intervalo de 15 segundos."
        });
    }

    relatorioEmAndamento = true;

    let tentouEnviar = false;

    try {

        const leituras = await discoModel.buscarKpis(
            idEmpresa,
            idMaquina
        );

        if (!leituras.length) {

            return res.status(404).json({
                mensagem: "Nenhuma captura encontrada para esta máquina."
            });
        }

        const dados = leituras[0];

        const dataCaptura = new Date(dados.data_hora).getTime();

        const idade = Date.now() - dataCaptura;

        if (
            !dados.data_hora ||
            !Number.isFinite(idade) ||
            idade < -30000 ||
            idade > 90000
        ) {

            return res.status(409).json({
                mensagem: "Captura desatualizada. Verifique o coletor."
            });
        }

        const medidas = [

            dados.capacidade_total,
            dados.espaco_utilizado,
            dados.espaco_livre,
            dados.percentual_ocupacao
        ];

        if (
            medidas.some(v =>
                v == null ||
                v === "" ||
                !Number.isFinite(Number(v)) ||
                Number(v) < 0
            )
        ) {

            return res.status(409).json({
                mensagem: "A última captura contém dados inválidos."
            });
        }

        const [basePrevisao, historico, avisos] = await Promise.all([

            discoModel.buscarHistoricoPrevisao(
                idEmpresa,
                idMaquina,
                dados.id_componente
            ),

            discoModel.buscarHistorico(
                idEmpresa,
                idMaquina,
                dados.id_componente
            ),

            discoModel.buscarAvisos(
                idEmpresa,
                idMaquina,
                dados.id_componente
            )
        ]);

        const previsao = calcularPrevisao(
            basePrevisao,
            Number(dados.espaco_livre)
        );

        const alerta = dados.limite_alerta;
        const critico = dados.limite_critico;

        const status =

            alerta == null ||
            !Number.isFinite(Number(alerta)) ||

            (
                critico != null &&
                (
                    !Number.isFinite(Number(critico)) ||
                    Number(alerta) >= Number(critico)
                )
            )

                ? "Sem limite válido"

                : classificarOcupacao(
                    Number(dados.percentual_ocupacao),
                    alerta,
                    critico ?? null
                );

        const previsaoTexto =

            previsao.dias != null

                ? numero(previsao.dias, " dias") +
                  " — " + statusPrevisao(previsao.dias)

                : previsao.motivo === "sem_tendencia_alta"

                    ? "Sem tendência de alta"

                    : previsao.motivo === "historico_insuficiente"

                        ? "Histórico insuficiente"

                        : "Indisponível";

        const a = avisos[0];

        const parcial =
            !a || a.parcial == null || Number(a.parcial) !== 0;

        const campos = {

            "Tipo":
                "Relatório solicitado manualmente (não é alerta automático)",

            "Máquina":
                `${dados.hostname || "Máquina"} (ID ${idMaquina})`,

            "Componente":
                `Disco (ID ${dados.id_componente})`,

            "Última captura":
                horario(dados.data_hora),

            "Capacidade total":
                numero(dados.capacidade_total, " GB"),

            "Espaço utilizado":
                numero(dados.espaco_utilizado, " GB"),

            "Espaço livre":
                numero(dados.espaco_livre, " GB"),

            "Ocupação":
                numero(dados.percentual_ocupacao, "%"),

            "Status da ocupação":
                status,

            "Limites de ocupação":
                `Atenção: ${numero(alerta, "%")} / Crítico: ${numero(critico, "%")}`,

            "Previsão de esgotamento":
                previsaoTexto,

            "Tendência diária":
                numero(previsao.crescimento, " GB/dia"),

            "Avisos em 24h":
                a
                    ? `Alertas: ${numero(a.alertas, "", 0)} | Críticos: ${numero(a.criticos, "", 0)}${parcial ? " (dados parciais)" : ""}`
                    : "Indisponível",

            "Gerado em":
                horario(new Date().toISOString())
        };

        const recomendacao =

            status === "Crítico" ||
            status === "Atenção" ||
            (previsao.dias != null && previsao.dias <= 30)

                ? "Avaliar o armazenamento, planejar a liberação segura de espaço ou ampliação da capacidade. A previsão depende da tendência observada."

                : "Manter o monitoramento. A previsão é uma estimativa condicionada à tendência histórica; não garante a ausência de risco.";

        tentouEnviar = true;

        await executarPython({

            titulo: "AquaShield | Relatório de armazenamento",

            campos,

            recomendacao,

            historico: historico.slice(0, 60).reverse()
        });

        return res.status(200).json({

            sucesso: true,

            mensagem: "Relatório enviado ao Slack!"
        });

    } catch (erro) {

        console.error(
            "Relatório de disco:",
            erro.code || erro.name
        );

        return res.status(tentouEnviar ? 502 : 500).json({

            mensagem: tentouEnviar

                ? "Envio não confirmado. Confira o Slack e as configurações do Python antes de tentar novamente."

                : "Não foi possível consultar os dados do relatório."
        });

    } finally {

        relatorioEmAndamento = false;

        if (tentouEnviar) {

            proximoEnvioRelatorio = Date.now() + 15000;
        }
    }
}

module.exports = {

    buscarKpis,

    buscarHistorico,

    buscarAvisos,

    gerarRelatorio

};