var express = require("express");
var router = express.Router();

var discoController = require("../controllers/discoController");


// ==========================================
// ROTAS DA DASHBOARD DE OCUPAÇÃO
// ==========================================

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


// ==========================================
// ROTAS DA DASHBOARD DE SAÚDE
// ==========================================

// KPIs de saúde

router.get("/saude/kpis/:idEmpresa/:idMaquina", function (req, res) {
    discoController.buscarKpisSaude(req, res);
});


// Histórico de temperatura

router.get("/saude/historico/:idEmpresa/:idMaquina/:idComponente", function (req, res) {
    discoController.buscarHistoricoSaude(req, res);
});


// Quantidade de avisos de saúde

router.get("/saude/avisos/:idEmpresa/:idMaquina/:idComponente", function (req, res) {
    discoController.buscarAvisosSaude(req, res);
});


module.exports = router;