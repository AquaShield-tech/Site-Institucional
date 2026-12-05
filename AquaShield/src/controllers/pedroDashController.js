var pedroDashModel = require("../models/pedroDashModel");
var path = require("path");
var spawn = require("child_process").spawn;

function comandoPython() {
    if (process.env.PYTHON_CMD) return process.env.PYTHON_CMD;
    return process.platform === "win32" ? "python" : "python3";
}

function lerResultadoPython(saida) {
    try {
        return JSON.parse(String(saida || "").trim());
    } catch (erro) {
        return null;
    }
}

function executarScriptRelatorio(dados) {
    return new Promise(function (resolve, reject) {
        var caminhoScript = path.join(__dirname, "../scripts/gerar_relatorio_ram.py");
        var processo = spawn(comandoPython(), [caminhoScript], {
            windowsHide: true,
            stdio: ["pipe", "pipe", "pipe"]
        });
        var stdout = "";
        var stderr = "";
        var erroEntrada = null;
        var finalizado = false;
        var excedeuTempo = false;

        function encerrar(erro, resultado) {
            if (finalizado) return;
            finalizado = true;
            clearTimeout(temporizador);
            if (erro) reject(erro);
            else resolve(resultado);
        }

        var temporizador = setTimeout(function () {
            excedeuTempo = true;
            processo.kill();
        }, 60000);

        processo.stdout.setEncoding("utf8");
        processo.stderr.setEncoding("utf8");
        processo.stdout.on("data", function (trecho) { stdout += trecho; });
        processo.stderr.on("data", function (trecho) { stderr += trecho; });
        processo.stdin.on("error", function (erro) { erroEntrada = erro; });

        processo.on("error", function (erro) {
            if (erro.code === "ENOENT") {
                return encerrar(new Error("Python não encontrado. Instale o Python 3 ou defina PYTHON_CMD."));
            }
            encerrar(erro);
        });

        processo.on("close", function (codigo) {
            var resultado = lerResultadoPython(stdout);

            if (excedeuTempo) {
                return encerrar(new Error("Tempo esgotado ao gerar ou enviar o relatório."));
            }
            if (erroEntrada) {
                return encerrar(new Error("Não foi possível enviar os dados do relatório ao Python: " + erroEntrada.message));
            }
            if (codigo !== 0 || !resultado || !resultado.ok) {
                var detalhe = resultado && resultado.erro
                    ? resultado.erro
                    : (stderr.trim() || "O script Python terminou sem confirmar o envio.");
                return encerrar(new Error(detalhe));
            }

            encerrar(null, resultado);
        });

        processo.stdin.end(JSON.stringify(dados));
    });
}

function lerIdMaquina(req, res) {
    var valor = req.query.idMaquina;
    if (valor === undefined || valor === "") return null;

    var idMaquina = Number(valor);
    if (!Number.isInteger(idMaquina) || idMaquina <= 0) {
        res.status(400).json({ erro: "idMaquina inválido." });
        return undefined;
    }

    return idMaquina;
}

function listarMaquinas(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ erro: "idEmpresa inválido." });
    }

    pedroDashModel.buscarMaquinasMonitoradas(idEmpresa)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.error("Erro ao listar máquinas monitoradas:", erro);
            res.status(500).json({ erro: "Erro ao listar máquinas monitoradas." });
        });
}

function buscarKpis(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    var idMaquina = lerIdMaquina(req, res);

    if (idMaquina === undefined) return;
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ erro: "idEmpresa inválido." });
    }

    pedroDashModel.buscarKpis(idEmpresa, idMaquina)
            .then(function (resultado) {
                if (resultado.length > 0) {
                    var emFalha = Number(resultado[0].em_falha) || 0;
                    var totalAtivos = Number(resultado[0].total_ativos) || 0;
                    var maquinasMonitoradas = Number(resultado[0].maquinas_monitoradas) || 0;

                    res.status(200).json({
                        discosEmFalha: emFalha,
                        discosAtivos: totalAtivos,
                        maquinasMonitoradas: maquinasMonitoradas
                    });
                } else {
                    res.status(200).json({ discosEmFalha: 0, discosAtivos: 0, maquinasMonitoradas: 0 });
                }
            })
            .catch(function (erro) {
                console.log(erro);
                console.log("\nHouve um erro ao buscar os KPIs da pedroDash! Erro: ", erro.sqlMessage);
                res.status(500).json(erro.sqlMessage);
            });
}

function buscarFalhas(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    var periodo = req.params.periodo;
    var idMaquina = lerIdMaquina(req, res);

    if (idMaquina === undefined) return;
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ erro: "idEmpresa inválido." });
    }

    var promessa;
    if (periodo === "24h") {
        promessa = pedroDashModel.buscarFalhas24h(idEmpresa, idMaquina);
    } else if (periodo === "30d") {
        promessa = pedroDashModel.buscarFalhasDias(idEmpresa, 30, idMaquina);
    } else {
        promessa = pedroDashModel.buscarFalhasDias(idEmpresa, 7, idMaquina);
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

async function enviarRelatorioSlack(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    var periodo = req.params.periodo || "7d";
    var dias = periodo === "30d" ? 30 : (periodo === "24h" ? 1 : 7);
    var idMaquina = lerIdMaquina(req, res);

    if (idMaquina === undefined) return;
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ erro: "idEmpresa inválido." });
    }
    if (["24h", "7d", "30d"].indexOf(periodo) === -1) {
        return res.status(400).json({ erro: "Período inválido." });
    }

    try {
        var kpisRes = await pedroDashModel.buscarKpis(idEmpresa, idMaquina);
        var agrupadoRes = periodo === "24h"
            ? await pedroDashModel.buscarFalhas24h(idEmpresa, idMaquina)
            : await pedroDashModel.buscarFalhasDias(idEmpresa, dias, idMaquina);
        var historicoRes = await pedroDashModel.buscarHistoricoDetalhado(idEmpresa, dias, idMaquina);

        var emFalha = kpisRes.length > 0 ? Number(kpisRes[0].em_falha) || 0 : 0;
        var totalAtivos = kpisRes.length > 0 ? Number(kpisRes[0].total_ativos) || 0 : 0;
        var totalOcorrencias = agrupadoRes.reduce(function (soma, item) {
            return soma + (Number(item.falhas) || 0);
        }, 0);

        await executarScriptRelatorio({
            periodo: periodo,
            limiteFalha: pedroDashModel.LIMITE_FALHA,
            emFalha: emFalha,
            totalAtivos: totalAtivos,
            totalOcorrencias: totalOcorrencias,
            agrupado: agrupadoRes,
            historico: historicoRes
        });

        res.status(200).json({ mensagem: "Relatório PDF enviado com sucesso para o Slack!" });
    } catch (erro) {
        console.error("Erro ao gerar/enviar relatório RAM para o Slack:", erro);
        res.status(500).json({ erro: "Falha ao enviar relatório para o Slack.", detalhe: erro.message });
    }
}

module.exports = {
    listarMaquinas,
    buscarKpis,
    buscarFalhas,
    enviarRelatorioSlack
};