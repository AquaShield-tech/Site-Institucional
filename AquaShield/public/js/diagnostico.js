var LIMIARES = { cpu: 80, ram: 80, disco: 90, swapAlerta: 15 };
var INTERVALO_ATUALIZACAO_MS = 10000;
var MAX_LEITURAS_TELA = 10;

var maquinaSelecionada = null;
var janelaSelecionada = "15m";
var graficoCruzamento = null;
var ultimaTelemetria = { leituras: [], picos: null };
var resumoDiagnostico = { cpu: "", ram: "", disco: "" };
var temporizador = null;

function el(id) { return document.getElementById(id); }

function num(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var n = Number(valor);
    return isNaN(n) ? null : n;
}

function fmt(valor, casas, sufixo) {
    var n = num(valor);
    if (n === null) return "N/D";
    return n.toFixed(casas === undefined ? 1 : casas) + (sufixo || "");
}

function formatarHora(valor) {
    if (!valor) return "--:--:--";
    var d = new Date(valor);
    if (isNaN(d.getTime())) return "--:--:--";
    return d.toLocaleTimeString("pt-BR");
}

function toast(msg, tipo) {
    if (typeof exibirToast === "function") exibirToast(msg, tipo);
}

function requisitar(url, opcoes) {
    return fetch(url, opcoes).then(function (resposta) {
        return resposta.json().catch(function () { return {}; }).then(function (corpo) {
            if (!resposta.ok) {
                throw new Error(corpo.erro || ("Erro " + resposta.status));
            }
            return corpo;
        });
    });
}

function carregarMaquinas() {
    var select = el("selectMaquina");
    var idEmpresa = sessionStorage.FK_EMPRESA;

    if (!idEmpresa) {
        select.innerHTML = '<option value="">Empresa não identificada na sessão</option>';
        return;
    }

    requisitar("/diagnostico/maquinas/" + idEmpresa)
        .then(function (maquinas) {
            if (!maquinas.length) {
                select.innerHTML = '<option value="">Nenhuma máquina cadastrada</option>';
                limparTela();
                return;
            }

            select.innerHTML = "";
            maquinas.forEach(function (m) {
                var opt = document.createElement("option");
                opt.value = m.id;
                opt.textContent = m.hostname;
                select.appendChild(opt);
            });

            var preferida = sessionStorage.ID_MAQUINA;
            var existe = maquinas.some(function (m) { return String(m.id) === String(preferida); });
            select.value = existe ? preferida : maquinas[0].id;
            maquinaSelecionada = Number(select.value);
            carregarTelemetria();
            iniciarAtualizacaoAutomatica();
        })
        .catch(function (erro) {
            console.error(erro);
            select.innerHTML = '<option value="">Falha ao carregar máquinas</option>';
            toast("Não foi possível carregar as máquinas.", "erro");
        });
}

function iniciarAtualizacaoAutomatica() {
    if (temporizador) clearInterval(temporizador);
    temporizador = setInterval(carregarTelemetria, INTERVALO_ATUALIZACAO_MS);
}

function carregarTelemetria() {
    if (!maquinaSelecionada) return;

    requisitar("/diagnostico/telemetria/" + maquinaSelecionada + "?janela=" + janelaSelecionada)
        .then(function (dados) {
            ultimaTelemetria = dados;
            renderizarTelemetria(dados);
        })
        .catch(function (erro) {
            console.error(erro);
            toast("Erro ao consultar telemetria.", "erro");
        });
}

function classificar(valor, limiar) {
    if (valor === null) return "neutro";
    if (valor >= limiar) return "critico";
    if (valor >= limiar * 0.8) return "alerta";
    return "ok";
}

var ROTULO_ESTADO = { ok: "Normal", alerta: "Atenção", critico: "Crítico", neutro: "—" };

function pintarKpi(prefixo, estado, percentual) {
    var badge = el("badge" + prefixo);
    var card = el("card" + prefixo);
    var barra = el("barra" + prefixo);

    badge.className = "kpi-badge " + estado;
    badge.textContent = ROTULO_ESTADO[estado];

    card.classList.remove("estado-critico", "estado-alerta");
    if (estado === "critico") card.classList.add("estado-critico");
    if (estado === "alerta") card.classList.add("estado-alerta");

    if (barra) {
        barra.className = "barra-preenchimento" + (estado === "critico" ? " critico" : estado === "alerta" ? " alerta" : "");
        barra.style.width = Math.max(0, Math.min(100, percentual || 0)) + "%";
    }
}

function renderizarTelemetria(dados) {
    var leituras = dados.leituras || [];
    var p = dados.picos || {};
    var total = num(p.total_leituras) || 0;

    el("subtituloLeitura").textContent = total > 0
        ? "Leituras exatas · Última " + formatarHora(p.ultima_leitura)
        : "Leituras exatas · Sem leituras na janela";

    var picoCpu = num(p.pico_cpu_pct);
    var picoRam = num(p.pico_ram_pct);
    var picoDisco = num(p.pico_disco_atividade_pct);
    var latDisco = num(p.pico_disco_latencia_ms);

    el("valorCpu").textContent = fmt(picoCpu, 1, "%");
    el("metaCpu").textContent = "Limiar " + LIMIARES.cpu + "% · I/O wait " + fmt(p.pico_cpu_iowait_pct, 1, "%");
    el("marcadorCpu").style.left = LIMIARES.cpu + "%";
    pintarKpi("Cpu", classificar(picoCpu, LIMIARES.cpu), picoCpu);

    el("valorRam").textContent = fmt(picoRam, 1, "%");
    el("metaRam").textContent = "Limiar " + LIMIARES.ram + "% · Swap " + fmt(p.pico_swap_pct, 1, "%");
    el("marcadorRam").style.left = LIMIARES.ram + "%";
    pintarKpi("Ram", classificar(picoRam, LIMIARES.ram), picoRam);

    el("valorDisco").textContent = fmt(picoDisco, 1, "%");
    el("metaDisco").textContent = "Limiar " + LIMIARES.disco + "% · Latência " + fmt(latDisco, 1, " ms");
    el("marcadorDisco").style.left = LIMIARES.disco + "%";
    pintarKpi("Disco", classificar(picoDisco, LIMIARES.disco), picoDisco);

    renderizarBanner(leituras, { cpu: picoCpu, ram: picoRam, disco: picoDisco });
    renderizarCorrelacao(leituras, p);
    renderizarGrafico(leituras);
}

function renderizarBanner(leituras, picos) {
    var banner = el("bannerGargalo");
    var acimaAlgum = 0;
    var total = leituras.length;

    leituras.forEach(function (l) {
        var cpu = num(l.cpu_uso_pct);
        var ram = num(l.ram_uso_pct);
        var disco = num(l.disco_atividade_pct);

        if ((cpu !== null && cpu >= LIMIARES.cpu) ||
            (ram !== null && ram >= LIMIARES.ram) ||
            (disco !== null && disco >= LIMIARES.disco)) {
            acimaAlgum++;
        }
    });

    el("qtdColetasAcima").textContent = acimaAlgum + " de " + total;

    if (!total) {
        banner.className = "banner-gargalo neutro";
        el("gargaloTag").textContent = "SEM DADOS";
        el("gargaloTitulo").textContent = "Nenhuma leitura na janela";
        el("gargaloDesc").textContent = "Verifique se o coletor Python está enviando dados desta máquina.";
        return;
    }

    var candidatos = [
        { nome: "CPU", razao: picos.cpu === null ? 0 : picos.cpu / LIMIARES.cpu },
        { nome: "Memória RAM", razao: picos.ram === null ? 0 : picos.ram / LIMIARES.ram },
        { nome: "Disco", razao: picos.disco === null ? 0 : picos.disco / LIMIARES.disco }
    ].sort(function (a, b) { return b.razao - a.razao; });

    if (candidatos[0].razao >= 1) {
        banner.className = "banner-gargalo alerta";
        el("gargaloTag").textContent = "GARGALO PREDOMINANTE";
        el("gargaloTitulo").textContent = candidatos[0].nome;
        el("gargaloDesc").textContent =
            acimaAlgum + " de " + total + " leituras tiveram pelo menos um componente acima do seu limiar. " +
            "O maior pico proporcional ao limite foi de " + candidatos[0].nome + ".";
    } else {
        banner.className = "banner-gargalo normal";
        el("gargaloTag").textContent = "OPERAÇÃO NORMAL";
        el("gargaloTitulo").textContent = "Nenhum gargalo detectado";
        el("gargaloDesc").textContent = "CPU, RAM e Disco estão dentro dos limiares na janela selecionada.";
    }
}

function pintarDiagItem(idCard, estado) {
    var card = el(idCard);
    if (!card) return;
    card.classList.remove("estado-critico", "estado-alerta");
    if (estado === "critico") card.classList.add("estado-critico");
    if (estado === "alerta") card.classList.add("estado-alerta");
}

function renderizarCorrelacao(leituras, picos) {
    if (!leituras || !leituras.length) {
        el("diagCpuHora").textContent = "Pico às --:--:--";
        el("diagCpuTexto").textContent = "Sem leituras na janela selecionada.";
        el("diagRamHora").textContent = "Pico às --:--:--";
        el("diagRamTexto").textContent = "Sem leituras na janela selecionada.";
        el("diagDiscoHora").textContent = "Pico às --:--:--";
        el("diagDiscoTexto").textContent = "Sem leituras na janela selecionada.";
        pintarDiagItem("diagCpu", "neutro");
        pintarDiagItem("diagRam", "neutro");
        pintarDiagItem("diagDisco", "neutro");
        resumoDiagnostico = { cpu: "Sem dados", ram: "Sem dados", disco: "Sem dados" };
        return;
    }

    var acimaCpu = 0, acimaRam = 0, acimaDisco = 0;
    var validasCpu = 0, validasRam = 0, validasDisco = 0;
    var maxCpu = -1, horaCpu = "--:--:--";
    var maxRam = -1, horaRam = "--:--:--";
    var maxDisco = -1, horaDisco = "--:--:--";

    leituras.forEach(function (l) {
        var c = num(l.cpu_uso_pct);
        var r = num(l.ram_uso_pct);
        var d = num(l.disco_atividade_pct);

        if (c !== null) {
            validasCpu++;
            if (c >= LIMIARES.cpu) acimaCpu++;
            if (c > maxCpu) { maxCpu = c; horaCpu = formatarHora(l.data_hora); }
        }
        if (r !== null) {
            validasRam++;
            if (r >= LIMIARES.ram) acimaRam++;
            if (r > maxRam) { maxRam = r; horaRam = formatarHora(l.data_hora); }
        }
        if (d !== null) {
            validasDisco++;
            if (d >= LIMIARES.disco) acimaDisco++;
            if (d > maxDisco) { maxDisco = d; horaDisco = formatarHora(l.data_hora); }
        }
    });

    var p = picos || {};

    el("diagCpuHora").textContent = maxCpu >= 0 ? "Pico às " + horaCpu : "Pico às --:--:--";
    var textoCpu = acimaCpu > 0
        ? acimaCpu + " de " + validasCpu + " leituras válidas acima de " + LIMIARES.cpu + "% (pico " + fmt(p.pico_cpu_pct, 1, "%") + ")."
        : "Sem violação de limiar (pico " + fmt(p.pico_cpu_pct, 1, "%") + " de " + LIMIARES.cpu + "%).";
    if (num(p.pico_cpu_iowait_pct) !== null) {
        textoCpu += " I/O wait máx.: " + fmt(p.pico_cpu_iowait_pct, 1, "%") + ".";
    }
    el("diagCpuTexto").textContent = textoCpu;
    pintarDiagItem("diagCpu", classificar(num(p.pico_cpu_pct), LIMIARES.cpu));

    el("diagRamHora").textContent = maxRam >= 0 ? "Pico às " + horaRam : "Pico às --:--:--";
    var textoRam = acimaRam > 0
        ? acimaRam + " de " + validasRam + " leituras válidas acima de " + LIMIARES.ram + "% (pico " + fmt(p.pico_ram_pct, 1, "%") + ")."
        : "Sem violação de limiar (pico " + fmt(p.pico_ram_pct, 1, "%") + " de " + LIMIARES.ram + "%).";
    if (num(p.pico_swap_pct) !== null && num(p.pico_swap_pct) >= LIMIARES.swapAlerta) {
        textoRam += " Pressão acompanhada de Swap em " + fmt(p.pico_swap_pct, 1, "%") + ".";
    } else if (num(p.pico_swap_pct) !== null) {
        textoRam += " Swap máx.: " + fmt(p.pico_swap_pct, 1, "%") + ".";
    }
    el("diagRamTexto").textContent = textoRam;
    pintarDiagItem("diagRam", classificar(num(p.pico_ram_pct), LIMIARES.ram));

    el("diagDiscoHora").textContent = maxDisco >= 0 ? "Pico às " + horaDisco : "Pico às --:--:--";
    var textoDisco = acimaDisco > 0
        ? acimaDisco + " de " + validasDisco + " leituras válidas acima de " + LIMIARES.disco + "% (atividade " + fmt(p.pico_disco_atividade_pct, 1, "%") + ")."
        : "Sem gargalo de I/O (atividade " + fmt(p.pico_disco_atividade_pct, 1, "%") + " · latência " + fmt(p.pico_disco_latencia_ms, 1, " ms") + ").";
    if (num(p.pico_disco_uso_pct) !== null) {
        textoDisco += " Ocupação: " + fmt(p.pico_disco_uso_pct, 1, "%") + ".";
    }
    el("diagDiscoTexto").textContent = textoDisco;
    pintarDiagItem("diagDisco", classificar(num(p.pico_disco_atividade_pct), LIMIARES.disco));

    resumoDiagnostico = {
        cpu: "Pico às " + horaCpu + " — " + textoCpu,
        ram: "Pico às " + horaRam + " — " + textoRam,
        disco: "Pico às " + horaDisco + " — " + textoDisco
    };
}

function renderizarGrafico(leituras) {
    var vazio = el("chartVazio");
    var legendas = {
        "15m": "últimos 15 min (até 10 leituras)",
        "1h": "última 1 hora (até 10 leituras)",
        "6h": "últimas 6 horas (até 10 leituras)",
        "24h": "últimas 24 horas (até 10 leituras)"
    };
    var todas = leituras || [];
    var visiveis = todas.slice(-MAX_LEITURAS_TELA);
    el("chartSubtitulo").textContent =
        "· valores exatos por coleta · exibindo " + visiveis.length +
        " de " + todas.length + " leituras do período (" +
        (legendas[janelaSelecionada] || "últimas 10 leituras") + ")";

    vazio.classList.toggle("visivel", todas.length === 0);

    var rotulos = visiveis.map(function (l) {
        var d = new Date(l.data_hora);
        if (isNaN(d.getTime())) return "—";
        return janelaSelecionada === "24h" || janelaSelecionada === "6h"
            ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
            : d.toLocaleTimeString("pt-BR");
    });

    var series = [
        { label: "CPU (%)", cor: "#0d84b2", dados: visiveis.map(function (l) { return num(l.cpu_uso_pct); }) },
        { label: "RAM (%)", cor: "#ea580c", dados: visiveis.map(function (l) { return num(l.ram_uso_pct); }) },
        { label: "Disco (%)", cor: "#475569", dados: visiveis.map(function (l) { return num(l.disco_atividade_pct); }) }
    ];

    if (typeof Chart === "undefined") return;

    if (graficoCruzamento) {
        graficoCruzamento.data.labels = rotulos;
        series.forEach(function (s, i) { graficoCruzamento.data.datasets[i].data = s.dados; });
        graficoCruzamento.update("none");
        return;
    }

    graficoCruzamento = new Chart(el("graficoCruzamento"), {
        type: "line",
        data: {
            labels: rotulos,
            datasets: series.map(function (s) {
                return {
                    label: s.label,
                    data: s.dados,
                    borderColor: s.cor,
                    backgroundColor: s.cor,
                    borderWidth: 2,
                    pointRadius: 2.5,
                    tension: 0.25,
                    spanGaps: false
                };
            })
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                y: { min: 0, max: 100, ticks: { callback: function (v) { return v + "%"; } } },
                x: { ticks: { maxTicksLimit: 10 } }
            }
        }
    });
}

function montarResumoSlack() {
    var p = ultimaTelemetria.picos || {};
    var host = el("selectMaquina").selectedOptions[0] ? el("selectMaquina").selectedOptions[0].textContent : "-";
    var analista = el("b_usuario") ? el("b_usuario").textContent : "Analista";

    return [
        "*AquaShield — Relatório Técnico de Diagnóstico e Gargalos (Analista)*",
        "*Máquina:* `" + host + "` | *Janela:* `" + janelaSelecionada + "` | *Analista:* " + analista,
        "*" + el("gargaloTag").textContent + ":* " + el("gargaloTitulo").textContent +
        " (" + el("qtdColetasAcima").textContent + " leituras acima do limiar ·)",
        "• *CPU:* " + resumoDiagnostico.cpu,
        "• *Memória RAM:* " + resumoDiagnostico.ram,
        "• *Disco:* " + resumoDiagnostico.disco + " (ocupação " + fmt(p.pico_disco_uso_pct, 1, "%") + ")"
    ].join("\n");
}

function obterEstadoRelatorio(valor, limiar) {
    var n = num(valor);
    if (n === null) return { nome: "Sem dados", cor: [120, 132, 145] };
    if (n >= limiar) return { nome: "Crítico", cor: [190, 55, 55] };
    if (n >= limiar * 0.8) return { nome: "Atenção", cor: [194, 126, 28] };
    return { nome: "Normal", cor: [35, 132, 98] };
}

function capturarDashboardParaPdf() {
    if (typeof html2canvas !== "function") {
        return Promise.reject(new Error("A biblioteca de captura da dashboard não foi carregada."));
    }

    var area = document.querySelector(".area-diagnostico");
    if (!area) return Promise.reject(new Error("Não foi possível localizar a dashboard para captura."));

    return (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve())
        .then(function () {
            return html2canvas(area, {
                scale: 1.5,
                useCORS: true,
                backgroundColor: "#f4f7fb",
                logging: false,
                scrollX: 0,
                scrollY: 0,
                onclone: function (documento) {
                    var botoes = documento.querySelectorAll("#btnGerarRelatorio, #btnEnviarSlack");
                    botoes.forEach(function (botao) { botao.style.display = "none"; });
                }
            });
        })
        .then(function (canvas) { return canvas.toDataURL("image/png", 1); });
}

function desenharCabecalhoPdf(doc, titulo, subtitulo, pagina) {
    var largura = doc.internal.pageSize.getWidth();
    doc.setFillColor(13, 48, 71);
    doc.rect(0, 0, largura, 31, "F");
    doc.setFillColor(24, 151, 157);
    doc.rect(14, 9, 2, 13, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text("AquaShield", 21, 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("RELATÓRIO TÉCNICO DE DIAGNÓSTICO", 21, 21);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(titulo, largura - 14, 13, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(subtitulo, largura - 14, 19, { align: "right" });

    doc.setTextColor(120, 132, 145);
    doc.setFontSize(7.5);
    doc.text("Documento gerado automaticamente pela dashboard AquaShield", 14, 289);
    doc.text("Página " + pagina + " de 2", largura - 14, 289, { align: "right" });
}

function desenharCartaoKpi(doc, x, y, largura, titulo, valor, limiar, estado) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(224, 231, 238);
    doc.roundedRect(x, y, largura, 27, 2, 2, "FD");
    doc.setTextColor(93, 108, 122);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(titulo, x + 4, y + 6);
    doc.setTextColor(25, 45, 62);
    doc.setFontSize(16);
    doc.text(valor, x + 4, y + 16);
    doc.setTextColor(100, 113, 126);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text("Limite: " + limiar + "%", x + 4, y + 22);
    doc.setFillColor(estado.cor[0], estado.cor[1], estado.cor[2]);
    doc.roundedRect(x + largura - 22, y + 3, 18, 5, 1.5, 1.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6);
    doc.text(estado.nome.toUpperCase(), x + largura - 13, y + 6.5, { align: "center" });
}

function adicionarTextoQuebradoPdf(doc, texto, x, y, largura, tamanho, cor) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tamanho || 8.5);
    doc.setTextColor.apply(doc, cor || [55, 69, 82]);
    var linhas = doc.splitTextToSize(String(texto || "—"), largura);
    doc.text(linhas, x, y);
    return y + linhas.length * ((tamanho || 8.5) * 0.42) + 2;
}

function montarPdf() {
    if (!window.jspdf) {
        toast("Biblioteca de PDF não carregada.", "erro");
        return Promise.resolve(null);
    }
    if (!maquinaSelecionada) {
        toast("Selecione uma máquina para gerar o relatório.", "erro");
        return Promise.resolve(null);
    }
    if (!ultimaTelemetria || !ultimaTelemetria.leituras || !ultimaTelemetria.leituras.length) {
        toast("Não há leituras disponíveis para gerar o relatório.", "erro");
        return Promise.resolve(null);
    }

    var p = ultimaTelemetria.picos || {};
    var leituras = ultimaTelemetria.leituras || [];
    var opcaoMaquina = el("selectMaquina").selectedOptions[0];
    var host = opcaoMaquina ? opcaoMaquina.textContent.trim() : "Máquina não identificada";
    var analista = el("b_usuario") ? el("b_usuario").textContent.trim() : "Analista";
    var dataEmissao = new Date();
    var nomeArquivo = "AquaShield_Diagnostico_" + host.replace(/[^a-z0-9_-]/gi, "_") + ".pdf";
    var total = num(p.total_leituras) || leituras.length;
    var acimaAlgum = el("qtdColetasAcima").textContent || "0 de 0";

    return capturarDashboardParaPdf().then(function (imagemDashboard) {
        var doc = new window.jspdf.jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        var largura = doc.internal.pageSize.getWidth();
        var margem = 14;
        var larguraUtil = largura - margem * 2;
        var cpuEstado = obterEstadoRelatorio(p.pico_cpu_pct, LIMIARES.cpu);
        var ramEstado = obterEstadoRelatorio(p.pico_ram_pct, LIMIARES.ram);
        var discoEstado = obterEstadoRelatorio(p.pico_disco_atividade_pct, LIMIARES.disco);

        // PÁGINA 1 — RESUMO EXECUTIVO E CAPTURA REAL DA DASHBOARD
        desenharCabecalhoPdf(doc, "Visão executiva", host, 1);
        var y = 41;

        doc.setTextColor(89, 105, 120);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text("IDENTIFICAÇÃO DA ANÁLISE", margem, y);
        y += 5;
        doc.setDrawColor(225, 232, 238);
        doc.line(margem, y, largura - margem, y);
        y += 6;

        var metadados = [
            ["Máquina", host],
            ["Analista", analista],
            ["Período analisado", janelaSelecionada],
            ["Emissão", dataEmissao.toLocaleString("pt-BR")],
            ["Leituras consideradas", String(total)]
        ];
        var colunasMeta = [margem, margem + 66, margem + 132];
        metadados.forEach(function (item, i) {
            var coluna = i % 3;
            var linha = Math.floor(i / 3);
            var x = colunasMeta[coluna];
            var yy = y + linha * 13;
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(125, 137, 148);
            doc.text(item[0].toUpperCase(), x, yy);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.setTextColor(35, 52, 68);
            doc.text(doc.splitTextToSize(item[1], 60)[0], x, yy + 4.5);
        });
        y += 30;

        var tituloGargalo = el("gargaloTitulo").textContent || "Diagnóstico indisponível";
        var descGargalo = el("gargaloDesc").textContent || "Não foi possível obter o resumo do diagnóstico.";
        var gargaloAtivo = el("gargaloTag").textContent !== "OPERAÇÃO NORMAL" && el("gargaloTag").textContent !== "SEM DADOS";
        doc.setFillColor(gargaloAtivo ? 255 : 235, gargaloAtivo ? 247 : 247, gargaloAtivo ? 235 : 250);
        doc.setDrawColor(gargaloAtivo ? 231 : 211, gargaloAtivo ? 207 : 226, gargaloAtivo ? 176 : 235);
        doc.roundedRect(margem, y, larguraUtil, 29, 2, 2, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(105, 117, 128);
        doc.text("RESULTADO DO DIAGNÓSTICO", margem + 5, y + 6);
        doc.setFontSize(13);
        doc.setTextColor(30, 48, 65);
        doc.text(tituloGargalo, margem + 5, y + 14);
        adicionarTextoQuebradoPdf(doc, descGargalo + " Coletas com algum componente acima do limite: " + acimaAlgum + ".", margem + 5, y + 21, larguraUtil - 10, 7.5, [70, 83, 96]);
        y += 36;

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(40, 57, 72);
        doc.text("INDICADORES DE PICO", margem, y);
        y += 4;
        var gap = 4;
        var cardW = (larguraUtil - gap * 2) / 3;
        desenharCartaoKpi(doc, margem, y, cardW, "CPU", fmt(p.pico_cpu_pct, 1, "%"), LIMIARES.cpu, cpuEstado);
        desenharCartaoKpi(doc, margem + cardW + gap, y, cardW, "MEMÓRIA RAM", fmt(p.pico_ram_pct, 1, "%"), LIMIARES.ram, ramEstado);
        desenharCartaoKpi(doc, margem + (cardW + gap) * 2, y, cardW, "ATIVIDADE DO DISCO", fmt(p.pico_disco_atividade_pct, 1, "%"), LIMIARES.disco, discoEstado);
        y += 34;

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(40, 57, 72);
        doc.text("CAPTURA DA DASHBOARD NO MOMENTO DA EMISSÃO", margem, y);
        y += 4;
        var imagemProps = doc.getImageProperties(imagemDashboard);
        var imgW = larguraUtil;
        var imgH = imgW * imagemProps.height / imagemProps.width;
        var maxH = 91;
        if (imgH > maxH) {
            imgH = maxH;
            imgW = imgH * imagemProps.width / imagemProps.height;
        }
        doc.setFillColor(245, 248, 251);
        doc.roundedRect(margem, y, larguraUtil, maxH + 2, 1.5, 1.5, "F");
        doc.addImage(imagemDashboard, "PNG", margem + (larguraUtil - imgW) / 2, y + 1, imgW, imgH, undefined, "FAST");

        // PÁGINA 2 — DETALHAMENTO TÉCNICO DOS COMPONENTES
        doc.addPage();
        desenharCabecalhoPdf(doc, "Análise técnica", host, 2);
        y = 42;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(30, 48, 65);
        doc.text("Detalhamento por componente", margem, y);
        y += 7;

        var componentes = [
            {
                nome: "CPU", estado: cpuEstado, pico: fmt(p.pico_cpu_pct, 1, "%"), limiar: LIMIARES.cpu + "%",
                hora: el("diagCpuHora").textContent, texto: el("diagCpuTexto").textContent,
                extra: "I/O Wait máximo: " + fmt(p.pico_cpu_iowait_pct, 1, "%")
            },
            {
                nome: "Memória RAM", estado: ramEstado, pico: fmt(p.pico_ram_pct, 1, "%"), limiar: LIMIARES.ram + "%",
                hora: el("diagRamHora").textContent, texto: el("diagRamTexto").textContent,
                extra: "SWAP máximo: " + fmt(p.pico_swap_pct, 1, "%")
            },
            {
                nome: "Disco", estado: discoEstado, pico: fmt(p.pico_disco_atividade_pct, 1, "%"), limiar: LIMIARES.disco + "%",
                hora: el("diagDiscoHora").textContent, texto: el("diagDiscoTexto").textContent,
                extra: "Ocupação: " + fmt(p.pico_disco_uso_pct, 1, "%") + " · Latência máxima: " + fmt(p.pico_disco_latencia_ms, 1, " ms")
            }
        ];

        componentes.forEach(function (c) {
            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(224, 231, 238);
            doc.roundedRect(margem, y, larguraUtil, 35, 2, 2, "FD");
            doc.setFillColor(c.estado.cor[0], c.estado.cor[1], c.estado.cor[2]);
            doc.roundedRect(margem + 4, y + 5, 2, 24, 1, 1, "F");
            doc.setFont("helvetica", "bold");
            doc.setFontSize(10);
            doc.setTextColor(30, 48, 65);
            doc.text(c.nome, margem + 10, y + 9);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8);
            doc.setTextColor(c.estado.cor[0], c.estado.cor[1], c.estado.cor[2]);
            doc.text(c.estado.nome.toUpperCase(), largura - margem - 5, y + 9, { align: "right" });
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(82, 96, 109);
            doc.text("Pico: " + c.pico + "  |  Limite: " + c.limiar + "  |  " + c.hora, margem + 10, y + 15);
            var proxY = adicionarTextoQuebradoPdf(doc, c.texto, margem + 10, y + 21, larguraUtil - 20, 7.2, [60, 73, 86]);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7.2);
            doc.setTextColor(83, 105, 122);
            doc.text(c.extra, margem + 10, Math.min(y + 31, proxY + 1));
            y += 40;
        });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(30, 48, 65);
        doc.text("Amostra das leituras mais recentes", margem, y + 1);
        y += 7;
        var colX = [margem + 2, margem + 38, margem + 78, margem + 118, margem + 153];
        doc.setFillColor(13, 48, 71);
        doc.roundedRect(margem, y, larguraUtil, 8, 1, 1, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.8);
        doc.setTextColor(255, 255, 255);
        ["HORÁRIO", "CPU", "RAM", "DISCO ATIV.", "SWAP"].forEach(function (t, i) { doc.text(t, colX[i], y + 5.2); });
        y += 11;

        var amostra = leituras.slice(-8);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.2);
        amostra.forEach(function (l, i) {
            if (i % 2 === 0) {
                doc.setFillColor(246, 248, 250);
                doc.rect(margem, y - 4, larguraUtil, 7, "F");
            }
            doc.setTextColor(58, 72, 85);
            var valores = [
                formatarHora(l.data_hora),
                fmt(l.cpu_uso_pct, 1, "%"),
                fmt(l.ram_uso_pct, 1, "%"),
                fmt(l.disco_atividade_pct, 1, "%"),
                fmt(l.swap_uso_pct, 1, "%")
            ];
            valores.forEach(function (v, j) { doc.text(String(v), colX[j], y); });
            y += 7;
        });

        y += 4;
        doc.setFont("helvetica", "italic");
        doc.setFontSize(7);
        doc.setTextColor(112, 124, 136);
        var nota = "Nota: os estados e o gargalo predominante são classificações indicativas baseadas nos limites configurados e nas leituras disponíveis. A confirmação da causa de uma lentidão depende de investigação técnica complementar.";
        var notaLinhas = doc.splitTextToSize(nota, larguraUtil);
        doc.text(notaLinhas, margem, Math.min(y, 276));

        return { doc: doc, host: host, nomeArquivo: nomeArquivo };
    }).catch(function (erro) {
        console.error("Erro ao montar relatório PDF:", erro);
        toast(erro.message || "Não foi possível capturar a dashboard para o relatório.", "erro");
        return null;
    });
}

function gerarRelatorio() {
    var botao = el("btnGerarRelatorio");
    if (botao) botao.disabled = true;
    montarPdf().then(function (pdf) {
        if (!pdf) return;
        pdf.doc.save(pdf.nomeArquivo);
        toast("Relatório técnico gerado com sucesso.", "sucesso");
    }).finally(function () {
        if (botao) botao.disabled = false;
    });
}

function enviarSlack() {
    var botao = el("btnEnviarSlack");
    if (botao) {
        botao.disabled = true;
        botao.classList.add("enviando");
    }

    montarPdf().then(function (pdf) {
        if (!pdf) return;

        var url = "/diagnostico/relatorio-slack" +
            "?mensagem=" + encodeURIComponent(montarResumoSlack()) +
            "&arquivo=" + encodeURIComponent(pdf.nomeArquivo);

        return requisitar(url, {
            method: "POST",
            headers: { "Content-Type": "application/pdf" },
            body: pdf.doc.output("blob")
        }).then(function (resposta) {
            toast(resposta.mensagem || "Relatório enviado ao Slack.", "sucesso");
        }).catch(function (erro) {
            toast(erro.message || "Não foi possível enviar para o Slack.", "erro");
        });
    }).finally(function () {
        if (botao) {
            botao.disabled = false;
            botao.classList.remove("enviando");
        }
    });
}

function limparTela() {
    ultimaTelemetria = { leituras: [], picos: null };
    renderizarTelemetria(ultimaTelemetria);
}


document.addEventListener("DOMContentLoaded", function () {
    el("selectMaquina").addEventListener("change", function () {
        maquinaSelecionada = Number(this.value) || null;
        carregarTelemetria();
    });

    Array.prototype.forEach.call(document.querySelectorAll(".btn-janela"), function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".btn-janela").forEach(function (b) {
                b.classList.remove("ativo");
            });

            btn.classList.add("ativo");
            janelaSelecionada = btn.dataset.janela;
            carregarTelemetria();
        });
    });

    var btnGerar = el("btnGerarRelatorio");
    if (btnGerar) {
        btnGerar.addEventListener("click", gerarRelatorio);
    }

    var btnSlack = el("btnEnviarSlack");
    if (btnSlack) {
        btnSlack.addEventListener("click", enviarSlack);
    }

    carregarMaquinas();
});