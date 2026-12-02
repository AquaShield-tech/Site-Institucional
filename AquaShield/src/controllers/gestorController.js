var gestorModel = require("../models/gestorModel");

function lerParametros(req, res) {
    var idEmpresa = parseInt(req.params.idEmpresa, 10);
    var periodo = req.query.periodo || "24h";

    if (isNaN(idEmpresa) || idEmpresa <= 0) {
        res.status(400).send("Seu idEmpresa está inválido!");
        return null;
    }

    if (!gestorModel.PERIODOS[periodo]) {
        res.status(400).send("Período inválido! Use: rt, 1h, 6h, 24h, 7d ou 30d.");
        return null;
    }

    return { idEmpresa: idEmpresa, periodo: periodo };
}

function responder(nome, promessa, res) {
    promessa
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao buscar " + nome + "! Erro: ", erro && erro.sqlMessage);
            res.status(500).json((erro && erro.sqlMessage) || "Erro interno ao buscar " + nome);
        });
}

function buscarKpis(req, res) {
    var p = lerParametros(req, res);
    if (p) responder("os KPIs", gestorModel.buscarKpis(p.idEmpresa, p.periodo), res);
}

function buscarProcessos(req, res) {
    var p = lerParametros(req, res);
    if (p) responder("os processos", gestorModel.buscarProcessos(p.idEmpresa, p.periodo), res);
}

function buscarSerie(req, res) {
    var p = lerParametros(req, res);
    if (p) responder("a série temporal", gestorModel.buscarSerie(p.idEmpresa, p.periodo), res);
}

function buscarInfra(req, res) {
    var p = lerParametros(req, res);
    if (p) responder("o resumo da infraestrutura", gestorModel.buscarInfra(p.idEmpresa, p.periodo), res);
}

function buscarAlertas(req, res) {
    var p = lerParametros(req, res);
    if (p) responder("os últimos alertas", gestorModel.buscarAlertas(p.idEmpresa, p.periodo), res);
}

module.exports = {
    buscarKpis,
    buscarProcessos,
    buscarSerie,
    buscarInfra,
    buscarAlertas
};
