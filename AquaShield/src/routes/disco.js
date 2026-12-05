var express = require("express");
var router = express.Router();

var discoController = require("../controllers/discoController");

// KPIs DE OCUPAÇÃO

router.get(
    "/kpis/:idEmpresa/:idMaquina",
    function (req, res) {

        discoController.buscarKpis(req, res);
    }
);

// HISTÓRICO DE ARMAZENAMENTO

router.get(
    "/historico/:idEmpresa/:idMaquina/:idComponente",
    function (req, res) {

        discoController.buscarHistorico(req, res);
    }
);

// QUANTIDADE DE AVISOS

router.get(
    "/avisos/:idEmpresa/:idMaquina/:idComponente",
    function (req, res) {

        discoController.buscarAvisos(req, res);
    }
);

// GERAR RELATÓRIO E ENVIAR AO SLACK

router.post(
    "/relatorio/:idEmpresa/:idMaquina",
    discoController.gerarRelatorio
);

module.exports = router;