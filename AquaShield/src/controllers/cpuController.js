const cpuModel = require("../models/cpuModel");
const { execFile } = require("child_process");
const path = require("path");

// 1. Dados Gerais da Dashboard (KPIs + Núcleos + Gráfico de Rosca):
// Executa todas as consultas SQL em paralelo com Promise.all para responder
// de uma só vez e manter a atualização de 5 segundos rápida.
function obterDashboardCpu(req, res) {
    const idMaquina = req.params.idMaquina;

    if (!idMaquina) {
        return res.status(400).send("O idMaquina não foi informado!");
    }

    Promise.all([
        cpuModel.buscarDashboardCpu(idMaquina),
        cpuModel.buscarFrequenciaMinima(idMaquina),
        cpuModel.buscarFilaExecucaoAtual(idMaquina),
        cpuModel.buscarEsperaIoP95(idMaquina),
        cpuModel.buscarEventosSaturacao(idMaquina),
        cpuModel.buscarEstabilidadeCpu(idMaquina)
    ])
        .then(function ([
            historico,
            freqMin,
            filaAtual,
            ioP95,
            saturacao,
            estabilidade
        ]) {
            res.status(200).json({
                historico: historico,
                kpis: {
                    frequencia_minima_operacao: freqMin[0]?.frequencia_minima_operacao ?? 0,
                    horario_frequencia_minima: freqMin[0]?.horario_frequencia_minima ?? "--:--:--",
                    frequencia_referencia: freqMin[0]?.frequencia_referencia ?? 0,
                    fila_execucao_atual: filaAtual[0]?.fila_execucao_atual ?? 0,
                    nucleos_fisicos: filaAtual[0]?.nucleos_fisicos ?? 0,
                    nucleos_logicos: filaAtual[0]?.nucleos_logicos ?? 4,
                    iowait_p95: ioP95[0]?.iowait_p95 ?? 0,
                    total_eventos_saturacao: saturacao[0]?.total_eventos_saturacao ?? 0
                },
                distribuicao: {
                    leituras_normais: estabilidade[0]?.leituras_normais ?? 0,
                    leituras_atencao: estabilidade[0]?.leituras_atencao ?? 0,
                    leituras_criticas: estabilidade[0]?.leituras_criticas ?? 0
                }
            });
        })
        .catch(function (erro) {
            console.error("Erro ao carregar dashboard de CPU:", erro.sqlMessage || erro);
            res.status(500).json(erro.sqlMessage || erro);
        });
}

// 2. Histórico Agrupado por Intervalo (5 min, 30 min ou 1 h):
// Alimenta os dois gráficos temporais da esquerda (Decomposição e Frequência)
// conforme o filtro de tempo selecionado pelo usuário.
function obterHistoricoCpu(req, res) {
    const idMaquina = req.params.idMaquina;
    const minutos = Number(req.query.minutos) || 30;

    if (!idMaquina) {
        return res.status(400).send("ID da máquina não informado.");
    }

    cpuModel.buscarHistoricoPorIntervalo(idMaquina, minutos)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.error("Erro ao buscar histórico de CPU por intervalo:", erro.sqlMessage || erro);
            res.status(500).json(erro.sqlMessage || erro);
        });
}

// 3. Exportação de Relatório PDF para o Slack:
// Aciona o script Python (gerar_relatorio_cpu.py) passando o ID da máquina e o período,
// funcionando tanto em ambiente local Windows quanto no servidor Linux (EC2).
function enviarRelatorioSlack(req, res) {
    const idMaquina = req.params.idMaquina;
    const minutos = req.body.minutos || 30;

    if (!idMaquina) {
        return res.status(400).json({ mensagem: "idMaquina não informado." });
    }

    const caminhoScript = path.join(__dirname, "../scripts/gerar_relatorio_cpu.py");
    const comandoPython = process.platform === "win32" ? "python" : "python3";

    execFile(comandoPython, [caminhoScript, String(idMaquina), String(minutos)], function (erro, stdout, stderr) {
        if (erro) {
            console.error("Erro ao executar script Python de relatório:", stderr || erro);
            return res.status(500).json({
                mensagem: "Falha ao gerar ou enviar o relatório PDF para o Slack.",
                detalhe: stderr || erro.message
            });
        }

        return res.status(200).json({
            mensagem: "Relatório PDF enviado com sucesso para o Slack!",
            saida: stdout.trim()
        });
    });
}

module.exports = {
    obterDashboardCpu,
    obterHistoricoCpu,
    enviarRelatorioSlack
};