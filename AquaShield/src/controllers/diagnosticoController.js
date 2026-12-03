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

async function listarEpisodios(req, res) {
    try {
        const idMaquina = Number(req.params.idMaquina);
        if (!idMaquina) {
            return res.status(400).json({ erro: "ID da máquina inválido." });
        }

        const episodios = await diagnosticoModel.listarEpisodios(idMaquina);
        res.status(200).json(episodios);
    } catch (erro) {
        console.error("Erro ao listar episódios de gargalo:", erro);
        res.status(500).json({ erro: "Erro ao listar episódios." });
    }
}

async function criarEpisodio(req, res) {
    try {
        const {
            fk_maquina,
            componente_principal,
            componentes_correlacionados,
            severidade,
            status_investigacao,
            diagnostico_analista,
            fk_usuario_analista
        } = req.body;

        if (!fk_maquina || !componente_principal || !severidade) {
            return res.status(400).json({ erro: "Campos obrigatórios ausentes." });
        }

        const resultado = await diagnosticoModel.criarEpisodio({
            fk_maquina,
            componente_principal,
            componentes_correlacionados,
            severidade,
            status_investigacao,
            diagnostico_analista,
            fk_usuario_analista
        });

        res.status(201).json({ id: resultado.insertId, mensagem: "Episódio registrado." });
    } catch (erro) {
        console.error("Erro ao criar episódio de gargalo:", erro);
        res.status(500).json({ erro: "Erro ao registrar episódio." });
    }
}

async function atualizarEpisodio(req, res) {
    try {
        const id = Number(req.params.id);
        if (!id) {
            return res.status(400).json({ erro: "ID do episódio inválido." });
        }

        await diagnosticoModel.atualizarEpisodio(id, req.body);
        res.status(200).json({ mensagem: "Episódio atualizado." });
    } catch (erro) {
        console.error("Erro ao atualizar episódio de gargalo:", erro);
        res.status(500).json({ erro: "Erro ao atualizar episódio." });
    }
}

async function excluirEpisodio(req, res) {
    try {
        const id = Number(req.params.id);
        if (!id) {
            return res.status(400).json({ erro: "ID do episódio inválido." });
        }

        await diagnosticoModel.excluirEpisodio(id);
        res.status(200).json({ mensagem: "Episódio excluído." });
    } catch (erro) {
        console.error("Erro ao excluir episódio de gargalo:", erro);
        res.status(500).json({ erro: "Erro ao excluir episódio." });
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
    listarEpisodios,
    criarEpisodio,
    atualizarEpisodio,
    excluirEpisodio,
    enviarRelatorioSlack
};