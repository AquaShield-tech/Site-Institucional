var discoModel = require("../models/discoModel");

var HISTORICO_MINIMO = 300;


// ==========================================
// CALCULAR PREVISÃO DE ESGOTAMENTO
// ==========================================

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

    var primeiraCaptura = new Date(
        historico[0].primeira_captura
    ).getTime();

    var ultimaCaptura = new Date(
        historico[historico.length - 1].ultima_captura
    ).getTime();

    var tempoMonitorado =
        (ultimaCaptura - primeiraCaptura) / 1000;

    if (!Number.isFinite(tempoMonitorado) ||
        tempoMonitorado < 0) {

        return resultado(null, null, "dados_invalidos");
    }

    if (tempoMonitorado < HISTORICO_MINIMO) {

        return resultado(null, null, "historico_insuficiente");
    }

    var primeiroTimestamp = Number(
        historico[0].timestamp_segundos
    );

    var primeiroUso = Number(
        historico[0].espaco_utilizado
    );

    var quantidade = historico.length;

    var somaX = 0;
    var somaY = 0;
    var somaXY = 0;
    var somaX2 = 0;

    for (var i = 0; i < quantidade; i++) {

        var registro = historico[i];

        var x = (
            Number(registro.timestamp_segundos)
            - primeiroTimestamp
        ) / 86400;

        var y = Number(
            registro.espaco_utilizado
        ) - primeiroUso;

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

    if (!Number.isFinite(denominador) ||
        denominador <= 0) {

        return resultado(null, null, "dados_invalidos");
    }

    var crescimentoDiario = (
        quantidade * somaXY - somaX * somaY
    ) / denominador;

    if (!Number.isFinite(crescimentoDiario)) {

        return resultado(null, null, "dados_invalidos");
    }

    // CRESCIMENTO NEGATIVO OU ESTÁVEL

    if (crescimentoDiario <= 0) {

        return resultado(
            null,
            crescimentoDiario,
            "sem_tendencia_alta"
        );
    }

    // CRESCIMENTO POSITIVO

    var previsao = espacoLivre / crescimentoDiario;

    if (!Number.isFinite(previsao)) {

        return resultado(
            null,
            crescimentoDiario,
            "dados_invalidos"
        );
    }

    return resultado(
        Number(previsao.toFixed(2)),
        crescimentoDiario,
        "calculada"
    );
}


// ==========================================
// CLASSIFICAR OCUPAÇÃO
// ==========================================

function classificarOcupacao(percentual, alerta, critico) {

    if (critico !== null &&
        percentual >= Number(critico)) {

        return "Crítico";
    }

    if (percentual >= Number(alerta)) {

        return "Atenção";
    }

    return "Normal";
}


// ==========================================
// BUSCAR KPIs DE OCUPAÇÃO
// ==========================================

function buscarKpis(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);

    if (!Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0 ||
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0) {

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

                    capacidade_total:
                        Number(dados.capacidade_total),

                    espaco_utilizado:
                        Number(dados.espaco_utilizado),

                    espaco_livre:
                        Number(dados.espaco_livre),

                    percentual_ocupacao:
                        Number(dados.percentual_ocupacao),

                    previsao_esgotamento:
                        previsao.dias,

                    crescimento_diario_gb:
                        previsao.crescimento,

                    motivo_previsao:
                        previsao.motivo,

                    status_ocupacao:
                        status,

                    limite_alerta:
                        Number(dados.limite_alerta),

                    limite_critico:
                        dados.limite_critico === null
                            ? null
                            : Number(dados.limite_critico),

                    id_componente:
                        dados.id_componente,

                    data_hora:
                        dados.data_hora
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


// ==========================================
// BUSCAR HISTÓRICO
// ==========================================

function buscarHistorico(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);
    var idComponente = Number(req.params.idComponente);

    if (!Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0 ||
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0 ||
        !Number.isSafeInteger(idComponente) ||
        idComponente <= 0) {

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


// ==========================================
// BUSCAR AVISOS DE OCUPAÇÃO
// ==========================================

function buscarAvisos(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = Number(req.params.idMaquina);
    var idComponente = Number(req.params.idComponente);

    if (!Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0 ||
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0 ||
        !Number.isSafeInteger(idComponente) ||
        idComponente <= 0) {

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


module.exports = {

    buscarKpis,
    buscarHistorico,
    buscarAvisos

};