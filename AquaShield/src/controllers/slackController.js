var fs = require("fs");
var os = require("os");
var path = require("path");
var crypto = require("crypto");
var execFile = require("child_process").execFile;

// Script Python que faz o upload do PDF no Slack (veja src/python/README.md)
var SCRIPT_SLACK = process.env.SLACK_SCRIPT_PATH ||
    path.join(__dirname, "..", "python", "enviar_resumo_slack.py");

function comandoPython() {
    if (process.env.PYTHON_CMD) return process.env.PYTHON_CMD;
    return process.platform === "win32" ? "python" : "python3";
}

function doisDigitos(n) {
    return String(n).padStart(2, "0");
}

function nomeDoArquivo() {
    var d = new Date();
    return "visao-geral-gestor_" + d.getFullYear() + "-" + doisDigitos(d.getMonth() + 1) + "-" +
        doisDigitos(d.getDate()) + "_" + doisDigitos(d.getHours()) + doisDigitos(d.getMinutes()) + ".pdf";
}

// A última linha JSON impressa pelo script Python é o resultado do envio
function lerResultado(saida) {
    var linhas = String(saida || "").trim().split(/\r?\n/);

    for (var i = linhas.length - 1; i >= 0; i--) {
        try {
            return JSON.parse(linhas[i]);
        } catch (e) { /* tenta a linha anterior */ }
    }
    return null;
}

// POST /gestor/slack  (corpo: o PDF; query: ?mensagem=texto que acompanha o arquivo)
function enviarResumo(req, res) {
    var pdf = req.body;

    if (!Buffer.isBuffer(pdf) || pdf.length < 5 || pdf.slice(0, 5).toString("latin1") !== "%PDF-") {
        return res.status(400).json({ ok: false, erro: "PDF inválido ou ausente." });
    }

    var mensagem = String(req.query.mensagem || "").slice(0, 1500);
    var arquivoTemporario = path.join(os.tmpdir(), "aquashield_" + crypto.randomBytes(8).toString("hex") + ".pdf");

    function limpar() {
        fs.unlink(arquivoTemporario, function () { });
    }

    fs.writeFile(arquivoTemporario, pdf, function (erroEscrita) {
        if (erroEscrita) {
            console.log("Erro ao gravar o PDF temporário:", erroEscrita);
            return res.status(500).json({ ok: false, erro: "Não foi possível preparar o arquivo para envio." });
        }

        var argumentos = [SCRIPT_SLACK, arquivoTemporario, "--nome", nomeDoArquivo(), "--mensagem", mensagem];

        execFile(comandoPython(), argumentos, { timeout: 60000, maxBuffer: 1024 * 1024, windowsHide: true },
            function (erro, stdout, stderr) {
                limpar();

                if (erro && erro.code === "ENOENT") {
                    return res.status(500).json({
                        ok: false,
                        erro: "Python não encontrado no servidor. Instale o Python 3 ou defina PYTHON_CMD."
                    });
                }

                var resultado = lerResultado(stdout);

                if (resultado && resultado.ok) {
                    return res.status(200).json(resultado);
                }

                if (stderr) console.log("Slack (stderr):", stderr);

                var motivo = resultado && resultado.erro
                    ? resultado.erro
                    : (erro && erro.killed ? "Tempo esgotado ao enviar para o Slack." : "Falha ao enviar para o Slack.");

                return res.status(500).json({ ok: false, erro: motivo });
            });
    });
}

module.exports = {
    enviarResumo
};

