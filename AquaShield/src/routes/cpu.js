const express = require("express");
const router = express.Router();
const cpuController = require("../controllers/cpuController");

// 1. Retorna em uma única chamada os 4 KPIs, a carga atual por núcleo
// e a distribuição de estabilidade dos últimos 30 minutos.
router.get("/dashboard/:idMaquina", function (req, res) {
    cpuController.obterDashboardCpu(req, res);
});

// 2. Recebe o parâmetro ?minutos= (5, 30 ou 60) via query string e devolve
// os 10 blocos mais recentes para os gráficos de decomposição e frequência.
router.get("/historico/:idMaquina", function (req, res) {
    cpuController.obterHistoricoCpu(req, res);
});

// 3. Dispara o script Python no servidor para gerar o PDF técnico da máquina
// e enviá-lo automaticamente ao canal de alertas no Slack.
router.post("/relatorio-slack/:idMaquina", function (req, res) {
    cpuController.enviarRelatorioSlack(req, res);
});

module.exports = router;