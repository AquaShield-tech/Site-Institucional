const express = require("express");
const router = express.Router();

const diagnosticoController = require("../controllers/diagnosticoController");
const slackController = require("../controllers/slackController");

router.get("/maquinas/:idEmpresa", diagnosticoController.listarMaquinas);
router.get("/telemetria/:idMaquina", diagnosticoController.obterTelemetria);

router.post(
    "/relatorio-slack",
    express.raw({ type: "application/pdf", limit: "15mb" }),
    slackController.enviarResumo
);

module.exports = router;
