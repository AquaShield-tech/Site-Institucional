var diagnosticoModel = require(".././models/diagnosticoModel");

var LIMITES_PADRAO = {
    cpu: { atencao: 50, critico: 80, iowaitAtencao: 15, iowaitCritico: 30 },
    ram: { atencao: 60, critico: 80, swapAtencao: 15, swapCritico: 40 },
    disco: {
        atencao: 80,
        critico: 90,
        atividadeAtencao: 70,
        atividadeCritico: 90,
        latenciaAtencao: 25,
        latenciaCritico: 50
    },
    rede: {
        atencao: 50,
        critico: 80,
        valorMaximoMbps: 1000,
        latenciaAtencao: 50,
        latenciaCritico: 150,
        errosAtencao: 1,
        errosCritico: 10
    }
};

function montarLimites(rows) {
    var limites = JSON.parse(JSON.stringify(LIMITES_PADRAO));

    for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var atencao = r.limite_atencao !== null ? Number(r.limite_atencao) : null;
        var critico = r.limite_critico !== null ? Number(r.limite_critico) : null;
        var maximo = r.valor_maximo !== null ? Number(r.valor_maximo) : null;

        if (r.fk_tipo === 1) {
            if (atencao !== null && atencao > 0) limites.cpu.atencao = atencao;
            if (critico !== null && critico > 0) limites.cpu.critico = critico;
        } else if (r.fk_tipo === 2) {
            if (atencao !== null && atencao > 0) limites.ram.atencao = atencao;
            if (critico !== null && critico > 0) limites.ram.critico = critico;
        } else if (r.fk_tipo === 3) {
            if (atencao !== null && atencao > 0) limites.disco.atencao = atencao;
            if (critico !== null && critico > 0) limites.disco.critico = critico;
        } else if (r.fk_tipo === 4) {
            if (atencao !== null && atencao > 0) limites.rede.atencao = atencao;
            if (critico !== null && critico > 0) limites.rede.critico = critico;
            if (maximo !== null && maximo > 0) limites.rede.valorMaximoMbps = maximo;
        }
    }

    return limites;
}

function listarMaquinas(req, res) {
    var idEmpresa = diagnosticoModel.normalizarInteiro(req.params.idEmpresa);

    if (!idEmpresa) {
        res.status(400).send("idEmpresa inválido!");
        return;
    }

    diagnosticoModel.listarMaquinasEmpresa(idEmpresa)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

function buscarDadosDiagnostico(req, res) {
    var idMaquina = diagnosticoModel.normalizarInteiro(req.params.idMaquina);
    var janela = req.query.janela || "15m";

    if (!idMaquina) {
        res.status(400).send("idMaquina inválido!");
        return;
    }

    if (!diagnosticoModel.JANELAS_PERMITIDAS[janela]) {
        janela = "15m";
    }

    Promise.all([
        diagnosticoModel.buscarTelemetria(idMaquina, janela),
        diagnosticoModel.buscarLimitesMaquina(idMaquina),
        diagnosticoModel.buscarAlertasRecentes(idMaquina, janela),
        diagnosticoModel.buscarUltimaColetaMaquina(idMaquina)
    ])
        .then(function (resultados) {
            var telemetria = resultados[0] || [];
            var limites = montarLimites(resultados[1] || []);
            var alertasInfo = resultados[2] && resultados[2][0] ? resultados[2][0] : { total_alertas: 0, total_criticos: 0 };
            var ultimaColeta = resultados[3] && resultados[3][0] ? resultados[3][0] : { ultima_coleta_fmt: null, segundos_desde_ultima: null };

            res.status(200).json({
                idMaquina: idMaquina,
                janela: janela,
                limites: limites,
                alertas: {
                    total: Number(alertasInfo.total_alertas) || 0,
                    criticos: Number(alertasInfo.total_criticos) || 0
                },
                ultimaColeta: ultimaColeta,
                telemetria: telemetria
            });
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

function listarEpisodios(req, res) {
    var idMaquina = diagnosticoModel.normalizarInteiro(req.params.idMaquina);

    if (!idMaquina) {
        res.status(400).send("idMaquina inválido!");
        return;
    }

    diagnosticoModel.listarEpisodios(idMaquina)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

function criarEpisodio(req, res) {
    var body = req.body || {};
    var fkMaquina = diagnosticoModel.normalizarInteiro(body.fkMaquina);

    if (!fkMaquina || !body.componentePrincipal || !body.severidade) {
        res.status(400).send("Dados obrigatórios do episódio não informados!");
        return;
    }

    diagnosticoModel.criarEpisodio({
        fkMaquina: fkMaquina,
        dataHoraInicio: body.dataHoraInicio,
        dataHoraFim: body.dataHoraFim,
        componentePrincipal: body.componentePrincipal,
        componentesCorrelacionados: body.componentesCorrelacionados,
        severidade: body.severidade,
        statusInvestigacao: body.statusInvestigacao || "Aberto",
        diagnosticoAnalista: body.diagnosticoAnalista,
        fkUsuarioAnalista: body.fkUsuarioAnalista
    })
        .then(function (resultado) {
            res.status(201).json({ id: resultado.insertId });
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

function atualizarEpisodio(req, res) {
    var idEpisodio = diagnosticoModel.normalizarInteiro(req.params.idEpisodio);
    var body = req.body || {};

    if (!idEpisodio || !body.statusInvestigacao || !body.severidade || !body.componentePrincipal) {
        res.status(400).send("Dados obrigatórios para atualização do episódio não informados!");
        return;
    }

    diagnosticoModel.atualizarEpisodio(idEpisodio, {
        statusInvestigacao: body.statusInvestigacao,
        severidade: body.severidade,
        componentePrincipal: body.componentePrincipal,
        componentesCorrelacionados: body.componentesCorrelacionados,
        diagnosticoAnalista: body.diagnosticoAnalista,
        dataHoraFim: body.dataHoraFim,
        encerrarAgora: Boolean(body.encerrarAgora),
        fkUsuarioAnalista: body.fkUsuarioAnalista
    })
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

function excluirEpisodio(req, res) {
    var idEpisodio = diagnosticoModel.normalizarInteiro(req.params.idEpisodio);

    if (!idEpisodio) {
        res.status(400).send("idEpisodio inválido!");
        return;
    }

    diagnosticoModel.excluirEpisodio(idEpisodio)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro.sqlMessage || erro.message);
        });
}

module.exports = {
    listarMaquinas,
    buscarDadosDiagnostico,
    listarEpisodios,
    criarEpisodio,
    atualizarEpisodio,
    excluirEpisodio
};