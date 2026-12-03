const diagnosticoModel = require("../models/diagnosticoModel");

async function listarMaquinas(req, res) {
    try {
        const idEmpresa = Number(req.params.idEmpresa);
        if (!idEmpresa) {
            return res.status(400).json({ erro: "ID da empresa inválido." });
        }

        const maquinas = await diagnosticoModel.listarMaquinas(idEmpresa);
        res.status(200).json(maquinas);
    } catch (erro) {
        console.error("Erro ao listar máquinas no diagnóstico:", erro);
        res.status(500).json({ erro: "Erro ao buscar máquinas." });
    }
}

async function obterTelemetria(req, res) {
    try {
        const idMaquina = Number(req.params.idMaquina);
        const janela = req.query.janela || "15m";

        if (!idMaquina) {
            return res.status(400).json({ erro: "ID da máquina inválido." });
        }

        const dados = await diagnosticoModel.buscarTelemetriaExata(idMaquina, janela);
        res.status(200).json(dados);
    } catch (erro) {
        console.error("Erro ao buscar telemetria de diagnóstico:", erro);
        res.status(500).json({ erro: "Erro ao consultar telemetria." });
    }
}

async function enviarRelatorioSlack(req, res) {
    try {
        const webhookUrl = process.env.SLACK_WEBHOOK_URL;
        const { mensagem } = req.body;

        if (!webhookUrl) {
            return res.status(200).json({ enviado: false, mensagem: "Webhook do Slack não configurado." });
        }

        const resposta = await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: mensagem })
        });

        if (!resposta.ok) {
            return res.status(502).json({ erro: "Falha ao enviar mensagem ao Slack." });
        }

        res.status(200).json({ enviado: true, mensagem: "Relatório enviado ao Slack." });
    } catch (erro) {
        console.error("Erro ao enviar relatório para o Slack:", erro);
        res.status(500).json({ erro: "Erro interno ao enviar para o Slack." });
    }
}

module.exports = {
    listarMaquinas,
    obterTelemetria,
    enviarRelatorioSlack
};