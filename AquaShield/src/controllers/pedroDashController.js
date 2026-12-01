var pedroDashModel = require("../models/pedroDashModel");
var PDFDocument = require("pdfkit");
var { WebClient } = require("@slack/web-api");

var slackClient = new WebClient(process.env.SLACK_BOT_TOKEN);

function buscarKpis(req, res) {
    var idEmpresa = req.params.idEmpresa;

    if (idEmpresa == undefined) {
        res.status(400).send("Seu idEmpresa está undefined!");
    } else {
        pedroDashModel.buscarKpis(idEmpresa)
            .then(function (resultado) {
                if (resultado.length > 0) {
                    var emFalha = Number(resultado[0].em_falha) || 0;
                    var totalAtivos = Number(resultado[0].total_ativos) || 0;

                    res.status(200).json({
                        discosEmFalha: emFalha,
                        discosAtivos: totalAtivos
                    });
                } else {
                    res.status(200).json({ discosEmFalha: 0, discosAtivos: 0 });
                }
            })
            .catch(function (erro) {
                console.log(erro);
                console.log("\nHouve um erro ao buscar os KPIs da pedroDash! Erro: ", erro.sqlMessage);
                res.status(500).json(erro.sqlMessage);
            });
    }
}

function buscarFalhas(req, res) {
    var idEmpresa = req.params.idEmpresa;
    var periodo = req.params.periodo;

    if (idEmpresa == undefined) {
        res.status(400).send("Seu idEmpresa está undefined!");
        return;
    }

    var promessa;
    if (periodo === "24h") {
        promessa = pedroDashModel.buscarFalhas24h(idEmpresa);
    } else if (periodo === "30d") {
        promessa = pedroDashModel.buscarFalhasDias(idEmpresa, 30);
    } else {
        promessa = pedroDashModel.buscarFalhasDias(idEmpresa, 7);
    }

    promessa
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao buscar as falhas da pedroDash! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function gerarBufferPdf(dados) {
    return new Promise(function (resolve, reject) {
        var doc = new PDFDocument({ margin: 40, size: "A4" });
        var chunks = [];

        doc.on("data", function (chunk) { chunks.push(chunk); });
        doc.on("end", function () { resolve(Buffer.concat(chunks)); });
        doc.on("error", function (err) { reject(err); });

        // Cabeçalho
        doc.fillColor("#0d84b2").fontSize(18).text("AquaShield - Relatório de Falhas de Memória RAM");
        doc.fillColor("#5b707d").fontSize(10)
           .text(`Emitido em: ${new Date().toLocaleString("pt-BR")} | Período: ${dados.periodo} | Parâmetro de Falha: > ${pedroDashModel.LIMITE_FALHA}%`);
        doc.moveDown(1.5);

        // Resumo de KPIs
        doc.fillColor("#112d40").fontSize(13).text("1. Resumo Operacional", { underline: true });
        doc.moveDown(0.5);
        doc.fontSize(11)
           .text(`• Máquinas com RAM em falha (últimas 24h): ${dados.emFalha}`)
           .text(`• Total de memórias RAM ativas: ${dados.totalAtivos}`)
           .text(`• Total de ocorrências registradas no período (${dados.periodo}): ${dados.totalOcorrencias}`);
        doc.moveDown(1.2);

        // Agrupamento do período
        doc.fontSize(13).text("2. Ocorrências Agrupadas no Período", { underline: true });
        doc.moveDown(0.5);
        if (dados.agrupado.length === 0) {
            doc.fontSize(10).text("Nenhuma falha registrada neste intervalo.");
        } else {
            dados.agrupado.forEach(function (item) {
                doc.fontSize(10).text(`• ${item.label}: ${item.falhas} ocorrência(s)`);
            });
        }
        doc.moveDown(1.2);

        // Histórico detalhado das capturas
        doc.fontSize(13).text("3. Histórico Detalhado de Erros Capturados (Últimos 30 registros)", { underline: true });
        doc.moveDown(0.5);

        if (dados.historico.length === 0) {
            doc.fontSize(10).text("Nenhum evento acima do limite encontrado.");
        } else {
            dados.historico.forEach(function (reg) {
                var nomeMaq = reg.maquina || `Máquina #${reg.id_maquina}`;
                doc.fontSize(9.5).fillColor("#112d40")
                   .text(`[${reg.data_hora}] ${nomeMaq} (${reg.cco}) — Uso capturado: ${reg.valor_capturado}%`);
            });
        }

        doc.end();
    });
}

async function enviarRelatorioSlack(req, res) {
    var idEmpresa = req.params.idEmpresa;
    var periodo = req.params.periodo || "7d";
    var dias = periodo === "30d" ? 30 : (periodo === "24h" ? 1 : 7);

    if (!idEmpresa) {
        return res.status(400).send("idEmpresa inválido.");
    }

    try {
        var kpisRes = await pedroDashModel.buscarKpis(idEmpresa);
        var agrupadoRes = periodo === "24h"
            ? await pedroDashModel.buscarFalhas24h(idEmpresa)
            : await pedroDashModel.buscarFalhasDias(idEmpresa, dias);
        var historicoRes = await pedroDashModel.buscarHistoricoDetalhado(idEmpresa, dias);

        var emFalha = kpisRes.length > 0 ? Number(kpisRes[0].em_falha) || 0 : 0;
        var totalAtivos = kpisRes.length > 0 ? Number(kpisRes[0].total_ativos) || 0 : 0;
        var totalOcorrencias = agrupadoRes.reduce(function (soma, item) {
            return soma + (Number(item.falhas) || 0);
        }, 0);

        var pdfBuffer = await gerarBufferPdf({
            periodo: periodo,
            emFalha: emFalha,
            totalAtivos: totalAtivos,
            totalOcorrencias: totalOcorrencias,
            agrupado: agrupadoRes,
            historico: historicoRes
        });

        var nomeArquivo = `relatorio_ram_aquashield_${periodo}_${Date.now()}.pdf`;

        await slackClient.filesUploadV2({
            channel_id: process.env.SLACK_CHANNEL_ID,
            file: pdfBuffer,
            filename: nomeArquivo,
            title: `Relatório de Saúde de RAM (${periodo})`,
            initial_comment: `📊 *Relatório AquaShield (${periodo})* gerado!\n• RAMs em falha (24h): *${emFalha}*\n• Ocorrências no período: *${totalOcorrencias}*`
        });

        res.status(200).json({ mensagem: "Relatório PDF enviado com sucesso para o Slack!" });
    } catch (erro) {
        console.error("Erro ao gerar/enviar PDF para o Slack:", erro);
        res.status(500).json({ erro: "Falha ao enviar relatório para o Slack.", detalhe: erro.message });
    }
}

module.exports = {
    buscarKpis,
    buscarFalhas,
    enviarRelatorioSlack
};