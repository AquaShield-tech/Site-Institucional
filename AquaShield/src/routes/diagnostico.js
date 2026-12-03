const express = require("express");
const router = express.Router();
const diagnosticoController = require("../controllers/diagnosticoController");

router.get("/maquinas/:idEmpresa", diagnosticoController.listarMaquinas);
router.get("/telemetria/:idMaquina", diagnosticoController.obterTelemetria);
router.post("/relatorio-slack", diagnosticoController.enviarRelatorioSlack);

module.exports = router;