
var discoModel = require("../models/discoModel");

var HISTORICO_MINIMO = 300; // 5 minutos


// ==========================================
// CALCULAR PREVISÃO DE ESGOTAMENTO
// ==========================================

function calcularPrevisao(historico, espacoLivre) {

    if (espacoLivre <= 0) {
        return 0;
    }

    if (historico.length < 2) {
        return null;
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
        tempoMonitorado < HISTORICO_MINIMO) {

        return null;
    }

    var primeiroTimestamp = Number(
        historico[0].timestamp_segundos
    );

    var quantidade = historico.length;

    var somaX = 0;
    var somaY = 0;
    var somaXY = 0;
    var somaX2 = 0;

    for (var i = 0; i < quantidade; i++) {

        var x = (
            Number(historico[i].timestamp_segundos)
            - primeiroTimestamp
        ) / 86400;

        var y = Number(
            historico[i].espaco_utilizado
        );

        somaX += x;
        somaY += y;
        somaXY += x * y;
        somaX2 += x * x;
    }

    var denominador =
        quantidade * somaX2 - somaX * somaX;

    if (denominador <= 0) {
        return null;
    }

    var crescimentoDiario = (
        quantidade * somaXY - somaX * somaY
    ) / denominador;

    if (!Number.isFinite(crescimentoDiario) ||
        crescimentoDiario <= 0) {

        return null;
    }

    var previsao = espacoLivre / crescimentoDiario;

    return Number(previsao.toFixed(2));
}


// ==========================================
// CLASSIFICAR ESTADO DA OCUPAÇÃO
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

                    Number(dados.espaco_livre)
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
                        previsao,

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
// BUSCAR HISTÓRICO DE OCUPAÇÃO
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

            res.status(200).json(

                resultado.reverse()

            );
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


// ==========================================
// CLASSIFICAR ESTADO SMART
// ==========================================

function classificarSmart(estado) {

    if (estado === null || estado === undefined) {

        return "Indeterminado";
    }

    if (Number(estado) === 1) {

        return "Saudável";
    }

    if (Number(estado) === 0) {

        return "Crítico";
    }

    return "Indeterminado";
}


// ==========================================
// CLASSIFICAR TEMPERATURA DO DISCO
// ==========================================

function classificarTemperatura(

    temperatura,

    limiteAlerta,

    limiteCritico
) {

    if (temperatura == null ||
        !Number.isFinite(Number(temperatura))) {

        return "Indeterminado";
    }

    if (limiteAlerta == null ||
        limiteCritico == null) {

        return "Sem limite definido";
    }

    temperatura = Number(temperatura);

    limiteAlerta = Number(limiteAlerta);

    limiteCritico = Number(limiteCritico);

    if (!Number.isFinite(limiteAlerta) ||
        !Number.isFinite(limiteCritico) ||
        limiteAlerta >= limiteCritico) {

        return "Sem limite definido";
    }

    if (temperatura >= limiteCritico) {

        return "Crítico";
    }

    if (temperatura >= limiteAlerta) {

        return "Alerta";
    }

    return "Normal";
}


// ==========================================
// BUSCAR KPIs DE SAÚDE
// ==========================================

function buscarKpisSaude(req, res) {

    var idEmpresa = Number(req.params.idEmpresa);

    var idMaquina = Number(req.params.idMaquina);

    if (!Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0 ||
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0) {

        return res.status(400).json({

            mensagem: "Empresa ou máquina inválida."

        });
    }

    discoModel.buscarKpisSaude(

        idEmpresa,

        idMaquina
    )

        .then(function (resultado) {

            if (resultado.length === 0) {

                return res.status(404).json({

                    mensagem:
                        "Nenhuma captura de saúde encontrada."

                });
            }

            var dados = resultado[0];

            var estadoTemperatura = classificarTemperatura(

                dados.temperatura_atual,

                dados.limite_alerta_temperatura,

                dados.limite_critico_temperatura

            );

            var estadoTemperaturaMaxima = classificarTemperatura(

                dados.temperatura_maxima,

                dados.limite_alerta_temperatura,

                dados.limite_critico_temperatura

            );

            res.status(200).json({

                estado_smart:

                    classificarSmart(dados.estado_smart),

                temperatura_atual:

                    dados.temperatura_atual == null

                        ? null

                        : Number(dados.temperatura_atual),

                temperatura_maxima:

                    dados.temperatura_maxima == null

                        ? null

                        : Number(dados.temperatura_maxima),

                estado_temperatura:

                    estadoTemperatura,

                estado_temperatura_maxima:

                    estadoTemperaturaMaxima,

                limite_alerta_temperatura:

                    dados.limite_alerta_temperatura == null

                        ? null

                        : Number(dados.limite_alerta_temperatura),

                limite_critico_temperatura:

                    dados.limite_critico_temperatura == null

                        ? null

                        : Number(dados.limite_critico_temperatura),

                horas_funcionamento:

                    dados.horas_funcionamento == null

                        ? null

                        : Number(dados.horas_funcionamento),

                id_componente:

                    dados.id_componente,

                data_hora:

                    dados.data_hora

            });
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({

                mensagem: "Erro ao buscar KPIs de saúde."

            });
        });
}


// ==========================================
// BUSCAR HISTÓRICO DE TEMPERATURA
// ==========================================

function buscarHistoricoSaude(req, res) {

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

    discoModel.buscarHistoricoSaude(

        idEmpresa,

        idMaquina,

        idComponente
    )

        .then(function (resultado) {

            res.status(200).json(

                resultado.reverse()

            );
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({

                mensagem:
                    "Erro ao buscar histórico de temperatura."

            });
        });
}


// ==========================================
// BUSCAR QUANTIDADE DE AVISOS DE SAÚDE
// ==========================================

function buscarAvisosSaude(req, res) {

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

    discoModel.buscarAvisosSaude(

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

                parcial: Number(dados.parcial) === 1

            });
        })

        .catch(function (erro) {

            console.log(erro);

            res.status(500).json({

                mensagem: "Erro ao buscar avisos de saúde."

            });
        });
}


// ==========================================
// EXPORTAR FUNÇÕES
// ==========================================

module.exports = {

    // Dashboard de ocupação

    buscarKpis,

    buscarHistorico,

    buscarAvisos,

    // Dashboard de saúde

    buscarKpisSaude,

    buscarHistoricoSaude,

    buscarAvisosSaude

};
