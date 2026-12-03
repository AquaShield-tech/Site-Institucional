var express = require("express");
var router = express.Router();

var discoController = require("../controllers/discoController");

// KPIs de ocupação
router.get("/kpis/:idEmpresa/:idMaquina", function (req, res) {
    discoController.buscarKpis(req, res);
});

// Histórico de armazenamento
router.get("/historico/:idEmpresa/:idMaquina/:idComponente", function (req, res) {
    discoController.buscarHistorico(req, res);
});

// Quantidade de avisos de ocupação
router.get("/avisos/:idEmpresa/:idMaquina/:idComponente", function (req, res) {
    discoController.buscarAvisos(req, res);
});

module.exports = router;