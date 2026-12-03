var redeModel = require("../models/redeModel");
var PDFDocument = require("pdfkit");

function listarMaquinas(req, res) {
    var idEmpresa = req.params.idEmpresa;

    if (idEmpresa == undefined) {
        res.status(400).send("Seu idEmpresa está undefined!");
        return;
    }

    redeModel.listarMaquinas(idEmpresa)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao listar as máquinas de rede! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function calcularRegressaoSimples(valoresY) {
    var n = valoresY.length;
    if (n < 2) return { m: 0, b: n === 1 ? valoresY[0] : 0, r2: 0 };

    var somaX = 0, somaY = 0, somaXY = 0, somaX2 = 0;
    for (var i = 0; i < n; i++) {
        somaX += i;
        somaY += valoresY[i];
        somaXY += i * valoresY[i];
        somaX2 += i * i;
    }

    var denom = (n * somaX2) - (somaX * somaX);
    var m = denom !== 0 ? ((n * somaXY) - (somaX * somaY)) / denom : 0;
    var b = (somaY - m * somaX) / n;

    var mediaY = somaY / n;
    var ssTot = 0, ssRes = 0;
    for (var j = 0; j < n; j++) {
        var prev = m * j + b;
        ssTot += Math.pow(valoresY[j] - mediaY, 2);
        ssRes += Math.pow(valoresY[j] - prev, 2);
    }

    var r2 = ssTot !== 0 ? Math.max(0, Math.min(1, 1 - (ssRes / ssTot))) : 0;
    return { m: m, b: b, r2: r2 };
}

function obterResumoRede(req, res) {
    var idMaquina = req.params.idMaquina;

    if (idMaquina == undefined) {
        res.status(400).send("Seu idMaquina está undefined!");
        return;
    }

    Promise.all([
        redeModel.buscarUltimasLeiturasResumo(idMaquina),
        redeModel.buscarLatenciasRecentes(idMaquina),
        redeModel.buscarPicosDiariosBanda(idMaquina),
        redeModel.buscarCapacidadeCadastradaRede(idMaquina)
    ])
        .then(function (resultados) {
            var ultimas = resultados[0];
            var latencias = resultados[1];
            var picosDiarios = resultados[2];
            var cadastroRede = resultados[3][0];

            var mapa = {};
            var menorAtrasoSeg = null;

            for (var i = 0; i < ultimas.length; i++) {
                var row = ultimas[i];
                mapa[row.unidade_medida] = Number(row.valor);
                var atraso = Number(row.segundos_atras);
                if (menorAtrasoSeg === null || atraso < menorAtrasoSeg) {
                    menorAtrasoSeg = atraso;
                }
            }

            var capacidadeCadastrada = cadastroRede && cadastroRede.capacidade_cadastrada_mbps
                ? Number(cadastroRede.capacidade_cadastrada_mbps)
                : 0;

            var velocidadeNegociadaPlaca = mapa["Mbps (velocidade link)"] || 1000;
            var capacidadeMbps = capacidadeCadastrada > 0
                ? capacidadeCadastrada
                : velocidadeNegociadaPlaca;

            var downloadMbps = mapa["Mbps (download)"] || 0;
            var uploadMbps = mapa["Mbps (upload)"] || 0;
            var vazaoTotalMbps = Number((downloadMbps + uploadMbps).toFixed(2));
            var perdaPacotesPct = mapa["% (perda pacotes)"] || 0;
            var ultimaLatenciaMs = mapa["ms (latencia)"] || 0;

            var percentualUso = capacidadeMbps > 0
                ? Math.min(100, Number(((vazaoTotalMbps / capacidadeMbps) * 100).toFixed(1)))
                : 0;

            // Latência P95 e Pico (valores já vêm ordenados ASC do SQL)
            var latenciaP95 = ultimaLatenciaMs;
            var latenciaPico = ultimaLatenciaMs;

            if (latencias.length > 0) {
                var idxP95 = Math.max(0, Math.ceil(latencias.length * 0.95) - 1);
                latenciaP95 = Number(latencias[idxP95].valor);
                latenciaPico = Number(latencias[latencias.length - 1].valor);
            }

            // Regressão Linear para Previsão de Saturação
            var seriePicos = picosDiarios.map(function (p) { return Number(p.pico_mbps); });
            var reg = calcularRegressaoSimples(seriePicos);
            var taxaDiariaMbps = Number(reg.m.toFixed(2));
            var r2Percentual = Number((reg.r2 * 100).toFixed(1));

            var diasParaSaturacao = null;
            if (seriePicos.length >= 2 && reg.m > 0.05) {
                var ultimoValor = seriePicos[seriePicos.length - 1];
                var restanteMbps = Math.max(0, capacidadeMbps - ultimoValor);
                var diasCalculados = Math.ceil(restanteMbps / reg.m);
                diasParaSaturacao = diasCalculados <= 365 ? diasCalculados : 365;
            }

            // Conectividade e Score de Integridade (0 a 100)
            var conectado = menorAtrasoSeg !== null && menorAtrasoSeg <= 60;
            var score = 100;

            if (!conectado) score -= 45;
            if (perdaPacotesPct > 0.5) score -= Math.min(25, Math.round(perdaPacotesPct * 10));
            if (latenciaP95 > 50) score -= Math.min(20, Math.round((latenciaP95 - 50) * 0.4));
            if (percentualUso > 80) score -= Math.min(15, Math.round((percentualUso - 80) * 0.75));
            score = Math.max(0, Math.min(100, score));

            res.status(200).json({
                conectado: conectado,
                semDados: ultimas.length === 0,
                utilizacao: {
                    percentual: percentualUso,
                    vazaoTotalMbps: vazaoTotalMbps,
                    downloadMbps: Number(downloadMbps.toFixed(2)),
                    uploadMbps: Number(uploadMbps.toFixed(2)),
                    capacidadeMbps: capacidadeMbps
                },
                latencia: {
                    p95Ms: Number(latenciaP95.toFixed(1)),
                    picoMs: Number(latenciaPico.toFixed(1))
                },
                perdaPacotes: {
                    percentual: Number(perdaPacotesPct.toFixed(2))
                },
                saturacao: {
                    diasEstimados: diasParaSaturacao,
                    taxaDiariaMbps: taxaDiariaMbps,
                    r2Percentual: r2Percentual,
                    amostrasDias: seriePicos.length
                },
                integridade: {
                    score: score
                }
            });
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao obter resumo de rede! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function obterTrafegoRede(req, res) {
    var idMaquina = req.params.idMaquina;
    var janela = req.params.janela || "1h";

    if (idMaquina == undefined) {
        res.status(400).send("Seu idMaquina está undefined!");
        return;
    }

    var configuracaoJanela = {
        "1h": { horas: 1, bucketSegundos: 60 },
        "6h": { horas: 6, bucketSegundos: 300 },
        "24h": { horas: 24, bucketSegundos: 900 }
    };

    var config = configuracaoJanela[janela] || configuracaoJanela["1h"];

    redeModel.buscarTrafegoPorJanela(idMaquina, config.horas, config.bucketSegundos)
        .then(function (linhas) {
            var labels = [];
            var entrada = [];
            var saida = [];
            var picoEntradaMbps = 0;

            for (var i = 0; i < linhas.length; i++) {
                var valEntrada = Number(linhas[i].entrada_mbps) || 0;
                var valSaida = Number(linhas[i].saida_mbps) || 0;

                labels.push(linhas[i].horario);
                entrada.push(valEntrada);
                saida.push(valSaida);

                if (valEntrada > picoEntradaMbps) {
                    picoEntradaMbps = valEntrada;
                }
            }

            res.status(200).json({
                janela: janela,
                labels: labels,
                entrada: entrada,
                saida: saida,
                picoEntradaMbps: Number(picoEntradaMbps.toFixed(2))
            });
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao buscar tráfego de rede! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function calcularInclinacaoXY(pontos) {
    var n = pontos.length;
    if (n < 2) return 0;

    var somaX = 0, somaY = 0, somaXY = 0, somaX2 = 0;
    for (var i = 0; i < n; i++) {
        somaX += pontos[i].x;
        somaY += pontos[i].y;
        somaXY += pontos[i].x * pontos[i].y;
        somaX2 += pontos[i].x * pontos[i].x;
    }

    var denom = (n * somaX2) - (somaX * somaX);
    return denom !== 0 ? ((n * somaXY) - (somaX * somaY)) / denom : 0;
}

function obterDispersaoRede(req, res) {
    var idMaquina = req.params.idMaquina;

    if (idMaquina == undefined) {
        res.status(400).send("Seu idMaquina está undefined!");
        return;
    }

    redeModel.buscarAmostrasDispersao(idMaquina)
        .then(function (linhas) {
            var vazao = [];
            var pacote = [];
            var picoLatenciaMs = 0;

            for (var i = linhas.length - 1; i >= 0; i--) {
                var lat = Number(linhas[i].latencia_ms) || 0;
                var vz = Number(linhas[i].vazao_mbps) || 0;
                var pkt = Number(linhas[i].pacote_kb) || 0;

                vazao.push({ x: vz, y: lat });
                pacote.push({ x: pkt, y: lat });

                if (lat > picoLatenciaMs) {
                    picoLatenciaMs = lat;
                }
            }

            var inclinacao = calcularInclinacaoXY(vazao);
            var sensibilidade100Mbps = Number((inclinacao * 100).toFixed(2));

            res.status(200).json({
                vazao: vazao,
                pacote: pacote,
                sensibilidade100Mbps: sensibilidade100Mbps,
                picoLatenciaMs: Number(picoLatenciaMs.toFixed(1))
            });
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao buscar dispersão de rede! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function formatarTempoRelativo(minutos) {
    if (minutos === null || minutos === undefined || isNaN(minutos)) return "Recente";
    var min = Math.max(0, Number(minutos));

    if (min < 1) return "Agora";
    if (min < 60) return "Há " + min + " min";
    if (min < 1440) return "Há " + Math.floor(min / 60) + " h";
    return "Há " + Math.floor(min / 1440) + " d";
}

function obterEventosRede(req, res) {
    var idMaquina = req.params.idMaquina;

    if (idMaquina == undefined) {
        res.status(400).send("Seu idMaquina está undefined!");
        return;
    }

    Promise.all([
        redeModel.buscarEventosRede(idMaquina),
        redeModel.buscarUltimaVerificacaoRede(idMaquina)
    ])
        .then(function (resultados) {
            var alertas = resultados[0];
            var verificacao = resultados[1][0];
            var eventos = [];

            for (var i = 0; i < alertas.length; i++) {
                var a = alertas[i];
                var unidade = (a.unidade_medida || "").toLowerCase();
                var valor = Number(a.valor_medido).toFixed(2).replace(".", ",");
                var limite = Number(a.valor_limite).toFixed(2).replace(".", ",");
                var ehCritico = a.nivel === "critico";

                var titulo = ehCritico ? "Alerta crítico de rede" : "Atenção na rede";
                var descricao = "Valor de " + valor + " (limite: " + limite + ")";

                if (unidade.indexOf("latencia") !== -1) {
                    titulo = ehCritico ? "Latência crítica detectada" : "Latência elevada";
                    descricao = "Pico de " + valor + " ms (limite: " + limite + " ms)";
                } else if (unidade.indexOf("download") !== -1 || unidade.indexOf("upload") !== -1) {
                    titulo = ehCritico ? "Saturação de tráfego" : "Tráfego elevado";
                    descricao = "Vazão de " + valor + " Mbps (limite: " + limite + " Mbps)";
                } else if (unidade.indexOf("perda") !== -1) {
                    titulo = "Perda de pacotes detectada";
                    descricao = "Taxa de " + valor + "% acima da meta";
                }

                eventos.push({
                    tipo: ehCritico ? "critico" : "alerta",
                    titulo: titulo,
                    descricao: descricao,
                    tempo: formatarTempoRelativo(a.minutos_atras)
                });
            }

            // Completa com status operacional caso não haja alertas ou existam menos de 3 registros
            if (verificacao && verificacao.ultima_coleta && eventos.length < 3) {
                var tempoUltima = formatarTempoRelativo(verificacao.minutos_atras);
                var ativa = Number(verificacao.minutos_atras) <= 5;

                eventos.unshift({
                    tipo: ativa ? "ok" : "alerta",
                    titulo: ativa ? "Link estável" : "Telemetria aguardando envio",
                    descricao: ativa
                        ? "Conectividade normalizada e dentro dos parâmetros"
                        : "Última leitura recebida " + tempoUltima.toLowerCase(),
                    tempo: tempoUltima
                });
            }

            if (eventos.length < 3) {
                eventos.push({
                    tipo: "ok",
                    titulo: "Verificação concluída",
                    descricao: "Monitoramento contínuo ativo nesta estação",
                    tempo: verificacao && verificacao.ultima_coleta
                        ? formatarTempoRelativo(verificacao.minutos_atras)
                        : "Agora"
                });
            }

            res.status(200).json(eventos.slice(0, 3));
        })
        .catch(function (erro) {
            console.log(erro);
            console.log("\nHouve um erro ao buscar eventos de rede! Erro: ", erro.sqlMessage);
            res.status(500).json(erro.sqlMessage);
        });
}

function formatarBrPdf(valor, casas) {
    return Number(valor || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: casas,
        maximumFractionDigits: casas
    });
}

function montarPdfRelatorioRede(dados) {
    return new Promise(function (resolve, reject) {
        try {
            var doc = new PDFDocument({ size: "A4", margin: 40 });
            var chunks = [];

            doc.on("data", function (chunk) { chunks.push(chunk); });
            doc.on("end", function () { resolve(Buffer.concat(chunks)); });
            doc.on("error", function (err) { reject(err); });

            var larguraUtil = doc.page.width - 80;

            // 1. Cabeçalho institucional
            doc.rect(0, 0, doc.page.width, 82).fill("#0f2537");
            doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18)
                .text("AQUASHIELD • RELATÓRIO DE INFRAESTRUTURA DE REDE", 40, 24);
            doc.fillColor("#94a3b8").font("Helvetica").fontSize(10)
                .text("Telemetria SCADA / ETA  •  Janela analisada: Últimas " + dados.janela + "  •  Emitido em " + dados.dataEmissao, 40, 50);

            // 2. Identificação da Estação
            var y = 100;
            doc.roundedRect(40, y, larguraUtil, 58, 6).fillAndStroke("#f8fafc", "#e2e8f0");

            doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(8)
                .text("ESTAÇÃO / CCO", 54, y + 10)
                .text("HOSTNAME (ID)", 230, y + 10)
                .text("INTERFACE (MAC)", 370, y + 10);

            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(10)
                .text(dados.nomeCco + " (ETA #" + dados.idEta + ")", 54, y + 23, { width: 165 })
                .text(dados.hostname + " (#" + dados.idMaquina + ")", 230, y + 23, { width: 130 })
                .text(dados.macAddress, 370, y + 23, { width: 170 });

            doc.fillColor("#475569").font("Helvetica").fontSize(8.5)
                .text("Capacidade contratada: " + dados.capacidadeFmt + "   |   Velocidade física negociada (OSHI): " + dados.velocidadePlacaFmt, 54, y + 41);

            // 3. Resumo Executivo (4 Cards KPI)
            y += 74;
            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(11)
                .text("1. Resumo Executivo e Saúde do Link", 40, y);
            y += 18;

            var kpis = [
                { titulo: "INTEGRIDADE DO LINK", valor: dados.score + " / 100", sub: dados.statusIntegridade, cor: dados.score >= 85 ? "#10b981" : (dados.score >= 60 ? "#f59e0b" : "#dc2626") },
                { titulo: "UTILIZAÇÃO ATUAL", valor: formatarBrPdf(dados.percentualUso, 1) + "%", sub: formatarBrPdf(dados.vazaoAtualMbps, 2) + " Mbps ativos", cor: "#0d84b2" },
                { titulo: "LATÊNCIA P95", valor: formatarBrPdf(dados.latenciaP95, 1) + " ms", sub: "Pico: " + formatarBrPdf(dados.latenciaPico, 1) + " ms", cor: "#0f2537" },
                { titulo: "PERDA DE PACOTES", valor: formatarBrPdf(dados.perdaAtual, 2) + "%", sub: dados.perdaAtual < 0.5 ? "Dentro da meta (<0,5%)" : "Acima da meta", cor: dados.perdaAtual < 0.5 ? "#10b981" : "#dc2626" }
            ];

            var larguraCard = (larguraUtil - 30) / 4;
            for (var k = 0; k < kpis.length; k++) {
                var xCard = 40 + k * (larguraCard + 10);
                doc.roundedRect(xCard, y, larguraCard, 62, 6).fillAndStroke("#ffffff", "#cbd5e1");
                doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7.5).text(kpis[k].titulo, xCard + 10, y + 10);
                doc.fillColor(kpis[k].cor).font("Helvetica-Bold").fontSize(14).text(kpis[k].valor, xCard + 10, y + 24);
                doc.fillColor("#475569").font("Helvetica").fontSize(8).text(kpis[k].sub, xCard + 10, y + 44);
            }

            // 4. Tabela Consolidada dos Parâmetros Capturados
            y += 80;
            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(11)
                .text("2. Parâmetros de Rede Capturados (" + dados.janela + ")", 40, y);
            y += 18;

            doc.rect(40, y, larguraUtil, 22).fill("#0f2537");
            doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8.5)
                .text("Parâmetro Monitorado", 50, y + 7)
                .text("Amostras", 245, y + 7, { width: 55, align: "right" })
                .text("Mínimo", 315, y + 7, { width: 65, align: "right" })
                .text("Média", 390, y + 7, { width: 65, align: "right" })
                .text("Pico (Máx.)", 465, y + 7, { width: 75, align: "right" });

            y += 22;
            for (var i = 0; i < dados.tabelaParametros.length; i++) {
                var item = dados.tabelaParametros[i];
                var fundoLinha = i % 2 === 0 ? "#ffffff" : "#f8fafc";
                doc.rect(40, y, larguraUtil, 21).fillAndStroke(fundoLinha, "#e2e8f0");

                doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(8.5)
                    .text(item.nome, 50, y + 6, { width: 190 });
                doc.fillColor("#475569").font("Helvetica").fontSize(8.5)
                    .text(String(item.amostras), 245, y + 6, { width: 55, align: "right" })
                    .text(item.minimo, 315, y + 6, { width: 65, align: "right" })
                    .text(item.media, 390, y + 6, { width: 65, align: "right" });
                doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(8.5)
                    .text(item.maximo, 465, y + 6, { width: 75, align: "right" });

                y += 21;
            }

            // 5. Análise Preditiva e Correlação
            y += 16;
            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(11)
                .text("3. Análise Preditiva e Correlação Carga × Latência", 40, y);
            y += 18;

            doc.roundedRect(40, y, larguraUtil, 46, 6).fillAndStroke("#f8fafc", "#e2e8f0");
            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(9)
                .text("Previsão de saturação: " + dados.saturacaoTexto, 54, y + 10)
                .text("Sensibilidade da latência: " + dados.sensibilidadeTexto, 54, y + 26);

            // 6. Eventos Recentes e Diagnóstico
            y += 62;
            doc.fillColor("#0f2537").font("Helvetica-Bold").fontSize(11)
                .text("4. Ocorrências Recentes e Diagnóstico Operacional", 40, y);
            y += 18;

            if (dados.alertas.length === 0) {
                doc.roundedRect(40, y, larguraUtil, 26, 5).fillAndStroke("#ecfdf5", "#a7f3d0");
                doc.fillColor("#065f46").font("Helvetica").fontSize(9)
                    .text("Nenhuma violação de limite registrada na tabela leitura_alerta durante o período.", 52, y + 8);
                y += 34;
            } else {
                for (var a = 0; a < dados.alertas.length; a++) {
                    var ev = dados.alertas[a];
                    var corFundo = ev.nivel === "critico" ? "#fef2f2" : "#fffbeb";
                    var corTexto = ev.nivel === "critico" ? "#991b1b" : "#92400e";
                    doc.roundedRect(40, y, larguraUtil, 24, 5).fillAndStroke(corFundo, "#e2e8f0");
                    doc.fillColor(corTexto).font("Helvetica-Bold").fontSize(8.5)
                        .text("[" + ev.nivel.toUpperCase() + "] " + ev.descricao + "  •  " + ev.tempo, 52, y + 7);
                    y += 28;
                }
            }

            y += 6;
            doc.fillColor("#334155").font("Helvetica-Bold").fontSize(9).text("Recomendação técnica:", 40, y);
            doc.fillColor("#475569").font("Helvetica").fontSize(9)
                .text(dados.recomendacao, 40, y + 13, { width: larguraUtil });

            // Rodapé
            doc.fillColor("#94a3b8").font("Helvetica").fontSize(8)
                .text("AquaShield Monitoring • Documento gerado automaticamente a partir da telemetria de rede.", 40, doc.page.height - 45, {
                    align: "center",
                    width: larguraUtil
                });

            doc.end();
        } catch (erro) {
            reject(erro);
        }
    });
}

async function enviarArquivoParaSlack(pdfBuffer, nomeArquivo, comentarioInicial) {
    var token = process.env.SLACK_BOT_TOKEN;
    var channelId = process.env.SLACK_CHANNEL_ID;

    if (!token || !channelId) {
        throw new Error("Variáveis SLACK_BOT_TOKEN ou SLACK_CHANNEL_ID não configuradas no ambiente.");
    }

    // Passo 1: Solicita URL externa de upload ao Slack
    var params = new URLSearchParams({
        filename: nomeArquivo,
        length: String(pdfBuffer.length)
    });

    var respUrl = await fetch("https://slack.com/api/files.getUploadURLExternal?" + params.toString(), {
        method: "GET",
        headers: { "Authorization": "Bearer " + token }
    });
    var dadosUrl = await respUrl.json();

    if (!dadosUrl.ok) {
        throw new Error("Falha em files.getUploadURLExternal: " + (dadosUrl.error || "erro desconhecido"));
    }

    // Passo 2: Envia os bytes do PDF para a URL temporária retornada
    var form = new FormData();
    form.append("file", new Blob([pdfBuffer], { type: "application/pdf" }), nomeArquivo);

    var respUpload = await fetch(dadosUrl.upload_url, {
        method: "POST",
        body: form
    });

    if (!respUpload.ok) {
        throw new Error("Falha no upload binário do PDF: HTTP " + respUpload.status);
    }

    // Passo 3: Conclui o upload e publica o arquivo no canal escolhido
    var respComplete = await fetch("https://slack.com/api/files.completeUploadExternal", {
        method: "POST",
        headers: {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            files: [{ id: dadosUrl.file_id, title: nomeArquivo }],
            channel_id: channelId,
            initial_comment: comentarioInicial
        })
    });
    var dadosComplete = await respComplete.json();

    if (!dadosComplete.ok) {
        throw new Error("Falha em files.completeUploadExternal: " + (dadosComplete.error || "erro desconhecido"));
    }

    return dadosComplete;
}

function gerarEnviarRelatorioSlack(req, res) {
    var idMaquina = req.params.idMaquina;
    var janela = (req.body && req.body.janela) ? req.body.janela : "1h";

    if (idMaquina == undefined) {
        res.status(400).send("Seu idMaquina está undefined!");
        return;
    }

    var horasMap = { "1h": 1, "6h": 6, "24h": 24 };
    var horas = horasMap[janela] || 1;

    Promise.all([
        redeModel.buscarDadosCabecalhoRelatorio(idMaquina),
        redeModel.buscarEstatisticasRedeJanela(idMaquina, horas),
        redeModel.buscarUltimasLeiturasResumo(idMaquina),
        redeModel.buscarLatenciasRecentes(idMaquina),
        redeModel.buscarPicosDiariosBanda(idMaquina),
        redeModel.buscarCapacidadeCadastradaRede(idMaquina),
        redeModel.buscarAmostrasDispersao(idMaquina),
        redeModel.buscarEventosRede(idMaquina)
    ])
        .then(async function (resultados) {
            var infoMaq = resultados[0][0] || {};
            var statsRows = resultados[1];
            var ultimas = resultados[2];
            var latencias = resultados[3];
            var picosDiarios = resultados[4];
            var cadastroRede = resultados[5][0];
            var amostrasDisp = resultados[6];
            var alertasRows = resultados[7];

            // Mapeia leituras atuais
            var mapaAtual = {};
            var menorAtrasoSeg = null;
            for (var i = 0; i < ultimas.length; i++) {
                mapaAtual[ultimas[i].unidade_medida] = Number(ultimas[i].valor);
                var atr = Number(ultimas[i].segundos_atras);
                if (menorAtrasoSeg === null || atr < menorAtrasoSeg) menorAtrasoSeg = atr;
            }

            var capCadastrada = cadastroRede && cadastroRede.capacidade_cadastrada_mbps
                ? Number(cadastroRede.capacidade_cadastrada_mbps) : 0;
            var velPlaca = mapaAtual["Mbps (velocidade link)"] || 1000;
            var capacidadeMbps = capCadastrada > 0 ? capCadastrada : velPlaca;

            var downloadAtual = mapaAtual["Mbps (download)"] || 0;
            var uploadAtual = mapaAtual["Mbps (upload)"] || 0;
            var vazaoAtualMbps = downloadAtual + uploadAtual;
            var perdaAtual = mapaAtual["% (perda pacotes)"] || 0;
            var latenciaP95 = mapaAtual["ms (latencia)"] || 0;
            var latenciaPico = latenciaP95;

            if (latencias.length > 0) {
                var idxP95 = Math.max(0, Math.ceil(latencias.length * 0.95) - 1);
                latenciaP95 = Number(latencias[idxP95].valor);
                latenciaPico = Number(latencias[latencias.length - 1].valor);
            }

            var percentualUso = capacidadeMbps > 0
                ? Math.min(100, Number(((vazaoAtualMbps / capacidadeMbps) * 100).toFixed(1))) : 0;

            var conectado = menorAtrasoSeg !== null && menorAtrasoSeg <= 60;
            var score = 100;
            if (!conectado) score -= 45;
            if (perdaAtual > 0.5) score -= Math.min(25, Math.round(perdaAtual * 10));
            if (latenciaP95 > 50) score -= Math.min(20, Math.round((latenciaP95 - 50) * 0.4));
            if (percentualUso > 80) score -= Math.min(15, Math.round((percentualUso - 80) * 0.75));
            score = Math.max(0, Math.min(100, score));

            // Estatísticas da janela por parâmetro
            var statsMap = {};
            for (var s = 0; s < statsRows.length; s++) {
                statsMap[statsRows[s].unidade_medida] = statsRows[s];
            }

            var definicaoMetricas = [
                { chave: "Mbps (download)", nome: "Taxa de Download (Entrada)", sufixo: " Mbps" },
                { chave: "Mbps (upload)", nome: "Taxa de Upload (Saída)", sufixo: " Mbps" },
                { chave: "ms (latencia)", nome: "Latência TCP", sufixo: " ms" },
                { chave: "% (perda pacotes)", nome: "Perda de Pacotes", sufixo: "%" },
                { chave: "KB (tamanho pacote)", nome: "Tamanho Médio de Pacote", sufixo: " KB" },
                { chave: "Mbps (velocidade link)", nome: "Velocidade Física do Link", sufixo: " Mbps" }
            ];

            var tabelaParametros = definicaoMetricas.map(function (m) {
                var reg = statsMap[m.chave];
                return {
                    nome: m.nome,
                    amostras: reg ? reg.total_amostras : 0,
                    minimo: reg ? formatarBrPdf(reg.minimo, 2) + m.sufixo : "—",
                    media: reg ? formatarBrPdf(reg.media, 2) + m.sufixo : "—",
                    maximo: reg ? formatarBrPdf(reg.maximo, 2) + m.sufixo : "—"
                };
            });

            // Regressão de saturação
            var seriePicos = picosDiarios.map(function (p) { return Number(p.pico_mbps); });
            var regSat = calcularRegressaoSimples(seriePicos);
            var saturacaoTexto = "Estável (sem tendência de alta relevante)";
            if (seriePicos.length >= 2 && regSat.m > 0.05) {
                var restante = Math.max(0, capacidadeMbps - seriePicos[seriePicos.length - 1]);
                var dias = Math.min(365, Math.ceil(restante / regSat.m));
                saturacaoTexto = "Aproximadamente " + dias + " dias (+" + formatarBrPdf(regSat.m, 2) + " Mbps/dia, R² " + formatarBrPdf(regSat.r2 * 100, 1) + "%)";
            }

            // Sensibilidade Carga x Latência
            var pontosVazao = amostrasDisp.map(function (r) {
                return { x: Number(r.vazao_mbps) || 0, y: Number(r.latencia_ms) || 0 };
            });
            var incl = calcularInclinacaoXY(pontosVazao) * 100;
            var sensibilidadeTexto = (incl >= 0 ? "+" : "") + formatarBrPdf(incl, 2) + " ms a cada 100 Mbps de carga";

            // Alertas formatados
            var alertas = alertasRows.map(function (a) {
                return {
                    nivel: a.nivel,
                    descricao: a.unidade_medida + ": " + formatarBrPdf(a.valor_medido, 2) + " (limite: " + formatarBrPdf(a.valor_limite, 2) + ")",
                    tempo: formatarTempoRelativo(a.minutos_atras)
                };
            });

            var recomendacao = "Operação nominal. Manter monitoramento contínuo da telemetria da estação.";
            if (!conectado) {
                recomendacao = "Atenção: Estação sem telemetria recente. Verificar execução do agente Java (OSHI) e conectividade com o banco.";
            } else if (percentualUso >= 85 || latenciaP95 > 50 || perdaAtual >= 0.5) {
                recomendacao = "Verificar consumo de banda e estabilidade do enlace externo/SCADA, pois há indicadores próximos ou acima do limite operacional.";
            }

            var hostname = infoMaq.hostname || ("Maquina-" + idMaquina);
            var agoraFmt = new Date().toLocaleString("pt-BR");

            var pdfBuffer = await montarPdfRelatorioRede({
                idMaquina: idMaquina,
                hostname: hostname,
                macAddress: infoMaq.mac_address || "N/A",
                nomeCco: infoMaq.nome_cco || "CCO",
                idEta: infoMaq.id_eta || "1",
                janela: janela,
                dataEmissao: agoraFmt,
                capacidadeFmt: capacidadeMbps >= 1000 ? (capacidadeMbps / 1000).toFixed(1) + " Gbps" : capacidadeMbps + " Mbps",
                velocidadePlacaFmt: velPlaca >= 1000 ? (velPlaca / 1000).toFixed(1) + " Gbps" : velPlaca + " Mbps",
                score: score,
                statusIntegridade: score >= 85 ? "Excelente" : (score >= 60 ? "Atenção" : "Crítico"),
                percentualUso: percentualUso,
                vazaoAtualMbps: vazaoAtualMbps,
                latenciaP95: latenciaP95,
                latenciaPico: latenciaPico,
                perdaAtual: perdaAtual,
                tabelaParametros: tabelaParametros,
                saturacaoTexto: saturacaoTexto,
                sensibilidadeTexto: sensibilidadeTexto,
                alertas: alertas,
                recomendacao: recomendacao
            });

            var nomeArquivo = "Relatorio_Rede_" + hostname.replace(/[^a-zA-Z0-9_-]/g, "_") + "_" + janela + ".pdf";
            var comentario = ":bar_chart: *Relatório de Telemetria de Rede — " + hostname + "* (" + (infoMaq.nome_cco || "CCO") + ")\n" +
                "• *Janela:* Últimas " + janela + "   |   *Integridade:* " + score + "/100   |   *Uso atual:* " + formatarBrPdf(percentualUso, 1) + "% (" + formatarBrPdf(vazaoAtualMbps, 2) + " Mbps)";

            await enviarArquivoParaSlack(pdfBuffer, nomeArquivo, comentario);

            res.status(200).json({
                mensagem: "Relatório PDF enviado ao Slack com sucesso!",
                arquivo: nomeArquivo
            });
        })
        .catch(function (erro) {
            console.error("Erro ao gerar/enviar relatório PDF para o Slack:", erro);
            res.status(500).json({
                erro: erro.message || "Falha ao gerar ou enviar o relatório PDF."
            });
        });
}
module.exports = {
    listarMaquinas,
    obterResumoRede,
    obterTrafegoRede,
    obterDispersaoRede,
    obterEventosRede,
    gerarEnviarRelatorioSlack
};