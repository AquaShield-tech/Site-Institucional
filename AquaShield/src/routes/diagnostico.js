const express = require("express");
const router = express.Router();
const diagnosticoController = require("../controllers/diagnosticoController");

router.get("/maquinas/:idEmpresa", diagnosticoController.listarMaquinas);
router.get("/telemetria/:idMaquina", diagnosticoController.obterTelemetria);
router.get("/episodios/:idMaquina", diagnosticoController.listarEpisodios);
router.post("/episodios", diagnosticoController.criarEpisodio);
router.put("/episodios/:id", diagnosticoController.atualizarEpisodio);
router.delete("/episodios/:id", diagnosticoController.excluirEpisodio);
router.post("/relatorio-slack", diagnosticoController.enviarRelatorioSlack);

module.exports = router;