var express = require("express");
var router = express.Router();

var gestorController = require("../controllers/gestorController");
var slackController = require("../controllers/slackController");

// Todas aceitam ?periodo=rt|1h|6h|24h|7d|30d (padrão: 24h; rt = tempo real, últimos 5 min)
router.get("/kpis/:idEmpresa", function (req, res) {
    gestorController.buscarKpis(req, res);
});

router.get("/processos/:idEmpresa", function (req, res) {
    gestorController.buscarProcessos(req, res);
});

router.get("/serie/:idEmpresa", function (req, res) {
    gestorController.buscarSerie(req, res);
});

router.get("/infra/:idEmpresa", function (req, res) {
    gestorController.buscarInfra(req, res);
});

router.get("/alertas/:idEmpresa", function (req, res) {
    gestorController.buscarAlertas(req, res);
});

// Recebe o PDF gerado no navegador (corpo binário) e envia ao Slack pelo script Python
router.post("/slack", express.raw({ type: "application/pdf", limit: "15mb" }), function (req, res) {
    slackController.enviarResumo(req, res);
});

module.exports = router;
