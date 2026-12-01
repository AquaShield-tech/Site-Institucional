var express = require("express");
var router = express.Router();

var diagnosticoController = require("../controllers/diagnosticoController");

router.get("/maquinas/:idEmpresa", function (req, res) {
    diagnosticoController.listarMaquinas(req, res);
});

router.get("/dados/:idMaquina", function (req, res) {
    diagnosticoController.buscarDadosDiagnostico(req, res);
});

router.get("/episodios/:idMaquina", function (req, res) {
    diagnosticoController.listarEpisodios(req, res);
});

router.post("/episodios", function (req, res) {
    diagnosticoController.criarEpisodio(req, res);
});

router.put("/episodios/:idEpisodio", function (req, res) {
    diagnosticoController.atualizarEpisodio(req, res);
});

router.delete("/episodios/:idEpisodio", function (req, res) {
    diagnosticoController.excluirEpisodio(req, res);
});

module.exports = router;